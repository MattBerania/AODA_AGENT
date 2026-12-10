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
// Properties whose DOM setter writes the same-named attribute as a string.
const STRING_REFLECTED = new Set(["alt", "title"]);
// Properties whose DOM setter adds the attribute when true and removes it when false.
const BOOLEAN_REFLECTED = new Set(["hidden"]);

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
  if (STRING_REFLECTED.has(binding.name)) {
    // A null/undefined property renders as text such as "null"; keep it unresolved.
    return literal === null || literal === undefined
      ? unresolved("property-literal", binding)
      : { state: "known", value: String(literal), span: binding.span };
  }
  if (BOOLEAN_REFLECTED.has(binding.name)) {
    if (literal === true) return { state: "known", value: "", span: binding.span };
    if (literal === false) return { state: "missing", span: binding.span };
    return unresolved("property-literal", binding);
  }
  return unresolved("property-binding", binding);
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
 * Resolve one attribute from an Angular element's static attributes and
 * bindings without evaluating anything. Names match case-insensitively on HTML
 * elements and exactly on SVG and MathML. Bindings override static attributes
 * because Angular applies them after the element is created. A binding is never
 * reported as `missing` unless its literal value definitely removes the attribute.
 * Control flow does not affect the result.
 */
export function resolveAngularAttribute(element: Element, info: AngularElementInfo, name: string): AttributeResolution {
  const html = element.namespaceURI === HTML;
  const matches = (candidate: string) => html ? candidate.toLowerCase() === name.toLowerCase() : candidate === name;

  const bindings = info.bindings.filter((binding) =>
    binding.kind === "attribute" ? matches(binding.name)
      : (binding.kind === "property" || binding.kind === "two-way") &&
        (html ? normalized(binding.name) === normalized(name) : binding.name === name));
  if (bindings.length > 0) {
    // Several bindings must agree; otherwise the runtime order decides the value.
    return combine(bindings.map((binding) => resolveBinding(element, binding)),
      bindings.map(({ span }) => span), bindings[0]!.expression);
  }

  const statics: AngularStaticAttribute[] = info.attributes.filter((attribute) => matches(attribute.name));
  if (statics.length === 0) return { state: "missing" };
  return combine(statics.map(({ value, span }) => ({ state: "known", value, span })), statics.map(({ span }) => span), "");
}

/**
 * Whether `hidden` or `aria-hidden="true"` on the element or a rendered
 * ancestor, or (optionally) a `none`/`presentation` role on the element itself,
 * removes it from the accessibility tree. Any definite exclusion wins; otherwise
 * any unresolved value makes the result unresolved. Other bindings, events and
 * the markup of ng-container/ng-template never affect the result. Rule-specific
 * policy for unresolved results belongs to each detector.
 */
export function resolveAngularExclusion(
  element: Element,
  elementInfo: AngularTemplate["elementInfo"],
  includePresentationRole = true,
): ExclusionResolution {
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
    check(current, info, "hidden", () => true);
    check(current, info, "aria-hidden", (value) => value.trim().toLowerCase() === "true");
    if (current === element && includePresentationRole) {
      check(current, info, "role", (value) => /^(none|presentation)$/i.test(value.trim()));
    }
  }
  if (excluded) return { state: "excluded" };
  if (causes.length === 0) return { state: "included" };
  return { state: "unresolved", causes, spans: causes.map(({ resolution }) => resolution.span) };
}
