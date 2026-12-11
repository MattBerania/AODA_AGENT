import type { DefaultTreeAdapterMap } from "parse5";
import type { AngularBinding, AngularElementInfo, AngularStaticAttribute, AngularTemplate, OffsetSpan } from "./angular";

type Element = DefaultTreeAdapterMap["element"];
type Node = DefaultTreeAdapterMap["node"];

/** Why an attribute's rendered value cannot be determined from the template. */
export type UnresolvedReason =
  /** A non-literal expression, such as `[alt]="description"` or `alt="{{ name }}"`. */
  | "expression"
  /** A blank binding expression, such as `[alt]=""`. */
  | "empty-expression"
  /** `null`, `undefined` or a non-boolean literal on a property whose rendered attribute is not modelled. */
  | "property-literal"
  /** A property binding whose effect on the attribute is not modelled, such as `[ariaLabel]` or `[role]`. */
  | "property-binding"
  /** A property or two-way binding on a custom element, which is probably a component input. */
  | "component-input"
  /** Several sources disagree, so the rendered value depends on runtime order. */
  | "conflict";

/**
 * One attribute's value as far as static analysis can tell. Spans index the
 * original template. `missing` with a span means a source definitely removes
 * the attribute, for example `[attr.alt]="null"`.
 */
export type AttributeResolution =
  | { readonly state: "missing"; readonly span?: OffsetSpan }
  | { readonly state: "known"; readonly value: string; readonly span: OffsetSpan }
  | {
    readonly state: "unresolved";
    readonly reason: UnresolvedReason;
    /** The first deciding source. */
    readonly span: OffsetSpan;
    /** Every deciding source, in source order. */
    readonly spans: readonly OffsetSpan[];
    /** Binding expression text of the first deciding source; empty for static conflicts. */
    readonly expression: string;
  };

export interface UnresolvedExclusionCause {
  readonly element: Element;
  readonly attribute: "hidden" | "aria-hidden" | "role";
  readonly resolution: Extract<AttributeResolution, { state: "unresolved" }>;
}

export type ExclusionResolution =
  | { readonly state: "excluded" }
  | { readonly state: "included" }
  | { readonly state: "unresolved"; readonly causes: readonly UnresolvedExclusionCause[]; readonly spans: readonly OffsetSpan[] };

type SourceResult = AttributeResolution;

const HTML = "http://www.w3.org/1999/xhtml";

/**
 * How a native DOM property's setter writes its reflected content attribute
 * (HTML "Reflecting content attributes in IDL attributes"):
 * - `string` (DOMString): always writes the attribute, as `String(value)`.
 * - `integer` (long): always writes the attribute, as the value converted to an integer.
 * - `boolean`: adds the attribute for true and removes it for false.
 * - `url` (an `href` setter): always writes the attribute; Angular sanitizes the value first.
 */
type ReflectionKind = "string" | "integer" | "boolean" | "url";

/** Native properties whose reflection is modelled, limited to the elements that define them (Angular's DOM schema). */
const DOM_PROPERTIES: ReadonlyMap<string, { readonly kind: ReflectionKind; readonly tags?: ReadonlySet<string> }> = new Map([
  // Phase 3 modelled alt and title on every HTML element.
  ["alt", { kind: "string" }],
  ["title", { kind: "string" }],
  ["id", { kind: "string" }],
  ["hidden", { kind: "boolean" }],
  ["tabIndex", { kind: "integer" }],
  ["type", { kind: "string", tags: new Set(["input", "button"]) }],
  ["disabled", { kind: "boolean", tags: new Set(["button", "fieldset", "input", "optgroup", "option", "select", "textarea"]) }],
  ["href", { kind: "url", tags: new Set(["a", "area"]) }],
  // HTMLLabelElement.htmlFor reflects `for` (HTMLOutputElement.htmlFor is a token list and is not modelled).
  ["htmlFor", { kind: "string", tags: new Set(["label"]) }],
  // HTMLTrackElement.kind sets the `kind` attribute to the given string (the getter is limited to known values).
  ["kind", { kind: "string", tags: new Set(["track"]) }],
]);
/** Angular binds these attribute-style names to the DOM property (DomElementSchemaRegistry `_ATTR_TO_PROP`). */
const PROPERTY_ALIASES: ReadonlyMap<string, string> = new Map([["tabindex", "tabIndex"], ["for", "htmlFor"]]);
/** Properties whose name differs from the attribute they reflect beyond case and hyphens. */
const REFLECTED_ATTRIBUTES: ReadonlyMap<string, string> = new Map([["htmlFor", "for"]]);

