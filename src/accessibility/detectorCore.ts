import type { AccessibilityIssue, SourceRange } from "../types/accessibility";
import { getRule } from "./rules";

/**
 * Route-independent detector pieces shared by the HTML/Razor scanner and the
 * Angular detectors, so both routes produce identical findings for the same
 * decision.
 */

/** A parse5-style location: offsets are zero-based; lines and columns are one-based. */
export interface MarkupLocation {
  readonly startOffset: number;
  readonly endOffset: number;
  readonly startLine: number;
  readonly startCol: number;
  readonly endLine: number;
  readonly endCol: number;
}

/** Convert a parse5-style location to the zero-based, end-exclusive editor range. */
export function toSourceRange(location: MarkupLocation): SourceRange {
  return {
    startLine: location.startLine - 1,
    startCharacter: location.startCol - 1,
    endLine: location.endLine - 1,
    endCharacter: location.endCol - 1,
  };
}

/** Builds findings with stable occurrence IDs, ignoring repeated reports of the same occurrence. */
export function createIssueCollector(fileUri: string) {
  const issues: AccessibilityIssue[] = [];
  const seen = new Set<string>();
  return {
    add(ruleId: string, location: MarkupLocation, message: string): void {
      const rule = getRule(ruleId);
      if (!rule) throw new Error(`Missing ${ruleId} rule metadata`);
      const id = JSON.stringify([fileUri, rule.id, location.startOffset, location.endOffset]);
      if (seen.has(id)) return;
      seen.add(id);
      issues.push({
        id,
        ruleId: rule.id,
        title: rule.title,
        message: message + rule.remediation,
        fileUri,
        range: toSourceRange(location),
        category: rule.category,
        severity: rule.severity,
        wcagCriteria: rule.wcagCriteria,
      });
    },
    /** Findings in source order. */
    sorted(): AccessibilityIssue[] {
      return issues.sort((a, b) => a.range.startLine - b.range.startLine || a.range.startCharacter - b.range.startCharacter);
    },
  };
}

/**
 * A three-valued (Kleene) verdict. `"unknown"` means static analysis cannot
 * decide; it is never reported as a finding or as compliance. With only
 * booleans as input, the operators below return ordinary booleans.
 */
export type Tri = boolean | "unknown";

export function not(value: boolean): boolean;
export function not(value: Tri): Tri;
export function not(value: Tri): Tri {
  return value === "unknown" ? value : !value;
}

/** False if any value is false; otherwise unknown if any value is unknown. */
export function and(...values: boolean[]): boolean;
export function and(...values: Tri[]): Tri;
export function and(...values: Tri[]): Tri {
  if (values.includes(false)) return false;
  return values.includes("unknown") ? "unknown" : true;
}

/** True if any value is true; otherwise unknown if any value is unknown. */
export function or(...values: boolean[]): boolean;
export function or(...values: Tri[]): Tri;
export function or(...values: Tri[]): Tri {
  if (values.includes(true)) return true;
  return values.includes("unknown") ? "unknown" : false;
}

/** Attributes that can supply an accessible name when they have a non-blank value. */
export const NAMING_ATTRIBUTES: readonly string[] = ["aria-label", "aria-labelledby", "title"];

export const IMAGE_TEXT_ALTERNATIVE_MESSAGE = "Image has no recognized text alternative. ";

/**
 * image-text-alternative: an included image is reported when it has no `alt`
 * attribute (any value, including empty) and no non-blank naming attribute.
 * Exclusion is applied by each route before this check.
 */
export function imageLacksTextAlternative(altPresent: boolean, named: boolean): boolean;
export function imageLacksTextAlternative(altPresent: Tri, named: Tri): Tri;
export function imageLacksTextAlternative(altPresent: Tri, named: Tri): Tri {
  return and(not(altPresent), not(named));
}

export const IFRAME_NAME_MESSAGE = "Iframe has no recognized accessible name. ";

/** iframe-name: no non-blank naming attribute, and no `role` attribute of any value (a role changes the naming rules). */
export function iframeLacksName(named: boolean, hasRole: boolean): boolean;
export function iframeLacksName(named: Tri, hasRole: Tri): Tri;
export function iframeLacksName(named: Tri, hasRole: Tri): Tri {
  return and(not(named), not(hasRole));
}

/** tabindex-positive: a non-negative integer greater than zero, after trimming. */
export function isPositiveTabIndex(value: string): boolean {
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) && Number(trimmed) > 0;
}

export const positiveTabIndexMessage = (value: string) => `Element uses positive tabindex="${value.trim()}". `;

export const ARIA_HIDDEN_FOCUSABLE_MESSAGE = 'Focusable element has aria-hidden="true". ';

export const isAriaHiddenTrue = (value: string) => value.trim().toLowerCase() === "true";

/** A tabindex value as an integer, or undefined when it is not an integer (native focusability then applies). */
export function parseTabIndex(value: string | undefined): number | undefined {
  const trimmed = value?.trim();
  return trimmed !== undefined && /^-?\d+$/.test(trimmed) ? Number(trimmed) : undefined;
}

/**
 * Native focusability used by aria-hidden-focusable. `disabled` applies to any
 * element; `inputHidden` is read for inputs and `hasHref` for anchors only.
 */
