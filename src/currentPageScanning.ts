import { extname } from "node:path";
import type * as VSCode from "vscode";
import { verifyAngularFinding } from "./accessibility/findingVerification";
import { scanAccessibilityOutcome } from "./accessibility/scanner";
import { OPEN_AGENT_UI_COMMAND } from "./agentUI";
import type { AngularTemplateIndex } from "./angularTemplates";
import type { AngularCompilerLoader } from "./accessibility/angularCompiler";
import { createScanResults, type ScanResults } from "./scanResults";
import type { AccessibilityIssue, FindingVerification } from "./types/accessibility";
import type { ScannerIntegration, ScanSnapshot } from "./types/scannerIntegration";

export const SCAN_CURRENT_PAGE_COMMAND = "opsAoda.scanCurrentPage";
export const SCAN_DEBOUNCE_MS = 400;

function isSupportedDocument(document: VSCode.TextDocument | undefined): document is VSCode.TextDocument {
  if (!document || document.isClosed) return false;
  return [".html", ".cshtml"].includes(extname(document.uri.path).toLowerCase());
}

/** An immutable copy for consumers, like scan snapshots. */
function frozenVerification(result: FindingVerification): FindingVerification {
  const range = <T extends object>(value: T) => Object.freeze({ ...value });
  return Object.freeze({
    ...result,
    ...(result.status === "resolved" ? { reviewFlags: Object.freeze([...result.reviewFlags]) } : {}),
    ...(result.status === "undecided" ? { notice: Object.freeze({ ...result.notice, range: range(result.notice.range) }) } : {}),
    ...(result.status === "remains" ? {
      issue: Object.freeze({ ...result.issue, range: range(result.issue.range), wcagCriteria: Object.freeze([...result.issue.wcagCriteria]) }),
    } : {}),
  }) as FindingVerification;
}

