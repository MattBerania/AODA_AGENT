import { parse, type DefaultTreeAdapterMap } from "parse5";
import type { AccessibilityIssue, ScanOutcome, CoverageNotice, ScanOptions, TemplateClassification } from "../types/accessibility";
import { createLineMap, parseAngularTemplate } from "./angular";
import type { AngularCompilerState } from "./angularCompiler";
import { analyzeAngularTemplate, ANGULAR_RULE_IDS } from "./angularDetectors";
import { createIssueCollector, IMAGE_TEXT_ALTERNATIVE_MESSAGE, imageLacksTextAlternative, NAMING_ATTRIBUTES } from "./detectorCore";
import { readInlineContrast } from "./inlineContrast";
import { INLINE_TEXT_CONTRAST_RULE_ID } from "./rules";
import { hasUnsupportedRazorText, prepareRazor } from "./razor";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
const htmlNamespace = "http://www.w3.org/1999/xhtml";

/** Collect source-backed elements; template contents are inert and excluded. */
function elements(root: Node): Element[] {
  const result: Element[] = [];
  const pending: Node[] = [root];
  while (pending.length > 0) {
    const node = pending.pop()!;
    if ("tagName" in node) result.push(node);
    if ("childNodes" in node) {
      for (const child of node.childNodes) pending.push(child);
    }
  }
  return result;
}

/**
 * This is a Razor safety gate, not a Razor parser. Accept quoted simple attribute
 * expressions, email literals in markup, and (in Razor files) dotted Model text.
 * Other @ occurrences still skip the file. Accepted spans never change parsing.
 */
