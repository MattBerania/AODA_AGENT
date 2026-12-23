import type { DefaultTreeAdapterMap } from "parse5";
import type { AccessibilityIssue, CoverageNotice } from "../types/accessibility";
import {
  createLineMap,
  type AngularBinding, type AngularBindingValue, type AngularContentOutlet, type AngularElementInfo, type AngularProjectionSlot,
  type AngularTemplate, type ControlFlowStep, type OffsetSpan,
} from "./angular";
import {
  resolveAngularAttribute, resolveAngularExclusion, resolveAngularPresence, type AttributeResolution, type ExclusionPolicy,
  type UnresolvedReason,
} from "./angularValues";
import {
  and, ARIA_HIDDEN_FOCUSABLE_MESSAGE, BUTTON_NAME_MESSAGE, clickableLacksKeyboardSupport, clickableMessage,
  duplicateIdMessage, headingOrderMessage, headingSkips,
  createIssueCollector, EMBEDDED_CONTENT_TAGS, emptyHeadingMessage, FORM_CONTROL_NAME_MESSAGE, IFRAME_NAME_MESSAGE,
  iframeLacksName, IMAGE_TEXT_ALTERNATIVE_MESSAGE, imageLacksTextAlternative, imageMayNameContent, isAriaHiddenTrue,
  isFocusable, isNativelyFocusable, isPositiveTabIndex, isSupportedFormControl, isCaptionsKind, LINK_NAME_MESSAGE,
  MEDIA_CAPTIONS_MESSAGE, NAMING_ATTRIBUTES, tableLacksHeaders, TABLE_HEADERS_MESSAGE,
  NON_CONTENT_TAGS, not, or,
  parseTabIndex, positiveTabIndexMessage, toSourceRange, type Tri,
  contrastTooLow, inlineContrastMessage, relLoadsStylesheet, type MarkupLocation,
} from "./detectorCore";
import { contrastRatio, readInlineDeclarations, relativeLuminance, type InlineColour } from "./inlineContrast";
import { getRule, INLINE_TEXT_CONTRAST_RULE_ID } from "./rules";

type Element = DefaultTreeAdapterMap["element"];
type TextNode = DefaultTreeAdapterMap["textNode"];

const HTML = "http://www.w3.org/1999/xhtml";

/** Why content that may supply an accessible name cannot be read from the template. */
export type ContentReason =
  /** Interpolated text or an ICU expression with no literal text. */
  | "dynamic-text"
  /** An `<ng-content>` slot; the parent component supplies its content. */
  | "projected-content"
  /** A custom element; its component's template renders the content. */
  | "component-content"
  /** An `ng-container` that a directive may fill, such as `*ngTemplateOutlet`. */
  | "outlet-content"
  /** An id rendered once per repetition, so a `for` reference cannot reach every copy. */
  | "repeated-id"
  /** An element with the same id that may render at the same time. */
  | "possible-duplicate"
  /** A heading that may or may not precede another one at runtime. */
  | "heading-sequence"
  /** A stylesheet in the template, which keeps inline-text-contrast from being evaluated. */
  | "stylesheet"
  /** Content under control flow that may render zero times. */
  | "conditional-content";

/** One source that kept a verdict from being decided. */
export interface DecisionCause {
  /** The element carrying the source: the checked element, a rendered ancestor or a descendant. */
  readonly element: Element;
  /** The attribute, `#text` or `#content`. */
  readonly attribute: string;
  readonly reason: UnresolvedReason | ContentReason;
  readonly span: OffsetSpan;
  /** How the notice names a content cause. Value causes are described by their source text. */
  readonly description?: string;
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
} & ({
  readonly verdict: true;
  readonly message: string;
  /** Where the finding is reported when not at the start tag, such as a contrast finding's foreground token. */
  readonly span?: OffsetSpan;
} | { readonly verdict: "unknown" });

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
  return fact("unknown", unresolvedCauses(element, name, result));
}

