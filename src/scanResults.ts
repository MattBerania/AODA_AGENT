import type * as VSCode from "vscode";
import { getRule } from "./accessibility/rules";
import type { AccessibilityIssue, IssueSeverity, ScanOutcome } from "./types/accessibility";
import type { IssueContext, ScanSnapshot } from "./types/scannerIntegration";

/** A file or folder reported by a delete or rename. */
export type FileLocation = Pick<VSCode.Uri, "scheme" | "authority" | "path">;

/** Files and folders that were deleted or renamed away; a folder covers every file beneath it. */
export interface FileRemoval {
  readonly locations: readonly FileLocation[];
  covers(fileUri: string): boolean;
}

/**
 * Whether paths of a URI scheme compare case-insensitively. `file` URIs follow
 * VS Code's local disk provider, which is case-sensitive only on Linux. The
 * extension API does not expose other providers' case sensitivity (remote or
 * virtual file systems may follow either rule), so their paths compare exactly.
 */
export function ignoresPathCase(scheme: string, platform: NodeJS.Platform = process.platform): boolean {
  return scheme === "file" && platform !== "linux";
}

/**
 * Whether `uri` is `location` or lies beneath it. Scheme and authority must
 * match exactly; a folder covers its descendants but not a folder that only
 * shares its name prefix.
 */
export function isSameOrWithin(uri: FileLocation, location: FileLocation, platform: NodeJS.Platform = process.platform): boolean {
  if (uri.scheme !== location.scheme || uri.authority !== location.authority) return false;
  const fold = (path: string) => ignoresPathCase(uri.scheme, platform) ? path.toLowerCase() : path;
  const path = fold(uri.path);
  const root = fold(location.path).replace(/\/$/, "");
  return path === root || path.startsWith(root + "/");
}

