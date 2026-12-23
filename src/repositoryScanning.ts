import type * as VSCode from "vscode";
import { scanAccessibilityOutcome } from "./accessibility/scanner";
import type { AngularTemplateIndex } from "./angularTemplates";
import type { AngularCompilerLoader } from "./accessibility/angularCompiler";
import type { ScanOutcome } from "./types/accessibility";
import type { ScanSnapshot } from "./types/scannerIntegration";
import type { ScanResults } from "./scanResults";

export interface RepositoryScanResult {
  readonly outcomes: readonly (ScanOutcome & { readonly fileUri: string })[];
  readonly snapshots: readonly ScanSnapshot[];
  readonly failures: readonly { readonly fileUri: string; readonly message: string }[];
}

/** Open documents without showing editors; an already-open document includes unsaved edits. */
export async function scanRepositoryFiles(
  api: typeof VSCode,
  files: readonly VSCode.Uri[],
  results?: ScanResults,
  templates?: AngularTemplateIndex,
  compiler?: AngularCompilerLoader,
  /** Removals recorded since discovery; by default, since this call. */
  removals?: { has(fileUri: string): boolean },
): Promise<RepositoryScanResult> {
  const snapshots: ScanSnapshot[] = [];
  const failures: { fileUri: string; message: string }[] = [];
  const outcomes: (ScanOutcome & { fileUri: string })[] = [];
  const ownRemovals = removals ? undefined : results?.trackRemovals();
  const removed = removals ?? ownRemovals;
  try {
    for (const uri of files) {
      // An open editor can still hold a deleted file's buffer, so opening it would succeed.
      if (removed?.has(uri.toString())) {
        outcomes.push({ fileUri: uri.toString(), status: "skipped", issues: [], reason: "Deleted or renamed during the repository scan." });
        continue;
      }
      const token = results?.begin(uri.toString());
      let document: VSCode.TextDocument | undefined;
      try {
        document = await api.workspace.openTextDocument(uri);
        // A source change, newer scan, deletion or rename drops the token while the open is pending.
        if (results && !results.isCurrent(uri.toString(), token!)) {
          outcomes.push({ fileUri: uri.toString(), status: "skipped", issues: [], reason: "Superseded by a newer scan or source change." });
          continue;
        }
        const version = document.version;
        const outcome = scanAccessibilityOutcome(document.getText(), document.uri.toString(),
          { template: templates?.classify(document.uri), angularCompiler: compiler?.state() });
        if (document.isClosed || document.version !== version) {
          outcomes.push({ fileUri: uri.toString(), status: "skipped", issues: [], reason: "Document changed or closed during analysis." });
          continue;
        }
        if (outcome.status === "failed") throw new Error(outcome.reason);
        snapshots.push(results ? results.set(document, outcome) : {
          fileUri: document.uri.toString(),
          documentVersion: document.version,
          ...outcome,
        });
        outcomes.push({ ...outcome, fileUri: uri.toString() });
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Unexpected file scan error.";
        if (results && results.isCurrent(uri.toString(), token!)) {
          if (document) results.set(document, { status: "failed", issues: [], reason });
          else results.remove(uri.toString());
        }
        outcomes.push({ fileUri: uri.toString(), status: "failed", issues: [], reason });
        failures.push({
          fileUri: uri.toString(),
          message: error instanceof Error ? error.message : "Unexpected file scan error.",
        });
      }
    }
  } finally {
    ownRemovals?.dispose();
  }
  return { snapshots, failures, outcomes };
}

export async function discoverSupportedFiles(
  api: typeof VSCode,
): Promise<VSCode.Uri[]> {
  return api.workspace.findFiles(
    "**/*.{[hH][tT][mM][lL],[cC][sS][hH][tT][mM][lL]}",
    "**/{node_modules,bin,obj,dist,.git,.vs}/**",
  );
}

export const SCAN_REPOSITORY_COMMAND = "opsAoda.scanRepository";

export function registerRepositoryScanning(
  api: typeof VSCode,
  context: Pick<VSCode.ExtensionContext, "subscriptions">,
  results?: ScanResults,
  templates?: AngularTemplateIndex,
  compiler?: AngularCompilerLoader,
): void {
  let running = false;
  let previousFiles = new Set<string>();
  
  const command = api.commands.registerCommand(
    SCAN_REPOSITORY_COMMAND,
    async (): Promise<RepositoryScanResult | undefined> => {
      if (running) {
        void api.window.showInformationMessage("A repository scan is already running.");
        return undefined;
      }
      const folders = api.workspace.workspaceFolders;
      if (!folders || folders.length === 0) {
        void api.window.showInformationMessage(
          "Open a workspace folder to discover supported files.",
        );
        return undefined;
      }

      running = true;
      // Started before discovery, so a file deleted or renamed after it is found is not reopened.
      const removals = results?.trackRemovals();
      try {
        // Classification must be complete so Angular templates are not scanned as HTML,
        // and the compiler load must settle so templates are not skipped as still loading.
        if (templates) await templates.ready();
        if (compiler) await compiler.load();
        const files = await discoverSupportedFiles(api);
        const currentFiles = new Set(files.map((uri) => uri.toString()));
        for (const fileUri of previousFiles) {
          if (!currentFiles.has(fileUri)) results?.remove(fileUri);
        }
        previousFiles = currentFiles;
        const result = await scanRepositoryFiles(api, files, results, templates, compiler, removals);
        const analyzed = result.outcomes.filter((entry) => entry.status === "analyzed").length;
        const partial = result.outcomes.filter((entry): entry is Extract<typeof entry, { status: "partial" }> => entry.status === "partial");
        const skipped = result.outcomes.filter((entry) => entry.status === "skipped").length;
        const findings = result.snapshots.reduce((total, snapshot) => total + snapshot.issues.length, 0);
        void api.window.showInformationMessage(
          `OPS AODA: ${files.length} files discovered, ${result.snapshots.length} processed, ` +
          `${findings} confirmed findings, ${result.failures.length} failed. ` +
          `Files attempted ${result.outcomes.length}, analyzed ${analyzed}, skipped ${skipped}, partial ${partial.length}. ` +
          (partial.length || skipped || result.failures.length ? "Coverage is incomplete. " : "") +
          "Results cover the implemented static checks. See Problems for findings.",
        );
        // Partially analyzed files were processed: their findings are reported and some checks were not decided.
        if (partial.length > 0) {
          void api.window.showInformationMessage(
            "OPS AODA partially analyzed (findings are reported; some checks were not decided):\n" +
            partial.map((entry) => `${entry.fileUri}: ${entry.reason}`).join("\n"),
          );
        }
        const unprocessed = result.outcomes.filter((entry): entry is Extract<typeof entry, { status: "skipped" | "failed" }> =>
          entry.status === "skipped" || entry.status === "failed");
        if (unprocessed.length > 0) {
          void api.window.showWarningMessage(
            "OPS AODA could not process:\n" + unprocessed.map((entry) =>
              `${entry.fileUri}: ${entry.reason}`).join("\n"),
          );
        }
        return result;
      } catch (error) {
        const detail = error instanceof Error
          ? error.message
          : "Unexpected file discovery error.";
        void api.window.showErrorMessage(
          `OPS AODA could not scan workspace files: ${detail}`,
        );
        return undefined;
      } finally {
        removals?.dispose();
        running = false;
      }
    },
  );

  context.subscriptions.push(command);
}

