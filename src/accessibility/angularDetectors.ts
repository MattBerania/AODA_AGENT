import type { DefaultTreeAdapterMap } from "parse5";
import type { AccessibilityIssue, CoverageNotice } from "../types/accessibility";
import type {
  AngularContentOutlet, AngularElementInfo, AngularProjectionSlot, AngularTemplate, ControlFlowStep, OffsetSpan,
} from "./angular";
import {
  resolveAngularAttribute, resolveAngularExclusion, resolveAngularPresence, type AttributeResolution, type ExclusionPolicy,
  type UnresolvedReason,
} from "./angularValues";
import {
  and, ARIA_HIDDEN_FOCUSABLE_MESSAGE, BUTTON_NAME_MESSAGE, clickableLacksKeyboardSupport, clickableMessage,
  createIssueCollector, EMBEDDED_CONTENT_TAGS, emptyHeadingMessage, FORM_CONTROL_NAME_MESSAGE, IFRAME_NAME_MESSAGE,
  iframeLacksName, IMAGE_TEXT_ALTERNATIVE_MESSAGE, imageLacksTextAlternative, imageMayNameContent, isAriaHiddenTrue,
  isFocusable, isNativelyFocusable, isPositiveTabIndex, isSupportedFormControl, isCaptionsKind, LINK_NAME_MESSAGE,
  MEDIA_CAPTIONS_MESSAGE, NAMING_ATTRIBUTES, tableLacksHeaders, TABLE_HEADERS_MESSAGE,
  NON_CONTENT_TAGS, not, or,
  parseTabIndex, positiveTabIndexMessage, toSourceRange, type Tri,
} from "./detectorCore";
import { getRule } from "./rules";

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
}

const spanOf = ({ startOffset, endOffset }: { startOffset: number; endOffset: number }): OffsetSpan =>
  ({ start: startOffset, end: endOffset });
const truncate = (text: string, length: number) => text.length > length ? `${text.slice(0, length - 1)}…` : text;

function contentCause(element: Element, reason: ContentReason, span: OffsetSpan, description: string): Fact {
  return fact("unknown", [{ element, attribute: "#content", reason, span, description }]);
}

function stepDescription({ label, expression }: ControlFlowStep): string {
  const shown = expression === undefined ? "" : truncate(expression.replace(/\s+/g, " ").trim(), 40);
  if (label.startsWith("@")) return shown ? `${label} (${shown})` : label;
  if (label.startsWith("*")) return shown ? `${label}="${shown}"` : label;
  return `<${label}>`;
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
  // Duplicate ids that can render together prevent a definite association (HTML parity: possibly named).
  if (id.state === "known" && id.value !== "" && context.template.elements.some((other) => {
    if (other === control) return false;
    const otherDetails = info(other, context.template);
    const otherId = resolveAngularAttribute(other, otherDetails, "id");
    return otherId.state === "known" && otherId.value === id.value &&
      !divergence(details.controlFlow, otherDetails.controlFlow).exclusive;
  })) facts.push(fact(true));

  for (const label of context.template.elements) {
    if (label.tagName !== "label") continue;
    const labelDetails = info(label, context.template);
    const associated = labelAssociated(label, labelDetails, control, details, id);
    if (associated.value === false) continue;
    // A hidden label is conservatively treated as possibly naming the control, as on HTML.
    const labelNames = combine(or, [excluded(label, context.template, LABEL_EXCLUSION),
      mayHaveName(label, labelDetails, context, control)]);
    facts.push(combine(and, [associated, labelNames]));
  }
  return combine(or, facts);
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
function tableLacksHeadersFact(table: Element, details: AngularElementInfo, context: RuleContext): Fact {
  const { elements, inserted } = subtree(table, context, "table");
  const cells = (tagName: string) => elements.filter(({ element }) => element.namespaceURI === HTML && element.tagName === tagName);
  const headers = cells("th");
  const depth = details.controlFlow.length;
  return combine(or, cells("td").map(({ element: cell, host }) => {
    const cellFlow = info(cell, context.template).controlFlow;
    const fragment = cellFlow.slice(depth).find(({ kind }) => kind === "fragment");
    const isData = host ? hostCause(cell, host, "data cells")
      : fragment ? contentCause(cell, "conditional-content", fragment.span, `a data cell in a template fragment (${stepDescription(fragment)})`)
      : fact(true);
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
  readonly message: (element: Element, details: AngularElementInfo) => string;
}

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
  },
  {
    id: "table-headers",
    // A hidden table is not rendered; an aria-hidden or presentation table is not exposed as a data table (as on HTML).
    exclusion: ALL,
    applies: (element) => element.tagName === "table",
    violates: (table, details, context) => tableLacksHeadersFact(table, details, context),
    message: () => TABLE_HEADERS_MESSAGE,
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
  },
  {
    id: "link-name",
    exclusion: FOCUSABLE_NAMED,
    applies: (element) => element.tagName === "a",
    violates: (anchor, details, context) =>
      combine(and, [anchorHasHref(anchor, details), negate(mayHaveName(anchor, details, context))]),
    message: () => LINK_NAME_MESSAGE,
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
  const byParent = <T extends { readonly parent: Element | null }>(items: readonly T[]) => {
    const map = new Map<Element | null, T[]>();
    for (const item of items) map.set(item.parent, [...map.get(item.parent) ?? [], item]);
    return map;
  };
  const context: RuleContext = { template, slots: byParent(template.projectionSlots), outlets: byParent(template.contentOutlets) };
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
        ? { ruleId: rule.id, element, verdict: true, causes, message: rule.message(element, details) }
        : { ruleId: rule.id, element, verdict: value, causes });
    }
  }
  return decisions;
}

function describe(source: string, decision: AngularDecision, cause: DecisionCause): string {
  if (cause.description !== undefined) return cause.description;
  const shown = truncate(source.slice(cause.span.start, cause.span.end).replace(/\s+/g, " ").trim(), 60);
  return `the runtime value of ${shown}${cause.element === decision.element ? "" : ` on <${cause.element.tagName}>`}`;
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
      message: `${rule.title} not checked: depends on ${first}${more}.`,
      // Where the finding would have been.
      range: toSourceRange(startTag),
    });
  }
  return { issues: collector.sorted(), notices, decisions };
}
