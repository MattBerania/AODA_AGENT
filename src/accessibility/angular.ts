import { html, type DefaultTreeAdapterMap, type Token } from "parse5";
import type * as Ng from "@angular/compiler" with { "resolution-mode": "import" };
import type { AngularCompiler } from "./angularCompiler";

type Element = DefaultTreeAdapterMap["element"];
type TextNode = DefaultTreeAdapterMap["textNode"];
type DocumentFragment = DefaultTreeAdapterMap["documentFragment"];
type ParentNode = DefaultTreeAdapterMap["parentNode"];

/** Zero-based UTF-16 offsets into the original template; the end is exclusive. */
export interface OffsetSpan {
  readonly start: number;
  readonly end: number;
}

export interface AngularStaticAttribute {
  readonly name: string;
  readonly value: string;
  readonly span: OffsetSpan;
  readonly valueSpan?: OffsetSpan;
}

export type AngularBindingKind = "property" | "attribute" | "class" | "style" | "animation" | "two-way";

/**
 * What the binding expression is, derived from its AST node types only; nothing
 * is evaluated. `literal` is a literal primitive, a signed number literal, or an
 * interpolation whose parts are all literals (rendered as Angular renders it).
 * `empty` is a blank expression such as `[alt]=""`, which is not the literal
 * `[alt]="''"`. Everything else is an `expression` whose value is unknown;
 * `nonNullish` marks array and object literals and interpolations, which can
 * never evaluate to `null` or `undefined`.
 */
export type AngularBindingValue =
  | { readonly kind: "literal"; readonly value: string | number | boolean | null | undefined }
  | { readonly kind: "empty" }
  | { readonly kind: "expression"; readonly nonNullish?: true };

export interface AngularBinding {
  /** Target name without its prefix: `[attr.aria-label]` is `aria-label`, `[class.on]` is `on`. */
  readonly name: string;
  readonly kind: AngularBindingKind;
  /** `alt="{{ expr }}"` rather than `[alt]="expr"`. */
  readonly interpolation: boolean;
  readonly unit: string | null;
  readonly expression: string;
  /** Parsed expression, kept for later static resolution. It is never evaluated. */
  readonly ast: Ng.AST;
  readonly value: AngularBindingValue;
  /**
   * An object-literal expression's entries, such as `[ngStyle]="{ color: c }"`,
   * with each value described as a binding value is. Keys are always static.
   */
  readonly entries?: readonly AngularMapEntry[];
  readonly span: OffsetSpan;
  readonly keySpan: OffsetSpan;
  readonly valueSpan?: OffsetSpan;
}

export interface AngularMapEntry {
  readonly key: string;
  readonly value: AngularBindingValue;
  /** The entry's value expression, quotes included for a string literal. */
  readonly span: OffsetSpan;
}

export interface AngularEvent {
  readonly name: string;
  readonly kind: "regular" | "animation" | "two-way";
  /** `window`, `document` or `body` for global listeners such as `(window:resize)`. */
  readonly target: string | null;
  readonly handler: string;
  readonly span: OffsetSpan;
  readonly keySpan: OffsetSpan;
  readonly handlerSpan: OffsetSpan;
}

/** A `#ref` reference or a `let-x` / microsyntax template variable. */
export interface AngularName {
  readonly name: string;
  readonly value: string;
  readonly span: OffsetSpan;
}

export interface AngularMarkup {
  /** Every static attribute in source order, including duplicates. */
  readonly attributes: readonly AngularStaticAttribute[];
  readonly bindings: readonly AngularBinding[];
  readonly events: readonly AngularEvent[];
  readonly references: readonly AngularName[];
  readonly variables: readonly AngularName[];
}

/**
 * How a non-rendered construct affects whether the content inside it renders.
 * Steps with the same `id` and `kind: "exclusive"` belong to one group, and at
 * most one of its branches renders. No other relationship implies exclusivity.
 */