function unresolvedCauses(element: Element, attribute: string, result: AttributeResolution): DecisionCause[] {
  return result.state === "unresolved"
    ? result.spans.map((span) => ({ element, attribute, reason: result.reason, span }))
    : [];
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
 * Whether an anchor has an `href`. A `routerLink` (static, or bound to a value
 * that cannot be nullish: a non-null literal, an array or object literal, or
 * an interpolation) is taken as evidence of one, because the Router's
 * RouterLink directive writes `href` on anchors. It only adds evidence: it never
 * removes an `href` that the template already provides.
 */
function anchorHasHref(anchor: Element, details: AngularElementInfo): Fact {
  const facts = [presence(anchor, details, "href")];
  if (details.attributes.some(({ name }) => name === "routerLink")) facts.push(fact(true));
  for (const binding of details.bindings) {
    if (binding.kind !== "property" || binding.name !== "routerLink") continue;
    const { value } = binding;
    facts.push(value.kind === "literal" ? fact(value.value !== null && value.value !== undefined)
      : value.kind === "expression" && value.nonNullish ? fact(true)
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

interface RuleContext {
  readonly template: AngularTemplate;
  /** Projection slots by their nearest rendered ancestor. */
  readonly slots: ReadonlyMap<Element | null, readonly AngularProjectionSlot[]>;
  /** Content outlets by their nearest rendered ancestor. */
  readonly outlets: ReadonlyMap<Element | null, readonly AngularContentOutlet[]>;
  /** Resolved ids of every element, built once per template and shared by duplicate-id and form-control-name. */
  readonly ids: () => IdIndex;
  /** duplicate-id facts per element, computed once per template. */
  readonly duplicates: () => ReadonlyMap<Element, readonly Fact[]>;
  /** heading-order verdicts per heading, computed once per template. */
  readonly headingOrder: () => ReadonlyMap<Element, HeadingVerdict>;
  /** Labels indexed by their `for` value, built once per template for form-control-name. */
  readonly labels: () => LabelIndex;
  /** Whether the template loads a stylesheet, which disables inline-text-contrast as on the HTML route. */
  readonly stylesheet: () => Fact;
  /** The consolidated inline-text-contrast notice for a stylesheet, computed once per template. */
  readonly contrastStylesheet: () => StylesheetNotice | undefined;
}

const spanOf = ({ startOffset, endOffset }: { startOffset: number; endOffset: number }): OffsetSpan =>
  ({ start: startOffset, end: endOffset });
const truncate = (text: string, length: number) => text.length > length ? `${text.slice(0, length - 1)}…` : text;

function contentCause(element: Element, reason: ContentReason, span: OffsetSpan, description: string): Fact {
  return fact("unknown", [{ element, attribute: "#content", reason, span, description }]);
}

const descriptions = new WeakMap<ControlFlowStep, string>();
function stepDescription(step: ControlFlowStep): string {
  let description = descriptions.get(step);
  if (description === undefined) {
    const { label, expression } = step;
    const shown = expression === undefined ? "" : truncate(expression.replace(/\s+/g, " ").trim(), 40);
    description = label.startsWith("@") ? (shown ? `${label} (${shown})` : label)
      : label.startsWith("*") ? (shown ? `${label}="${shown}"` : label)
      : `<${label}>`;
    descriptions.set(step, description);
  }
  return description;
}

/**
 * Content that sits under control flow its rendered parent does not share
 * (a branch, a loop, a template fragment or an `<ng-content>` fallback) may
 * render zero times, so it can only make a name possible, never certain.
 * `ng-container` alone does not affect rendering.
 */
function rendered(relativeSteps: readonly ControlFlowStep[], content: Fact, parent: Element, noun = "conditional content"): Fact {
  if (content.value === false) return content;
  const step = relativeSteps.find(({ kind }) => kind !== "container");
  if (!step) return content;
  return combine(and, [contentCause(parent, "conditional-content", step.span, `${noun} (${stepDescription(step)})`), content]);
}

/** `hidden`, `aria-hidden="true"` or (for images) a presentation role on this node only; ancestors are traversed separately. */
function ownExclusion(node: Element, details: AngularElementInfo, presentationRole: boolean): Fact {
  const facts = [presence(node, details, "hidden"), valueIs(node, details, "aria-hidden", isAriaHiddenTrue)];
  if (presentationRole) facts.push(valueIs(node, details, "role", (value) => /^(none|presentation)$/i.test(value.trim())));
  return combine(or, facts);
}

function textMayName(node: TextNode, parent: Element, template: AngularTemplate): Fact {
  const details = template.textInfo.get(node);
  if (!details?.dynamic) return fact(node.value.trim() !== "");
  if (!details.icu) {
    // Literal text around an interpolation always renders: `Save {{ count }}` cannot be blank.
    if (details.staticText !== undefined && details.staticText.trim() !== "") return fact(true);
    if (details.value?.kind === "literal") return fact(String(details.value.value ?? "").trim() !== "");
  }
  return fact("unknown", [{ element: parent, attribute: "#text", reason: "dynamic-text", span: spanOf(node.sourceCodeLocation!) }]);
}

/** Properties whose binding replaces the element's children at runtime. */
const CONTENT_PROPERTIES = new Set(["textContent", "innerText", "innerHTML", "innerHtml"]);

/** Whether an element's own content (its children, or a binding that replaces them) may supply a name. `ignored` is skipped, as a labelled control is. */
function contentMayName(element: Element, context: RuleContext, ignored?: Element): Fact {
  const details = info(element, context.template);
  const replacing = details.bindings.filter(({ kind, name }) => kind === "property" && CONTENT_PROPERTIES.has(name));
  if (replacing.length > 0) {
    const [only] = replacing;
    // Plain text from a single string literal is known; markup and everything else is not.
    if (replacing.length === 1 && (only!.name === "textContent" || only!.name === "innerText") &&
      only!.value.kind === "literal" && typeof only!.value.value === "string") {
      return fact(only!.value.value.trim() !== "");
    }
    return fact("unknown", replacing.map(({ name, value, span }) => ({
      element, attribute: name, span,
      reason: value.kind === "empty" ? "empty-expression" : value.kind === "expression" ? "expression" : "property-literal",
    })));
  }
  const depth = details.controlFlow.length;
  const facts: Fact[] = [];
  for (const child of element.childNodes) {
    if ("tagName" in child) {
      // A field's value and options are not text supplied by its label.
      if (child === ignored) continue;
      facts.push(rendered(info(child, context.template).controlFlow.slice(depth), descendantMayName(child, context, ignored), element));
    } else if ("value" in child) {
      const steps = context.template.textInfo.get(child)?.controlFlow.slice(depth) ?? [];
      facts.push(rendered(steps, textMayName(child, element, context.template), element));
    }
  }
  facts.push(...insertedContent(element, context));
  return combine(or, facts);
}

/** `<ng-content>` slots and `ng-container` outlets directly inside an element: content this template cannot see. */
function insertedContent(element: Element, context: RuleContext): Fact[] {
  const facts: Fact[] = [];
  for (const slot of context.slots.get(element) ?? []) {
    const selector = slot.selector === "*" ? "" : ` select="${truncate(slot.selector, 40)}"`;
    facts.push(contentCause(element, "projected-content", slot.span, `content projected into <ng-content${selector}>`));
  }
  for (const outlet of context.outlets.get(element) ?? []) {
    facts.push(contentCause(element, "outlet-content", outlet.span, "content rendered into <ng-container> by a directive"));
  }
  return facts;
}

/** A descendant's contribution to its ancestor's name from content, in the HTML route's order. */
function descendantMayName(node: Element, context: RuleContext, ignored?: Element): Fact {
  if (NON_CONTENT_TAGS.includes(node.tagName)) return fact(false);
  const details = info(node, context.template);
  const image = node.namespaceURI === HTML && node.tagName === "img";
  const hidden = ownExclusion(node, details, image);
  if (hidden.value === true) return fact(false);
  let content: Fact;
  if (node.namespaceURI !== HTML) {
    // Foreign content (for example an SVG icon) is treated as a possible name, as on the HTML route.
    content = fact(true);
  } else if (node.tagName.includes("-")) {
    content = combine(or, [named(node, details), contentCause(node, "component-content", spanOf(node.sourceCodeLocation!.startTag!),
      `the content of <${node.tagName}>`)]);
  } else if (EMBEDDED_CONTENT_TAGS.includes(node.tagName)) {
    content = fact(true);
  } else if (image) {
    const alt = presence(node, details, "alt");
    const altNonBlank = nonBlank(node, details, "alt");
    content = combine(or, [named(node, details),
      fact(imageMayNameContent(alt.value, altNonBlank.value), [...alt.causes, ...altNonBlank.causes])]);
  } else {
    content = combine(or, [named(node, details), contentMayName(node, context, ignored)]);
  }
  return combine(and, [negate(hidden), content]);
}

/**
 * Whether a button, link, heading or label may have a name from its attributes
 * or content (HTML `mayHaveNameFromContent`). An element without a closing tag,
 * or with any role, is outside the checked subset and counts as possibly named.
 */
function mayHaveName(element: Element, details: AngularElementInfo, context: RuleContext, ignored?: Element): Fact {
  if (!element.sourceCodeLocation?.endTag) return fact(true);
  return combine(or, [named(element, details), presence(element, details, "role"), contentMayName(element, context, ignored)]);
}

const isAncestor = (ancestor: Element, node: Element) => {
  for (let parent = node.parentNode; parent && "tagName" in parent; parent = parent.parentNode) {
    if (parent === ancestor) return true;
  }
  return false;
};

/**
 * Where two elements' control-flow paths diverge. Paths share step objects up
 * to that point. The elements are mutually exclusive only when they sit in
 * different branches of the same exclusive group.
 */
function divergence(a: readonly ControlFlowStep[], b: readonly ControlFlowStep[]) {
  let index = 0;
  while (index < a.length && index < b.length && a[index] === b[index]) index++;
  const [x, y] = [a[index], b[index]];
  const exclusive = x?.kind === "exclusive" && y?.kind === "exclusive" && x.id === y.id && x.branch !== y.branch;
  return { exclusive, onlyA: a.slice(index), onlyB: b.slice(index) };
}

const isCustom = (element: Element) => element.namespaceURI === HTML && element.tagName.includes("-");

const hostCache = new WeakMap<Element, readonly Element[]>();
/** Custom-element ancestors: content projected into them renders only if their component projects it. */
function hosts(element: Element): readonly Element[] {
  let result = hostCache.get(element);
  if (!result) {
    const found: Element[] = [];
    for (let parent = element.parentNode; parent && "tagName" in parent; parent = parent.parentNode) {
      if (isCustom(parent)) found.push(parent);
    }
    hostCache.set(element, result = found);
  }
  return result;
}

/** The innermost loop or template fragment, whose content may render more than once. */
function repetition(flow: readonly ControlFlowStep[]): ControlFlowStep | undefined {
  for (let index = flow.length - 1; index >= 0; index--) {
    if (flow[index]!.kind === "repeated" || flow[index]!.kind === "fragment") return flow[index];
  }
  return undefined;
}

type Coexistence =
  | { readonly kind: "never" }
  /** `inner` renders only sometimes when the other side renders; whenever it renders, the other side renders too. */
  | { readonly kind: "always"; readonly inner?: "a" | "b" }
  | { readonly kind: "maybe"; readonly description: string; readonly span: OffsetSpan };

/**
 * Whether two elements render at the same time.
 * - `never`: different branches of one exclusive group, rendered once. Inside a
 *   shared loop or fragment each copy may take a different branch, so that is `maybe`.
 * - `always`: the same control flow (ignoring `ng-container`), or one side is
 *   nested under extra control flow or a component host. Whenever the inner
 *   side renders, the outer side renders too.
 * - `maybe`: both sides have control flow or hosts the other lacks, or a
 *   template fragment separates them. Static analysis cannot tell.
 */
function coexistence(a: Element, aFlow: readonly ControlFlowStep[], b: Element, bFlow: readonly ControlFlowStep[]): Coexistence {
  let index = 0;
  while (index < aFlow.length && index < bFlow.length && aFlow[index] === bFlow[index]) index++;
  const [x, y] = [aFlow[index], bFlow[index]];
  if (x?.kind === "exclusive" && y?.kind === "exclusive" && x.id === y.id && x.branch !== y.branch) {
    const shared = repetition(aFlow.slice(0, index));
    return shared
      ? { kind: "maybe", span: shared.span, description: `in another iteration of ${stepDescription(shared)}` }
      : { kind: "never" };
  }
  const extra = (flow: readonly ControlFlowStep[]) => {
    let first: ControlFlowStep | undefined;
    let fragment: ControlFlowStep | undefined;
    for (let position = index; position < flow.length; position++) {
      const step = flow[position]!;
      if (step.kind === "container") continue;
      first ??= step;
      if (step.kind === "fragment") fragment ??= step;
    }
    return { first, fragment };
  };
  const [aSteps, bSteps] = [extra(aFlow), extra(bFlow)];
  const [aHosts, bHosts] = [hosts(a), hosts(b)];
  const aHost = aHosts.length ? aHosts.find((host) => !bHosts.includes(host)) : undefined;
  const bHost = bHosts.length ? bHosts.find((host) => !aHosts.includes(host)) : undefined;
  const aExtra = aSteps.first !== undefined || aHost !== undefined;
  const bExtra = bSteps.first !== undefined || bHost !== undefined;
  const fragment = aSteps.fragment ?? bSteps.fragment;
  if ((aExtra && bExtra) || fragment) {
    const step = fragment ?? bSteps.first ?? aSteps.first;
    if (step) return { kind: "maybe", span: step.span, description: `(${stepDescription(step)})` };
    const host = (bHost ?? aHost)!;
    return { kind: "maybe", span: spanOf(host.sourceCodeLocation!.startTag!), description: `(projected into <${host.tagName}>)` };
  }
  return { kind: "always", ...(aExtra ? { inner: "a" as const } : bExtra ? { inner: "b" as const } : {}) };
}

const lineOf = (element: Element) => element.sourceCodeLocation!.startLine;

/** An element with the same id that may render at the same time as the checked element. */
function possibleDuplicate(other: Element, id: string, relation: Extract<Coexistence, { kind: "maybe" }>): Fact {
  return contentCause(other, "possible-duplicate", spanOf(other.sourceCodeLocation!.startTag!),
    `id="${truncate(id, 40)}" on <${other.tagName}> (line ${lineOf(other)}), which may render with it ${relation.description}`);
}

function repeatedId(element: Element, step: ControlFlowStep): Fact {
  return contentCause(element, "repeated-id", step.span, step.kind === "repeated"
    ? `an id repeated by ${stepDescription(step)}`
    : `an id in a template fragment (${stepDescription(step)}) that may render more than once`);
}

interface IdEntry {
  readonly element: Element;
  readonly details: AngularElementInfo;
  readonly resolution: AttributeResolution;
}

interface IdIndex {
  /** Known, non-empty id values (untrimmed) in source order. */
  readonly known: ReadonlyMap<string, readonly IdEntry[]>;
  /** Unresolved ids: bindings, conflicts and component inputs. */
  readonly dynamic: readonly IdEntry[];
}

function buildIdIndex(template: AngularTemplate): IdIndex {
  const known = new Map<string, IdEntry[]>();
  const dynamic: IdEntry[] = [];
  for (const element of template.elements) {
    const details = info(element, template);
    const resolution = resolveAngularAttribute(element, details, "id");
    // `[attr.id]="null"` removes the attribute; a missing id cannot collide.
    if (resolution.state === "missing") continue;
    const entry = { element, details, resolution };
    if (resolution.state === "unresolved") dynamic.push(entry);
    else if (resolution.value !== "") { const same = known.get(resolution.value); if (same) same.push(entry); else known.set(resolution.value, [entry]); }
  }
  return { known, dynamic };
}

/**
 * duplicate-id facts per element, for the HTML-namespace elements the HTML
 * route checks. Ids are trimmed, as on HTML; there is no exclusion, because
 * ids stay in the document when an element is hidden.
 * - A pair that always coexists is a finding at the element whose rendering
 *   implies the duplicate: the inner one, or the later one when neither is inner.
 * - A pair that may coexist is a notice at the later element.
 * - A static id inside a loop or template fragment may repeat: a notice.
 * - Unresolved ids get one consolidated notice, on the first one that may
 *   collide within this template.
 */
function analyzeDuplicates(context: RuleContext): Map<Element, Fact[]> {
  const result = new Map<Element, Fact[]>();
  const add = (element: Element, value: Fact) => { const list = result.get(element); if (list) list.push(value); else result.set(element, [value]); };
  const checked = (entry: IdEntry) => entry.element.namespaceURI === HTML && entry.element.sourceCodeLocation?.startTag !== undefined;
  const index = context.ids();

  const groups = new Map<string, IdEntry[]>();
  for (const entries of index.known.values()) {
    for (const entry of entries) {
      if (!checked(entry) || entry.resolution.state !== "known") continue;
      const value = entry.resolution.value.trim();
      if (value !== "") { const group = groups.get(value); if (group) group.push(entry); else groups.set(value, [entry]); }
    }
  }
  const others: IdEntry[] = [];
  // One possible duplicate already makes an element undecided; the first earlier one is cited.
  const possible = new Set<Element>();
  for (const [value, group] of groups) {
    group.sort((a, b) => a.element.sourceCodeLocation!.startOffset - b.element.sourceCodeLocation!.startOffset);
    others.push(...group);
    group.forEach((later, position) => {
      const repeat = repetition(later.details.controlFlow);
      if (repeat) add(later.element, repeatedId(later.element, repeat));
      for (const earlier of group.slice(0, position)) {
        const relation = coexistence(earlier.element, earlier.details.controlFlow, later.element, later.details.controlFlow);
        if (relation.kind === "always") add(relation.inner === "a" ? earlier.element : later.element, fact(true));
        else if (relation.kind === "maybe" && !possible.has(later.element)) {
          possible.add(later.element);
          add(later.element, possibleDuplicate(earlier.element, value, relation));
        }
      }
    });
  }

  // Identical expressions are not assumed to produce identical ids, nor different expressions different ids.
  const dynamic = index.dynamic.filter(checked);
  others.push(...dynamic);
  const uncertain = dynamic.filter((entry) => repetition(entry.details.controlFlow) !== undefined ||
    others.some((other) => other !== entry &&
      coexistence(entry.element, entry.details.controlFlow, other.element, other.details.controlFlow).kind !== "never"));
  if (uncertain.length > 0) {
    add(uncertain[0]!.element, fact("unknown", uncertain.flatMap(({ element, resolution }) => unresolvedCauses(element, "id", resolution))));
  }
  return result;
}

const headingLevel = (heading: Element) => Number(heading.tagName[1]);

interface HeadingVerdict {
  readonly fact: Fact;
  /** The guaranteed predecessor's level, for the finding message. */
  readonly previous?: number;
}

interface Candidate {
  readonly element: Element;
  readonly level: number;
  readonly causes: readonly DecisionCause[];
  /** Renders whenever its own control flow renders (no unresolved exclusion). */
  readonly reliable: boolean;
}

function headingCause(heading: Element, step: ControlFlowStep): DecisionCause {
  const noun = step.kind === "fragment" ? `an <${heading.tagName}> in a template fragment` : `a conditional <${heading.tagName}>`;
  return { element: heading, attribute: "#content", reason: "heading-sequence", span: spanOf(heading.sourceCodeLocation!.startTag!),
    description: `${noun} (${stepDescription(step)})` };
}

/**
 * heading-order, HTML's source-order comparison with the immediately preceding
 * rendered heading. For each heading, earlier headings are scanned backwards:
 * excluded and mutually exclusive ones are skipped; one that renders whenever
 * this heading renders is the guaranteed predecessor and ends the scan; others
 * (conditional, repeated, projected, in a fragment, or with an unresolved
 * exclusion) are possible predecessors. A possible predecessor is dropped when
 * a later one that renders whenever it renders comes between them. When every
 * branch of an exhaustive `@if`/`@else` or `@switch`/`@default` group (one
 * level deep) has a guaranteed heading, those headings together act as the
 * guaranteed predecessor.
 * - Finding: a guaranteed predecessor exists and every candidate skips a level,
 *   with no component, projected or outlet content in between (F3).
 * - Notice: only some candidates skip, the heading may be first, or later loop
 *   iterations may follow a heading that skips.
 */
function analyzeHeadingOrder(context: RuleContext): Map<Element, HeadingVerdict> {
  const { template } = context;
  const headings = template.elements.filter((element) =>
    element.namespaceURI === HTML && /^h[1-6]$/.test(element.tagName) && element.sourceCodeLocation?.startTag);
  const result = new Map<Element, HeadingVerdict>();
  if (headings.length === 0) return result;
  const hidden = new Map(headings.map((heading) => [heading, excluded(heading, template, ALL)]));
  const flowOf = (element: Element) => info(element, template).controlFlow;
  const invisible = [
    ...template.elements.filter(isCustom).map((element) => ({ start: element.sourceCodeLocation!.startOffset, flow: flowOf(element),
      cause: contentCause(element, "component-content", spanOf(element.sourceCodeLocation!.startTag!), `the content of <${element.tagName}>`) })),
    ...template.projectionSlots.map((slot) => ({ start: slot.span.start, flow: slot.controlFlow,
      cause: contentCause(slot.parent ?? headings[0]!, "projected-content", slot.span, "content projected into <ng-content>") })),
    ...template.contentOutlets.map((outlet) => ({ start: outlet.span.start, flow: outlet.controlFlow,
      cause: contentCause(outlet.parent ?? headings[0]!, "outlet-content", outlet.span, "content rendered into <ng-container> by a directive") })),
  ];

  headings.forEach((heading, position) => {
    const level = headingLevel(heading);
    const flow = flowOf(heading);
    const possible: Candidate[] = [];
    const groups = new Map<number, Map<number, Candidate>>();
    let guaranteed: Candidate[] | undefined;

    for (let index = position - 1; index >= 0 && !guaranteed; index--) {
      const earlier = headings[index]!;
      const exclusion = hidden.get(earlier)!;
      if (exclusion.value === true) continue;
      const earlierFlow = flowOf(earlier);
      const { exclusive, onlyA, onlyB } = divergence(earlierFlow, flow);
      // Within one rendering; later loop iterations are handled below.
      if (exclusive) continue;
      // A later candidate that renders whenever this one does comes between it and the heading.
      if (possible.some((candidate) => candidate.reliable && (() => {
        const relation = coexistence(earlier, earlierFlow, candidate.element, flowOf(candidate.element));
        return relation.kind === "always" && relation.inner !== "b";
      })())) continue;

      const steps = onlyA.filter(({ kind }) => kind !== "container");
      const fragment = onlyB.find(({ kind }) => kind === "fragment");
      const host = hosts(earlier).find((candidateHost) => !hosts(heading).includes(candidateHost));
      const causes: DecisionCause[] = [];
      if (fragment) {
        causes.push({ element: heading, attribute: "#content", reason: "heading-sequence", span: fragment.span,
          description: `where the template fragment (${stepDescription(fragment)}) renders` });
      }
      if (exclusion.value === "unknown") causes.push(...exclusion.causes);
      if (steps[0]) causes.push(headingCause(earlier, steps[0]));
      if (host) {
        causes.push({ element: earlier, attribute: "#content", reason: "component-content", span: spanOf(host.sourceCodeLocation!.startTag!),
          description: `an <${earlier.tagName}> projected into <${host.tagName}>` });
      }
      const candidate: Candidate = { element: earlier, level: headingLevel(earlier), causes, reliable: exclusion.value === false };
      if (causes.length === 0) {
        guaranteed = [candidate];
        break;
      }
      possible.push(candidate);
      // F4: a guaranteed heading in one branch of an exhaustive group, one level deep.
      const [group, ...rest] = steps;
      if (!fragment && !host && candidate.reliable && group?.kind === "exclusive" && group.exhaustive && rest.length === 0) {
        const branches = groups.get(group.id) ?? new Map<number, Candidate>();
        groups.set(group.id, branches);
        if (!branches.has(group.branch!)) branches.set(group.branch!, candidate);
        if (branches.size === group.branches) guaranteed = [...branches.values()];
      }
    }

    const all = [...new Set([...possible, ...guaranteed ?? []])];
    const skips = (candidate: Candidate) => headingSkips(candidate.level, level);
    let first: Fact;
    let previous: number | undefined;
    if (!all.some(skips)) {
      first = fact(false);
    } else if (guaranteed && all.every(skips)) {
      previous = Math.max(...guaranteed.map(({ level: candidateLevel }) => candidateLevel));
      const after = Math.min(...guaranteed.map(({ element }) => element.sourceCodeLocation!.startOffset));
      const between = invisible.filter(({ start, flow: contentFlow }) =>
        start > after && start < heading.sourceCodeLocation!.startOffset && !divergence(contentFlow, flow).exclusive);
      first = between.length ? combine(or, between.map(({ cause }) => cause)) : fact(true);
    } else {
      // A guaranteed group's members carry their branch as a cause; a single guaranteed heading has none.
      first = fact("unknown", (guaranteed ? all : possible.filter(skips)).flatMap(({ causes }) => causes));
    }

    // Later iterations of a loop around this heading follow the previous iteration's last heading.
    const wraps: Fact[] = [];
    for (const step of flow) {
      if (step.kind !== "repeated" || guaranteed?.every(({ element }) => flowOf(element).includes(step))) continue;
      const body = headings.filter((candidate) => flowOf(candidate).includes(step) && hidden.get(candidate)!.value !== true);
      if (body.some((candidate) => headingSkips(headingLevel(candidate), level))) {
        wraps.push(contentCause(heading, "heading-sequence", step.span,
          `the last heading of the previous iteration of ${stepDescription(step)}`));
      }
    }
    result.set(heading, { fact: combine(or, [first, ...wraps]), ...(previous !== undefined ? { previous } : {}) });
  });
  return result;
}

/** form-control-name applies to selects, textareas and supported input types; an unresolved input type is undecided. */
function supportedControl(control: Element, details: AngularElementInfo): Fact {
  if (control.tagName !== "input") return fact(isSupportedFormControl(control.tagName, undefined));
  const type = resolveAngularAttribute(control, details, "type");
  if (type.state === "unresolved") return fact("unknown", unresolvedCauses(control, "type", type));
  return fact(isSupportedFormControl("input", type.state === "known" ? type.value : undefined));
}

const LABEL_EXCLUSION = { hidden: true, ariaHidden: true, presentationRole: false } as const;

/**
 * Whether a label is associated with the control: a matching `for`/`id`, or a
 * wrapping label without `for`. Unresolved values on either side are undecided;
 * two unresolved values are never assumed to match or to differ.
 */
function labelAssociated(
  label: Element, labelDetails: AngularElementInfo, control: Element, controlDetails: AngularElementInfo,
  id: AttributeResolution,
): Fact {
  const wrapping = isAncestor(label, control);
  const target = resolveAngularAttribute(label, labelDetails, "for");
  if (target.state === "missing") return fact(wrapping);
  const noId = id.state === "missing" || (id.state === "known" && id.value === "");
  let associated: Fact;
  if (target.state === "known" && id.state !== "unresolved") {
    associated = fact(!noId && target.value === (id.state === "known" ? id.value : undefined));
  } else if (target.state === "known" ? target.value === "" : noId && !wrapping) {
    // An empty `for` never matches; an unresolved `for` needs an id (or, on a wrapping label, may be removed).
    associated = fact(false);
  } else {
    associated = fact("unknown", [...unresolvedCauses(label, "for", target), ...unresolvedCauses(control, "id", id)]);
  }
  if (wrapping || associated.value === false) return associated;

  // An explicit association needs the label and the control to render together.
  const { exclusive, onlyB: labelOnly } = divergence(controlDetails.controlFlow, labelDetails.controlFlow);
  if (exclusive) return fact(false);
  const facts = [associated];
  const conditional = labelOnly.find(({ kind }) => kind !== "container");
  if (conditional) {
    facts.push(contentCause(label, "conditional-content", conditional.span, `a conditional label (${stepDescription(conditional)})`));
  }
  // Each repetition renders the same id, and a `for` reference finds only the first.
  const repeated = controlDetails.controlFlow.find(({ kind }) => kind === "repeated");
  if (repeated) {
    facts.push(contentCause(control, "repeated-id", repeated.span, `an id repeated by ${stepDescription(repeated)}`));
  }
  return combine(and, facts);
}

/**
 * HTML `formControlMayHaveName`: naming attributes, a role, a custom-element
 * ancestor (such as `mat-form-field`) that may supply a label, a duplicate id,
 * or an associated label whose content may supply a name. Angular form
 * bindings (`formControlName`, `[formControl]`, `[(ngModel)]`, `[formGroup]`)
 * never supply or suppress a name.
 */
function formControlMayHaveName(control: Element, details: AngularElementInfo, context: RuleContext): Fact {
  const facts: Fact[] = [named(control, details), presence(control, details, "role")];
  for (let parent = control.parentNode; parent && "tagName" in parent; parent = parent.parentNode) {
    if (!parent.tagName.includes("-")) continue;
    facts.push(contentCause(parent, "component-content", spanOf(parent.sourceCodeLocation!.startTag!),
      `a label that <${parent.tagName}> may provide`));
    break;
  }

  const id = resolveAngularAttribute(control, details, "id");
  // Duplicate ids prevent a definite association (HTML parity: possibly named). A duplicate that may or may
  // not render with the control, including one in another loop iteration, leaves the association undecided.
  if (id.state === "known" && id.value !== "") {
    let possible = false;
    for (const other of context.ids().known.get(id.value) ?? []) {
      if (other.element === control) continue;
      const relation = coexistence(control, details.controlFlow, other.element, other.details.controlFlow);
      if (relation.kind === "always") {
        facts.push(fact(true));
        break;
      }
      // One possible duplicate already leaves the association undecided; cite the first.
      if (relation.kind === "maybe" && !possible) {
        possible = true;
        facts.push(possibleDuplicate(other.element, id.value, relation));
      }
    }
  }
  // A definite name decides the result; later facts could only add causes that `or` would drop.
  if (facts.some(({ value }) => value === true)) return fact(true);

  const index = context.labels();
  for (const label of labelCandidates(control, id, index)) {
    const labelDetails = info(label, context.template);
    const associated = labelAssociated(label, labelDetails, control, details, id);
    if (associated.value === false) continue;
    // A hidden label is conservatively treated as possibly naming the control, as on HTML.
    // Its naming depends on the control only when the control is inside it (the control's own content is skipped).
    const wrapping = isAncestor(label, control);
    let labelNames = wrapping ? undefined : index.naming.get(label);
    if (!labelNames) {
      labelNames = combine(or, [excluded(label, context.template, LABEL_EXCLUSION),
        mayHaveName(label, labelDetails, context, control)]);
      if (!wrapping) index.naming.set(label, labelNames);
    }
    const labelled = combine(and, [associated, labelNames]);
    if (labelled.value === true) return labelled;
    facts.push(labelled);
  }
  return combine(or, facts);
}

interface LabelIndex {
  /** Source position of every label, so candidates keep source order. */
  readonly position: ReadonlyMap<Element, number>;
  /** Labels with a known, non-empty `for`, by its exact value (matching is exact, as on HTML). */
  readonly byFor: ReadonlyMap<string, readonly Element[]>;
  /** Labels with a known, non-empty `for`: candidates for a control whose id is unresolved. */
  readonly knownFor: readonly Element[];
  /** Labels whose `for` is unresolved: candidates for any control that may have an id. */
  readonly unresolvedFor: readonly Element[];
  /** Naming facts of labels that do not contain the control being checked. */
  readonly naming: Map<Element, Fact>;
}

function buildLabelIndex(template: AngularTemplate): LabelIndex {
  const position = new Map<Element, number>();
  const byFor = new Map<string, Element[]>();
  const knownFor: Element[] = [];
  const unresolvedFor: Element[] = [];
  for (const label of template.elements) {
    if (label.tagName !== "label") continue;
    position.set(label, position.size);
    const target = resolveAngularAttribute(label, info(label, template), "for");
    if (target.state === "unresolved") unresolvedFor.push(label);
    else if (target.state === "known" && target.value !== "") {
      knownFor.push(label);
      const same = byFor.get(target.value);
      if (same) same.push(label); else byFor.set(target.value, [label]);
    }
  }
  return { position, byFor, knownFor, unresolvedFor, naming: new Map() };
}

/**
 * The labels `labelAssociated()` may not reject, in source order and without
 * duplicates: wrapping labels, plus labels whose `for` may match the control's
 * id. Every other label has no `for` and does not wrap the control, has a known
 * `for` that differs from the known id (or is empty), or has an unresolved `for`
 * while the control has no id, so it is never associated.
 */
function labelCandidates(control: Element, id: AttributeResolution, index: LabelIndex): Element[] {
  const candidates = new Set<Element>();
  for (let parent = control.parentNode; parent && "tagName" in parent; parent = parent.parentNode) {
    if (parent.tagName === "label") candidates.add(parent);
  }
  if (id.state === "unresolved") {
    for (const label of index.knownFor) candidates.add(label);
    for (const label of index.unresolvedFor) candidates.add(label);
  } else if (id.state === "known" && id.value !== "") {
    for (const label of index.byFor.get(id.value) ?? []) candidates.add(label);
    for (const label of index.unresolvedFor) candidates.add(label);
  }
  return [...candidates].sort((a, b) => index.position.get(a)! - index.position.get(b)!);
}

/** A wrapping `<label>`, or a `<label for>` that matches the button's `id` (label content is not validated, as on HTML). */
function buttonLabelled(button: Element, details: AngularElementInfo, context: RuleContext): Fact {
  for (let parent = button.parentNode; parent && "tagName" in parent; parent = parent.parentNode) {
    if (parent.tagName === "label") return fact(true);
  }
  const id = resolveAngularAttribute(button, details, "id");
  if (id.state === "missing" || (id.state === "known" && id.value === "")) return fact(false);
  const facts: Fact[] = [];
  for (const label of context.template.elements) {
    if (label.tagName !== "label") continue;
    const target = resolveAngularAttribute(label, info(label, context.template), "for");
    if (target.state === "missing") continue;
    facts.push(id.state === "known" && target.state === "known" ? fact(target.value === id.value)
      : fact("unknown", [...unresolvedCauses(button, "id", id), ...unresolvedCauses(label, "for", target)]));
  }
  return combine(or, facts);
}

interface ScopedElement {
  readonly element: Element;
  /** Set when the element is projected into a custom element's content, which may or may not render it. */
  readonly host?: Element;
}

/**
 * The rendered elements inside `root`, not entering nested `stopAt` elements
 * (which own their content). `inserted` lists sources this template cannot
 * see: `<ng-content>`, `ng-container` outlets, `[innerHTML]` and custom
 * elements, whose components render their own content.
 */
function subtree(root: Element, context: RuleContext, stopAt?: string): { elements: ScopedElement[]; inserted: Fact[] } {
  const elements: ScopedElement[] = [];
  const inserted: Fact[] = [];
  const visit = (parent: Element, host: Element | undefined) => {
    if (!host) {
      inserted.push(...insertedContent(parent, context));
      for (const binding of info(parent, context.template).bindings) {
        if (binding.kind === "property" && (binding.name === "innerHTML" || binding.name === "innerHtml")) {
          inserted.push(fact("unknown", [{ element: parent, attribute: binding.name, reason: "expression", span: binding.span }]));
        }
      }
    }
    for (const child of parent.childNodes) {
      if (!("tagName" in child) || (stopAt !== undefined && child.namespaceURI === HTML && child.tagName === stopAt)) continue;
      const custom = child.namespaceURI === HTML && child.tagName.includes("-");
      if (custom && !host) {
        inserted.push(contentCause(child, "component-content", spanOf(child.sourceCodeLocation!.startTag!), `the content of <${child.tagName}>`));
      }
      elements.push(host ? { element: child, host } : { element: child });
      visit(child, host ?? (custom ? child : undefined));
    }
  };
  visit(root, undefined);
  return { elements, inserted };
}

const hostCause = (element: Element, host: Element, noun: string) =>
  contentCause(element, "component-content", spanOf(host.sourceCodeLocation!.startTag!), `${noun} projected into <${host.tagName}>`);

/**
 * table-headers, HTML `hasDescendantTag(table, "td") && !hasDescendantTag(table, "th")`.
 * Cells belong to the nearest table; nested tables are checked on their own.
 * A data cell counts as data whenever it renders (in a branch or a loop it
 * still renders inside this table), unless it sits in a reusable fragment or
 * is projected into a component, which may render it elsewhere or not at all.
 * A header cell covers a data cell only when it renders whenever that data
 * cell does: it has no control flow the data cell does not share. A header in
 * a mutually exclusive branch never covers it; a conditional, repeated or
 * fragment header leaves it undecided. Content this template cannot see may
 * supply headers but is not counted as data.
 */
/** A table's data cells, each with whether it counts as data, and its header cells. */
function dataCells(table: Element, details: AngularElementInfo, context: RuleContext) {
  const { elements, inserted } = subtree(table, context, "table");
  const cells = (tagName: string) => elements.filter(({ element }) => element.namespaceURI === HTML && element.tagName === tagName);
  const depth = details.controlFlow.length;
  const data = cells("td").map(({ element: cell, host }) => {
    const cellFlow = info(cell, context.template).controlFlow;
    const fragment = cellFlow.slice(depth).find(({ kind }) => kind === "fragment");
    const isData = host ? hostCause(cell, host, "data cells")
      : fragment ? contentCause(cell, "conditional-content", fragment.span, `a data cell in a template fragment (${stepDescription(fragment)})`)
      : fact(true);
    return { cellFlow, isData };
  });
  return { data, headers: cells("th"), inserted };
}

function tableLacksHeadersFact(table: Element, details: AngularElementInfo, context: RuleContext): Fact {
  const { data, headers, inserted } = dataCells(table, details, context);
  return combine(or, data.map(({ cellFlow, isData }) => {
    const covered = combine(or, [...inserted, ...headers.map(({ element: header, host: headerHost }) => {
      if (headerHost) return hostCause(header, headerHost, "header cells");
      const { exclusive, onlyA: headerOnly } = divergence(info(header, context.template).controlFlow, cellFlow);
      if (exclusive) return fact(false);
      const step = headerOnly.find(({ kind }) => kind !== "container");
      if (!step) return fact(true);
      const noun = step.kind === "fragment" ? "a header cell in a template fragment" : "a conditional header cell";
      return contentCause(header, "conditional-content", step.span, `${noun} (${stepDescription(step)})`);
    })]);
    return fact(tableLacksHeaders(isData.value, covered.value), [...isData.causes, ...covered.causes]);
  }));
}

/**
 * media-captions, HTML `hasCaptionsTrack`: a descendant `track` whose resolved
 * `kind` is `captions`. A track under control flow the video does not share,
 * or projected into a component, may not render; content this template cannot
 * see may supply a track.
 */
function videoHasCaptions(video: Element, details: AngularElementInfo, context: RuleContext): Fact {
  const { elements, inserted } = subtree(video, context);
  const depth = details.controlFlow.length;
  const tracks = elements.filter(({ element }) => element.namespaceURI === HTML && element.tagName === "track")
    .map(({ element: track, host }) => {
      const trackDetails = info(track, context.template);
      const captions = valueIs(track, trackDetails, "kind", isCaptionsKind);
      if (host) return combine(and, [hostCause(track, host, "a caption track"), captions]);
      return rendered(trackDetails.controlFlow.slice(depth), captions, video, "a conditional caption track");
    });
  return combine(or, [...tracks, ...inserted]);
}

/** What one styling source sets a CSS property to. */
type StyleValue =
  /** `undefined` in a template binding: Angular consults the next lower-precedence source. */
  | { readonly state: "delegate" }
  /** `null` or `''`: the property is removed, including a static declaration. */
  | { readonly state: "removed" }
  /** An opaque hex colour, with the source span of its token. */
  | { readonly state: "hex"; readonly value: string; readonly span: OffsetSpan }
  /** Any other value: outside the declarations the HTML check measures. */
  | { readonly state: "unsupported" }
  | { readonly state: "unknown"; readonly causes: readonly DecisionCause[] };

/** Bound properties that only size or space the box. They cannot change colours, opacity or visibility. */
const GEOMETRY_PROPERTIES = new Set([
  "width", "height", "min-width", "min-height", "max-width", "max-height",
  "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
]);
const COLOUR_PROPERTIES = new Set(["color", "background-color"]);

/**
 * The CSS property a binding name sets. Angular writes dash-case names with
 * `setProperty` (case-insensitive) and other names as `element.style[name]`,
 * so `backgroundColor` is `background-color` and `Color` sets nothing known.
 */
function cssProperty(name: string): string {
  if (name.includes("-")) return name.toLowerCase();
  return /^[a-z][a-zA-Z]*$/.test(name) ? name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`) : name;
}

const unknownStyle = (causes: readonly DecisionCause[]): StyleValue => ({ state: "unknown", causes });
const styleCause = (element: Element, binding: AngularBinding): DecisionCause => ({
  element, attribute: binding.kind === "style" ? `style.${binding.name}` : binding.name, span: binding.span,
  reason: binding.value.kind === "empty" ? "empty-expression" : "expression",
});

/**
 * What a bound value sets a property to (Angular `ɵɵstyleProp`/`ɵɵstyleMap`:
 * only `undefined` delegates; NgStyle removes for both `null` and `undefined`).
 * A string literal is located inside its quotes (`span` covers the literal
 * expression) so a finding can point at the hex token, as on the HTML route.
 */
function boundStyleValue(
  value: AngularBindingValue, unit: string | null, span: OffsetSpan | undefined, cause: () => DecisionCause,
  source: string, undefinedDelegates: boolean,
): StyleValue {
  if (value.kind !== "literal") return unknownStyle([cause()]);
  const literal = value.value;
  if (literal === undefined && undefinedDelegates) return { state: "delegate" };
  if (literal === null || literal === undefined || literal === "") return { state: "removed" };
  if (typeof literal !== "string" || unit !== null || !span) return { state: "unsupported" };
  const hex = /^[\t\r\n\f ]*(#[\da-f]+)[\t\r\n\f ]*$/i.exec(literal)?.[1];
  if (hex === undefined || relativeLuminance(hex) === undefined) return { state: "unsupported" };
  // A literal written with escapes cannot be located exactly, so it is not measured.
  const raw = source.slice(span.start, span.end);
  const opening = /^\s*(['"])/.exec(raw);
  if (!opening || raw.trimEnd() !== `${opening[0]}${literal}${opening[1]}`) return { state: "unsupported" };
  const start = span.start + opening[0].length + literal.indexOf(hex);
  return { state: "hex", value: hex, span: { start, end: start + hex.length } };
}

/** `[style]` and `style="… {{ }} …"` are style maps; `[ngStyle]` is the NgStyle directive's map. */
const isStyleMap = ({ kind, name }: AngularBinding) => kind === "property" && name === "style";
const isNgStyle = ({ kind, name }: AngularBinding) => kind === "property" && name === "ngStyle";
const isStyleAttribute = ({ kind, name }: AngularBinding) => kind === "attribute" && name.toLowerCase() === "style";
/** An NgStyle key may carry a unit: `'width.px'`. */
const ngStyleKey = (key: string): [string, string | null] => {
  const [name, unit] = key.split(".");
  return [cssProperty(name!.trim()), unit ?? null];
};
const removes = (value: AngularBindingValue) =>
  value.kind === "literal" && (value.value === null || value.value === undefined || value.value === "");

/**
 * Whether a binding gives its element an inline declaration that may affect
 * contrast: anything but colours (handled separately) and box geometry.
 * Undefined for bindings that are not styling.
 */
function addsDeclaration(element: Element, binding: AngularBinding, colours: boolean): Fact | undefined {
  const relevant = (property: string) => !GEOMETRY_PROPERTIES.has(property) && (colours || !COLOUR_PROPERTIES.has(property));
  const sets = (value: AngularBindingValue) => value.kind === "literal"
    ? fact(!removes(value))
    : fact("unknown", [styleCause(element, binding)]);
  if (binding.kind === "style") return relevant(cssProperty(binding.name)) ? sets(binding.value) : undefined;
  if (!isStyleMap(binding) && !isNgStyle(binding) && !isStyleAttribute(binding)) return undefined;
  if (binding.entries && !isStyleAttribute(binding)) {
    const key = isNgStyle(binding) ? (name: string) => ngStyleKey(name)[0] : cssProperty;
    return combine(or, binding.entries.filter((entry) => relevant(key(entry.key))).map((entry) => sets(entry.value)));
  }
  return sets(binding.value);
}

/**
 * HTML parity: an inline-styled ancestor may change visibility or compositing,
 * so the paragraph is not checked. A static `style` decides; a styling binding
 * counts when it sets anything but box geometry, and is unknown when unresolved.
 */
function ancestorStyled(paragraph: Element, context: RuleContext): Fact {
  const facts: Fact[] = [];
  for (let parent = paragraph.parentNode; parent && "tagName" in parent; parent = parent.parentNode) {
    if (parent.attrs.some(({ name }) => name === "style")) return fact(true);
    for (const binding of info(parent, context.template).bindings) {
      const declares = addsDeclaration(parent, binding, true);
      if (declares) facts.push(declares);
    }
  }
  return combine(or, facts);
}

/**
 * HTML parity: the paragraph has direct non-blank text and no child element.
 * Conditional children and text, projected or outlet content and bindings that
 * replace the content leave applicability undecided.
 */
function paragraphHasOnlyText(paragraph: Element, details: AngularElementInfo, context: RuleContext): Fact {
  const replacing = details.bindings.filter(({ kind, name }) => kind === "property" && CONTENT_PROPERTIES.has(name));
  if (replacing.length > 0) {
    return fact("unknown", replacing.map((binding) => ({ ...styleCause(paragraph, binding), attribute: binding.name })));
  }
  const depth = details.controlFlow.length;
  // Content this template cannot see may supply text, child elements or both.
  const inserted = insertedContent(paragraph, context);
  const elements: Fact[] = [...inserted];
  const texts: Fact[] = [...inserted];
  for (const child of paragraph.childNodes) {
    if ("tagName" in child) {
      elements.push(rendered(info(child, context.template).controlFlow.slice(depth), fact(true), paragraph, "a conditional child element"));
    } else if ("value" in child) {
      const steps = context.template.textInfo.get(child)?.controlFlow.slice(depth) ?? [];
      texts.push(rendered(steps, textMayName(child, paragraph, context.template), paragraph, "conditional text"));
    }
  }
  return combine(and, [negate(combine(or, elements)), combine(or, texts)]);
}

interface ContrastVerdict {
  /** The verdict without the stylesheet gate. */
  readonly fact: Fact;
  /** In the check's scope with colours that are measurable or undecided, whatever the ratio. */
  readonly relevant: Fact;
  /** The measured pair behind a definite finding. */
  readonly measured?: { readonly foreground: Extract<StyleValue, { state: "hex" }>; readonly background: string; readonly ratio: number };
}

/**
 * The paragraph's own colours under Angular's styling precedence
 * (`[style.prop]` over a `[style]` map over the static `style`; only
 * `undefined` falls through) and whether it declares anything else.
 * NgStyle writes outside that order, so a property it shares with a template
 * binding is undecided. Undefined when the static `style` is outside the
 * measured subset, as on the HTML route.
 */
function ownStyles(paragraph: Element, details: AngularElementInfo, source: string):
  { readonly foreground: StyleValue; readonly background: StyleValue; readonly others: Fact } | undefined {
  const { bindings } = details;
  const props = bindings.filter(({ kind }) => kind === "style");
  const maps = bindings.filter(isStyleMap);
  const ngStyles = bindings.filter(isNgStyle);
  const attributeStyles = bindings.filter(isStyleAttribute);
  const cause = (binding: AngularBinding) => () => styleCause(paragraph, binding);
  const allCauses = (list: readonly AngularBinding[]) => list.map((binding) => styleCause(paragraph, binding));

  let statics: ReturnType<typeof readInlineDeclarations> = {};
  if (attributeStyles.length > 0) {
    // `[attr.style]` replaces the whole attribute. Only a lone removal is modelled.
    const [only] = attributeStyles;
    if (attributeStyles.length > 1 || !removes(only!.value) || props.length + maps.length + ngStyles.length > 0) {
      const causes = allCauses(attributeStyles);
      return { foreground: unknownStyle(causes), background: unknownStyle(causes), others: fact("unknown", causes) };
    }
  } else {
    const style = details.attributes.filter(({ name }) => name.toLowerCase() === "style");
    // Duplicate static style attributes are outside the measured subset.
    if (style.length > 1) return undefined;
    if (style.length === 1) {
      statics = readInlineDeclarations(source.slice(style[0]!.span.start, style[0]!.span.end));
      if (!statics) return undefined;
    }
  }
  const staticColour = (colour: InlineColour | undefined): StyleValue => {
    if (!colour) return { state: "removed" };
    if (relativeLuminance(colour.value) === undefined) return { state: "unsupported" };
    const start = details.attributes.find(({ name }) => name.toLowerCase() === "style")!.span.start + colour.offset;
    return { state: "hex", value: colour.value, span: { start, end: start + colour.value.length } };
  };

  const resolve = (property: string, staticValue: InlineColour | undefined): StyleValue => {
    const own = props.filter(({ name }) => cssProperty(name) === property);
    const levels: (() => StyleValue)[] = [
      () => {
        if (own.length === 0) return { state: "delegate" };
        if (own.length > 1) return unknownStyle(allCauses(own).map((item) => ({ ...item, reason: "conflict" as const })));
        const [binding] = own;
        return boundStyleValue(binding!.value, binding!.unit, binding!.valueSpan, cause(binding!), source, true);
      },
      () => {
        if (maps.length === 0) return { state: "delegate" };
        if (maps.length > 1) return unknownStyle(allCauses(maps));
        const [map] = maps;
        if (map!.value.kind === "literal") return removes(map!.value) ? { state: "delegate" } : { state: "unsupported" };
        if (!map!.entries) return unknownStyle([styleCause(paragraph, map!)]);
        const entries = map!.entries.filter(({ key }) => cssProperty(key) === property);
        if (entries.length === 0) return { state: "delegate" };
        if (entries.length > 1) return unknownStyle([styleCause(paragraph, map!)]);
        return boundStyleValue(entries[0]!.value, null, entries[0]!.span, cause(map!), source, true);
      },
      () => staticValue ? staticColour(staticValue) : { state: "delegate" },
    ];
    let template: StyleValue = { state: "removed" };
    for (const level of levels) {
      const value = level();
      if (value.state !== "delegate") {
        template = value;
        break;
      }
    }
    if (ngStyles.length === 0) return template;
    const [ngStyle] = ngStyles;
    if (ngStyles.length === 1 && ngStyle!.value.kind === "literal" &&
      (ngStyle!.value.value === null || ngStyle!.value.value === undefined)) return template;
    if (ngStyles.length > 1 || !ngStyle!.entries) return unknownStyle(allCauses(ngStyles));
    const entries = ngStyle!.entries.filter(({ key }) => ngStyleKey(key)[0] === property);
    if (entries.length === 0) return template;
    if (entries.length > 1) return unknownStyle([styleCause(paragraph, ngStyle!)]);
    // NgStyle writes the property directly; with a template binding for it too, the last write wins.
    const competing = [...own, ...maps.filter((map) => !removes(map.value) &&
      (!map.entries || map.entries.some(({ key }) => cssProperty(key) === property)))];
    if (competing.length > 0) {
      return unknownStyle([styleCause(paragraph, ngStyle!), ...allCauses(competing)].map((item) => ({ ...item, reason: "conflict" as const })));
    }
    const [entry] = entries;
    return boundStyleValue(entry!.value, ngStyleKey(entry!.key)[1], entry!.span, cause(ngStyle!), source, false);
  };

  const others = combine(or, bindings.flatMap((binding) => addsDeclaration(paragraph, binding, false) ?? []));
  return {
    foreground: resolve("color", statics.foreground),
    background: resolve("background-color", statics.background),
    others,
  };
}

const contrastVerdicts = new WeakMap<Element, ContrastVerdict>();

/**
 * inline-text-contrast, HTML `findInlineContrast`, before the stylesheet gate:
 * a paragraph with only direct text and no inline-styled ancestor, whose
 * declared colours are both opaque hex values measuring below 3:1. Colours
 * may come from the static `style` or from Angular styling bindings.
 */
function contrastVerdict(paragraph: Element, details: AngularElementInfo, context: RuleContext): ContrastVerdict {
  let verdict = contrastVerdicts.get(paragraph);
  if (verdict) return verdict;
  const styles = ownStyles(paragraph, details, context.template.source);
  if (!styles) {
    verdict = { fact: fact(false), relevant: fact(false) };
  } else {
    const { foreground, background } = styles;
    let measured: ContrastVerdict["measured"];
    let measurable: Fact;
    let low: Fact;
    if ([foreground, background].some(({ state }) => state === "removed" || state === "unsupported")) {
      measurable = low = fact(false);
    } else if (foreground.state === "hex" && background.state === "hex") {
      const ratio = contrastRatio(foreground.value, background.value)!;
      measurable = fact(true);
      low = fact(contrastTooLow(ratio));
      if (low.value === true) measured = { foreground, background: background.value, ratio };
    } else {
      measurable = low = fact("unknown", [foreground, background].flatMap((value) => value.state === "unknown" ? value.causes : []));
    }
    const scope = measurable.value === false ? measurable : combine(and, [
      paragraphHasOnlyText(paragraph, details, context),
      negate(ancestorStyled(paragraph, context)),
      negate(styles.others),
    ]);
    const relevant = measurable.value === false ? measurable : combine(and, [scope, measurable]);
    const result = low.value === false ? low : combine(and, [scope, low]);
    verdict = result.value === true ? { fact: result, relevant, measured: measured! } : { fact: result, relevant };
  }
  contrastVerdicts.set(paragraph, verdict);
  return verdict;
}

interface StylesheetNotice {
  /** The paragraph that carries the consolidated notice. */
  readonly owner: Element;
  readonly fact: Fact;
}

/**
 * HTML parity: a stylesheet in the template disables inline-text-contrast.
 * Instead of silence, the Angular route reports one notice per template when
 * the stylesheet prevents (or, for a bound `rel`, may prevent) evaluating
 * paragraphs the check would otherwise measure or leave undecided, whatever
 * their ratio. The notice sits on the first such paragraph, preferring one
 * that is definitely a candidate.
 */
function contrastStylesheetNotice(context: RuleContext): StylesheetNotice | undefined {
  const sheet = context.stylesheet();
  if (sheet.value === false) return undefined;
  const { template } = context;
  const candidates: { paragraph: Element; definite: boolean }[] = [];
  for (const paragraph of template.elements) {
    if (paragraph.namespaceURI !== HTML || paragraph.tagName !== "p" || !paragraph.sourceCodeLocation?.startTag) continue;
    const { relevant } = contrastVerdict(paragraph, info(paragraph, template), context);
    if (relevant.value === false) continue;
    const candidate = combine(and, [negate(excluded(paragraph, template, HIDDEN_ONLY)), relevant]);
    if (candidate.value !== false) candidates.push({ paragraph, definite: candidate.value === true });
  }
  if (candidates.length === 0) return undefined;
  const owner = (candidates.find(({ definite }) => definite) ?? candidates[0]!).paragraph;
  if (sheet.value === "unknown") return { owner, fact: sheet };
  const count = candidates.length;
  return {
    owner,
    fact: contentCause(owner, "stylesheet", spanOf(owner.sourceCodeLocation!.startTag!),
      `a stylesheet in this template, so contrast was not evaluated for ${count} ${count === 1 ? "paragraph" : "paragraphs"}`),
  };
}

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
  readonly violates: (element: Element, details: AngularElementInfo, context: RuleContext) => Fact;
  /** The HTML route's finding message; called only for a definite violation. */
  readonly message: (element: Element, details: AngularElementInfo, context: RuleContext) => string;
  /** Where a definite violation is reported, when the HTML route does not use the start tag. */
  readonly location?: (element: Element, details: AngularElementInfo, context: RuleContext) => OffsetSpan;
  /**
   * Fix verification only; normal scans never read it. Whether a `false` verdict confirms the requirement:
   * `false` when one of the rule's conservative shortcuts, already part of `violates`, definitely decided the
   * verdict instead, and `unknown` when another element's runtime value may make the verdict wrong although no
   * notice cites this element (a dynamic id, or a stylesheet). A shortcut that only may apply does not matter:
   * a decided `false` then holds for every runtime value. Omitted when the rule has no shortcut, which means `true`.
   */
  readonly confirmable?: (element: Element, details: AngularElementInfo, context: RuleContext) => Fact;
  /** What the shortcut is, for verification results. */
  readonly shortcut?: string;
}

/** Confirmable unless the shortcut definitely applies. */
const unlessShortcut = (shortcut: Fact) => fact(shortcut.value !== true);
/** mayHaveName()'s shortcuts: any role, or a missing end tag, counts as a possible name. */
const namingShortcut = (element: Element, details: AngularElementInfo) =>
  combine(or, [presence(element, details, "role"), fact(!element.sourceCodeLocation?.endTag)]);
const NAMING_SHORTCUT = "a role attribute, or a missing end tag, counts as a possible accessible name, so the name was not checked";

const ALL = { hidden: true, ariaHidden: true, presentationRole: true } as const;
const HIDDEN_ONLY = { hidden: true, ariaHidden: false, presentationRole: false } as const;
/** Buttons and links are focusable, so a presentation role is ignored; any role already makes their naming uncertain. */
const FOCUSABLE_NAMED = { hidden: true, ariaHidden: true, presentationRole: false } as const;

/**
 * Adapted rules, in the HTML route's per-element order so that findings at
 * the same position sort identically. Each reuses the HTML route's verdict and
 * message from `detectorCore`.
 */
const RULES: readonly AngularRule[] = [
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
  {
    id: "empty-heading",
    exclusion: ALL,
    applies: (element) => /^h[1-6]$/.test(element.tagName),
    violates: (heading, details, context) => negate(mayHaveName(heading, details, context)),
    message: (heading) => emptyHeadingMessage(heading.tagName),
    confirmable: (heading, details) => unlessShortcut(namingShortcut(heading, details)),
    shortcut: NAMING_SHORTCUT,
  },
  {
    id: "table-headers",
    // A hidden table is not rendered; an aria-hidden or presentation table is not exposed as a data table (as on HTML).
    exclusion: ALL,
    applies: (element) => element.tagName === "table",
    violates: (table, details, context) => tableLacksHeadersFact(table, details, context),
    message: () => TABLE_HEADERS_MESSAGE,
    confirmable: (table, details, context) =>
      unlessShortcut(negate(combine(or, dataCells(table, details, context).data.map(({ isData }) => isData)))),
    shortcut: "a table without data cells is not treated as a data table",
  },
  {
    id: "media-captions",
    // Captions serve people who watch the video, whether or not it is exposed to assistive technology or has a role.
    exclusion: HIDDEN_ONLY,
    applies: (element) => element.tagName === "video",
    violates: (video, details, context) => negate(videoHasCaptions(video, details, context)),
    message: () => MEDIA_CAPTIONS_MESSAGE,
  },
  {
    id: INLINE_TEXT_CONTRAST_RULE_ID,
    // Low contrast affects everyone who sees the text, whether or not it is exposed to assistive technology or has a role.
    exclusion: HIDDEN_ONLY,
    applies: (element) => element.tagName === "p",
    violates: (paragraph, details, context) => {
      const sheet = context.contrastStylesheet();
      if (sheet) return sheet.owner === paragraph ? sheet.fact : fact(false);
      return contrastVerdict(paragraph, details, context).fact;
    },
    message: (paragraph, details, context) => {
      const { measured } = contrastVerdict(paragraph, details, context);
      if (!measured) throw new Error("An inline contrast finding requires a measured pair.");
      return inlineContrastMessage(measured.foreground.value, measured.background, measured.ratio);
    },
    location: (paragraph, details, context) => contrastVerdict(paragraph, details, context).measured!.foreground.span,
    // A stylesheet may override the measured colours (genuinely uncertain); colours outside the measured inline
    // declarations leave the paragraph unchecked (a shortcut, G3).
    confirmable: (paragraph, details, context) => combine(and, [negate(context.stylesheet()),
      unlessShortcut(negate(contrastVerdict(paragraph, details, context).relevant))]),
    shortcut: "the paragraph's colours are outside the inline declarations this check measures, or a stylesheet applies",
  },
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
    id: "button-name",
    exclusion: FOCUSABLE_NAMED,
    applies: (element) => element.tagName === "button",
    violates: (button, details, context) =>
      negate(combine(or, [buttonLabelled(button, details, context), mayHaveName(button, details, context)])),
    message: () => BUTTON_NAME_MESSAGE,
    confirmable: (button, details) => unlessShortcut(namingShortcut(button, details)),
    shortcut: NAMING_SHORTCUT,
  },
  {
    id: "link-name",
    exclusion: FOCUSABLE_NAMED,
    applies: (element) => element.tagName === "a",
    violates: (anchor, details, context) =>
      combine(and, [anchorHasHref(anchor, details), negate(mayHaveName(anchor, details, context))]),
    message: () => LINK_NAME_MESSAGE,
    confirmable: (anchor, details) =>
      unlessShortcut(combine(or, [negate(anchorHasHref(anchor, details)), namingShortcut(anchor, details)])),
    shortcut: "an anchor without an href is not checked as a link, and a role attribute or missing end tag counts as a possible accessible name",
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
    confirmable: (iframe, details) => unlessShortcut(presence(iframe, details, "role")),
    shortcut: "any role skips the check",
  },
  {
    id: "form-control-name",
    // Form controls are focusable; any role already makes their naming uncertain (HTML parity).
    exclusion: FOCUSABLE_NAMED,
    applies: (element) => ["input", "select", "textarea"].includes(element.tagName),
    violates: (control, details, context) => {
      const supported = supportedControl(control, details);
      if (supported.value === false) return supported;
      return combine(and, [supported, negate(formControlMayHaveName(control, details, context))]);
    },
    message: () => FORM_CONTROL_NAME_MESSAGE,
    confirmable: (control, details) =>
      unlessShortcut(combine(or, [negate(supportedControl(control, details)), presence(control, details, "role")])),
    shortcut: "unsupported input types are not checked, and any role counts as a possible name",
  },
  {
    id: "heading-order",
    // As on HTML: hidden, aria-hidden and presentation headings are not part of the outline.
    exclusion: ALL,
    applies: (element) => /^h[1-6]$/.test(element.tagName),
    violates: (heading, _details, context) => context.headingOrder().get(heading)!.fact,
    message: (heading, _details, context) => {
      const { previous } = context.headingOrder().get(heading)!;
      if (previous === undefined) throw new Error("A heading-order finding requires a guaranteed predecessor.");
      return headingOrderMessage(previous, headingLevel(heading));
    },
  },
  {
    id: "duplicate-id",
    // Ids stay in the document when an element is hidden, aria-hidden or presentational.
    exclusion: { hidden: false, ariaHidden: false, presentationRole: false },
    applies: () => true,
    violates: (element, _details, context) => combine(or, [...context.duplicates().get(element) ?? []]),
    message: (element, details) => {
      const id = resolveAngularAttribute(element, details, "id");
      if (id.state !== "known") throw new Error("A duplicate-id finding requires a known id.");
      return duplicateIdMessage(id.value.trim());
    },
    // The consolidated dynamic-id notice (F6) sits on one element, so an element without a duplicate fact of its own
    // is confirmed only when neither its id nor any dynamic id that may render with it is unresolved.
    confirmable: (element, details, context) => {
      const own = resolveAngularAttribute(element, details, "id");
      if (own.state === "unresolved") return fact("unknown", unresolvedCauses(element, "id", own));
      if (own.state === "missing" || own.value.trim() === "") return fact(true);
      const dynamic = context.ids().dynamic.filter((entry) => entry.element !== element &&
        entry.element.namespaceURI === HTML && entry.element.sourceCodeLocation?.startTag !== undefined &&
        coexistence(element, details.controlFlow, entry.element, entry.details.controlFlow).kind !== "never");
      return dynamic.length === 0 ? fact(true)
        : fact("unknown", dynamic.flatMap((entry) => unresolvedCauses(entry.element, "id", entry.resolution)));
    },
  },
];

/** Every detector that applies to Angular component templates; the 4 document-level rules do not (E9). */
export const ANGULAR_RULE_IDS: readonly string[] = RULES.map(({ id }) => id);

/** Template-wide facts shared by every rule, computed lazily once per evaluation. */
function createRuleContext(template: AngularTemplate): RuleContext {
  const byParent = <T extends { readonly parent: Element | null }>(items: readonly T[]) => {
    const map = new Map<Element | null, T[]>();
    for (const item of items) map.set(item.parent, [...map.get(item.parent) ?? [], item]);
    return map;
  };
  const lazy = <T>(compute: () => T) => {
    let value: T | undefined;
    return () => (value ??= compute());
  };
  const context: RuleContext = {
    template, slots: byParent(template.projectionSlots), outlets: byParent(template.contentOutlets),
    ids: lazy(() => buildIdIndex(template)),
    duplicates: lazy(() => analyzeDuplicates(context)),
    headingOrder: lazy(() => analyzeHeadingOrder(context)),
    labels: lazy(() => buildLabelIndex(template)),
    stylesheet: lazy(() => combine(or, [fact(template.stylesheets), ...template.elements
      .filter((element) => element.namespaceURI === HTML && element.tagName === "link")
      .map((link) => valueIs(link, info(link, template), "rel", relLoadsStylesheet))])),
    contrastStylesheet: lazy(() => contrastStylesheetNotice(context)),
  };
  return context;
}

/**
 * Evaluate the adapted rules on every rendered element. Element-local rules
 * apply regardless of control flow: each source element is checked once,
 * whether it sits in a branch, a loop or a reusable fragment.
 */
export function evaluateAngularTemplate(template: AngularTemplate): AngularDecision[] {
  const context = createRuleContext(template);
  const decisions: AngularDecision[] = [];
  for (const element of template.elements) {
    if (element.namespaceURI !== HTML || !element.sourceCodeLocation?.startTag) continue;
    const details = info(element, template);
    for (const rule of RULES) {
      if (!rule.applies(element, details)) continue;
      const violation = rule.violates(element, details, context);
      if (violation.value === false) continue;
      const { value, causes } = combine(and, [negate(excluded(element, template, rule.exclusion)), violation]);
      if (value === false) continue;
      decisions.push(value === true
        ? {
          ruleId: rule.id, element, verdict: true, causes, message: rule.message(element, details, context),
          ...(rule.location ? { span: rule.location(element, details, context) } : {}),
        }
        : { ruleId: rule.id, element, verdict: value, causes });
    }
  }
  return decisions;
}

/** One rule's judgement of one element, step by step, for fix verification. */
export type AngularTargetEvaluation =
  /** The rule does not apply to this element (another tag, or no click handler). */
  | { readonly kind: "not-applicable" }
  /** A definite violation: the scan reports a finding here. */
  | { readonly kind: "violation" }
  /** The rule's exclusion (hidden, aria-hidden or a presentation role) removes the element. */
  | { readonly kind: "excluded" }
  /** A conservative shortcut, not the requirement, decided the verdict. */
  | { readonly kind: "conservative"; readonly shortcut: string }
  /** The verdict, or another element's runtime value that may change it, is undecided. */
  | { readonly kind: "undecided"; readonly causes: readonly DecisionCause[] }
  /** Applies, is not definitely excluded, no shortcut definitely applies, and the violation is decided false. */
  | { readonly kind: "satisfied" };

/**
 * The same steps as evaluateAngularTemplate() for one rule and element, with the
 * whole template as context (so duplicate-id and heading-order compare with the
 * other elements), followed by the rule's `confirmable` fact. A `violation` here
 * is exactly a finding in the scan.
 */
export function evaluateAngularTarget(template: AngularTemplate, ruleId: string, element: Element): AngularTargetEvaluation {
  const rule = RULES.find(({ id }) => id === ruleId);
  if (!rule) throw new Error(`${ruleId} is not checked on Angular templates.`);
  if (element.namespaceURI !== HTML || !element.sourceCodeLocation?.startTag) return { kind: "not-applicable" };
  const details = info(element, template);
  if (!rule.applies(element, details)) return { kind: "not-applicable" };
  const context = createRuleContext(template);
  const exclusion = excluded(element, template, rule.exclusion);
  const verdict = combine(and, [negate(exclusion), rule.violates(element, details, context)]);
  if (verdict.value === true) return { kind: "violation" };
  if (verdict.value === "unknown") return { kind: "undecided", causes: verdict.causes };
  if (exclusion.value === true) return { kind: "excluded" };
  const confirmable = rule.confirmable?.(element, details, context) ?? fact(true);
  if (confirmable.value === false) return { kind: "conservative", shortcut: rule.shortcut! };
  // An exclusion or shortcut that only may apply does not matter here: a decided `false` holds for every runtime value.
  return confirmable.value === true ? { kind: "satisfied" } : { kind: "undecided", causes: confirmable.causes };
}

function describe(source: string, element: Element, cause: DecisionCause): string {
  if (cause.description !== undefined) return cause.description;
  const shown = truncate(source.slice(cause.span.start, cause.span.end).replace(/\s+/g, " ").trim(), 60);
  return `the runtime value of ${shown}${cause.element === element ? "" : ` on <${cause.element.tagName}>`}`;
}

/** "X and N more", citing each source once, in source order. */
export function describeCauses(source: string, element: Element, causes: readonly DecisionCause[]): string {
  // The same source can block a verdict more than once; cite it once.
  const unique = [...new Map(causes.map((cause) => [cause.span.start, cause])).values()]
    .sort((a, b) => a.span.start - b.span.start);
  const [first, ...others] = unique.map((cause) => describe(source, element, cause));
  return `${first}${others.length ? ` and ${others.length} more` : ""}`;
}

/** Findings for definite violations and one located notice for each undecided rule on an element. */
export function analyzeAngularTemplate(source: string, fileUri: string, template: AngularTemplate): {
  readonly issues: AccessibilityIssue[];
  readonly notices: CoverageNotice[];
  readonly decisions: AngularDecision[];
  /** The notice each undecided decision produced. */
  readonly noticeFor: ReadonlyMap<AngularDecision, CoverageNotice>;
} {
  const decisions = evaluateAngularTemplate(template);
  const collector = createIssueCollector(fileUri);
  const notices: CoverageNotice[] = [];
  const noticeFor = new Map<AngularDecision, CoverageNotice>();
  const position = createLineMap(source);
  const locate = ({ start, end }: OffsetSpan): MarkupLocation => {
    const from = position(start);
    const to = position(end);
    return {
      startOffset: start, endOffset: end,
      startLine: from.line + 1, startCol: from.character + 1, endLine: to.line + 1, endCol: to.character + 1,
    };
  };
  for (const decision of decisions) {
    const startTag = decision.element.sourceCodeLocation!.startTag!;
    if (decision.verdict === true) {
      collector.add(decision.ruleId, decision.span ? locate(decision.span) : startTag, decision.message);
      continue;
    }
    const rule = getRule(decision.ruleId);
    if (!rule) throw new Error(`Missing ${decision.ruleId} rule metadata`);
    if (decision.causes.length === 0) throw new Error(`Undecided ${decision.ruleId} verdict has no cause`);
    const notice: CoverageNotice = {
      message: `${rule.title} not checked: depends on ${describeCauses(source, decision.element, decision.causes)}.`,
      // Where the finding would have been.
      range: toSourceRange(startTag),
    };
    notices.push(notice);
    noticeFor.set(decision, notice);
  }
  return { issues: collector.sorted(), notices, decisions, noticeFor };
}