/** One entry per URI, shared by current-page and repository scanning. */
export function createScanResults(api: typeof VSCode, platform: NodeJS.Platform = process.platform) {
  const diagnostics = api.languages.createDiagnosticCollection("ops-aoda");
  const snapshots = new Map<string, ScanSnapshot>();
  const contexts = new Map<string, IssueContext>();
  let disposed = false;
  const changes = new api.EventEmitter<string>();
  const removals = new api.EventEmitter<FileRemoval>();
  const attempts = new Map<string, symbol>();
  function begin(fileUri: string): symbol {
    const token = Symbol(fileUri);
    attempts.set(fileUri, token);
    return token;
  }
  const severities: Record<IssueSeverity, VSCode.DiagnosticSeverity> = {
    error: api.DiagnosticSeverity.Error,
    warning: api.DiagnosticSeverity.Warning,
    info: api.DiagnosticSeverity.Information,
  };

  function remove(fileUri: string, notify = true): void {
    if (disposed) return;
    attempts.delete(fileUri);
    for (const issue of snapshots.get(fileUri)?.issues ?? []) contexts.delete(issue.id);
    snapshots.delete(fileUri);
    diagnostics.delete(api.Uri.parse(fileUri));
    if (notify) changes.fire(fileUri);
  }

  const trackedFiles = () => [...new Set([...attempts.keys(), ...snapshots.keys()])];

  /**
   * Remove results for deleted or renamed files. `remove()` also drops in-flight
   * attempt tokens, so a pending repository open cannot publish them. With
   * `announce`, listeners can cancel work for these locations that has not started.
   */
  function removeFiles(locations: readonly FileLocation[], announce = true): void {
    if (disposed || locations.length === 0) return;
    const removal: FileRemoval = {
      locations,
      covers: (fileUri) => {
        const uri = api.Uri.parse(fileUri);
        return locations.some((location) => isSameOrWithin(uri, location, platform));
      },
    };
    for (const fileUri of trackedFiles()) {
      if (removal.covers(fileUri)) remove(fileUri);
    }
    if (announce) removals.fire(removal);
  }

  return {
    begin,
    isCurrent: (fileUri: string, token: symbol) => !disposed && attempts.get(fileUri) === token,
    onDidChange: changes.event,
    set(document: VSCode.TextDocument, input: readonly AccessibilityIssue[] | ScanOutcome): ScanSnapshot {
      const outcome: ScanOutcome = Array.isArray(input) ? { status: "analyzed", issues: input } : input as ScanOutcome;
      const issues = outcome.issues;
      if (disposed) throw new Error("Scan results have been disposed.");
      const snapshot = Object.freeze({
        ...outcome,
        ...(outcome.status === "partial" ? { notices: Object.freeze(outcome.notices.map(notice =>
          Object.freeze({ ...notice, range: Object.freeze({ ...notice.range }) }))) } : {}),
        fileUri: document.uri.toString(),
        documentVersion: document.version,
        issues: Object.freeze(issues.map((issue) => Object.freeze({
          ...issue,
          range: Object.freeze({ ...issue.range }),
          wcagCriteria: Object.freeze([...issue.wcagCriteria]),
        }))),
      }) as ScanSnapshot;
      // Prepare everything before replacing the previous entry.
      const nextContexts: IssueContext[] = [];
      const entries = snapshot.issues.map((issue) => {
        if (issue.fileUri !== snapshot.fileUri) {
          throw new Error("Finding URI does not match the scanned document.");
        }
        const range = new api.Range(issue.range.startLine, issue.range.startCharacter,
          issue.range.endLine, issue.range.endCharacter);
        const diagnostic = new api.Diagnostic(range, issue.message, severities[issue.severity]);
        diagnostic.source = "OPS AODA";
        diagnostic.code = issue.ruleId;
        const rule = getRule(issue.ruleId);
        if (!rule) throw new Error(`Missing ${issue.ruleId} rule metadata`);
        nextContexts.push(Object.freeze({
          issue,
          rule: Object.freeze({ ...rule, wcagCriteria: Object.freeze([...rule.wcagCriteria]) }),
          originalText: document.getText(range),
          documentVersion: snapshot.documentVersion,
        }));
        return diagnostic;
      });
      remove(snapshot.fileUri, false);
      diagnostics.set(document.uri, entries);
      snapshots.set(snapshot.fileUri, snapshot);
      for (const details of nextContexts) contexts.set(details.issue.id, details);
      changes.fire(snapshot.fileUri);
      return snapshot;
    },
    remove,
    removeFiles,
    onDidRemoveFiles: removals.event,
    /** Record removals from now until disposed, so later work can skip files deleted or renamed meanwhile. */
    trackRemovals() {
      const seen: FileRemoval[] = [];
      const subscription = removals.event((removal) => seen.push(removal));
      return {
        has: (fileUri: string) => seen.some((removal) => removal.covers(fileUri)),
        dispose: () => subscription.dispose(),
      };
    },
    clear() {
      const files = [...snapshots.keys()];
      attempts.clear();
      diagnostics.clear();
      snapshots.clear();
      contexts.clear();
      for (const fileUri of files) changes.fire(fileUri);
    },
    getSnapshot: (fileUri: string) => snapshots.get(fileUri),
    getSnapshots: (): readonly ScanSnapshot[] => [...snapshots.values()],
    getTrackedFiles: trackedFiles,
    getIssueContext: (issueId: string) => contexts.get(issueId),
    dispose() {
      disposed = true; attempts.clear(); changes.dispose(); removals.dispose(); diagnostics.dispose(); snapshots.clear(); contexts.clear();
    },
  };
}

export type ScanResults = ReturnType<typeof createScanResults>;

/** Own workspace-wide lifetime and invalidate findings when source changes. */
export function registerWorkspaceScanResults(
  api: typeof VSCode,
  context: Pick<VSCode.ExtensionContext, "subscriptions">,
  /** The extension host's platform; tests pass one to exercise both path-case rules. */
  platform: NodeJS.Platform = process.platform,
): ScanResults {
  const results = createScanResults(api, platform);
  // Deletions outside VS Code (git, terminals, other tools) arrive only through a watcher.
  // A deleted folder is reported once, not per file, so the pattern cannot filter by extension.
  const deletions = api.workspace.createFileSystemWatcher("**/*", true, true, false);
  context.subscriptions.push(results, deletions, api.workspace.onDidChangeTextDocument((event) => {
    if (event.contentChanges.length > 0) results.remove(event.document.uri.toString());
  }), api.workspace.onDidDeleteFiles((event) => results.removeFiles(event.files)),
  deletions.onDidDelete((uri) => results.removeFiles([uri])),
  api.workspace.onDidRenameFiles((event) => {
    results.removeFiles(event.files.map(({ oldUri }) => oldUri));
    // A rename can replace an existing target, whose results describe its old content. Not announced,
    // so a scan already scheduled for the renamed document still runs.
    results.removeFiles(event.files.map(({ newUri }) => newUri), false);
  }));
  return results;
}