export interface ControlFlowStep {
  readonly kind: "exclusive" | "conditional" | "repeated" | "fragment" | "container";
  readonly construct: "@if" | "@switch" | "@for" | "@defer" | "*ngIf" | "*ngFor" | "structural-directive" |
    "ng-template" | "ng-container" | "ng-content";
  /** Start offset of the construct. */
  readonly id: number;
  /** Branch index within an exclusive group. */
  readonly branch?: number;
  /** Exclusive groups: the number of branches. */
  readonly branches?: number;
  /**
   * Exclusive groups: one branch always renders (`@if` ending in `@else`,
   * `@switch` with `@default`). `@for`/`@empty` and `@defer` are not marked.
   */
  readonly exhaustive?: boolean;
  /** For example `@else if`, `@empty`, `*ngSwitchCase` or `ng-template`. */
  readonly label: string;
  readonly expression?: string;
  /** The construct's opening syntax, such as `@if (a) {` or the host element's start tag. */
  readonly span: OffsetSpan;
  /** Attributes and bindings on ng-template, ng-container, ng-content or a structural directive. */
  readonly markup?: AngularMarkup;
}

export interface AngularElementInfo extends AngularMarkup {
  readonly controlFlow: readonly ControlFlowStep[];
}

export interface AngularTextInfo {
  /** Interpolated text or an ICU expression; its rendered content is unknown. */
  readonly dynamic: boolean;
  readonly icu: boolean;
  readonly expression?: string;
  /** Interpolated text only: the literal text around the interpolations, which always renders. */
  readonly staticText?: string;
  /** Interpolated text only: the whole text's value, as for an interpolated binding. */
  readonly value?: AngularBindingValue;
  readonly controlFlow: readonly ControlFlowStep[];
}

export interface AngularLetDeclaration {
  readonly name: string;
  readonly expression: string;
  readonly span: OffsetSpan;
  readonly controlFlow: readonly ControlFlowStep[];
}

/** An `<ng-content>` slot. Projected content comes from the parent component and is not visible here. */
export interface AngularProjectionSlot {
  readonly selector: string;
  readonly span: OffsetSpan;
  /** Nearest rendered ancestor, or null at the template root. */
  readonly parent: Element | null;
  readonly controlFlow: readonly ControlFlowStep[];
}

/**
 * An `ng-container` that a directive may fill with content that is not in its
 * children, such as `*ngTemplateOutlet`, `[ngComponentOutlet]` or another
 * directive: it has input bindings, or hosts a structural directive other
 * than `*ngIf` and `*ngFor`. Its rendered content is not visible here.
 */
export interface AngularContentOutlet {
  /** The ng-container's start tag. */
  readonly span: OffsetSpan;
  /** Nearest rendered ancestor, or null at the template root. */
  readonly parent: Element | null;
  readonly controlFlow: readonly ControlFlowStep[];
}

export interface AngularParseIssue {
  readonly message: string;
  readonly span: OffsetSpan;
}

/**
 * The template as parse5-shaped nodes, so existing detectors can read it.
 * Only rendered elements (native and custom component hosts) and text become
 * nodes. ng-container, ng-template, ng-content and control-flow blocks are
 * recorded as control-flow steps on the nodes they contain. A native
 * `<template>` element is a node, but its inert content is not. `attrs` holds
 * only static attributes; bindings and events live in `elementInfo`.
 */
export interface AngularTemplate {
  /** The template text that every span indexes. */
  readonly source: string;
  /**
   * The template declares a stylesheet: Angular moves `<style>` elements and
   * `<link rel="stylesheet">` with a relative URL into the component's styles,
   * so they are not elements here. Other stylesheet links stay elements.
   */
  readonly stylesheets: boolean;
  readonly fragment: DocumentFragment;
  /** Rendered elements in source order. Each source element appears exactly once. */
  readonly elements: readonly Element[];
  readonly elementInfo: WeakMap<Element, AngularElementInfo>;
  readonly textInfo: WeakMap<TextNode, AngularTextInfo>;
  readonly letDeclarations: readonly AngularLetDeclaration[];
  readonly projectionSlots: readonly AngularProjectionSlot[];
  readonly contentOutlets: readonly AngularContentOutlet[];
  readonly warnings: readonly AngularParseIssue[];
}

export type AngularParseResult =
  | { readonly status: "parsed"; readonly template: AngularTemplate }
  | { readonly status: "invalid"; readonly errors: readonly AngularParseIssue[] };

