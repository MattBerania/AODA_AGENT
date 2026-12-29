// Runs inside a real VS Code Extension Development Host, launched by
// scripts/acceptance-angular.cjs. It drives the real extension (activation,
// classification index, compiler loading, scan commands, automatic rescans and
// Problems diagnostics) against a disposable copy of the fixtures, and writes a
// JSON report to OPS_AODA_ACCEPTANCE_REPORT. Edits are unsaved and reverted.
// See docs/angular/acceptance-testing.md before changing the expected values.
const vscode = require("vscode");
const { rmSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

/**
 * Expected results for the synthetic fixtures. Lines are one-based, as in the
 * editor. Keep them consistent with tests/angularTemplates.test.cjs, which
 * asserts the same fixtures through the scanner.
 */
const EXPECTED = {
  partialReason: (count) => `Angular component template (*.component.html in a project configured by angular.json). ${count} ${count === 1 ? "check" : "checks"} could not be decided by static analysis.`,
  stylesheetNotice: "Inline Text Contrast Review not checked: depends on a stylesheet in this template, so contrast was not evaluated for 2 paragraphs.",
  gallery: { findings: [["image-text-alternative", 3]], noticeLines: [7] },
  replies: {
    baseline: [["form-control-name", 11]],
    // Delete line 1 (<style>): contrast is evaluated and the template is fully decided.
    withoutStylesheet: [["inline-text-contrast", 8], ["form-control-name", 10]],
    contrastToken: "#999999",
    contrastRatio: "2.85:1",
    // <template> -> <ng-template>: the fragment's content is analyzed.
    ngTemplate: { findings: [["image-text-alternative", 5]], noticeLines: [6, 9, 9, 11] },
  },
  repository: {
    files: 26,
    findings: 36,
    counts: { analyzed: 12, partial: 10, skipped: 4, failed: 0 },
    partial: ["app", "forms", "gallery", "interactions", "naming", "outline", "replies", "reports", "status", "widget"]
      .map((name) => `${name}.component.html`),
    unprocessed: ["_Layout.cshtml", "malformed-markup.cshtml", "orders.cshtml", "unsupported-conditional.cshtml"],
    // Files that must stay on the HTML route, with their HTML-route findings. The entry pages report the
    // document-level landmark-main (their <body> has no <main>), which never runs on component templates;
    // help.html's `[alt]` is read literally on the HTML route, whereas Angular would see a present alt.
    htmlRoute: {
      "workspace/src/index.html": ["landmark-main"],
      "workspace/projects/admin/src/index.html": ["landmark-main"],
      "workspace/src/assets/help.html": ["image-text-alternative"],
      "workspace/src/app/commented-view.html": [],
      "workspace/nested/tools/preview.component.html": [],
    },
    findingsByFile: { "outline.component.html": 2, "status.component.html": 3, "forms.component.html": 3, "contact.cshtml": 4 },
  },
  // Phase 5 S1: files with Problems from the repository scan, renamed or deleted afterwards.
  lifecycle: {
    renamedFile: ["workspace/src/app/status/status.component.html", "workspace/src/app/status/status-renamed.component.html", 3],
    renamedFolder: ["workspace/src/app/outline", "workspace/src/app/outline-moved", "outline.component.html", 2],
    unaffected: ["workspace/src/app/forms/forms.component.html", 3],
    deletedFile: ["legacy/contact.cshtml", 4],
    deletedFolder: ["workspace/src/app/reports", "reports.component.html", 2],
    pendingDelete: ["workspace/src/app/naming/naming.component.html", "workspace/src/app/app.component.html",
      "workspace/nested/apps/widget/src/widget.component.html"],
    pendingExternalDelete: "workspace/src/app/interactions/interactions.component.html",
    pendingRename: ["workspace/src/app/gallery/gallery.component.html", "workspace/src/app/gallery/gallery-renamed.component.html", 1],
    debounceMs: 400,
  },
};

const rows = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const check = (name, expected, actual, pass) => rows.push({ name, expected, actual, pass: !!pass });

exports.run = async function run() {
  try {
    await scenarios();
  } catch (error) {
    check("harness error", "none", String((error && error.stack) || error), false);
  } finally {
    writeFileSync(process.env.OPS_AODA_ACCEPTANCE_REPORT, JSON.stringify({ host: vscode.version, rows }, null, 2));
  }
  if (rows.length === 0 || rows.some((row) => !row.pass)) throw new Error("Acceptance checks failed; see the report.");
};

async function scenarios() {
  const { publisher, name } = require(join(__dirname, "..", "..", "package.json"));
  const extension = vscode.extensions.getExtension(`${publisher}.${name}`);
  check("extension loaded", "found", extension ? "found" : "missing", extension);
  const api = await extension.activate();
  const root = vscode.workspace.workspaceFolders[0].uri;
  const file = (relative) => vscode.Uri.joinPath(root, ...relative.split("/"));
  const line = (range) => range.startLine + 1;
  const baseName = (uri) => decodeURIComponent(uri).split("/").at(-1);

  async function open(relative) {
    const document = await vscode.workspace.openTextDocument(file(relative));
    return { document, editor: await vscode.window.showTextDocument(document) };
  }
  async function scan() {
    await vscode.commands.executeCommand("opsAoda.scanCurrentPage");
    return api.getLatestScan();
  }
  /** The automatic (debounced) rescan of the document's current version. */
  async function rescanned(document) {
    for (let waited = 0; waited < 10000; waited += 100) {
      const snapshot = api.getLatestScan();
      if (snapshot && snapshot.fileUri === document.uri.toString() && snapshot.documentVersion === document.version) return snapshot;
      await sleep(100);
    }
    throw new Error(`No automatic rescan of ${document.uri} version ${document.version}.`);
  }
  async function revert(document) {
    await vscode.commands.executeCommand("workbench.action.files.revert");
    return rescanned(document);
  }
  const problems = (document) => vscode.languages.getDiagnostics(document.uri).length;
  const summary = (snapshot) => ({
    status: snapshot.status, reason: snapshot.reason,
    findings: snapshot.issues.map((issue) => [issue.ruleId, line(issue.range)]),
    notices: (snapshot.notices ?? []).map((notice) => [line(notice.range), notice.message]),
  });

  // The compiler loads asynchronously; Angular templates are skipped until it is ready.
  const archive = await open("workspace/src/app/legacy/archive.component.html");
  let snapshot;
  for (let waited = 0; waited < 60000; waited += 500) {
    snapshot = await scan();
    if (!(snapshot.status === "skipped" && /loading|initializing/.test(snapshot.reason))) break;
    await sleep(500);
  }

  check("archive: analyzed, no findings or Problems", "analyzed; 0 findings; 0 Problems",
    `${snapshot.status}; ${snapshot.issues.length} findings; ${problems(archive.document)} Problems`,
    snapshot.status === "analyzed" && snapshot.issues.length === 0 && snapshot.notices === undefined && problems(archive.document) === 0);

  await archive.editor.edit((edit) => edit.insert(new vscode.Position(archive.document.lineCount - 1, 0), '<img [attr.alt]="caption">\n'));
  let result = summary(await rescanned(archive.document));
  check("archive + <img [attr.alt]> (automatic rescan)", `partial; 0 findings; notice on line 4; "${EXPECTED.partialReason(1)}"`, JSON.stringify(result),
    result.status === "partial" && result.findings.length === 0 && same(result.notices.map(([at]) => at), [4]) &&
    result.reason === EXPECTED.partialReason(1) && problems(archive.document) === 0);
  // Section 8 runs the command on the edited, unsaved buffer as well; it must agree with the automatic rescan.
  const explicit = summary(await scan());
  check("archive + <img [attr.alt]>: explicit scan of the edited buffer", JSON.stringify(result), JSON.stringify(explicit),
    same(explicit, result) && api.getLatestScan().documentVersion === archive.document.version && archive.document.isDirty);
  snapshot = await revert(archive.document);
  check("archive: undo returns to analyzed", "analyzed", snapshot.status, snapshot.status === "analyzed");

  const gallery = await open("workspace/src/app/gallery/gallery.component.html");
  result = summary(await scan());
  check("gallery: partial with a finding, no file-level notice", JSON.stringify(EXPECTED.gallery), JSON.stringify(result),
    result.status === "partial" && same(result.findings, EXPECTED.gallery.findings) &&
    same(result.notices.map(([at]) => at), EXPECTED.gallery.noticeLines) && problems(gallery.document) === EXPECTED.gallery.findings.length);

  const replies = await open("workspace/src/app/replies/replies.component.html");
  result = summary(await scan());
  check("replies: inert native <template>, stylesheet notice", `partial; ${JSON.stringify(EXPECTED.replies.baseline)}; stylesheet notice line 9`, JSON.stringify(result),
    result.status === "partial" && same(result.findings, EXPECTED.replies.baseline) &&
    same(result.notices, [[9, EXPECTED.stylesheetNotice]]) && problems(replies.document) === 1);

  await replies.editor.edit((edit) => edit.delete(new vscode.Range(0, 0, 1, 0)));
  snapshot = await rescanned(replies.document);
  result = summary(snapshot);
  const contrast = snapshot.issues.find((issue) => issue.ruleId === "inline-text-contrast");
  const token = contrast ? replies.document.getText(new vscode.Range(contrast.range.startLine, contrast.range.startCharacter,
    contrast.range.endLine, contrast.range.endCharacter)) : "";
  check("replies: delete <style> (automatic rescan)",
    `analyzed; ${JSON.stringify(EXPECTED.replies.withoutStylesheet)}; token ${EXPECTED.replies.contrastToken} (${EXPECTED.replies.contrastRatio}); 2 Problems`,
    `${JSON.stringify(result)}; token ${token}; ${problems(replies.document)} Problems`,
    result.status === "analyzed" && same(result.findings, EXPECTED.replies.withoutStylesheet) && token === EXPECTED.replies.contrastToken &&
    contrast.message.includes(EXPECTED.replies.contrastRatio) && problems(replies.document) === 2);
  await revert(replies.document);

  await replies.editor.edit((edit) => edit.replace(replies.document.lineAt(10).range,
    '  <label for="query">Search</label><input id="query" type="search">'));
  result = summary(await rescanned(replies.document));
  check("replies: label added on line 11 (automatic rescan)", "partial; 0 findings; stylesheet notice line 9; 0 Problems",
    `${JSON.stringify(result)}; ${problems(replies.document)} Problems`,
    result.status === "partial" && result.findings.length === 0 && same(result.notices, [[9, EXPECTED.stylesheetNotice]]) && problems(replies.document) === 0);
  await revert(replies.document);

  await replies.editor.edit((edit) => {
    const text = replies.document.getText();
    const rename = (from, to) => {
      const start = text.indexOf(from);
      edit.replace(new vscode.Range(replies.document.positionAt(start), replies.document.positionAt(start + from.length)), to);
    };
    rename("<template", "<ng-template");
    rename("</template>", "</ng-template>");
  });
  result = summary(await rescanned(replies.document));
  check("replies: <template> to <ng-template> (automatic rescan)", JSON.stringify(EXPECTED.replies.ngTemplate), JSON.stringify(result),
    result.status === "partial" && same(result.findings, EXPECTED.replies.ngTemplate.findings) &&
    same(result.notices.map(([at]) => at), EXPECTED.replies.ngTemplate.noticeLines) && problems(replies.document) === 1);
  result = summary(await revert(replies.document));
  check("replies: undo restores the baseline", JSON.stringify(EXPECTED.replies.baseline), JSON.stringify(result.findings),
    same(result.findings, EXPECTED.replies.baseline));

  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  const repository = await vscode.commands.executeCommand("opsAoda.scanRepository");
  const expected = EXPECTED.repository;
  const counts = { analyzed: 0, partial: 0, skipped: 0, failed: 0 };
  for (const outcome of repository.outcomes) counts[outcome.status]++;
  const findings = repository.snapshots.reduce((total, entry) => total + entry.issues.length, 0);
  const names = (test) => repository.outcomes.filter(test).map((outcome) => baseName(outcome.fileUri)).sort();
  const outcomeOf = (relative) => repository.outcomes.find((outcome) => outcome.fileUri === file(relative).toString());
  check("repository: totals", `${expected.files} files ${JSON.stringify(expected.counts)}; ${expected.findings} findings`,
    `${repository.outcomes.length} files ${JSON.stringify(counts)}; ${findings} findings; ${repository.failures.length} failures`,
    repository.outcomes.length === expected.files && same(counts, expected.counts) && findings === expected.findings);
  const partial = names((outcome) => outcome.status === "partial");
  check("repository: partially analyzed files", expected.partial.join(", "), partial.join(", "), same(partial, [...expected.partial].sort()));
  const unprocessed = names((outcome) => outcome.status === "skipped" || outcome.status === "failed");
  check("repository: files that could not be processed", expected.unprocessed.join(", "), unprocessed.join(", "),
    same(unprocessed, [...expected.unprocessed].sort()));
  const partialKept = repository.outcomes.filter((outcome) => outcome.status === "partial")
    .every((outcome) => outcome.notices.length > 0 && /^Angular component template \(.+\)\. \d+ checks? could not be decided by static analysis\.$/.test(outcome.reason));
  check("repository: partial files keep notices and the reason", "true", String(partialKept), partialKept);
  const htmlRoute = Object.fromEntries(Object.keys(expected.htmlRoute).map((relative) => {
    const outcome = outcomeOf(relative);
    return [relative, outcome && outcome.status === "analyzed" ? outcome.issues.map((issue) => issue.ruleId) : outcome ? outcome.status : "missing"];
  }));
  check("repository: entry pages and unidentified HTML stay on the HTML route", JSON.stringify(expected.htmlRoute), JSON.stringify(htmlRoute),
    same(htmlRoute, expected.htmlRoute));
  const byFile = Object.fromEntries(Object.keys(expected.findingsByFile).map((fileName) =>
    [fileName, repository.outcomes.find((outcome) => baseName(outcome.fileUri) === fileName)?.issues.length]));
  const contactProblems = vscode.languages.getDiagnostics(file("legacy/contact.cshtml")).length;
  check("repository: regression findings", `${JSON.stringify(expected.findingsByFile)}; contact.cshtml 4 Problems`,
    `${JSON.stringify(byFile)}; contact.cshtml ${contactProblems} Problems`,
    same(byFile, expected.findingsByFile) && contactProblems === expected.findingsByFile["contact.cshtml"]);

  await verificationScenario({ api, open, scan, problems: (uri) => vscode.languages.getDiagnostics(uri).length });
  await lifecycleScenarios({ api, file, open, scan, problems: (uri) => vscode.languages.getDiagnostics(uri).length });

  const dirty = vscode.workspace.textDocuments.filter((document) => document.isDirty).map((document) => document.uri.toString());
  check("no document left modified", "[]", JSON.stringify(dirty), dirty.length === 0);
}

/**
 * Phase 5 S4: the exported ScannerIntegration.verifyFinding on a real buffer, with the real classification index
 * and compiler. gallery.component.html is partial (an unrelated undecided check), so the existing workflow could
 * only report "applied"; the verdict for this one finding is decided. Verification must not publish anything.
 */
async function verificationScenario({ api, open, scan, problems }) {
  const page = await open("workspace/src/app/gallery/gallery.component.html");
  const snapshot = await scan();
  const issue = snapshot.issues.find((candidate) => candidate.ruleId === "image-text-alternative");
  const finding = issue && api.getIssueContext(issue.id);
  const range = issue && new vscode.Range(issue.range.startLine, issue.range.startCharacter, issue.range.endLine, issue.range.endCharacter);
  const replacementText = finding ? finding.originalText.replace(/^<img/, '<img alt="Gallery preview"') : "";
  const edit = new vscode.WorkspaceEdit();
  if (range) edit.replace(page.document.uri, range, replacementText);
  const applied = !!range && await vscode.workspace.applyEdit(edit);
  // The fix workflow confirms the buffer after applying; this is the version it would pass.
  const confirmedVersion = page.document.version;
  const confirmed = applied && page.document.getText(new vscode.Range(range.start, page.document.positionAt(
    page.document.offsetAt(range.start) + replacementText.length))) === replacementText;
  const before = { latest: api.getLatestScan(), problems: problems(page.document.uri) };
  const result = finding && api.verifyFinding(page.document, {
    finding,
    edit: { issueId: issue.id, fileUri: issue.fileUri, range: issue.range, originalText: finding.originalText, replacementText,
      documentVersion: finding.documentVersion, explanation: issue.message },
    confirmedVersion,
  });
  const untouched = api.getLatestScan() === before.latest && problems(page.document.uri) === before.problems;
  check("verifyFinding: a genuine fix in a partial template is resolved, and nothing is published",
    `partial scan; resolved at version ${confirmedVersion}; no review flags; latest scan and Problems unchanged`,
    `${snapshot.status} scan; applied ${applied}, confirmed ${confirmed}; ${result ? `${result.status} at version ${result.documentVersion}; flags ${JSON.stringify(result.reviewFlags)}` : "no finding"}; ` +
    `unchanged ${untouched}`,
    snapshot.status === "partial" && confirmed && result?.status === "resolved" && result.documentVersion === confirmedVersion &&
    JSON.stringify(result.reviewFlags) === "[]" && untouched);
  await vscode.commands.executeCommand("workbench.action.files.revert");
}

/**
 * Rename and delete in VS Code (WorkspaceEdit, as the Explorer does) and outside it (Node's fs, as git or a
 * terminal does). Runs after the repository scan, whose results these operations must remove.
 */
async function lifecycleScenarios({ api, file, open, scan, problems }) {
  const expected = EXPECTED.lifecycle;
  const until = async (test, timeout = 10000) => {
    for (let waited = 0; waited < timeout && !test(); waited += 100) await sleep(100);
    return test();
  };
  const apply = async (build) => {
    const edit = new vscode.WorkspaceEdit();
    build(edit);
    return vscode.workspace.applyEdit(edit);
  };
  /** Current-page publications for one URI from now on. */
  const published = (uri) => {
    const versions = [];
    const subscription = api.onDidChangeScan((snapshot) => {
      if (snapshot && snapshot.fileUri === uri.toString()) versions.push(snapshot.documentVersion);
    });
    return { versions, dispose: () => subscription.dispose() };
  };
  /** An unsaved edit that keeps the findings; it invalidates results and schedules the debounced rescan. */
  const pendingEdit = async ({ document, editor }) => {
    await editor.edit((edit) => edit.insert(new vscode.Position(document.lineCount - 1, 0), "<!-- pending -->\n"));
    return api.getLatestScan() === undefined && problems(document.uri) === 0;
  };

  {
    const [from, to, count] = expected.renamedFile;
    const before = problems(file(from));
    const applied = await apply((edit) => edit.renameFile(file(from), file(to)));
    await sleep(1000);
    check("rename file (VS Code): Problems for the old path are removed", `${count} before; 0 after; renamed file not yet scanned (0)`,
      `applied ${applied}; ${before} before; ${problems(file(from))} after; renamed ${problems(file(to))}`,
      applied && before === count && problems(file(from)) === 0 && problems(file(to)) === 0);
  }
  {
    const [from, to, name, count] = expected.renamedFolder;
    const [other, otherCount] = expected.unaffected;
    const before = problems(file(`${from}/${name}`));
    const applied = await apply((edit) => edit.renameFile(file(from), file(to)));
    await sleep(1000);
    check("rename folder (VS Code): files beneath it lose their Problems; other folders keep theirs",
      `${count} before; 0 after; ${other.split("/").at(-1)} keeps ${otherCount}`,
      `applied ${applied}; ${before} before; ${problems(file(`${from}/${name}`))} after; ${problems(file(other))} kept`,
      applied && before === count && problems(file(`${from}/${name}`)) === 0 && problems(file(other)) === otherCount);
  }
  {
    const [path, count] = expected.deletedFile;
    const before = problems(file(path));
    rmSync(file(path).fsPath);
    const removed = await until(() => problems(file(path)) === 0);
    check("delete file outside VS Code: the watcher removes its Problems", `${count} before; 0 within 10 s`,
      `${before} before; ${problems(file(path))} after`, before === count && removed);
  }
  {
    const [folder, name, count] = expected.deletedFolder;
    const before = problems(file(`${folder}/${name}`));
    rmSync(file(folder).fsPath, { recursive: true });
    const removed = await until(() => problems(file(`${folder}/${name}`)) === 0);
    const [other, otherCount] = expected.unaffected;
    check("delete folder outside VS Code: files beneath it lose their Problems", `${count} before; 0 within 10 s; others kept`,
      `${before} before; ${problems(file(`${folder}/${name}`))} after; ${problems(file(other))} kept`,
      before === count && removed && problems(file(other)) === otherCount);
  }
  {
    // VS Code's delete pipeline (onWillDeleteFiles participants, the disk delete) can take longer than the
    // debounce, and an overdue timer can still be queued behind the delete event, so wall-clock time cannot tell
    // whether the rescan was pending. It is established from events instead: the scanner's onDidDeleteFiles
    // listener (registered at activation) runs before this one in the same dispatch, and a debounced rescan of
    // the open, active page always publishes when it runs. A first delete warms the pipeline; an attempt whose
    // rescan ran first is reported and repeated on a fresh file, never counted as cancelled.
    const same = (uri) => (other) => other.toString() === uri.toString();
    const scratch = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, "acceptance-warmup.txt");
    const warmed = await apply((edit) => edit.createFile(scratch, { ignoreIfExists: true })) &&
      await apply((edit) => edit.deleteFile(scratch, { ignoreIfNotExists: true }));
    const attempts = [];
    for (const relative of expected.pendingDelete) {
      const page = await open(relative);
      const uri = page.document.uri;
      const watch = published(uri);
      let editorChanged = false;
      let atDeletion;
      const subscriptions = [
        vscode.window.onDidChangeActiveTextEditor(() => { if (!atDeletion) editorChanged = true; }),
        vscode.workspace.onDidDeleteFiles((event) => {
          if (atDeletion || !event.files.some(same(uri))) return;
          atDeletion = { publications: watch.versions.length, editorChanged, closed: page.document.isClosed,
            active: vscode.window.activeTextEditor?.document === page.document };
        }),
      ];
      const invalidated = await pendingEdit(page);
      const applied = await apply((edit) => edit.deleteFile(uri));
      await until(() => atDeletion !== undefined, 5000);
      // Well past the debounce: a rescan that was not cancelled would have published by now.
      await sleep(expected.debounceMs + 1500);
      for (const subscription of subscriptions) subscription.dispose();
      watch.dispose();
      const pending = !!atDeletion && invalidated && atDeletion.publications === 0 && !atDeletion.editorChanged &&
        !atDeletion.closed && atDeletion.active;
      attempts.push({
        name: relative.split("/").at(-1), pending, applied,
        detail: !atDeletion ? "delete event not received"
          : `invalidated ${invalidated}; at deletion: ${atDeletion.publications} publications, editor switched ${atDeletion.editorChanged}, ` +
            `open ${!atDeletion.closed && atDeletion.active ? "and active" : "false"}`,
        publications: watch.versions.length, problems: problems(uri),
        current: api.getLatestScan()?.fileUri === uri.toString(),
      });
      await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
      if (pending) break;
    }
    const final = attempts.at(-1);
    check("pending rescan cancelled by a delete in VS Code",
      "rescan pending when the scanner processed the delete; then 0 publications, no current snapshot and 0 Problems",
      `warm-up ${warmed}; ` + attempts.map((attempt) => `${attempt.name}: ${attempt.pending ? "pending" : "precondition not established"} ` +
        `(${attempt.detail}); applied ${attempt.applied}; ${attempt.publications} publications; current snapshot ${attempt.current}; ` +
        `${attempt.problems} Problems`).join(" / "),
      final.pending && final.applied && final.publications === 0 && !final.current && final.problems === 0);
  }
  {
    const page = await open(expected.pendingExternalDelete);
    const watch = published(page.document.uri);
    const started = Date.now();
    const pending = await pendingEdit(page);
    rmSync(page.document.uri.fsPath);
    const elapsed = Date.now() - started;
    await sleep(2000);
    watch.dispose();
    // Watcher latency decides whether the rescan is cancelled or published and then removed; either way nothing may remain.
    check("delete outside VS Code during a pending rescan: no result remains",
      `rescan pending; 0 Problems and no current snapshot afterwards`,
      `pending ${pending}; deleted after ${elapsed} ms; ${watch.versions.length} publications (0 = cancelled); ` +
      `${problems(page.document.uri)} Problems; current snapshot ${api.getLatestScan()?.fileUri === page.document.uri.toString()}`,
      pending && problems(page.document.uri) === 0 && api.getLatestScan()?.fileUri !== page.document.uri.toString());
    await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
  }
  {
    const [from, to, count] = expected.pendingRename;
    const page = await open(from);
    await scan();
    const before = problems(file(from));
    const oldScans = published(file(from));
    let lastChange = 0;
    let renamedAt = 0;
    const changes = vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document === page.document && event.contentChanges.length > 0) lastChange = Date.now();
    });
    const renames = vscode.workspace.onDidRenameFiles((event) => {
      if (event.files.some(({ oldUri }) => oldUri.toString() === file(from).toString())) renamedAt = Date.now();
    });
    const pending = await pendingEdit(page);
    const applied = await apply((edit) => edit.renameFile(file(from), file(to)));
    const scanned = await until(() => api.getLatestScan()?.fileUri === file(to).toString());
    changes.dispose();
    renames.dispose();
    oldScans.dispose();
    const gap = renamedAt - lastChange;
    check("rename the active page during a pending rescan: old path removed, new path rescanned",
      `${count} before; rename event within ${expected.debounceMs} ms of the last change; old 0 Problems, 0 publications; new path scanned with ${count}`,
      `${before} before; pending ${pending}; applied ${applied}; rename event ${renamedAt ? `${gap} ms after the last change` : "not received"}; ` +
      `old ${problems(file(from))} Problems, ${oldScans.versions.length} publications; new scanned ${scanned} with ${problems(file(to))}`,
      before === count && pending && applied && renamedAt > 0 && gap >= 0 && gap < expected.debounceMs && problems(file(from)) === 0 &&
      oldScans.versions.length === 0 && scanned && problems(file(to)) === count);
    await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
  }
}
