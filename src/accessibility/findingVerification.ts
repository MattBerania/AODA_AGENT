import type { DefaultTreeAdapterMap } from "parse5";
import type {
  CoverageNotice, FindingReviewFlag, FindingVerification, FindingVerificationRequest, ScanOptions, SourceRange,
} from "../types/accessibility";
import { createLineMap, parseAngularTemplate, type AngularTemplate, type OffsetSpan } from "./angular";
import { analyzeAngularTemplate, ANGULAR_RULE_IDS, describeCauses, evaluateAngularTarget, type AngularDecision } from "./angularDetectors";
import { resolveAngularAttribute, resolveAngularPresence } from "./angularValues";
import { toSourceRange } from "./detectorCore";
import { getRule } from "./rules";

type Element = DefaultTreeAdapterMap["element"];
type Status = FindingVerification["status"];

/** Offset of a zero-based line and UTF-16 character, or undefined when the position is not in the text. */
function positions(source: string): (line: number, character: number) => number | undefined {
  const starts = [0];
  for (let index = 0; index < source.length; index++) {
    const code = source.charCodeAt(index);
    if (code === 13 && source.charCodeAt(index + 1) === 10) index++;
    if (code === 13 || code === 10) starts.push(index + 1);
  }
  return (line, character) => {
    if (!Number.isSafeInteger(line) || !Number.isSafeInteger(character) || line < 0 || character < 0 || line >= starts.length) return undefined;
    const next = starts[line + 1];
    // A position may sit at the end of its line, but not inside or after the line break.
    const end = next === undefined ? source.length : source.startsWith("\r\n", next - 2) ? next - 2 : next - 1;
    return character <= end - starts[line]! ? starts[line]! + character : undefined;
  };
}

function offsets(at: ReturnType<typeof positions>, range: SourceRange): OffsetSpan | undefined {
  const start = at(range.startLine, range.startCharacter);
  const end = at(range.endLine, range.endCharacter);
  return start !== undefined && end !== undefined && start <= end ? { start, end } : undefined;
}

const same = (a: OffsetSpan, b: OffsetSpan) => a.start === b.start && a.end === b.end;
const spanOf = ({ startOffset, endOffset }: { startOffset: number; endOffset: number }): OffsetSpan => ({ start: startOffset, end: endOffset });

function isDescendant(node: Element, ancestor: Element): boolean {
  for (let parent = node.parentNode; parent && "tagName" in parent; parent = parent.parentNode) {
    if (parent === ancestor) return true;
  }
  return false;
}

/** The image may now be treated as decorative: its `alt` is present but empty, or its value is unknown. */
function mayBeDecorative(image: Element, template: AngularTemplate): boolean {
  const details = template.elementInfo.get(image)!;
  if (resolveAngularPresence(image, details, "alt").state === "absent") return false;
  const alt = resolveAngularAttribute(image, details, "alt");
  return !(alt.state === "known" && alt.value.trim() !== "");
}

/**
 * Locate the edited element that corresponds to the finding's element. The correspondence must be structural,
 * never "the replacement contains an element with the same tag":
 * - An edit of the finding's own range (its start tag, or a colour token inside it) keeps the element when the
 *   element at the same offset has the same tag, its start tag covers the edit as before, its end tag is the
 *   original end tag shifted by the edit, and everything else the edit inserts lies inside it.
 * - An edit of the whole original element is replaced by exactly one element spanning exactly the replacement.
 */