/** Zero-based line and UTF-16 character for an offset. `\r\n`, `\r` and `\n` end lines, as in VS Code. */
export function createLineMap(source: string): (offset: number) => { line: number; character: number } {
  const starts = [0];
  for (let index = 0; index < source.length; index++) {
    const code = source.charCodeAt(index);
    if (code === 13 && source.charCodeAt(index + 1) === 10) index++;
    if (code === 13 || code === 10) starts.push(index + 1);
  }
  return (offset) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return { line: low, character: offset - starts[low]! };
  };
}

/** Angular writes namespaced names as `:svg:path`. */
function splitName(name: string): [string | undefined, string] {
  const match = /^:([^:]+):(.+)$/.exec(name);
  return match ? [match[1], match[2]!] : [undefined, name];
}

const attributeName = (name: string) => {
  const [prefix, local] = splitName(name);
  return prefix ? `${prefix}:${local}` : local;
};

const span = (source: Ng.ParseSourceSpan): OffsetSpan => ({ start: source.start.offset, end: source.end.offset });
// Angular skips leading whitespace in `start`; text keeps its full extent.
const fullSpan = (source: Ng.ParseSourceSpan): OffsetSpan => ({ start: source.fullStart.offset, end: source.end.offset });

class TemplateAdapter implements Ng.TmplAstVisitor<void> {
  readonly fragment: DocumentFragment = { nodeName: "#document-fragment", childNodes: [] };
  readonly elements: Element[] = [];
  readonly elementInfo = new WeakMap<Element, AngularElementInfo>();
  readonly textInfo = new WeakMap<TextNode, AngularTextInfo>();
  readonly letDeclarations: AngularLetDeclaration[] = [];
  readonly projectionSlots: AngularProjectionSlot[] = [];
  readonly contentOutlets: AngularContentOutlet[] = [];
  private parent: ParentNode = this.fragment;
  private path: ControlFlowStep[] = [];
  /** Furthest end offset of nodes created in the current element, for implicitly closed elements. */
  private furthest = 0;
  private readonly bindingKinds: ReadonlyMap<number, AngularBindingKind>;
  private readonly eventKinds: ReadonlyMap<number, AngularEvent["kind"]>;
  private readonly position: ReturnType<typeof createLineMap>;

  constructor(private readonly ng: AngularCompiler, private readonly source: string) {
    const { BindingType, ParsedEventType } = ng;
    this.bindingKinds = new Map([
      [BindingType.Property, "property"], [BindingType.Attribute, "attribute"], [BindingType.Class, "class"],
      [BindingType.Style, "style"], [BindingType.Animation, "animation"], [BindingType.TwoWay, "two-way"],
    ]);
    this.eventKinds = new Map([
      [ParsedEventType.Regular, "regular"], [ParsedEventType.Animation, "animation"], [ParsedEventType.TwoWay, "two-way"],
    ]);
    this.position = createLineMap(source);
  }

  visitAll(nodes: readonly Ng.TmplAstNode[]): void {
    for (const node of nodes) node.visit(this);
  }

  /** parse5 locations are one-based. */
  private location({ start, end }: OffsetSpan): Token.Location {
    const from = this.position(start);
    const to = this.position(end);
    return {
      startOffset: start, startLine: from.line + 1, startCol: from.character + 1,
      endOffset: end, endLine: to.line + 1, endCol: to.character + 1,
    };
  }

  private expression(ast: Ng.AST | null | undefined): string | undefined {
    return ast instanceof this.ng.ASTWithSource ? ast.source ?? undefined : undefined;
  }

  private literal(ast: Ng.AST): Extract<AngularBindingValue, { kind: "literal" }> | undefined {
    const { LiteralPrimitive, Unary } = this.ng;
    if (ast instanceof LiteralPrimitive) {
      const value: unknown = ast.value;
      if (value === null || value === undefined || ["string", "number", "boolean"].includes(typeof value)) {
        return { kind: "literal", value: value as string | number | boolean | null | undefined };
      }
      return undefined;
    }
    // `-1` parses as a unary operator applied to the literal 1.
    if (ast instanceof Unary && ast.expr instanceof LiteralPrimitive && typeof ast.expr.value === "number") {
      if (ast.operator === "-") return { kind: "literal", value: -ast.expr.value };
      if (ast.operator === "+") return { kind: "literal", value: ast.expr.value };
    }
    return undefined;
  }