export function isNativelyFocusable(tagName: string, disabled: boolean, inputHidden: boolean, hasHref: boolean): boolean;
export function isNativelyFocusable(tagName: string, disabled: Tri, inputHidden: Tri, hasHref: Tri): Tri;
export function isNativelyFocusable(tagName: string, disabled: Tri, inputHidden: Tri, hasHref: Tri): Tri {
  const byTag: Tri = ["button", "select", "textarea", "iframe"].includes(tagName) ? true
    : tagName === "input" ? not(inputHidden)
    : tagName === "a" ? hasHref
    : false;
  return and(not(disabled), byTag);
}

/** A valid integer tabindex decides focusability; otherwise native focusability applies. */
export function isFocusable(tabIndex: number | undefined, native: boolean): boolean;
export function isFocusable(tabIndex: number | undefined, native: Tri): Tri;
export function isFocusable(tabIndex: number | undefined, native: Tri): Tri {
  return tabIndex !== undefined ? tabIndex >= 0 : native;
}

export const clickableMessage = (tagName: string) => `Clickable <${tagName}> is missing keyboard support (tabindex/role). `;/** clickable-non-interactive: a clickable div/span without both a tabindex attribute and a non-blank role. */
export function clickableLacksKeyboardSupport(hasTabIndex: boolean, hasRole: boolean): boolean;
export function clickableLacksKeyboardSupport(hasTabIndex: Tri, hasRole: Tri): Tri;
export function clickableLacksKeyboardSupport(hasTabIndex: Tri, hasRole: Tri): Tri {
  return or(not(hasTabIndex), not(hasRole));
}

export const BUTTON_NAME_MESSAGE = "Button has no recognized accessible name. ";
export const LINK_NAME_MESSAGE = "Link has no recognized accessible name. ";
export const emptyHeadingMessage = (tagName: string) => `Heading <${tagName}> has no discernible text. `;

/** Name-from-content traversal: these subtrees never supply text. */
export const NON_CONTENT_TAGS: readonly string[] = ["script", "style", "template"];
/** Embedded content whose contribution to a name is not analyzed; treated as a possible name. */
export const EMBEDDED_CONTENT_TAGS: readonly string[] = ["input", "select", "textarea", "object", "iframe", "canvas", "audio", "video"];

/**
 * A descendant image's contribution to a name from content: a missing `alt`
 * may fall back to a file name (the image rule reports it), so it counts as a
 * possible name; an empty `alt` contributes nothing.
 */
export function imageMayNameContent(altPresent: boolean, altNonBlank: boolean): boolean;
export function imageMayNameContent(altPresent: Tri, altNonBlank: Tri): Tri;
export function imageMayNameContent(altPresent: Tri, altNonBlank: Tri): Tri {
  return or(not(altPresent), altNonBlank);
}
export const FORM_CONTROL_NAME_MESSAGE = "Form control has no recognized label or naming attribute. ";

/** Input types checked by form-control-name. Button-like inputs have different naming rules. */
export const SUPPORTED_INPUT_TYPES: readonly string[] = ["", "text", "password", "email", "search", "tel", "url", "number",
  "checkbox", "radio", "file", "range", "color", "date", "datetime-local", "month", "time", "week"];

/** form-control-name applies to select, textarea and supported inputs. A missing input type is "text"; the value is lowercased, not trimmed. */
export function isSupportedFormControl(tagName: string, type: string | undefined): boolean {
  if (tagName === "select" || tagName === "textarea") return true;
  return tagName === "input" && SUPPORTED_INPUT_TYPES.includes(type?.toLowerCase() ?? "text");
}
export const TABLE_HEADERS_MESSAGE = "Data table has no <th> header cells. ";
export const MEDIA_CAPTIONS_MESSAGE = 'Video element has no <track kind="captions"> element. ';

/** A track `kind` value that marks captions, after trimming and lowercasing. */
export const isCaptionsKind = (value: string) => value.trim().toLowerCase() === "captions";

/** table-headers: a table with data cells and no header cells. */
export function tableLacksHeaders(hasData: boolean, hasHeader: boolean): boolean;
export function tableLacksHeaders(hasData: Tri, hasHeader: Tri): Tri;
export function tableLacksHeaders(hasData: Tri, hasHeader: Tri): Tri {
  return and(hasData, not(hasHeader));
}
export const duplicateIdMessage = (id: string) => `Duplicate id="${id}" found in document. `;
export const headingOrderMessage = (previous: number, level: number) => `Heading level skipped from <h${previous}> to <h${level}>. `;

/** heading-order: a heading more than one level deeper than the heading before it. */
export const headingSkips = (previous: number, level: number) => level > previous + 1;

/** inline-text-contrast: a `rel` that loads a stylesheet, which may restyle the checked paragraphs. */
export const relLoadsStylesheet = (value: string) => value.toLowerCase().split(/[\t\r\n\f ]+/).includes("stylesheet");
/** inline-text-contrast reports declared pairs below the large-text minimum, so text size and weight cannot make them pass. */
export const contrastTooLow = (ratio: number) => ratio < 3;
export function inlineContrastMessage(foreground: string, background: string, ratio: number): string {
  const rounded = ratio.toFixed(2);
  // A ratio just below 3 would round to "3.00"; show it unrounded so it does not look like a pass.
  const shown = rounded === "3.00" ? String(ratio) : rounded;
  return `Declared foreground ${foreground} on background ${background} measures ${shown}:1. `;
}