function correspondingElement(original: Element, post: AngularTemplate, region: OffsetSpan, delta: number,
  kind: "range" | "element", startTagFinding: boolean): { element: Element } | { status: "ambiguous" | "not-found"; detail: string } {
  const startingIn = post.elements.filter(({ sourceCodeLocation: at }) => at && at.startOffset >= region.start && at.startOffset < region.end);
  if (kind === "element") {
    if (startingIn.length === 0) return { status: "not-found", detail: "The edit removed the element without replacing it with another." };
    const outermost = startingIn.filter((element) => !startingIn.some((other) => other !== element && isDescendant(element, other)));
    const [only] = outermost;
    if (outermost.length === 1 && same(spanOf(only!.sourceCodeLocation!), region)) return { element: only! };
    return { status: "ambiguous", detail: "The replacement is not exactly one element, so it cannot be matched to the original element." };
  }

  const before = original.sourceCodeLocation!;
  const candidate = post.elements.find(({ sourceCodeLocation: at, tagName, namespaceURI }) =>
    at?.startOffset === before.startOffset && tagName === original.tagName && namespaceURI === original.namespaceURI);
  const at = candidate?.sourceCodeLocation;
  if (!candidate || !at?.startTag) {
    return startingIn.length === 0 && !post.elements.some(({ sourceCodeLocation: other }) => other?.startOffset === before.startOffset)
      ? { status: "not-found", detail: `No element starts where the original <${original.tagName}> started.` }
      : { status: "ambiguous", detail: `The element at the edit is not the original <${original.tagName}>.` };
  }
  const startTag = at.startTag;
  const keepsStartTag = startTagFinding
    ? startTag.endOffset <= region.end
    : startTag.startOffset <= region.start && region.end <= startTag.endOffset;
  const keepsEndTag = before.endTag
    ? at.endTag?.startOffset === before.endTag.startOffset + delta
    : at.endTag === undefined && startTag.endOffset === before.startTag!.endOffset + delta;
  const insertsInside = startingIn.every((element) => element === candidate || isDescendant(element, candidate));
  if (keepsStartTag && keepsEndTag && insertsInside) return { element: candidate };
  return {
    status: "ambiguous",
    detail: !keepsEndTag
      ? `The <${original.tagName}> at the edit no longer closes with the original end tag, so it may be a different element.`
      : !insertsInside
      ? "The edit inserts elements outside the original element."
      : "The edit extends beyond the original start tag.",
  };
}

/**
 * Verify whether an applied edit fixed one Angular finding, using the scan's own rule evaluation on the edited
 * template. `source` is the document text at `documentVersion`. Matching only selects a candidate element;
 * only rule evaluation can make the result `resolved`. HTML and Razor documents are `unsupported`; a document
 * whose classification is still pending, or an unavailable parser, is `unavailable`.
 */