  private bindingValue(ast: Ng.AST): AngularBindingValue {
    if (ast instanceof this.ng.EmptyExpr) return { kind: "empty" };
    const literal = this.literal(ast);
    if (literal) return literal;
    if (ast instanceof this.ng.Interpolation) {
      const parts = ast.expressions.map((expression) => this.literal(expression));
      if (parts.every((part) => part !== undefined)) {
        // Angular renders null and undefined as empty text in interpolation.
        const value = ast.strings.reduce((text, string, index) => {
          const part = parts[index - 1]?.value;
          return text + (index === 0 || part === null || part === undefined ? "" : String(part)) + string;
        }, "");
        return { kind: "literal", value };
      }
    }
    const { LiteralArray, LiteralMap, Interpolation } = this.ng;
    return ast instanceof LiteralArray || ast instanceof LiteralMap || ast instanceof Interpolation
      ? { kind: "expression", nonNullish: true }
      : { kind: "expression" };
  }

  private markup(
    attributes: readonly Ng.TmplAstTextAttribute[],
    inputs: readonly Ng.TmplAstBoundAttribute[],
    outputs: readonly Ng.TmplAstBoundEvent[],
    references: readonly Ng.TmplAstReference[] = [],
    variables: readonly Ng.TmplAstVariable[] = [],
  ): AngularMarkup {
    return {
      attributes: attributes.map((attribute) => ({
        name: attributeName(attribute.name),
        value: attribute.value,
        span: span(attribute.sourceSpan),
        ...(attribute.valueSpan ? { valueSpan: span(attribute.valueSpan) } : {}),
      })),
      bindings: inputs.map((input) => {
        const ast = input.value instanceof this.ng.ASTWithSource ? input.value.ast : input.value;
        const kind = this.bindingKinds.get(input.type);
        if (!kind) throw new Error(`Unexpected Angular binding type ${input.type} on ${input.name}.`);
        return {
          name: input.name,
          kind,
          interpolation: ast instanceof this.ng.Interpolation,
          unit: input.unit,
          expression: this.expression(input.value) ?? "",
          ast,
          value: this.bindingValue(ast),
          ...(ast instanceof this.ng.LiteralMap ? {
            entries: ast.keys.map(({ key }, index) => {
              const value = ast.values[index]!;
              return { key, value: this.bindingValue(value), span: { start: value.sourceSpan.start, end: value.sourceSpan.end } };
            }),
          } : {}),
          span: span(input.sourceSpan),
          keySpan: span(input.keySpan),
          ...(input.valueSpan ? { valueSpan: span(input.valueSpan) } : {}),
        };
      }),
      events: outputs.map((output) => {
        const kind = this.eventKinds.get(output.type);
        if (!kind) throw new Error(`Unexpected Angular event type ${output.type} on ${output.name}.`);
        return {
          name: output.name,
          kind,
          target: output.target,
          handler: this.expression(output.handler) ?? "",
          span: span(output.sourceSpan),
          keySpan: span(output.keySpan),
          handlerSpan: span(output.handlerSpan),
        };
      }),
      references: references.map((reference) => ({ name: reference.name, value: reference.value, span: span(reference.sourceSpan) })),
      variables: variables.map((variable) => ({ name: variable.name, value: variable.value, span: span(variable.sourceSpan) })),
    };
  }

  private within(steps: readonly ControlFlowStep[], children: readonly Ng.TmplAstNode[]): void {
    const saved = this.path;
    this.path = [...saved, ...steps];
    try {
      this.visitAll(children);
    } finally {
      this.path = saved;
    }
  }

  private append(node: Element | TextNode, end: number): void {
    node.parentNode = this.parent;
    this.parent.childNodes.push(node);
    this.furthest = Math.max(this.furthest, end);
  }