function reflection(element: Element, binding: AngularBinding): ReflectionKind | undefined {
  const property = DOM_PROPERTIES.get(PROPERTY_ALIASES.get(binding.name) ?? binding.name);
  return property && (!property.tags || property.tags.has(element.tagName)) ? property.kind : undefined;
}

const INT32 = 2 ** 31;
/** The attribute a `long` setter writes, only for values whose WebIDL conversion is plainly an int32. */
function integerAttribute(literal: unknown): string | undefined {
  const number = typeof literal === "number" ? literal
    : typeof literal === "string" && /^-?\d+$/.test(literal) ? Number(literal)
    : undefined;
  return number !== undefined && Number.isInteger(number) && number >= -INT32 && number < INT32
    ? String(number + 0) // `+ 0` turns -0 into 0.
    : undefined;
}

const normalized = (name: string) => name.toLowerCase().replaceAll("-", "");

function unresolved(reason: UnresolvedReason, binding: AngularBinding): SourceResult {
  return { state: "unresolved", reason, span: binding.span, spans: [binding.span], expression: binding.expression };
}

function resolveBinding(element: Element, binding: AngularBinding): SourceResult {
  // A custom element's own input decides what it renders, whatever the value.
  if (binding.kind !== "attribute" && element.tagName.includes("-")) return unresolved("component-input", binding);
  const { value } = binding;
  if (value.kind === "empty") return unresolved("empty-expression", binding);
  if (value.kind === "expression") return unresolved("expression", binding);
  const literal = value.value;
  if (binding.kind === "attribute") {
    // Angular removes the attribute for null/undefined and stringifies anything else.
    return literal === null || literal === undefined
      ? { state: "missing", span: binding.span }
      : { state: "known", value: String(literal), span: binding.span };
  }
  if (binding.kind !== "property") return unresolved("property-binding", binding);
  switch (reflection(element, binding)) {
    case "string":
      // A null/undefined property renders as text such as "null"; keep it unresolved.
      return literal === null || literal === undefined
        ? unresolved("property-literal", binding)
        : { state: "known", value: String(literal), span: binding.span };
    case "integer": {
      const attribute = integerAttribute(literal);
      return attribute === undefined ? unresolved("property-literal", binding) : { state: "known", value: attribute, span: binding.span };
    }
    case "boolean":
      if (literal === true) return { state: "known", value: "", span: binding.span };
      if (literal === false) return { state: "missing", span: binding.span };
      return unresolved("property-literal", binding);
    default:
      // Unmodelled properties, and URLs whose value Angular may sanitize.
      return unresolved("property-binding", binding);
  }
}

/** Combine several sources for one attribute. Definite results must agree exactly. */
function combine(results: readonly SourceResult[], spans: readonly OffsetSpan[], expression: string): SourceResult {
  const [first] = results;
  if (results.length === 1) return first!;
  if (first!.state !== "unresolved" && results.every((result) =>
    result.state === first!.state && (result.state !== "known" || first!.state !== "known" || result.value === first!.value))) {
    return first!;
  }
  const reasons = new Set(results.map((result) => result.state === "unresolved" ? result.reason : "conflict"));
  const reason = reasons.size === 1 ? [...reasons][0]! : "conflict";
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  return { state: "unresolved", reason, span: sorted[0]!, spans: sorted, expression };
}