export function verifyAngularFinding(source: string, fileUri: string, documentVersion: number,
  request: FindingVerificationRequest, options?: ScanOptions): FindingVerification {
  const { finding, edit, confirmedVersion } = request;
  const { issue } = finding;
  const plain = (status: Exclude<Status, "resolved" | "remains" | "undecided" | "out-of-scope">, detail: string): FindingVerification =>
    ({ status, documentVersion, detail });

  const routing = options?.template;
  if (routing?.kind === "unclassified") return plain("unavailable", `${routing.reason} The edited template cannot be verified yet.`);
  if (routing?.kind !== "angular") {
    return plain("unsupported", "Finding verification is available for Angular component templates only.");
  }
  if (documentVersion !== confirmedVersion) {
    return plain("stale", `The document is at version ${documentVersion}, but the edit was confirmed at version ${confirmedVersion}.`);
  }
  if (issue.fileUri !== fileUri || edit.fileUri !== fileUri) return plain("mismatch", "The finding, the edit and the document refer to different files.");
  if (edit.issueId !== issue.id) return plain("mismatch", "The edit was proposed for a different finding.");
  if (edit.documentVersion !== finding.documentVersion) {
    return plain("mismatch", `The edit was made against version ${edit.documentVersion}, not version ${finding.documentVersion}, which reported the finding.`);
  }
  if (confirmedVersion <= edit.documentVersion) return plain("mismatch", "The edit cannot be confirmed at or before the version it was made against.");
  if (!ANGULAR_RULE_IDS.includes(issue.ruleId)) return plain("mismatch", `${issue.ruleId} is not checked on Angular templates.`);
  const compiler = options?.angularCompiler;
  if (compiler?.status !== "ready") {
    return plain("unavailable", compiler?.status === "unavailable"
      ? `${compiler.reason} The edited template cannot be analyzed.`
      : "The Angular template parser is not ready, so the edited template cannot be analyzed.");
  }

  try {
    // Rebuild the version the edit was made against: the confirmed edit is the only change since then.
    const editStart = positions(source)(edit.range.startLine, edit.range.startCharacter);
    if (editStart === undefined || source.slice(editStart, editStart + edit.replacementText.length) !== edit.replacementText) {
      return plain("mismatch", "The document does not contain the applied replacement at the edit's position.");
    }
    const region = { start: editStart, end: editStart + edit.replacementText.length };
    const before = source.slice(0, editStart) + edit.originalText + source.slice(region.end);
    const beforeAt = positions(before);
    const editRange = offsets(beforeAt, edit.range);
    if (!editRange || !same(editRange, { start: editStart, end: editStart + edit.originalText.length })) {
      return plain("mismatch", "The edit's range does not match the text it replaced.");
    }
    const findingRange = offsets(beforeAt, issue.range);
    if (!findingRange || before.slice(findingRange.start, findingRange.end) !== finding.originalText) {
      return plain("mismatch", "The finding's source text is not at its range in the version before the edit.");
    }

    // The original finding must be what the scan reported for that version; its decision identifies the element.
    const previous = parseAngularTemplate(compiler.compiler, before, fileUri);
    if (previous.status !== "parsed") return plain("mismatch", "The version before the edit does not parse, so it cannot have reported the finding.");
    const previousAnalysis = analyzeAngularTemplate(before, fileUri, previous.template);
    const reported = previousAnalysis.issues.some(({ id, ruleId }) => id === issue.id && ruleId === issue.ruleId);
    const decision = previousAnalysis.decisions.find((candidate) => candidate.verdict === true && candidate.ruleId === issue.ruleId &&
      same(candidate.span ?? spanOf(candidate.element.sourceCodeLocation!.startTag!), findingRange));
    if (!reported || !decision) return plain("mismatch", "The version before the edit does not report this finding.");
    const original = decision.element;

    const startTagFinding = same(findingRange, spanOf(original.sourceCodeLocation!.startTag!));
    const kind = same(editRange, spanOf(original.sourceCodeLocation!)) ? "element" : same(editRange, findingRange) ? "range" : undefined;
    if (!kind) return plain("ambiguous", "The edit covers neither the finding's range nor its whole element.");

    const edited = parseAngularTemplate(compiler.compiler, source, fileUri);
    if (edited.status !== "parsed") {
      const [first] = edited.errors;
      const { line, character } = createLineMap(source)(first!.span.start);
      return plain("unavailable", `The edited template does not parse (line ${line + 1}, column ${character + 1}: ${first!.message}).`);
    }
    const match = correspondingElement(original, edited.template, region,
      edit.replacementText.length - edit.originalText.length, kind, startTagFinding);
    if (!("element" in match)) return plain(match.status, match.detail);
    const element = match.element;

    const title = getRule(issue.ruleId)!.title;
    const tag = `<${element.tagName}>`;
    const evaluation = evaluateAngularTarget(edited.template, issue.ruleId, element);
    switch (evaluation.kind) {
      case "not-applicable":
        return {
          status: "out-of-scope", scope: "not-applicable", documentVersion,
          detail: element.tagName !== original.tagName
            ? `${title} does not apply to the ${tag} that replaced the <${original.tagName}>, so the original finding is not verified as fixed.`
            : `${title} no longer applies to this ${tag}.`,
        };
      case "excluded":
        return { status: "out-of-scope", scope: "excluded", documentVersion,
          detail: `The ${tag} is now hidden or removed from the accessibility tree, so ${title} no longer checks it.` };
      case "conservative":
        return { status: "out-of-scope", scope: "conservative", documentVersion,
          detail: `${title} no longer checks this ${tag}: ${evaluation.shortcut}.` };
      case "violation": {
        const analysis = analyzeAngularTemplate(source, fileUri, edited.template);
        const current = analysis.decisions.find((candidate): candidate is Extract<AngularDecision, { verdict: true }> =>
          candidate.element === element && candidate.ruleId === issue.ruleId && candidate.verdict === true);
        const location = current && (current.span ?? spanOf(element.sourceCodeLocation!.startTag!));
        const reportedNow = location && analysis.issues.find(({ id }) => id === JSON.stringify([fileUri, issue.ruleId, location.start, location.end]));
        if (!reportedNow) throw new Error("The rule reports a violation that the scan does not.");
        return { status: "remains", issue: reportedNow, documentVersion, detail: `${title} still reports this ${tag}.` };
      }
      case "undecided": {
        const analysis = analyzeAngularTemplate(source, fileUri, edited.template);
        const current = analysis.decisions.find((candidate) => candidate.element === element && candidate.ruleId === issue.ruleId);
        const notice: CoverageNotice = (current && analysis.noticeFor.get(current)) ?? {
          message: `${title} fix not confirmed: depends on ${describeCauses(source, element, evaluation.causes)}.`,
          range: toSourceRange(element.sourceCodeLocation!.startTag!),
        };
        return { status: "undecided", notice, documentVersion, detail: notice.message };
      }
      case "satisfied": {
        const reviewFlags: FindingReviewFlag[] = issue.ruleId === "image-text-alternative" && mayBeDecorative(element, edited.template)
          ? ["decorative-image"] : [];
        return {
          status: "resolved", reviewFlags, documentVersion,
          detail: `${title} applies to this ${tag} and no longer finds a violation` +
            (reviewFlags.length ? "; its empty or unknown alt treats the image as decorative, which needs review." : "."),
        };
      }
    }
  } catch (error) {
    return plain("unavailable", `Verification failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}