  visitElement(element: Ng.TmplAstElement): void {
    if (element.name === "ng-container") {
      const opening = span(element.startSourceSpan);
      // A `*directive` on the container is the innermost step and shares its start offset.
      const host = this.path.at(-1);
      const structural = host?.id === opening.start && host.construct === "structural-directive";
      if (element.inputs.length > 0 || structural) {
        this.contentOutlets.push({
          span: opening, controlFlow: this.path,
          parent: this.parent === this.fragment ? null : this.parent as Element,
        });
      }
      this.within([{
        kind: "container", construct: "ng-container", id: opening.start, label: "ng-container",
        span: opening,
        markup: this.markup(element.attributes, element.inputs, element.outputs, element.references),
      }], element.children);
      return;
    }
    const [prefix, local] = splitName(element.name);
    const namespaceURI = prefix === "svg" ? html.NS.SVG : prefix === "math" ? html.NS.MATHML : html.NS.HTML;
    // Browsers lowercase HTML element names when Angular creates them; SVG and MathML keep their case.
    const tagName = namespaceURI === html.NS.HTML ? local.toLowerCase() : local;
    const attrs: Token.Attribute[] = [];
    const attributeLocations: Record<string, Token.Location> = {};
    for (const attribute of element.attributes) {
      // parse5 lowercases HTML attribute names; Angular keeps the source spelling.
      const name = namespaceURI === html.NS.HTML ? attributeName(attribute.name).toLowerCase() : attributeName(attribute.name);
      // parse5 keeps the first of duplicate attributes; Angular keeps both.
      if (attrs.some((existing) => existing.name === name)) continue;
      attrs.push({ name, value: attribute.value });
      attributeLocations[name] = this.location(span(attribute.sourceSpan));
    }
    const startTag = span(element.startSourceSpan);
    // A self-closing tag reports its start tag as the end span; it has no closing tag.
    const endTag = element.endSourceSpan && element.endSourceSpan.start.offset !== startTag.start
      ? span(element.endSourceSpan)
      : undefined;
    const node: Element = {
      nodeName: tagName, tagName, attrs, namespaceURI, parentNode: null, childNodes: [],
      sourceCodeLocation: {
        ...this.location(span(element.sourceSpan)),
        startTag: this.location(startTag),
        ...(endTag ? { endTag: this.location(endTag) } : {}),
        attrs: attributeLocations,
      },
    };
    this.append(node, element.sourceSpan.end.offset);
    this.elements.push(node);
    this.elementInfo.set(node, {
      ...this.markup(element.attributes, element.inputs, element.outputs, element.references),
      controlFlow: this.path,
    });

    const savedParent = this.parent;
    const savedFurthest = this.furthest;
    this.parent = node;
    this.furthest = 0;
    try {
      // A native <template> is inert: Angular's renderer appends its children to `template.content`, and the
      // HTML route skips that content too. The element itself, with its attributes, still renders.
      if (!(namespaceURI === html.NS.HTML && tagName === "template")) this.visitAll(element.children);
    } finally {
      this.parent = savedParent;
    }
    // An implicitly closed element (`<p>one<p>two`) has a span covering only its start tag.
    const end = Math.max(element.sourceSpan.end.offset, this.furthest);
    if (end > element.sourceSpan.end.offset) {
      node.sourceCodeLocation = { ...node.sourceCodeLocation!, ...this.location({ start: startTag.start, end }) };
    }
    this.furthest = Math.max(savedFurthest, end);
  }