/**
 * Static attributes and bindings that can write `name` on the element. Names
 * match case-insensitively on HTML elements and exactly on SVG and MathML.
 */
function sources(element: Element, info: AngularElementInfo, name: string) {
  const html = element.namespaceURI === HTML;
  const matches = (candidate: string) => html ? candidate.toLowerCase() === name.toLowerCase() : candidate === name;
  const bindings = info.bindings.filter((binding) =>
    binding.kind === "attribute" ? matches(binding.name)
      : (binding.kind === "property" || binding.kind === "two-way") &&
        (html ? normalized(binding.name) === normalized(name) || REFLECTED_ATTRIBUTES.get(binding.name) === name.toLowerCase()
          : binding.name === name));
  const statics: AngularStaticAttribute[] = info.attributes.filter((attribute) => matches(attribute.name));
  return { bindings, statics };
}

/**
 * Resolve one attribute from an Angular element's static attributes and
 * bindings without evaluating anything. Names match case-insensitively on HTML
 * elements and exactly on SVG and MathML. Bindings override static attributes
 * because Angular applies them after the element is created. A binding is never
 * reported as `missing` unless its literal value definitely removes the attribute.
 * Control flow does not affect the result.
 */
export function resolveAngularAttribute(element: Element, info: AngularElementInfo, name: string): AttributeResolution {
  const { bindings, statics } = sources(element, info, name);
  if (bindings.length > 0) {
    // Several bindings must agree; otherwise the runtime order decides the value.
    return combine(bindings.map((binding) => resolveBinding(element, binding)),
      bindings.map(({ span }) => span), bindings[0]!.expression);
  }
  if (statics.length === 0) return { state: "missing" };
  return combine(statics.map(({ value, span }) => ({ state: "known", value, span })), statics.map(({ span }) => span), "");
}

/**
 * Whether the rendered element has the attribute at all, whatever its value.
 * Rules that only test for an attribute's existence (such as `alt`) use this;
 * rules that need its value use `resolveAngularAttribute()`.
 */
export type PresenceResolution =
  | { readonly state: "present" | "absent"; readonly span?: OffsetSpan }
  | {
    readonly state: "unknown";
    readonly reason: UnresolvedReason;
    readonly span: OffsetSpan;
    readonly spans: readonly OffsetSpan[];
    readonly expression: string;
  };

type SourcePresence = PresenceResolution;

function bindingPresence(element: Element, binding: AngularBinding): SourcePresence {
  const unknown = (reason: UnresolvedReason): SourcePresence =>
    ({ state: "unknown", reason, span: binding.span, spans: [binding.span], expression: binding.expression });
  if (binding.kind !== "attribute" && element.tagName.includes("-")) return unknown("component-input");
  const { value } = binding;
  if (binding.kind === "attribute") {
    if (value.kind === "empty") return unknown("empty-expression");
    if (value.kind === "expression") return unknown("expression");
    // Angular removes the attribute for null/undefined and sets it for anything else.
    return value.value === null || value.value === undefined
      ? { state: "absent", span: binding.span }
      : { state: "present", span: binding.span };
  }
  if (binding.kind !== "property") return unknown("property-binding");
  const kind = reflection(element, binding);
  if (kind === "boolean") {
    if (value.kind === "literal" && value.value === true) return { state: "present", span: binding.span };
    if (value.kind === "literal" && value.value === false) return { state: "absent", span: binding.span };
    return unknown(value.kind === "empty" ? "empty-expression" : value.kind === "expression" ? "expression" : "property-literal");
  }
  if (kind !== undefined) {
    // String, integer and URL setters always write the attribute, even for null
    // ("null", "0"). A blank expression is left unknown because its compiled
    // behaviour is not modelled.
    return value.kind === "empty" ? unknown("empty-expression") : { state: "present", span: binding.span };
  }
  return unknown("property-binding");
}