/** The VS Code API is passed in so the command can also run in plain Node tests. */
export function registerCurrentPageScanning(
  api: typeof VSCode,
  context: Pick<VSCode.ExtensionContext, "subscriptions">,
  workspaceResults?: ScanResults,
  templates?: AngularTemplateIndex,
  compiler?: AngularCompilerLoader,
): ScannerIntegration {
  const results = workspaceResults ?? createScanResults(api);
  if (!workspaceResults) context.subscriptions.push(results);
  const changes = new api.EventEmitter<ScanSnapshot | undefined>();
  let latestScan: ScanSnapshot | undefined;
  let pendingScan: ReturnType<typeof setTimeout> | undefined;
  let scheduledDocument: VSCode.TextDocument | undefined;
  let disposed = false;
  let scanningCurrentPage = false;
  /** Angular templates skipped because the compiler was still loading. */
  const awaitingCompiler = new Set<string>();

  function scanDocument(document: VSCode.TextDocument, notify: boolean, publishCurrent = true): ScanSnapshot {
    if (publishCurrent && !workspaceResults) results.clear();
    scanningCurrentPage = true;
    try {
      const template = templates?.classify(document.uri);
      const angularCompiler = compiler?.state();
      if (template?.kind === "angular" && angularCompiler?.status === "loading") awaitingCompiler.add(document.uri.toString());
      const outcome = scanAccessibilityOutcome(document.getText(), document.uri.toString(), { template, angularCompiler });
      if (outcome.status === "failed") throw new Error(outcome.reason);
      const issues = outcome.issues;
      const snapshot = results.set(document, outcome);
      if (publishCurrent) {
        latestScan = snapshot;
        changes.fire(snapshot);
      }
      if (notify) {
        const message = outcome.status === "skipped"
          ? `OPS AODA skipped this page. ${outcome.reason}`
          : outcome.status === "partial"
          ? `OPS AODA partial scan. ${issues.length} findings. ${outcome.reason}`
          : issues.length === 0
          ? "Analyzed with no confirmed findings from the implemented checks."
          : `OPS AODA found ${issues.length} accessibility ${issues.length === 1 ? "finding" : "findings"}. See Problems for details.`;
        void api.window.showInformationMessage(message);
      }
      return snapshot;
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unexpected scanner error.";
      results.remove(document.uri.toString());
      const snapshot = results.set(document, { status: "failed", issues: [], reason: detail });
      if (publishCurrent) {
        latestScan = snapshot;
        changes.fire(snapshot);
      }
      void api.window.showErrorMessage(`OPS AODA could not scan ${document.uri.toString()}: ${detail}`);
      return snapshot;
    } finally {
      scanningCurrentPage = false;
    }
  }

  function cancelPendingScan(): void {
    if (pendingScan !== undefined) clearTimeout(pendingScan);
    pendingScan = undefined;
    scheduledDocument = undefined;
  }

  function invalidateResults(): void {
    if (!workspaceResults) results.clear();
    const hadSnapshot = latestScan !== undefined;
    latestScan = undefined;
    if (hadSnapshot) changes.fire(undefined);
  }

  function scheduleScan(document: VSCode.TextDocument | undefined): void {
    cancelPendingScan();
    if (disposed || !isSupportedDocument(document)) return;
    scheduledDocument = document;
    pendingScan = setTimeout(() => {
      pendingScan = undefined;
      scheduledDocument = undefined;
      // A queued callback must still belong to the current, open editor buffer.
      if (disposed || document.isClosed || api.window.activeTextEditor?.document !== document) return;
      scanDocument(document, false);
    }, SCAN_DEBOUNCE_MS);
  }

  const command = api.commands.registerCommand(SCAN_CURRENT_PAGE_COMMAND, (): AccessibilityIssue[] => {
    cancelPendingScan();
    const document =
      api.window.activeTextEditor?.document ??
      api.window.visibleTextEditors.find((editor) => isSupportedDocument(editor.document))?.document;

    if (!document) {
      void api.window.showInformationMessage("Open an .html or .cshtml document to scan.");
      return [];
    }
    if (!isSupportedDocument(document)) {
      void api.window.showWarningMessage("Current-page scanning supports .html and .cshtml documents.");
      return [];
    }

    const { issues } = scanDocument(document, true);
    void api.commands.executeCommand(OPEN_AGENT_UI_COMMAND);
    return [...issues];
  });

  context.subscriptions.push(results.onDidChange((fileUri) => {
    if (scanningCurrentPage || !workspaceResults || (latestScan?.fileUri !== fileUri &&
      api.window.activeTextEditor?.document.uri.toString() !== fileUri)) return;
    const snapshot = results.getSnapshot(fileUri);
    if (snapshot === latestScan) return;
    latestScan = snapshot;
    changes.fire(snapshot);
  }));

  const edits = api.workspace.onDidChangeTextDocument((event) => {
    if (event.contentChanges.length === 0 || event.document !== api.window.activeTextEditor?.document ||
      !isSupportedDocument(event.document)) return;
    if (workspaceResults) results.remove(event.document.uri.toString());
    invalidateResults();
    scheduleScan(event.document);
  });
  const activeEditor = api.window.onDidChangeActiveTextEditor((editor) => {
    const document = editor?.document;
    // Selecting an issue in an already-scanned editor should retain its details.
    if (document && latestScan?.fileUri === document.uri.toString() &&
      latestScan.documentVersion === document.version) return;
    invalidateResults();
    scheduleScan(document);
  });
  const closedDocuments = api.workspace.onDidCloseTextDocument((document) => {
    if (scheduledDocument === document) cancelPendingScan();
    if (latestScan?.fileUri === document.uri.toString()) invalidateResults();
  });
  // A classification change makes earlier results stale. Rescan the active page
  // and drop other stored results; the index lookup itself never walks the workspace.
  function refreshStale(fileUris: Iterable<string>): void {
    const active = api.window.activeTextEditor?.document;
    for (const fileUri of fileUris) {
      if (active && isSupportedDocument(active) && active.uri.toString() === fileUri) {
        cancelPendingScan();
        scanDocument(active, false);
      } else if (workspaceResults) {
        results.remove(fileUri);
      }
    }
  }
  if (templates) context.subscriptions.push(templates.onDidChange(() => {
    if (!disposed) refreshStale(templates.takeReclassified());
  }));
  // Work queued for a deleted or renamed file must not publish results for its old URI.
  if (workspaceResults) context.subscriptions.push(workspaceResults.onDidRemoveFiles((removal) => {
    if (scheduledDocument && removal.covers(scheduledDocument.uri.toString())) cancelPendingScan();
    for (const fileUri of awaitingCompiler) {
      if (removal.covers(fileUri)) awaitingCompiler.delete(fileUri);
    }
    templates?.forget((fileUri) => removal.covers(fileUri));
  }));
  // Results recorded while the compiler was loading are stale once it settles.
  void compiler?.load().then(() => {
    if (disposed) return;
    const stale = [...awaitingCompiler];
    awaitingCompiler.clear();
    refreshStale(stale);
  });

  context.subscriptions.push(command, edits, activeEditor, closedDocuments, {
    dispose() {
      disposed = true;
      cancelPendingScan();
      latestScan = undefined;
      changes.dispose();
    },
  });
  scheduleScan(api.window.activeTextEditor?.document);
  return {
    onDidChangeScan: changes.event,
    getLatestScan: () => latestScan,
    getIssueContext: (issueId) => results.getIssueContext(issueId),
    refreshCurrentPage() {
      cancelPendingScan();
      const document = api.window.activeTextEditor?.document;
      if (disposed || !isSupportedDocument(document)) return undefined;
      return scanDocument(document, false);
    },
    refreshDocument(document) {
      if (disposed || !isSupportedDocument(document)) return undefined;
      if (scheduledDocument === document) cancelPendingScan();
      return scanDocument(document, false, api.window.activeTextEditor?.document === document);
    },
    verifyFinding(document, request) {
      // Read the version, then the text, with no asynchronous step in between, so both describe one buffer
      // state. A caller whose asynchronous work let the buffer change gets `stale` from the confirmed version.
      const documentVersion = document.version;
      if (disposed || document.isClosed) {
        return frozenVerification({ status: "unavailable", documentVersion, detail: "The document is closed, so the edit cannot be verified." });
      }
      if (!isSupportedDocument(document)) {
        return frozenVerification({ status: "unsupported", documentVersion, detail: "Finding verification is available for Angular component templates only." });
      }
      try {
        const source = document.getText();
        // The same routing and parser state as a scan of this buffer; nothing is published.
        const template = templates?.classify(document.uri);
        return frozenVerification(verifyAngularFinding(source, document.uri.toString(), documentVersion, request,
          { template, angularCompiler: compiler?.state() }));
      } catch (error) {
        return frozenVerification({ status: "unavailable", documentVersion,
          detail: `Verification failed: ${error instanceof Error ? error.message : "Unexpected verification error."}` });
      }
    },
  };
}