  visitTemplate(template: Ng.TmplAstTemplate): void {
    const opening = span(template.startSourceSpan);
    if (template.templateAttrs.length === 0) {
      this.within([{
        kind: "fragment", construct: "ng-template", id: opening.start, label: "ng-template", span: opening,
        markup: this.markup(template.attributes, template.inputs, template.outputs, template.references, template.variables),
      }], template.children);
      return;
    }
    // `*directive` desugars to a Template that shares its host's attribute arrays.
    // Only the host child is visited, so its attributes are read exactly once.
    const literal = template.templateAttrs.filter((attribute) => attribute instanceof this.ng.TmplAstTextAttribute);
    const bound = template.templateAttrs.filter((attribute) => attribute instanceof this.ng.TmplAstBoundAttribute);
    // Microsyntax names extend the directive name (ngFor, ngForOf), so the shortest is the directive.
    const key = template.templateAttrs.map((attribute) => attribute.name).sort((a, b) => a.length - b.length)[0]!;
    // `*ngFor="let x of items"` binds `ngForOf`; the key `ngFor` has no expression.
    const keyBinding = bound.find((attribute) => attribute.name === (key === "ngFor" ? "ngForOf" : key));
    const expression = keyBinding ? this.expression(keyBinding.value) : undefined;
    const markup = this.markup(literal, bound, [], [], template.variables);
    const [kind, construct] = key === "ngIf" ? ["conditional", "*ngIf"] as const
      : key === "ngFor" ? ["repeated", "*ngFor"] as const
      : ["fragment", "structural-directive"] as const;
    this.within([{
      kind, construct, id: opening.start, label: `*${key}`, span: opening, markup,
      ...(expression !== undefined ? { expression } : {}),
    }], template.children);
  }

  visitContent(content: Ng.TmplAstContent): void {
    const slot = span(content.sourceSpan);
    this.projectionSlots.push({
      selector: content.selector, span: slot, controlFlow: this.path,
      parent: this.parent === this.fragment ? null : this.parent as Element,
    });
    // Fallback content renders only when nothing is projected.
    this.within([{
      kind: "conditional", construct: "ng-content", id: slot.start, label: "ng-content", span: slot,
      markup: this.markup(content.attributes, [], []),
    }], content.children);
  }

  private text(value: string, extent: OffsetSpan, info: Omit<AngularTextInfo, "controlFlow">): void {
    const node: TextNode = { nodeName: "#text", value, parentNode: null, sourceCodeLocation: this.location(extent) };
    this.append(node, extent.end);
    this.textInfo.set(node, { ...info, controlFlow: this.path });
  }

  visitText(text: Ng.TmplAstText): void {
    this.text(text.value, fullSpan(text.sourceSpan), { dynamic: false, icu: false });
  }

  visitBoundText(text: Ng.TmplAstBoundText): void {
    const extent = fullSpan(text.sourceSpan);
    const expression = this.expression(text.value);
    const ast = text.value instanceof this.ng.ASTWithSource ? text.value.ast : text.value;
    this.text(this.source.slice(extent.start, extent.end), extent, {
      dynamic: true, icu: false, ...(expression !== undefined ? { expression } : {}),
      ...(ast instanceof this.ng.Interpolation ? { staticText: ast.strings.join(""), value: this.bindingValue(ast) } : {}),
    });
  }

  visitIcu(icu: Ng.TmplAstIcu): void {
    const extent = fullSpan(icu.sourceSpan);
    this.text(this.source.slice(extent.start, extent.end), extent, { dynamic: true, icu: true });
  }

  private exclusive(
    construct: "@if" | "@switch" | "@for" | "@defer",
    block: Ng.TmplAstBlockNode,
    branches: readonly { node: Ng.TmplAstBlockNode & { children: Ng.TmplAstNode[] }; label: string; expression?: string; extra?: ControlFlowStep }[],
    exhaustive = false,
  ): void {
    const id = block.sourceSpan.start.offset;
    branches.forEach(({ node, label, expression, extra }, branch) => {
      const step: ControlFlowStep = {
        kind: "exclusive", construct, id, branch, branches: branches.length, exhaustive, label, span: span(node.startSourceSpan),
        ...(expression !== undefined ? { expression } : {}),
      };
      this.within(extra ? [step, extra] : [step], node.children);
    });
  }

  visitIfBlock(block: Ng.TmplAstIfBlock): void {
    this.exclusive("@if", block, block.branches.map((branch, index) => {
      const expression = this.expression(branch.expression);
      return {
        node: branch,
        label: index === 0 ? "@if" : branch.expression ? "@else if" : "@else",
        ...(expression !== undefined ? { expression } : {}),
      };
    }), block.branches.length > 1 && !block.branches.at(-1)!.expression);
  }

  visitSwitchBlock(block: Ng.TmplAstSwitchBlock): void {
    this.exclusive("@switch", block, block.cases.map((branch) => {
      const expression = this.expression(branch.expression);
      return { node: branch, label: branch.expression ? "@case" : "@default", ...(expression !== undefined ? { expression } : {}) };
    }), block.cases.some((branch) => !branch.expression));
  }