/**
 * Resolve whether an attribute exists on the rendered element. Static sources
 * mean present. Bindings override them: an `[attr.x]` binding whose value may
 * be null, an unmodelled property, or bindings that disagree make the result
 * unknown. A property binding to a string-reflected attribute (`[alt]`,
 * `alt="{{ x }}"`) is present even though its value is unknown.
 */
export function resolveAngularPresence(element: Element, info: AngularElementInfo, name: string): PresenceResolution {
  const { bindings, statics } = sources(element, info, name);
  if (bindings.length === 0) return statics.length > 0 ? { state: "present", span: statics[0]!.span } : { state: "absent" };
  const results = bindings.map((binding) => bindingPresence(element, binding));
  const [first] = results;
  if (first!.state !== "unknown" && results.every((result) => result.state === first!.state)) return first!;
  const reasons = new Set(results.map((result) => result.state === "unknown" ? result.reason : "conflict"));
  const reason = reasons.size === 1 ? [...reasons][0]! : "conflict";
  const spans = bindings.map(({ span }) => span).sort((a, b) => a.start - b.start);
  const deciding = results.find((result) => result.state === "unknown");
  const expression = deciding?.state === "unknown" ? deciding.expression : bindings[0]!.expression;
  return { state: "unknown", reason, span: spans[0]!, spans, expression };
}

/** Which exclusion mechanisms a rule honours. `hidden` and `ariaHidden` apply to the element and its rendered ancestors. */
export interface ExclusionPolicy {
  readonly hidden: boolean;
  readonly ariaHidden: boolean;
  /** A `none`/`presentation` role on the element itself. */
  readonly presentationRole: boolean;
}

/**
 * Whether the mechanisms in `policy` remove the element: `hidden` or
 * `aria-hidden="true"` on the element or a rendered ancestor, or a
 * `none`/`presentation` role on the element itself. A boolean policy means
 * `hidden` and `aria-hidden` plus, when true, the presentation role. Any
 * definite exclusion wins; otherwise any unresolved value makes the result
 * unresolved. Other bindings, events and the markup of ng-container/ng-template
 * never affect the result. Rule-specific policy for unresolved results belongs
 * to each detector.
 */
export function resolveAngularExclusion(
  element: Element,
  elementInfo: AngularTemplate["elementInfo"],
  policy: boolean | ExclusionPolicy = true,
): ExclusionResolution {
  const { hidden, ariaHidden, presentationRole } = typeof policy === "boolean"
    ? { hidden: true, ariaHidden: true, presentationRole: policy }
    : policy;
  const causes: UnresolvedExclusionCause[] = [];
  let excluded = false;
  const check = (node: Element, info: AngularElementInfo, attribute: UnresolvedExclusionCause["attribute"],
    excludes: (value: string) => boolean) => {
    const resolution = resolveAngularAttribute(node, info, attribute);
    if (resolution.state === "known" && excludes(resolution.value)) excluded = true;
    else if (resolution.state === "unresolved") causes.push({ element: node, attribute, resolution });
  };

  for (let current: Node | null = element; current && "tagName" in current; current = current.parentNode) {
    const info = elementInfo.get(current);
    if (!info) throw new Error(`Missing Angular metadata for <${current.tagName}>.`);
    if (hidden) check(current, info, "hidden", () => true);
    if (ariaHidden) check(current, info, "aria-hidden", (value) => value.trim().toLowerCase() === "true");
    if (current === element && presentationRole) {
      check(current, info, "role", (value) => /^(none|presentation)$/i.test(value.trim()));
    }
  }
  if (excluded) return { state: "excluded" };
  if (causes.length === 0) return { state: "included" };
  return { state: "unresolved", causes, spans: causes.map(({ resolution }) => resolution.span) };
}
