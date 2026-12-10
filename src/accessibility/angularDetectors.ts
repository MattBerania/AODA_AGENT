import type { DefaultTreeAdapterMap } from "parse5";
import type { AccessibilityIssue, CoverageNotice } from "../types/accessibility";
import type { AngularElementInfo, AngularTemplate, OffsetSpan } from "./angular";
import {
  resolveAngularAttribute, resolveAngularExclusion, resolveAngularPresence, type UnresolvedReason,
} from "./angularValues";
import {
  and, createIssueCollector, IMAGE_TEXT_ALTERNATIVE_MESSAGE, imageLacksTextAlternative, NAMING_ATTRIBUTES, not, or,
  toSourceRange, type Tri,
} from "./detectorCore";
import { getRule } from "./rules";

type Element = DefaultTreeAdapterMap["element"];

const HTML = "http://www.w3.org/1999/xhtml";

/** Rules adapted for Angular templates so far. Phase 4 adds the others incrementally. */
export const ANGULAR_RULE_IDS: readonly string[] = ["image-text-alternative"];

/** One source whose runtime value kept a verdict from being decided. */
export interface DecisionCause {
  /** The element carrying the source: the checked element or one of its rendered ancestors. */
  readonly element: Element;
  readonly attribute: string;
  readonly reason: UnresolvedReason;
  readonly span: OffsetSpan;
}

/**
 * A rule verdict that is not `false`. `true` becomes a finding; `unknown`
 * becomes a coverage notice. Kept separate from the notice text so later
 * phases can present undecided checks without changing `ScanOutcome`.
 */
export interface AngularDecision {
  readonly ruleId: string;
  readonly element: Element;
  readonly verdict: true | "unknown";
  readonly causes: readonly DecisionCause[];
}

/** A three-valued fact and, when it is unknown, the sources that make it so. */
interface Fact {
  readonly value: Tri;
  readonly causes: readonly DecisionCause[];
}

const fact = (value: Tri, causes: readonly DecisionCause[] = []): Fact =>
  ({ value, causes: value === "unknown" ? causes : [] });

/**
 * Combine facts with a Kleene operator. When the result is unknown, every
 * unknown input could still change it, so all of their causes are kept; a
 * decided result drops them, so an unresolved value never outlives a decision.
 */
const combine = (operator: (...values: Tri[]) => Tri, facts: readonly Fact[]): Fact =>
  fact(operator(...facts.map(({ value }) => value)), facts.flatMap(({ causes }) => causes));
const negate = ({ value, causes }: Fact): Fact => fact(not(value), causes);

/** Finding messages shared with the HTML route. */
const MESSAGES: Readonly<Record<string, string>> = {
  "image-text-alternative": IMAGE_TEXT_ALTERNATIVE_MESSAGE,
};

function presence(element: Element, info: AngularElementInfo, name: string): Fact {
  const result = resolveAngularPresence(element, info, name);
  if (result.state !== "unknown") return fact(result.state === "present");
  return fact("unknown", result.spans.map((span) => ({ element, attribute: name, reason: result.reason, span })));
}

function nonBlank(element: Element, info: AngularElementInfo, name: string): Fact {
  const result = resolveAngularAttribute(element, info, name);
  if (result.state === "missing") return fact(false);
  if (result.state === "known") return fact(result.value.trim() !== "");
  return fact("unknown", result.spans.map((span) => ({ element, attribute: name, reason: result.reason, span })));
}

/** True when `hidden`, `aria-hidden="true"` (element or ancestor) or, optionally, a presentation role removes the element. */
function excluded(element: Element, template: AngularTemplate, includePresentationRole: boolean): Fact {
  const result = resolveAngularExclusion(element, template.elementInfo, includePresentationRole);
  if (result.state !== "unresolved") return fact(result.state === "excluded");
  return fact("unknown", result.causes.flatMap(({ element: owner, attribute, resolution }) =>
    resolution.spans.map((span) => ({ element: owner, attribute, reason: resolution.reason, span }))));
}

function info(element: Element, template: AngularTemplate): AngularElementInfo {
  const result = template.elementInfo.get(element);
  if (!result) throw new Error(`Missing Angular metadata for <${element.tagName}>.`);
  return result;
}

/**
 * image-text-alternative, sharing the HTML route's verdict. Exclusion policy:
 * `hidden` and `aria-hidden="true"` on the image or an ancestor, and a
 * none/presentation role on the image, exclude it (the same as HTML).
 */
function imageVerdict(image: Element, template: AngularTemplate): Fact {
  const details = info(image, template);
  const alt = presence(image, details, "alt");
  const named = combine(or, NAMING_ATTRIBUTES.map((name) => nonBlank(image, details, name)));
  const lacks = fact(imageLacksTextAlternative(alt.value, named.value), [...alt.causes, ...named.causes]);
  return combine(and, [negate(excluded(image, template, true)), lacks]);
}

/**
 * Evaluate the adapted rules on every rendered element. Element-local rules
 * apply regardless of control flow: each source element is checked once,
 * whether it sits in a branch, a loop or a reusable fragment.
 */
export function evaluateAngularTemplate(template: AngularTemplate): AngularDecision[] {
  const decisions: AngularDecision[] = [];
  for (const element of template.elements) {
    if (element.namespaceURI !== HTML || !element.sourceCodeLocation?.startTag) continue;
    if (element.tagName === "img") {
      const { value, causes } = imageVerdict(element, template);
      if (value !== false) decisions.push({ ruleId: "image-text-alternative", element, verdict: value, causes });
    }
  }
  return decisions;
}

function describe(source: string, decision: AngularDecision, cause: DecisionCause): string {
  const text = source.slice(cause.span.start, cause.span.end).replace(/\s+/g, " ");
  const shown = text.length > 60 ? `${text.slice(0, 59)}…` : text;
  return cause.element === decision.element ? shown : `${shown} on <${cause.element.tagName}>`;
}

/** Findings for definite violations and one located notice for each undecided rule on an element. */
export function analyzeAngularTemplate(source: string, fileUri: string, template: AngularTemplate): {
  readonly issues: AccessibilityIssue[];
  readonly notices: CoverageNotice[];
  readonly decisions: AngularDecision[];
} {
  const decisions = evaluateAngularTemplate(template);
  const collector = createIssueCollector(fileUri);
  const notices: CoverageNotice[] = [];
  for (const decision of decisions) {
    const startTag = decision.element.sourceCodeLocation!.startTag!;
    if (decision.verdict === true) {
      const message = MESSAGES[decision.ruleId];
      if (message === undefined) throw new Error(`Missing ${decision.ruleId} finding message`);
      collector.add(decision.ruleId, startTag, message);
      continue;
    }
    const rule = getRule(decision.ruleId);
    if (!rule) throw new Error(`Missing ${decision.ruleId} rule metadata`);
    if (decision.causes.length === 0) throw new Error(`Undecided ${decision.ruleId} verdict has no cause`);
    // The same source can block a verdict more than once; cite it once.
    const causes = [...new Map(decision.causes.map((cause) => [cause.span.start, cause])).values()]
      .sort((a, b) => a.span.start - b.span.start);
    const [first, ...others] = causes.map((cause) => describe(source, decision, cause));
    const more = others.length ? ` and ${others.length} more` : "";
    notices.push({
      message: `${rule.title} not checked: depends on the runtime value of ${first}${more}.`,
      // Where the finding would have been.
      range: toSourceRange(startTag),
    });
  }
  return { issues: collector.sorted(), notices, decisions };
}