function hasUnsupportedRazor(source: string, nodes: Element[], isRazor: boolean, isHtml: boolean): boolean {
  if (!isRazor || !source.includes("@")) return false;
  const spans: { start: number; end: number }[] = [];
  for (const node of nodes) {
    for (const location of Object.values(node.sourceCodeLocation?.attrs ?? {})) {
      const attribute = source.slice(location.startOffset, location.endOffset);
      if (/^[^\s=@]+\s*=\s*(["'])@[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*\1$/.test(attribute)) {
        spans.push({ start: location.startOffset, end: location.endOffset });
      } else {
        const quoted = /^[^\s=@]+\s*=\s*(["'])([\s\S]*)\1$/.exec(attribute);
        if (quoted && !hasUnsupportedRazorText(quoted[2]!)) {
          spans.push({ start: location.startOffset, end: location.endOffset });
        }
      }
    }
    // HTML style blocks can contain CSS at-rules. Their contents are opaque to
    // the structural checks. Razor style blocks retain the existing safety gate.
    const { startTag, endTag } = node.sourceCodeLocation ?? {};
    if (isHtml && node.namespaceURI === htmlNamespace && node.tagName === "style" && startTag && endTag) {
      spans.push({ start: startTag.endOffset, end: endTag.startOffset });
      continue;
    }
    // Never classify C#, JavaScript, CSS, inert markup or foreign content as
    // ordinary markup text, even when it happens to contain an email/property.
    let ancestor: Node | null = node;
    let markupText = true;
    while (ancestor && "tagName" in ancestor) {
      if (ancestor.namespaceURI !== "http://www.w3.org/1999/xhtml" ||
        ["script", "style", "template", "xmp", "iframe", "noembed", "noframes", "plaintext"].includes(ancestor.tagName)) {
        markupText = false;
        break;
      }
      ancestor = ancestor.parentNode;
    }
    if (!markupText) continue;
    for (const child of node.childNodes) {
      if (!("value" in child) || !child.sourceCodeLocation) continue;
      const location = child.sourceCodeLocation;
      const text = source.slice(location.startOffset, location.endOffset);
      // An explicit HTML parent avoids accepting standalone directives/C# text.
      if (!hasUnsupportedRazorText(text, isRazor && !!node.sourceCodeLocation?.startTag)) {
        spans.push({ start: location.startOffset, end: location.endOffset });
      }
    }
  }
  spans.sort((a, b) => a.start - b.start);
  let end = 0;
  for (const span of spans) {
    if (source.slice(end, span.start).includes("@")) return true;
    end = span.end;
  }
  return source.slice(end).includes("@");
}

function hasStylesheet(node: Element): boolean {
  return node.tagName === "style" || (node.tagName === "link" && node.attrs.some(({ name, value }) =>
    name === "rel" && value.toLowerCase().split(/[\t\r\n\f ]+/).includes("stylesheet")));
}

function findInlineContrast(source: string, paragraph: Element) {
  const style = paragraph.sourceCodeLocation?.attrs?.style;
  if (!style || paragraph.childNodes.some(child => "tagName" in child) ||
      !paragraph.childNodes.some(child => "value" in child && child.value.trim() !== "")) return;

  // Ancestor styling can affect visibility or compositing. Leave it for review.
  for (let parent = paragraph.parentNode; parent && "tagName" in parent; parent = parent.parentNode) {
    if (parent.attrs.some(attr => attr.name === "style")) return;
  }

  const contrast = readInlineContrast(source.slice(style.startOffset, style.endOffset));
  if (!contrast || contrast.ratio >= 3) return;

  const startOffset = style.startOffset + contrast.foreground.offset;
  const length = contrast.foreground.value.length;
  // Count from the attribute's parse5 position using the raw source, including CRLF.
  const prefixLines = source.slice(style.startOffset, startOffset).split(/\r\n|\r|\n/);
  const line = style.startLine + prefixLines.length - 1;
  const col = (prefixLines.length === 1 ? style.startCol : 1) + prefixLines.at(-1)!.length;
  const rounded = contrast.ratio.toFixed(2);
  const ratio = rounded === "3.00" ? String(contrast.ratio) : rounded;
  return {
    location: { startOffset, endOffset: startOffset + length, startLine: line, endLine: line,
      startCol: col, endCol: col + length },
    message: `Declared foreground ${contrast.foreground.value} on background ${contrast.background} measures ${ratio}:1. `,
  };
}

function isExcluded(node: Element, includePresentationRole = true): boolean {
  let current: Node | null = node;
  while (current && "tagName" in current) {
    if (current.attrs.some(({ name, value }) =>
      name === "hidden" ||
      (name === "aria-hidden" && value.trim().toLowerCase() === "true") ||
      name === "runat" || name.startsWith("asp-"),
    )) return true;
    current = current.parentNode;
  }
  return includePresentationRole && node.attrs.some(({ name, value }) =>
    name === "role" && /^(none|presentation)$/i.test(value.trim()),
  );
}

function hasNamingAttribute(node: Element): boolean {
  return node.attrs.some(({ name, value }) =>
    NAMING_ATTRIBUTES.includes(name) && value.trim() !== "",
  );
}

/** True means recognized naming OR uncertainty: neither warrants an error. */
function buttonMayHaveName(button: Element, nodes: Element[]): boolean {
  if (hasNamingAttribute(button)) return true;
  // HTML buttons are labelable. Defer label-content validation for this increment.
  const id = button.attrs.find(({ name }) => name === "id")?.value;
  if (id && nodes.some((node) => node.tagName === "label" &&
    node.attrs.some(({ name, value }) => name === "for" && value === id))) return true;
  let parent = button.parentNode;
  while (parent && "tagName" in parent) {
    if (parent.tagName === "label") return true;
    parent = parent.parentNode;
  }
  return mayHaveNameFromContent(button);
}

/** Shared conservative naming check for native buttons and hyperlinks. */
function mayHaveNameFromContent(element: Element, ignoredControl?: Element): boolean {
  if (hasNamingAttribute(element)) return true;
  // An unclosed element or changed/dynamic semantics is outside this subset.
  if (!element.sourceCodeLocation?.endTag || element.attrs.some(({ name }) => name === "role")) return true;
  const pending: Node[] = [element];
  while (pending.length > 0) {
    const node = pending.pop()!;
    // A wrapped field's value/options are not text supplied by its label.
    if (node === ignoredControl) continue;
    // A supported Razor expression remains in text unchanged. Nonblank text
    // may therefore be a runtime name, not proof that the runtime name is valid.
    if ("value" in node && node.value.trim() !== "") return true;
    if (!("tagName" in node)) continue;
    if (["script", "style", "template"].includes(node.tagName)) continue;
    // Tag Helpers/server controls and dynamic attributes may generate names or
    // alter visibility. They are uncertain, not confirmed empty content.
    // A simple dynamic href changes the destination, not the naming content.
    if (node.attrs.some(({ name, value }) =>
      name === "runat" || name.startsWith("asp-") ||
      (value.includes("@") && !(node === element && node.tagName === "a" && name === "href")),
    )) return true;
    // Presentation roles remove semantics, not the text of a nested span.
    if (isExcluded(node, false)) continue;
    if (node.namespaceURI !== "http://www.w3.org/1999/xhtml" || node.tagName.includes("-")) return true;
    if (["input", "select", "textarea", "object", "iframe", "canvas", "audio", "video"].includes(node.tagName)) return true;
    if (node.tagName === "img" && isExcluded(node)) continue;
    if (node !== element && hasNamingAttribute(node)) return true;
    if (node.tagName === "img") {
      const alt = node.attrs.find(({ name }) => name === "alt");
      // Missing alt has possible filename fallback; the image rule handles it.
      if (!alt || alt.value.trim() !== "") return true;
      continue;
    }
    for (const child of node.childNodes) pending.push(child);
  }
  return false;
}

function isSupportedFormControl(node: Element): boolean {
  if (node.tagName === "select" || node.tagName === "textarea") return true;
  if (node.tagName !== "input") return false;
  const type = node.attrs.find(({ name }) => name === "type")?.value.toLowerCase() ?? "text";
  // Button inputs have different naming rules and remain outside this subset.
  return ["", "text", "password", "email", "search", "tel", "url", "number",
    "checkbox", "radio", "file", "range", "color", "date", "datetime-local",
    "month", "time", "week"].includes(type);
}

/** Recognize a name or uncertainty before reporting a supported field. */
function formControlMayHaveName(control: Element, nodes: Element[], labels: Element[]): boolean {
  if (hasNamingAttribute(control)) return true;
  let current: Node | null = control;
  while (current && "tagName" in current) {
    if (current.tagName.includes("-") || current.attrs.some(({ name, value }) =>
      (current === control && name === "role") || value.includes("@"),
    )) return true;
    current = current.parentNode;
  }

  const id = control.attrs.find(({ name }) => name === "id")?.value;
  // Duplicate IDs and runtime label targets prevent a definite association.
  if (id && nodes.filter((node) => node.attrs.some(({ name, value }) =>
    name === "id" && value === id,
  )).length > 1) return true;

  for (const label of labels) {
    const target = label.attrs.find(({ name }) => name === "for")?.value;
    if (target?.includes("@")) return true;
    let associated = target !== undefined && id !== undefined && target === id && id !== "";
    if (target === undefined) {
      let ancestor = control.parentNode;
      while (ancestor && "tagName" in ancestor) {
        if (ancestor === label) {
          associated = true;
          break;
        }
        ancestor = ancestor.parentNode;
      }
    }
    if (!associated) continue;
    // Hidden/server-generated label text is conservatively unresolved.
    if (isExcluded(label, false) || mayHaveNameFromContent(label, control)) return true;
  }
  return false;
}

/**
 * Source-based accessibility checks on supported static markup.
 * Positions refer to the original source using UTF-16 editor coordinates.
 */
function hasDescendantTag(root: Element, tagName: string): boolean {
  const pending: Node[] = [...root.childNodes];
  while (pending.length > 0) {
    const node = pending.pop()!;
    if (!("tagName" in node)) continue;
    if (node.tagName === tagName) return true;
    for (const child of node.childNodes) pending.push(child);
  }
  return false;
}

function hasCaptionsTrack(video: Element): boolean {
  const pending: Node[] = [...video.childNodes];
  while (pending.length > 0) {
    const node = pending.pop()!;
    if (!("tagName" in node)) continue;
    if (
      node.tagName === "track" &&
      node.attrs.some(({ name, value }) => name === "kind" && value.trim().toLowerCase() === "captions")
    ) {
      return true;
    }
    for (const child of node.childNodes) pending.push(child);
  }
  return false;
}

function isNativelyFocusable(node: Element): boolean {
  if (node.attrs.some(({ name }) => name === "disabled")) return false;
  if (["button", "select", "textarea", "iframe"].includes(node.tagName)) return true;
  if (node.tagName === "input") {
    const type = node.attrs.find(({ name }) => name === "type")?.value.trim().toLowerCase();
    return type !== "hidden";
  }
  if (node.tagName === "a") {
    return node.attrs.some(({ name }) => name === "href");
  }
  return false;
}

/**
- Source-based accessibility checks on supported static markup.
- Positions refer to the original source using UTF-16 editor coordinates.
 */
function analyzeSource(source: string, fileUri: string): ScanOutcome {
  // Mask only Razor files. The copy has the original length and line endings,
  // so parser locations and occurrence IDs still refer to the original source.
  const path = fileUri.split(/[?#]/, 1)[0]!;
  const isRazor = /\.cshtml$/i.test(path);
  const isHtml = /\.html$/i.test(path);
  const prepared = isRazor ? prepareRazor(source) : { source, dynamicOutput: false };
  const analysisSource = prepared.source;
  const notices: CoverageNotice[] = [];
  const unreliableTags: number[] = [];
  const sourceRange = (offset: number) => {
    const lines = source.slice(0, offset).split(/\r\n|\r|\n/);
    return { startLine: lines.length - 1, endLine: lines.length - 1,
      startCharacter: lines.at(-1)!.length, endCharacter: lines.at(-1)!.length };
  };
  if (prepared.dynamicOutput) notices.push({
    message: "Anti-forgery helper output is not inspected. Checks requiring complete generated content are deferred.",
    range: sourceRange(source.indexOf("@Html.AntiForgeryToken")),
  });
  let malformed = false;
  const document = parse(analysisSource, {
    sourceCodeLocationInfo: true,
    onParseError: ({ code, startOffset }) => {
      if (code === "missing-doctype") return;
      if (code === "missing-whitespace-between-attributes" && startOffset !== undefined) {
        unreliableTags.push(startOffset);
        notices.push({ message: "Malformed attribute spacing. This opening tag is excluded from checks.", range: sourceRange(startOffset) });
      } else malformed = true;
    },
  });
  const nodes = elements(document);
  if (malformed) return { status: "skipped", issues: [], reason: "Malformed HTML prevents reliable analysis." };
  if (hasUnsupportedRazor(analysisSource, nodes, isRazor, isHtml)) return { status: "skipped", issues: [], reason: "Unsupported Razor syntax or ambiguous @ prevents reliable analysis." };
  const labels = nodes.filter((node) => node.tagName === "label");
  const checkContrast = isHtml && !nodes.some(hasStylesheet);

  const collector = createIssueCollector(fileUri);
  const addIssue = collector.add;

  // 1. Element-level checks
  for (const node of nodes) {
    if (node.namespaceURI !== htmlNamespace) continue;
    const startTag = node.sourceCodeLocation?.startTag;
    if (!startTag || unreliableTags.some(offset => offset >= startTag.startOffset && offset <= startTag.endOffset)) continue;

    // Rule: aria-hidden-focusable (must run before isExcluded, which skips aria-hidden="true")
    const isAriaHidden = node.attrs.some(({ name, value }) =>
      name === "aria-hidden" && value.trim().toLowerCase() === "true",
    );
    if (isAriaHidden && !node.attrs.some(({ name }) => name === "hidden" || name === "runat" || name.startsWith("asp-"))) {
      const tabIndexAttr = node.attrs.find(({ name }) => name === "tabindex")?.value.trim();
      const tabIndexNum = tabIndexAttr !== undefined && /^-?\d+$/.test(tabIndexAttr) ? Number(tabIndexAttr) : undefined;
      const focusable =
        (tabIndexNum !== undefined && tabIndexNum >= 0) ||
        (tabIndexNum === undefined && isNativelyFocusable(node));
      if (focusable) {
        addIssue("aria-hidden-focusable", startTag, 'Focusable element has aria-hidden="true". ');
      }
    }

    // Rule: meta-viewport-zoom
    if (node.tagName === "meta") {
      const isViewport = node.attrs.some(({ name, value }) =>
        name === "name" && value.trim().toLowerCase() === "viewport",
      );
      const content = node.attrs.find(({ name }) => name === "content")?.value ?? "";
      if (isViewport && content) {
        const blocksZoom = /user-scalable\s*=\s*(no|0)\b/i.test(content);
        const maxScaleMatch = /maximum-scale\s*=\s*([0-9]*\.?[0-9]+)/i.exec(content);
        const lowMaxScale = maxScaleMatch ? Number(maxScaleMatch[1]) < 2 : false;
        if (blocksZoom || lowMaxScale) {
          addIssue("meta-viewport-zoom", startTag, "Viewport meta tag restricts text scaling. ");
        }
      }
      continue;
    }

    if (isExcluded(node)) continue;

    // Rule: tabindex-positive
    const tabIndexVal = node.attrs.find(({ name }) => name === "tabindex")?.value.trim();
    if (tabIndexVal && /^\d+$/.test(tabIndexVal) && Number(tabIndexVal) > 0) {
      addIssue("tabindex-positive", startTag, `Element uses positive tabindex="${tabIndexVal}". `);
    }

    // Rule: clickable-non-interactive
    if ((node.tagName === "div" || node.tagName === "span") && node.attrs.some(({ name }) => name === "onclick")) {
      const hasTabIndex = node.attrs.some(({ name }) => name === "tabindex");
      const hasRole = node.attrs.some(({ name, value }) => name === "role" && value.trim() !== "");
      if (!hasTabIndex || !hasRole) {
        addIssue("clickable-non-interactive", startTag, `Clickable <${node.tagName}> is missing keyboard support (tabindex/role). `);
      }
    }

    // Rule: empty-heading
    if (/^h[1-6]$/.test(node.tagName)) {
      if (!mayHaveNameFromContent(node)) {
        addIssue("empty-heading", startTag, `Heading <${node.tagName}> has no discernible text. `);
      }
      continue;
    }

    // Rule: table-headers
    if (node.tagName === "table") {
      if (hasDescendantTag(node, "td") && !hasDescendantTag(node, "th")) {
        addIssue("table-headers", startTag, "Data table has no <th> header cells. ");
      }
      continue;
    }

    // Rule: media-captions
    if (node.tagName === "video") {
      if (!hasCaptionsTrack(node)) {
        addIssue("media-captions", startTag, 'Video element has no <track kind="captions"> element. ');
      }
      continue;
    }

    // Original 7 rules
    if (!["p", "img", "button", "a", "html", "iframe", "input", "select", "textarea"].includes(node.tagName)) continue;
    let location = startTag;
    let ruleId: string;
    let message: string;
    if (node.tagName === "p") {
      if (!checkContrast) continue;
      const contrast = findInlineContrast(source, node);
      if (!contrast) continue;
      ruleId = INLINE_TEXT_CONTRAST_RULE_ID;
      ({ location, message } = contrast);
    } else if (node.tagName === "img") {
      if (!imageLacksTextAlternative(node.attrs.some(({ name }) => name === "alt"), hasNamingAttribute(node))) continue;
      ruleId = "image-text-alternative";
      message = IMAGE_TEXT_ALTERNATIVE_MESSAGE;
    } else if (node.tagName === "button") {
      if (buttonMayHaveName(node, nodes)) continue;
      ruleId = "button-name";
      message = "Button has no recognized accessible name. ";
    } else if (node.tagName === "a") {
      if (!node.attrs.some(({ name }) => name === "href") || mayHaveNameFromContent(node)) continue;
      ruleId = "link-name";
      message = "Link has no recognized accessible name. ";
    } else if (node.tagName === "iframe") {
      if (hasNamingAttribute(node)) continue;
      if (node.attrs.some(({ name, value }) =>
        name === "role" || (name === "aria-hidden" && value.includes("@")),
      )) continue;
      ruleId = "iframe-name";
      message = "Iframe has no recognized accessible name. ";
    } else if (["input", "select", "textarea"].includes(node.tagName)) {
      if (!isSupportedFormControl(node) || formControlMayHaveName(node, nodes, labels)) continue;
      ruleId = "form-control-name";
      message = "Form control has no recognized label or naming attribute. ";
    } else {
      const language = node.attrs.find(({ name }) => name === "lang");
      if (language && language.value.trim() !== "") continue;
      ruleId = "document-language";
      message = "Explicit HTML element has no non-empty lang declaration. ";
    }
    addIssue(ruleId, location, message);
  }

  // 2. Document-level & multi-element checks

  // Rule: document-title (only when an explicit <head> exists)
  const explicitHead = nodes.find(
    (node) => node.namespaceURI === htmlNamespace && node.tagName === "head" && node.sourceCodeLocation?.startTag,
  );
  if (explicitHead && !isExcluded(explicitHead)) {
    const hasValidTitle = nodes.some((node) =>
      node.namespaceURI === htmlNamespace &&
      node.tagName === "title" &&
      node.childNodes.some((child) => "value" in child && child.value.trim() !== ""),
    );
    if (!hasValidTitle) {
      addIssue("document-title", explicitHead.sourceCodeLocation!.startTag!, "Document <head> is missing a non-empty <title>. ");
    }
  }

  // Rule: landmark-main (only when an explicit <body> exists)
  const explicitBody = nodes.find(
    (node) => node.namespaceURI === htmlNamespace && node.tagName === "body" && node.sourceCodeLocation?.startTag,
  );
  if (explicitBody && !isExcluded(explicitBody) && !prepared.dynamicOutput) {
    const hasMain = nodes.some((node) =>
      node.namespaceURI === htmlNamespace &&
      !isExcluded(node) &&
      (node.tagName === "main" ||
        node.attrs.some(({ name, value }) => name === "role" && value.trim().toLowerCase() === "main")),
    );
    if (!hasMain) {
      addIssue("landmark-main", explicitBody.sourceCodeLocation!.startTag!, 'Document <body> has no <main> landmark or role="main". ');
    }
  }

  // Rule: heading-order (check in document source order)
  const headings = nodes
    .filter((node) =>
      node.namespaceURI === htmlNamespace &&
      /^h[1-6]$/.test(node.tagName) &&
      !!node.sourceCodeLocation?.startTag &&
      !isExcluded(node),
    )
    .sort((a, b) => a.sourceCodeLocation!.startTag!.startOffset - b.sourceCodeLocation!.startTag!.startOffset);

  let prevHeadingLevel = 0;
  for (const heading of headings) {
    const level = Number(heading.tagName[1]);
    if (prevHeadingLevel > 0 && level > prevHeadingLevel + 1) {
      addIssue(
        "heading-order",
        heading.sourceCodeLocation!.startTag!,
        `Heading level skipped from <h${prevHeadingLevel}> to <h${level}>. `,
      );
    }
    prevHeadingLevel = level;
  }

  // Rule: duplicate-id
  const idGroups = new Map<string, Element[]>();
  for (const node of nodes) {
    if (node.namespaceURI !== htmlNamespace || !node.sourceCodeLocation?.startTag || isExcluded(node)) continue;
    const idVal = node.attrs.find(({ name }) => name === "id")?.value.trim();
    if (!idVal || idVal.includes("@")) continue;
    const list = idGroups.get(idVal) ?? [];
    list.push(node);
    idGroups.set(idVal, list);
  }
  for (const [idVal, group] of idGroups.entries()) {
    if (group.length < 2) continue;
    group.sort((a, b) => a.sourceCodeLocation!.startTag!.startOffset - b.sourceCodeLocation!.startTag!.startOffset);
    for (const dup of group.slice(1)) {
      addIssue("duplicate-id", dup.sourceCodeLocation!.startTag!, `Duplicate id="${idVal}" found in document. `);
    }
  }

  const findings = collector.sorted();
  return notices.length
    ? { status: "partial", issues: findings, notices, reason: notices.map(notice => notice.message).join(" ") }
    : { status: "analyzed", issues: findings };
}

/**
 * Angular templates are parsed with the Angular compiler and never fall back to
 * the HTML parser. Adapted detectors run on the parsed template.
 */
function angularOutcome(source: string, fileUri: string, template: Extract<TemplateClassification, { kind: "angular" }>,
  compiler: AngularCompilerState | undefined): ScanOutcome {
  const name = template.source.split("/").at(-1)!;
  const evidence = template.evidence === "templateUrl"
    ? `referenced by templateUrl in ${name}`
    : `*.component.html in a project configured by ${name}`;
  const skip = (detail: string): ScanOutcome =>
    ({ status: "skipped", issues: [], reason: `Angular component template (${evidence}). ${detail}` });
  if (!compiler) return skip("The Angular template parser is not initialized, so no checks were run.");
  if (compiler.status === "loading") return skip("The Angular template parser is still loading, so no checks were run.");
  if (compiler.status === "unavailable") return skip(`${compiler.reason} No checks were run.`);

  const parsed = parseAngularTemplate(compiler.compiler, source, fileUri);
  if (parsed.status === "invalid") {
    const [first, ...others] = parsed.errors;
    const { line, character } = createLineMap(source)(first!.span.start);
    const more = others.length ? ` (${others.length} more ${others.length === 1 ? "error" : "errors"})` : "";
    return skip(`Angular template parse error at line ${line + 1}, column ${character + 1}: ${first!.message}${more}. No checks were run.`);
  }
  const { issues, notices } = analyzeAngularTemplate(source, fileUri, parsed.template);
  const checks = ANGULAR_RULE_IDS.join(", ");
  // While Phase 4 adapts detectors incrementally, a completed static analysis
  // still has incomplete rule coverage, so the outcome is always partial.
  const coverage: CoverageNotice = {
    message: `Angular templates are currently checked for ${checks} only. Other checks are not yet available for Angular templates.`,
    range: { startLine: 0, startCharacter: 0, endLine: 0, endCharacter: 0 },
  };
  const undecided = notices.length === 0 ? ""
    : ` ${notices.length} ${notices.length === 1 ? "check depends" : "checks depend"} on runtime values and ${notices.length === 1 ? "was" : "were"} not decided.`;
  return {
    status: "partial",
    issues,
    notices: [coverage, ...notices],
    reason: `Angular component template (${evidence}). Static analysis completed for ${checks}. ` +
      `Other checks are not yet available for Angular templates, so coverage is incomplete.${undecided}`,
  };
}

export function scanAccessibilityOutcome(source: string, fileUri: string, options?: ScanOptions): ScanOutcome {
  const template = options?.template;
  if (template?.kind === "unclassified") return { status: "skipped", issues: [], reason: template.reason };
  try {
    if (template?.kind === "angular") return angularOutcome(source, fileUri, template, options?.angularCompiler);
    return analyzeSource(source, fileUri);
  } catch (error) {
    return { status: "failed", issues: [], reason: error instanceof Error ? error.message : "Unexpected scanner error." };
  }
}

/** Compatibility API for existing findings consumers. */
export function scanAccessibility(source: string, fileUri: string): AccessibilityIssue[] {
  const outcome = scanAccessibilityOutcome(source, fileUri);
  if (outcome.status === "failed") throw new Error(outcome.reason);
  return [...outcome.issues];
}
