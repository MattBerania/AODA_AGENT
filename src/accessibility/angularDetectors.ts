import type { DefaultTreeAdapterMap } from "parse5";
import type { AccessibilityIssue, CoverageNotice } from "../types/accessibility";
import type { AngularElementInfo, AngularTemplate, OffsetSpan } from "./angular";
import {
  resolveAngularAttribute, resolveAngularExclusion, resolveAngularPresence, type ExclusionPolicy, type UnresolvedReason,
} from "./angularValues";
import {
  and, ARIA_HIDDEN_FOCUSABLE_MESSAGE, clickableLacksKeyboardSupport, clickableMessage, createIssueCollector,
  IFRAME_NAME_MESSAGE, iframeLacksName, IMAGE_TEXT_ALTERNATIVE_MESSAGE, imageLacksTextAlternative, isAriaHiddenTrue,
  isFocusable, isNativelyFocusable, isPositiveTabIndex, NAMING_ATTRIBUTES, not, or, parseTabIndex,
  positiveTabIndexMessage, toSourceRange, type Tri,
} from "./detectorCore";
import { getRule } from "./rules";

type Element = DefaultTreeAdapterMap["element"];

const HTML = "http://www.w3.org/1999/xhtml";

/** One source whose runtime value kept a verdict from being decided. */
export interface DecisionCause {
  /** The element carrying the source: the checked element or one of its rendered ancestors. */
  readonly element: Element;
  readonly attribute: string;
  readonly reason: UnresolvedReason;
  readonly span: OffsetSpan;
}

/**
 * A rule verdict that is not `false`. `true` becomes a finding with `message`;
 * `unknown` becomes a coverage notice. Kept separate from the notice text so
 * later phases can present undecided checks without changing `ScanOutcome`.
 */
export type AngularDecision = {
  readonly ruleId: string;
  readonly element: Element;
  readonly causes: readonly DecisionCause[];
} & ({ readonly verdict: true; readonly message: string } | { readonly verdict: "unknown" });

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

function presence(element: Element, info: AngularElementInfo, name: string): Fact {
  const result = resolveAngularPresence(element, info, name);
  if (result.state !== "unknown") return fact(result.state === "present");
  return fact("unknown", result.spans.map((span) => ({ element, attribute: name, reason: result.reason, span })));
}

/** Test an attribute's resolved value. A missing attribute is `false`. */
function valueIs(element: Element, info: AngularElementInfo, name: string, test: (value: string) => boolean): Fact {
  const result = resolveAngularAttribute(element, info, name);
  if (result.state === "missing") return fact(false);
  if (result.state === "known") return fact(test(result.value));
  return fact("unknown", result.spans.map((span) => ({ element, attribute: name, reason: result.reason, span })));
}

const nonBlank = (element: Element, info: AngularElementInfo, name: string) =>
  valueIs(element, info, name, (value) => value.trim() !== "");

const named = (element: Element, info: AngularElementInfo) =>
  combine(or, NAMING_ATTRIBUTES.map((name) => nonBlank(element, info, name)));

