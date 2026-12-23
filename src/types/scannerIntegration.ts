import type { Event, TextDocument } from "vscode";
import type {
  AccessibilityIssue, AccessibilityRule, FindingVerification, FindingVerificationRequest, ScanOutcome,
} from "./accessibility";

/** The latest scan, tied to the editor buffer version it analyzed. */
export type ScanSnapshot = ScanOutcome & {
  readonly fileUri: string;
  readonly documentVersion: number;
}

/** Source and metadata that presentation or proposed-fix consumers can read. */
export interface IssueContext {
  readonly issue: AccessibilityIssue;
  readonly rule: AccessibilityRule;
  readonly originalText: string;
  readonly documentVersion: number;
}

/** Returned from extension activation for use by other extension components. */
export interface ScannerIntegration {
  readonly onDidChangeScan: Event<ScanSnapshot | undefined>;
  getLatestScan(): ScanSnapshot | undefined;
  getIssueContext(issueId: string): IssueContext | undefined;
  /** Immediately refresh the active supported page, for example after an approved edit. */
  refreshCurrentPage(): ScanSnapshot | undefined;
  /** Rescan this buffer, preserving another active page and its pending scan. */
  refreshDocument(document: TextDocument): ScanSnapshot | undefined;
  /**
   * Whether an applied edit fixed one finding, judged from this buffer's current text and version with the
   * same template classification and parser state that scanning uses. `request.finding` can be the finding's
   * `IssueContext`, `request.edit` the applied `ProposedFix`, and `request.confirmedVersion` the version at
   * which the edit was confirmed in the buffer. A buffer that has changed since then is `stale`.
   *
   * Read-only: it publishes no snapshot, diagnostic or scan event and leaves pending scans alone. Only
   * `resolved` is a verified fix. Angular templates only: other documents are `unsupported`, so callers
   * keep their existing verification for HTML and Razor.
   */
  verifyFinding(document: TextDocument, request: FindingVerificationRequest): FindingVerification;
}