  visitForLoopBlock(block: Ng.TmplAstForLoopBlock): void {
    const expression = this.expression(block.expression);
    const repeated: ControlFlowStep = {
      kind: "repeated", construct: "@for", id: block.sourceSpan.start.offset, label: "@for",
      span: span(block.startSourceSpan), ...(expression !== undefined ? { expression } : {}),
    };
    this.exclusive("@for", block, [
      { node: block, label: "@for", ...(expression !== undefined ? { expression } : {}), extra: repeated },
      ...(block.empty ? [{ node: block.empty, label: "@empty" }] : []),
    ]);
  }

  visitDeferredBlock(block: Ng.TmplAstDeferredBlock): void {
    this.exclusive("@defer", block, [
      { node: block, label: "@defer" },
      ...(block.placeholder ? [{ node: block.placeholder, label: "@placeholder" }] : []),
      ...(block.loading ? [{ node: block.loading, label: "@loading" }] : []),
      ...(block.error ? [{ node: block.error, label: "@error" }] : []),
    ]);
  }

  visitLetDeclaration(declaration: Ng.TmplAstLetDeclaration): void {
    this.letDeclarations.push({
      name: declaration.name, expression: this.expression(declaration.value) ?? "",
      span: span(declaration.sourceSpan), controlFlow: this.path,
    });
  }

  // Unknown blocks are reported as parse errors, so they never reach traversal.
  visitUnknownBlock(): void {}

  // These nodes are read through their owners and never appear in a children list.
  private unexpected(kind: string): never {
    throw new Error(`Unexpected Angular template node during traversal: ${kind}.`);
  }
  visitVariable(): void { this.unexpected("Variable"); }
  visitReference(): void { this.unexpected("Reference"); }
  visitTextAttribute(): void { this.unexpected("TextAttribute"); }
  visitBoundAttribute(): void { this.unexpected("BoundAttribute"); }
  visitBoundEvent(): void { this.unexpected("BoundEvent"); }
  visitDeferredTrigger(): void { this.unexpected("DeferredTrigger"); }
  visitDeferredBlockPlaceholder(): void { this.unexpected("DeferredBlockPlaceholder"); }
  visitDeferredBlockError(): void { this.unexpected("DeferredBlockError"); }
  visitDeferredBlockLoading(): void { this.unexpected("DeferredBlockLoading"); }
  visitSwitchBlockCase(): void { this.unexpected("SwitchBlockCase"); }
  visitForLoopBlockEmpty(): void { this.unexpected("ForLoopBlockEmpty"); }
  visitIfBlockBranch(): void { this.unexpected("IfBlockBranch"); }
}

/**
 * Parse an external Angular template with `parseTemplate()`. Parsing reads the
 * template text only; no application code is compiled or executed.
 */
export function parseAngularTemplate(ng: AngularCompiler, source: string, fileUri: string): AngularParseResult {
  // Whitespace is preserved so every text node keeps its original source span.
  const parsed = ng.parseTemplate(source, fileUri, { preserveWhitespaces: true });
  const errors: AngularParseIssue[] = [];
  const warnings: AngularParseIssue[] = [];
  for (const error of parsed.errors ?? []) {
    const issue = { message: error.msg.split(/\r?\n/, 1)[0]!, span: span(error.span) };
    (error.level === ng.ParseErrorLevel.ERROR ? errors : warnings).push(issue);
  }
  if (errors.length > 0) return { status: "invalid", errors };

  const adapter = new TemplateAdapter(ng, source);
  adapter.visitAll(parsed.nodes);
  return {
    status: "parsed",
    template: {
      source,
      stylesheets: parsed.styles.length > 0 || parsed.styleUrls.length > 0,
      fragment: adapter.fragment,
      elements: adapter.elements,
      elementInfo: adapter.elementInfo,
      textInfo: adapter.textInfo,
      letDeclarations: adapter.letDeclarations,
      projectionSlots: adapter.projectionSlots,
      contentOutlets: adapter.contentOutlets,
      warnings,
    },
  };
}
