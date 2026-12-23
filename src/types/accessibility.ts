import type { AngularCompilerState } from "../accessibility/angularCompiler";

/**
 * A location in source text.
 *
 * Lines and characters are zero-based. The start is inclusive and the end is
 * exclusive, matching VS Code's range convention without depending on its API.
 */
export interface SourceRange {
  readonly startLine: number;
  readonly startCharacter: number;
  readonly endLine: number;
  readonly endCharacter: number;
}

export type IssueSeverity = "error" | "warning" | "info";

/**
 * One accessibility problem found at a specific source location.
 *
 * This is a self-contained snapshot so UI and AI consumers do not need to
 * perform a rule lookup before presenting a finding.
 */
export interface AccessibilityIssue {
  /** Unique identifier for this occurrence, not for the underlying rule. */
  readonly id: string;
  readonly ruleId: string;
  readonly title: string;
  readonly message: string;
  /** Serialized document URI, such as a VS Code file URI. */
  readonly fileUri: string;
  readonly range: SourceRange;
  readonly category: string;
  readonly severity: IssueSeverity;
  /** WCAG success criterion identifiers, for example "1.1.1". */
  readonly wcagCriteria: readonly string[];
}

/** Reusable metadata for one deterministic accessibility rule. */
export interface AccessibilityRule {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly remediation: string;
  readonly category: string;
  readonly severity: IssueSeverity;
  readonly wcagCriteria: readonly string[];
}

/**
 * A proposed source change. Applying it is a separate, user-approved action.
 */
export interface ProposedFix {
  readonly issueId: string;
  readonly fileUri: string;
  readonly range: SourceRange;
  readonly originalText: string;
  readonly replacementText: string;
  /** Document version used to reject a fix if the file has since changed. */
  readonly documentVersion: number;
  readonly explanation: string;
}

export interface CoverageNotice {
  readonly message: string;
  readonly range: SourceRange;
}

/** Result of attempting the implemented static checks on one file. */
export type ScanOutcome =
  | { readonly status: "analyzed"; readonly issues: readonly AccessibilityIssue[] }
  | { readonly status: "partial"; readonly issues: readonly AccessibilityIssue[]; readonly reason: string; readonly notices: readonly CoverageNotice[] }
  | { readonly status: "skipped" | "failed"; readonly issues: readonly []; readonly reason: string };

/**
 * How the extension routed a document before scanning. Classification uses
 * workspace evidence only; the scanner never infers it from markup syntax.
 */
export type TemplateClassification =
  | { readonly kind: "html" }
  | {
    readonly kind: "angular";
    /** templateUrl reference (strongest evidence) or *.component.html in an Angular project. */
    readonly evidence: "templateUrl" | "convention";
    /** Path of the referencing .ts file or the angular.json that supplied the evidence. */
    readonly source: string;
  }
  /** Evidence is not yet available or could not be gathered, so routing is undecided. */
  | { readonly kind: "unclassified"; readonly reason: string };

export interface ScanOptions {
  readonly template?: TemplateClassification;
  /** Required to parse Angular templates. When absent, Angular templates are skipped. */
  readonly angularCompiler?: AngularCompilerState;
}

/**
 * What a fix verification needs: the finding as reported, the edit exactly as
 * applied, and the version at which the applied edit was confirmed. Matches
 * `IssueContext` and `ProposedFix`, so the fix workflow can pass them unchanged.
 */
export interface FindingVerificationRequest {
  readonly finding: {
    readonly issue: AccessibilityIssue;
    /** The source text the finding's range covered when it was reported. */
    readonly originalText: string;
    /** The document version the finding was reported for. */
    readonly documentVersion: number;
  };
  /** The applied edit. Its range and `originalText` refer to the version the edit was made against. */
  readonly edit: Pick<ProposedFix, "issueId" | "fileUri" | "range" | "originalText" | "replacementText" | "documentVersion">;
  /** The document version at which the buffer was confirmed to contain the edit. */
  readonly confirmedVersion: number;
}

/** Something a developer should review even though the check passes. */
export type FindingReviewFlag =
  /** The image now has an empty (or possibly empty) `alt`: the check treats it as decorative, which it cannot confirm. */
  | "decorative-image";

/**
 * Whether an applied edit fixed one finding. Only `resolved` means the rule
 * evaluated the edited element and the finding's condition no longer holds;
 * every other status is not a verified fix.
 */
export type FindingVerification = { readonly documentVersion: number; readonly detail: string } & (
  /**
   * The rule applies to the edited element, the element is not definitely excluded, no conservative shortcut
   * definitely applies, and the violation is decided false for every runtime value the check considers.
   */
  | { readonly status: "resolved"; readonly reviewFlags: readonly FindingReviewFlag[] }
  /** The rule still reports this element; `issue` is the current finding. */
  | { readonly status: "remains"; readonly issue: AccessibilityIssue }
  /** The rule's verdict, or another element's runtime value that may change it (a dynamic id, a stylesheet), is undecided. */
  | { readonly status: "undecided"; readonly notice: CoverageNotice }
  /** The edited element is outside the rule: it no longer applies, is excluded, or a conservative shortcut applies. */
  | { readonly status: "out-of-scope"; readonly scope: "not-applicable" | "excluded" | "conservative" }
  /**
   * `ambiguous`: the edit does not correspond to one element. `not-found`: the element was removed.
   * `stale`: the document changed after the edit was confirmed. `mismatch`: the finding, the edit and the
   * source do not agree. `unavailable`: the edited template cannot be analyzed. `unsupported`: not an
   * Angular template (HTML and Razor verification is unchanged).
   */
  | { readonly status: "ambiguous" | "not-found" | "stale" | "mismatch" | "unavailable" | "unsupported" }
);