/** Whether the rule's exclusion policy removes the element. */
function excluded(element: Element, template: AngularTemplate, policy: ExclusionPolicy): Fact {
  const result = resolveAngularExclusion(element, template.elementInfo, policy);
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
 * Whether an anchor has an `href`. A `routerLink` (static, or bound to a
 * non-null literal) is taken as evidence of one, because the Router's
 * RouterLink directive writes `href` on anchors. It only adds evidence: it never
 * removes an `href` that the template already provides.
 */
function anchorHasHref(anchor: Element, details: AngularElementInfo): Fact {
  const facts = [presence(anchor, details, "href")];
  if (details.attributes.some(({ name }) => name === "routerLink")) facts.push(fact(true));
  for (const binding of details.bindings) {
    if (binding.kind !== "property" || binding.name !== "routerLink") continue;
    const { value } = binding;
    facts.push(value.kind === "literal"
      ? fact(value.value !== null && value.value !== undefined)
      : fact("unknown", [{ element: anchor, attribute: "routerLink",
        reason: value.kind === "empty" ? "empty-expression" : "expression", span: binding.span }]));
  }
  return combine(or, facts);
}

/** aria-hidden-focusable's focusability: a valid integer tabindex decides; otherwise native focusability. */
function focusable(element: Element, details: AngularElementInfo): Fact {
  const tabIndex = resolveAngularAttribute(element, details, "tabindex");
  if (tabIndex.state === "unresolved") {
    // Any value, including -1, may be rendered.
    return fact("unknown", tabIndex.spans.map((span) => ({ element, attribute: "tabindex", reason: tabIndex.reason, span })));
  }
  const parsed = parseTabIndex(tabIndex.state === "known" ? tabIndex.value : undefined);
  if (parsed !== undefined) return fact(isFocusable(parsed, false));
  // Only the inputs that the element's tag reads may contribute uncertainty.
  const disabled = presence(element, details, "disabled");
  const inputHidden = element.tagName === "input"
    ? valueIs(element, details, "type", (value) => value.trim().toLowerCase() === "hidden")
    : fact(false);
  const href = element.tagName === "a" ? anchorHasHref(element, details) : fact(false);
  return fact(isNativelyFocusable(element.tagName, disabled.value, inputHidden.value, href.value),
    [...disabled.causes, ...inputHidden.causes, ...href.causes]);
}

/** An element-level click handler: a static `onclick` or `(click)`, not `(document:click)` or `(window:click)`. */
const hasClickHandler = (element: Element, details: AngularElementInfo) =>
  element.attrs.some(({ name }) => name === "onclick") ||
  details.events.some(({ name, kind, target }) => name === "click" && kind === "regular" && target === null);

interface AngularRule {
  readonly id: string;
  /**
   * Which mechanisms exclude an element from this rule. `hidden` removes it
   * from rendering; `aria-hidden` removes it from the accessibility tree but not
   * from the focus order or the screen; a presentation role is ignored on
   * focusable elements. Each rule honours only the mechanisms that make its
   * check irrelevant.
   */
  readonly exclusion: ExclusionPolicy;
  readonly applies: (element: Element, details: AngularElementInfo) => boolean;
  /** The verdict before exclusion. */
  readonly violates: (element: Element, details: AngularElementInfo) => Fact;
  /** The HTML route's finding message; called only for a definite violation. */
  readonly message: (element: Element, details: AngularElementInfo) => string;
}

const ALL = { hidden: true, ariaHidden: true, presentationRole: true } as const;
const HIDDEN_ONLY = { hidden: true, ariaHidden: false, presentationRole: false } as const;

/** Adapted rules in evaluation order. Each reuses the HTML route's verdict and message from `detectorCore`. */
const RULES: readonly AngularRule[] = [
  {
    id: "image-text-alternative",
    exclusion: ALL,
    applies: (element) => element.tagName === "img",
    violates: (image, details) => {
      const alt = presence(image, details, "alt");
      const name = named(image, details);
      return fact(imageLacksTextAlternative(alt.value, name.value), [...alt.causes, ...name.causes]);
    },
    message: () => IMAGE_TEXT_ALTERNATIVE_MESSAGE,
  },
  {
    id: "iframe-name",
    // Any role skips the rule, which covers the presentation roles.
    exclusion: { hidden: true, ariaHidden: true, presentationRole: false },
    applies: (element) => element.tagName === "iframe",
    violates: (iframe, details) => {
      const name = named(iframe, details);
      const role = presence(iframe, details, "role");
      return fact(iframeLacksName(name.value, role.value), [...name.causes, ...role.causes]);
    },
    message: () => IFRAME_NAME_MESSAGE,
  },
  {
    id: "tabindex-positive",
    // aria-hidden and presentation roles do not remove an element from the focus order.
    exclusion: HIDDEN_ONLY,
    applies: (element) => element.tagName !== "meta",
    violates: (element, details) => valueIs(element, details, "tabindex", isPositiveTabIndex),
    message: (element, details) => {
      const tabIndex = resolveAngularAttribute(element, details, "tabindex");
      if (tabIndex.state !== "known") throw new Error("A positive tabindex finding requires a known value.");
      return positiveTabIndexMessage(tabIndex.value);
    },
  },
  {
    id: "aria-hidden-focusable",
    // The rule targets aria-hidden itself; only a hidden (unrendered) element or subtree is not focusable.
    exclusion: HIDDEN_ONLY,
    applies: () => true,
    violates: (element, details) =>
      combine(and, [valueIs(element, details, "aria-hidden", isAriaHiddenTrue), focusable(element, details)]),
    message: () => ARIA_HIDDEN_FOCUSABLE_MESSAGE,
  },
  {
    id: "clickable-non-interactive",
    // A clickable element without keyboard support is a problem whether or not it is exposed to assistive technology.
    exclusion: HIDDEN_ONLY,
    applies: (element, details) => (element.tagName === "div" || element.tagName === "span") && hasClickHandler(element, details),
    violates: (element, details) => {
      const tabIndex = presence(element, details, "tabindex");
      const role = nonBlank(element, details, "role");
      return fact(clickableLacksKeyboardSupport(tabIndex.value, role.value), [...tabIndex.causes, ...role.causes]);
    },
    message: (element) => clickableMessage(element.tagName),
  },
];

/** Rules adapted for Angular templates so far. Phase 4 adds the others incrementally. */
export const ANGULAR_RULE_IDS: readonly string[] = RULES.map(({ id }) => id);

/**
 * Evaluate the adapted rules on every rendered element. Element-local rules
 * apply regardless of control flow: each source element is checked once,
 * whether it sits in a branch, a loop or a reusable fragment.
 */
export function evaluateAngularTemplate(template: AngularTemplate): AngularDecision[] {
  const decisions: AngularDecision[] = [];
  for (const element of template.elements) {
    if (element.namespaceURI !== HTML || !element.sourceCodeLocation?.startTag) continue;
    const details = info(element, template);
    for (const rule of RULES) {
      if (!rule.applies(element, details)) continue;
      const violation = rule.violates(element, details);
      if (violation.value === false) continue;
      const { value, causes } = combine(and, [negate(excluded(element, template, rule.exclusion)), violation]);
      if (value === false) continue;
      decisions.push(value === true
        ? { ruleId: rule.id, element, verdict: true, causes, message: rule.message(element, details) }
        : { ruleId: rule.id, element, verdict: value, causes });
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
      collector.add(decision.ruleId, startTag, decision.message);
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
