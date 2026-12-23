# Scanner reference

The scanner accepts source text and a serialized document URI. It uses parse5
source locations and runs independently of VS Code, with no file I/O. The
extension passes the current document buffer, including unsaved edits, to the
scanner and publishes the results as diagnostics in Problems.

## Supported checks

| Rule | WCAG criterion | What the scanner checks |
| --- | --- | --- |
| `image-text-alternative` | 1.1.1 | An `img` needs an `alt` attribute or a recognized naming attribute. An empty `alt` is accepted for decorative images. |
| `button-name` | 4.1.2 | A native `button` needs naming text, a recognized naming attribute, a named child image, or an associated HTML label. The check treats the label association as a possible name. |
| `link-name` | 2.4.4, 4.1.2 | An anchor with `href` needs naming text, a recognized naming attribute, or a named child image. A dynamic `href` supplies a destination only. The check covers missing names and leaves link purpose for review. |
| `document-language` | 3.1.1 | An explicit `html` opening tag needs a nonblank `lang`. A fragment or Razor view can inherit its language from a layout. Language-tag validity and applicability require review. |
| `iframe-name` | 4.1.2 | An `iframe` needs a nonblank `title` or ARIA naming attribute. The check covers the frame element itself. |
| `form-control-name` | 4.1.2 | Supported inputs, selects and textareas need a recognized naming attribute or a label with naming content. The scanner checks explicit `for`/`id` and wrapping labels. Placeholder-only fields are reported under the project's labeling policy. |
| `inline-text-contrast` | 1.4.3 | A limited review check for declared foreground and background colours on paragraphs in HTML pages and Angular templates (not Razor views). |

The naming checks recognize nonblank `aria-label`, `aria-labelledby`, and
`title`. They leave ARIA reference resolution, naming quality, and the full
browser accessible-name computation for rendered review. Static exclusions
include explicitly hidden markup, inert template contents, and elements affected
by server processing such as `runat` and `asp-*`. Individual detectors also
defer cases with uncertain runtime semantics. A child image missing `alt`, for
example, is reported by the image rule while the surrounding button or link
name is treated as uncertain because of possible browser filename fallback.

The contrast check requires direct nonblank text in an HTML paragraph, no child
elements or inline-styled ancestors, and a quoted style containing exactly one
`color` and one `background-color` declaration. Both colours must use opaque
`#rgb` or `#rrggbb` notation. Detectable stylesheets disable the contrast check.
A ratio below 3:1 produces a warning at the foreground colour token. Review
the rendered colours, text size, and weight for WCAG 1.4.3. Angular templates
also resolve colours from styling bindings; see "Inline text contrast" under
"Angular detectors".

## Razor and markup limits

For `.cshtml` files, the scanner masks supported leading directives and
`ViewData` setup blocks in its analysis copy. Directives include `@model`,
`@using`, `@inherits`, and `@namespace` with simple or dotted names. A
supported setup block consists solely of literal string-to-string assignments
such as `@{ ViewData["Title"] = "Service Request"; }`. Masking stops at markup
or unsupported syntax and preserves every UTF-16 offset and line ending.

The scanner accepts a complete quoted attribute value such as
`src="@Model.ImageUrl"` and simple dotted `@Model.Property` expressions in
eligible text within explicit HTML elements. It also accepts common ASCII
email literals in HTML text and quoted attributes. A supported dynamic naming
value is treated as uncertain, and unrelated static issues can still be reported.

An unsupported `@` occurrence causes a whole-file skip. Examples include
Razor comments, conditionals, loops, method calls, compound attribute values,
and Tag Helper directives. HTML style blocks are treated as opaque for this
check, so CSS at-rules in `.html` files can coexist with structural findings.
HTML parse errors also cause a skip except for a missing doctype.

## Outcomes and diagnostics

- `scanAccessibilityOutcome(source, fileUri)` returns `analyzed` with a
  possibly empty findings list, `partial` with findings, coverage notices and
  a reason when some checks could not be decided, or `skipped` or `failed`
  with a reason and an empty list. Use this API when reporting scan coverage.
  An `analyzed` result with zero findings means the implemented checks found
  nothing within their supported scope; it does not establish accessibility
  compliance.
- The compatibility API `scanAccessibility(source, fileUri)` returns an
  `AccessibilityIssue[]`, with an empty array for skipped input, and throws on
  failure. The `opsAoda.scanCurrentPage` command also returns an
  `AccessibilityIssue[]`.
- Ranges use the original source, with zero-based lines and UTF-16 columns and
  an exclusive end. Structural findings highlight the opening tag. Occurrence
  IDs use the serialized URI, rule ID, and source offsets, so moving a finding
  can change its ID.
- The repository command discovers case-insensitive `.html` and `.cshtml`
  filenames across workspace folders. Its exclusion pattern covers
  `node_modules`, `bin`, `obj`, `dist`, `.git`, and `.vs` directories.
  The summary counts analyzed, partial, skipped, and failed files. Partially
  analyzed files keep their findings and notices and are listed separately
  with their reasons; only skipped and failed files are listed as files it
  could not process.
- Diagnostics and scan snapshots are stored by URI and tied to a document
  version. Editing a document invalidates its results. A supported active
  editor rescans after a 400 ms pause, and rescanning one file preserves other
  files' diagnostics.
- Deleting or renaming a file or folder removes its stored results,
  diagnostics and issue contexts, whether the change is made in VS Code
  (`onDidDeleteFiles`, `onDidRenameFiles`) or outside it (a delete-only
  workspace file watcher). A folder covers every file beneath it, but not a
  folder that only shares its name prefix. Scheme and authority must match.
  Local `file` paths follow VS Code's disk provider: case-insensitive on
  Windows and macOS (so a drive letter or folder reported in different case
  still matches) and case-sensitive on Linux. Other schemes, such as
  `vscode-remote`, compare paths exactly, because the extension API does not
  expose a remote or virtual file system's case rules. A rename also clears
  results for a target it replaces.
  Work already queued for a removed URI cannot republish it: a pending
  automatic rescan is cancelled, a template waiting for the Angular compiler
  is not rescanned, and the Angular template index forgets it. A repository
  scan skips files removed after discovery ("Deleted or renamed during the
  repository scan."), and a file removed while it is opening is reported as
  superseded. A renamed file is scanned again only when it becomes the active
  editor or in the next repository scan.
- Limits: deletions inside folders excluded by `files.watcherExclude`, or
  outside the workspace folders, are not observed. An editor that still holds
  a deleted file's buffer is scanned again on a new request (an explicit scan,
  an edit, or focusing it). On a remote or virtual file system that ignores
  case, a deletion reported in different case from the scanned URI can leave
  the old result in place. A case-sensitive macOS volume is
  treated as case-insensitive, as VS Code itself does.

## Extension integration

The VS Code extension exports a `ScannerIntegration` from `activate()`.
The local extension identifier is `ops-aoda-local.ops-aoda-agent`.
The versioned snapshots and issue contexts are immutable.
[Integration types](../src/types/scannerIntegration.ts)

| Member | Contract |
| --- | --- |
| `getLatestScan()` | Returns the current-page snapshot when one is available, including the URI, document version, and structured outcome. |
| `onDidChangeScan` | Publishes current-page snapshot changes. An `undefined` event invalidates the previous snapshot. |
| `getIssueContext(issueId)` | Looks up a retained occurrence by ID and returns the finding, rule metadata, original text, and document version. |
| `refreshCurrentPage()` | Rescans the supported active buffer and returns its snapshot when available. |
| `refreshDocument(document)` | Rescans a specific supported open buffer and returns its snapshot when available. |
| `verifyFinding(document, request)` | Decides whether an applied edit fixed one Angular finding, from the buffer's current text and version. Read-only. See [Angular finding verification](#angular-finding-verification). |

Findings and proposed edits are tied to their source version. Issue navigation
checks the current snapshot, document version, and original source text. When
reviewing a Copilot proposal, inspect the target file, original tag, and
replacement before choosing **Apply fix**. **Verified** means the target buffer
matched the approved edit and a fresh scan cleared the finding at that location.
**Applied** reports a confirmed edit alongside the scan outcome. **Unverified**
means VS Code accepted the edit but the resulting buffer could not be confirmed.
Verification requires an `analyzed` rescan, so a fix in a file with any
undecided check is reported as applied. A cleared finding is not proof that the
problem was solved: a change that moves the construct outside a detector's
supported scope (for example adding a `role` to an unnamed button) also clears
it and is reported as verified.

### Angular finding verification

**The existing Apply workflow (`createFixProposals()` in `fixProposals.ts`) is
unchanged.** It still reports "verified" whenever an `analyzed` rescan no longer
shows the finding at the same position, including the scope-escape gap
described above. The verdicts below reach users only after Bradley adopts
`verifyFinding` in that workflow.

`ScannerIntegration.verifyFinding(document, request): FindingVerification`
decides whether one applied edit fixed one Angular finding. It is synchronous.
It reads the buffer's version and text together, with no asynchronous step in
between, and it uses the same template classification and Angular parser state
as a scan of that buffer. It is read-only: it publishes no snapshot,
diagnostic or `onDidChangeScan` event, and it leaves pending automatic rescans
alone. The scanner-side function is `verifyAngularFinding()` in
`src/accessibility/findingVerification.ts`.

`request` (`FindingVerificationRequest`) carries the complete context:

| Field | Value | Fix-workflow source |
| --- | --- | --- |
| `finding` | `{ issue, originalText, documentVersion }`: the finding as reported | The finding's `IssueContext` (extra fields are ignored), captured **before** the edit is applied |
| `edit` | `{ issueId, fileUri, range, originalText, replacementText, documentVersion }`: the edit exactly as applied, with its range in the version it was made against | The applied `ProposedFix` |
| `confirmedVersion` | The version at which the buffer was confirmed to contain the edit | `document.version`, read in the same synchronous step as the text check that confirms the edit |

Checks:
- **Stale:** the buffer must still be at `confirmedVersion`; otherwise the result is `stale`, whatever happened during asynchronous work.
- **Mismatch:** the buffer must contain the replacement at the edit's start. Reverting it must reproduce the finding's `originalText` at its range, and that version must report exactly this finding.

`confirmedVersion` is the caller's anchor: only the caller knows which version
its confirmation saw.

The edited element is then selected structurally:
- an edit of the finding's own range must keep the element's position, tag and
  original end tag, with any inserted elements inside it;
- an edit of the whole element must produce exactly one element spanning the
  replacement.

Selection never decides the verdict. The scan's own rule evaluation, with the
whole template as context, gives the result. Every result carries
`documentVersion` and a human-readable `detail`; results are frozen.

| Status | Meaning | Fix-workflow result | Reason to show |
| --- | --- | --- | --- |
| `resolved`, `reviewFlags: []` | The rule applies, the element is not definitely excluded, no conservative shortcut definitely applies, and the violation is decided false | Verified | — |
| `resolved`, `reviewFlags: ["decorative-image"]` | As above, but the image's `alt` is present and empty or of unknown value, which the check accepts as decorative | Verified by the check, pending the developer's review | Ask the developer to confirm the image conveys no information; otherwise it needs a meaningful `alt` |
| `remains` | The rule still reports the element (`issue` is the current finding) | Applied | `detail` ("… still reports this …") |
| `undecided` | The verdict, or another element's runtime value that may change it (a dynamic id, a stylesheet), is undecided | Applied, not verified | `notice.message` (equal to `detail`) |
| `out-of-scope` | `not-applicable` (for example a clickable `div` replaced by a `button`), `excluded` (`hidden`, `aria-hidden`, a presentation role), or `conservative` (a shortcut such as any `role` on a button) | Applied, not verified: the rule no longer checks the element | `detail` |
| `ambiguous`, `not-found` | The edit does not correspond to one element, or removed it | Applied, not verified | `detail` |
| `stale` | The buffer changed after the edit was confirmed | Applied, not verified | `detail` |
| `mismatch` | The finding, the edit and the buffer disagree | Unverified | `detail`; review a fresh scan |
| `unavailable` | The template cannot be analyzed (parse error, parser unavailable or loading, classification pending, closed document) | Applied, not verified | `detail` |
| `unsupported` | Not an Angular template (HTML, Razor) | The existing rescan-based result | — |
| (no verdict) | The finding's `IssueContext` was not captured before the edit, or the edit could not be confirmed, so `verifyFinding` was not called | Unverified | Say why: "the finding context was unavailable" or "the applied edit could not be confirmed"; review a fresh scan |

Only `resolved` supports a verified result, and it does not establish WCAG
conformance. A missing finding in a rescan is not proof of a fix. Only an
explicit `unsupported` verdict uses the existing rescan-based verification: a
missing context or a missing verdict is never treated as HTML or Razor.

**Adopting it in the Apply workflow** (`approve()` in `fixProposals.ts`,
Bradley's area):

1. **Before `applyEdit`**, capture the finding's `IssueContext` with
   `scanner.getIssueContext(fix.issueId)`. Any change to the buffer removes
   stored contexts, so it cannot be read afterwards. (`approve()` already
   rejects the proposal when the context is missing at this point.)
2. **After `applyEdit`**, confirm that the buffer contains the replacement (the
   existing `editConfirmed` text check) and read `document.version` in the same
   synchronous step. That version is `confirmedVersion`.
3. **Immediately**, with no `await` in between, call
   `scanner.verifyFinding(document, { finding, edit: fix, confirmedVersion })`.
   A buffer change after confirmation makes the result `stale`. If there is no
   captured context or the edit is not confirmed, there is no verdict: report
   **unverified with the reason**, never the old rescan-based result.
4. Report **verified only for `resolved`**. Keep `reviewFlags`: for
   `decorative-image`, ask the developer to confirm the image is decorative.
5. For every other verdict, report applied (or unverified for `mismatch`) and
   show the reason from the table.
6. Use the existing rescan-based verification **only when the verdict is
   explicitly `unsupported`** (HTML and Razor).
7. **Keep calling `refreshDocument(document)`.** `verifyFinding` publishes no
   snapshot, diagnostic or `onDidChangeScan` event, so the normal rescan is
   still what updates Problems, the sidebar and stored contexts.

```ts
// approve(), sketched for Bradley; the extension does not do this yet.
const finding = scanner.getIssueContext(fix.issueId);   // step 1: before applyEdit
// ... existing applyEdit ...
const editConfirmed = document.getText() === expected;  // step 2
const confirmedVersion = document.version;              // same synchronous step
const verdict = editConfirmed && finding
  ? scanner.verifyFinding(document, { finding, edit: fix, confirmedVersion }) // step 3
  : undefined;
const scan = scanner.refreshDocument(document);         // step 7: still publishes results

if (!finding) {
  return { status: "unverified", message: "Edit applied, but the finding context was unavailable, so the fix could not be verified." };
}
if (!editConfirmed || !verdict) {
  return { status: "unverified", message: "The applied edit could not be confirmed in the target buffer, so the fix could not be verified." };
}
switch (verdict.status) {
  case "unsupported":
    // step 6, explicit only: HTML and Razor keep the existing rescan-based result, using `scan`.
    return existingRescanResult(scan);
  case "resolved":
    // step 4: verified; the decorative-image flag must reach the developer.
    return verdict.reviewFlags.includes("decorative-image")
      ? { status: "verified", message: `${verdict.detail} Confirm that the image is decorative; otherwise give it a meaningful alt.` }
      : { status: "verified", message: verdict.detail };
  case "mismatch":
    return { status: "unverified", message: `${verdict.detail} Review a fresh scan.` };
  case "undecided":
    return { status: "applied", message: `Edit applied; not verified. ${verdict.notice.message}` };
  default:
    // step 5: remains, out-of-scope, ambiguous, not-found, stale, unavailable.
    return { status: "applied", message: `Edit applied; not verified (${verdict.status}). ${verdict.detail}` };
}
```

## Angular template routing

Angular template scanning follows the
[implementation plan](angular/implementation-plan.md). The extension
identifies Angular external templates and routes them away from the HTML
parser, which misreads Angular binding syntax.

`src/angularTemplates.ts` classifies `.html` documents using workspace evidence
only. It never uses markup syntax and never executes TypeScript or application
code:

1. The nearest `angular.json` defines the Angular workspace, so nested
   workspaces resolve to the innermost configuration. The file is read as data.
2. Application entry documents (`architect.build` `index` options) keep the HTML route.
3. A literal `templateUrl` in a `.ts` file inside the workspace, resolved
   relative to that file, identifies an Angular template. This is the strongest
   evidence.
4. Otherwise, `*.component.html` inside a configured project root identifies
   an Angular template by convention.
5. Every other `.html` file keeps the ordinary HTML route, including files
   that contain Angular-like syntax.

An identified template is parsed by the Angular compiler (see below) and never
falls back to the HTML parser. Every detector that applies to component
templates runs on it (see "Angular detectors"); the result is `analyzed` when
every check is decided and `partial` when some checks could not be decided.
`scanAccessibilityOutcome(source, fileUri, { template, angularCompiler })`
receives the classification and the compiler state. Existing callers that omit
them are unchanged, and `.cshtml` files are never reclassified.

The index is built once at activation. Stage 1 finds `angular.json` files.
Stage 2 reads `.ts` files only inside those workspaces, skipping
`node_modules`, `bin`, `obj`, `dist`, `.git`, `.vs` and `.angular`. While
stage 1 runs, `.html` files are skipped as initializing. After stage 1, only
files inside Angular workspaces wait for stage 2.

File watchers keep the index current. A `.ts` change re-reads that file only,
and an `angular.json` or workspace-folder change rebuilds the index.
Automatic rescans perform an in-memory lookup. When a file's classification
changes, the active page is rescanned and other stored results for that file
are removed. The repository command waits for the index before discovery. If
discovery fails, `.html` files are skipped with the failure reason rather than
routed as HTML.

Limitations:

- `templateUrl` values that are computed, concatenated or resolved through
  path aliases are not followed.
- References are read from saved `.ts` files.
- `templateUrl` references outside an `angular.json` directory are ignored.
- Paths are compared case-insensitively and without the URI scheme.
- Angular-like syntax in an unidentified `.html` file is scanned as HTML and
  can produce unreliable findings.

## Angular template parsing

`@angular/compiler` 18.2.14 is ESM-only and the extension compiles to
CommonJS. `src/accessibility/angularCompiler.ts` loads it once with a dynamic
`import()` at activation, without blocking HTML or Razor scanning. Scanning
stays synchronous and reads the loader's current state:

| State | Angular template outcome |
| --- | --- |
| Loading | `skipped`: the parser is still loading. Results recorded while loading are refreshed once it settles, and the repository command waits for it. |
| Unavailable | `skipped` with the load error. One warning is shown at activation. |
| Ready, parse errors | `skipped` with the first error's line and column and a count of the others |
| Ready, parsed | `analyzed` when every applicable check is decided; `partial` with coverage notices when some are not (see "Angular detectors") |
| Unexpected internal error | `failed` |

`parseAngularTemplate()` in `src/accessibility/angular.ts` calls
`parseTemplate()` with whitespace preserved. It reads the template text only
and never compiles or runs application code. An adapter converts the result
into parse5-shaped nodes that the existing detectors read:

- Only rendered elements (native elements and custom component hosts) and
  text become nodes. `attrs` holds static attributes only, with the first of
  any duplicates, as parse5 does. HTML element and attribute names in `attrs`
  are lowercased, as parse5 does; `elementInfo` keeps the source spelling. SVG
  and MathML keep their namespace and case.
- Bindings (property, attribute, class, style, animation, two-way and
  interpolation), events, references and template variables are kept in
  `elementInfo` with their expressions, unevaluated expression ASTs and spans.
  Interpolated text and ICU expressions are text nodes marked as dynamic.
  Interpolated text also records its literal text (`staticText`) and its value
  as for an interpolated binding. A bound expression that can never be nullish
  (an array or object literal, or an interpolation) is marked `nonNullish`.
- An `ng-container` with input bindings, or one hosting a structural directive
  other than `*ngIf` and `*ngFor` (for example `*ngTemplateOutlet`), is
  recorded in `contentOutlets`: a directive may fill it with content that is
  not in its children.
- `ng-container`, `ng-template`, `ng-content` and control-flow blocks are not
  DOM elements. Their children attach to the nearest rendered ancestor, and
  each node records a control-flow path: `exclusive` (branches of one `@if`,
  `@switch`, `@for`/`@empty` or `@defer` group), `conditional` (`*ngIf`,
  `ng-content` fallback), `repeated` (`@for`, `*ngFor`), `fragment`
  (`ng-template` and other structural directives) and `container`. Only
  branches of the same exclusive group are mutually exclusive. Exclusive steps
  also record the group's branch count and whether it is `exhaustive` (an `@if`
  chain ending in `@else`, or `@switch` with `@default`). A `*ngFor` step's
  expression is its `ngForOf` binding (`*ngFor="items"`).
- A `*directive` element is visited once even though Angular wraps it in a
  template that shares its attributes.
- A native `<template>` element (HTML namespace) is a node with its attributes,
  but its content is not visited: Angular's renderer appends that content to
  the inert `template.content`, as the browser parser does, and the HTML route
  skips it too. Content an application clones from a native template at
  runtime is not analyzed. `ng-template` and SVG `<template>` are unaffected.
- Parser warnings (non-error diagnostics) are recorded in `warnings` but are
  not reported or used by any check.
- Locations use Angular's UTF-16 offsets into the original text. Lines and
  columns are recomputed with `\r\n`, `\r` and `\n` as line breaks, matching
  parse5 and VS Code. Void and self-closing elements have no end tag location.
  An implicitly closed element spans its content.

Limitations:

- Angular 18 is outside Angular's support window, and npm reports XSS
  advisories for 18.2.14. They concern the code Angular generates for a
  running application, not `parseTemplate()`, but the version must be
  replaced before enterprise use.
- Importing the compiler sets the process-wide `globalThis.ng.ɵcompilerFacade`
  in the shared extension host.
- `#ref` targets of `else`, `ngTemplateOutlet` and similar inputs are recorded
  but not resolved. Their `ng-template` content is treated as a reusable
  fragment.
- Angular 17+ requires `@`, `{` and `}` in text to be escaped. Unescaped
  occurrences are parse errors, as they are for Angular's own compiler.

## Angular value resolution

`src/accessibility/angularValues.ts` is pure: it reads the adapter's
metadata, never evaluates an expression, and does not load the compiler. The
Angular detectors use it (see "Angular detectors").

Each binding carries a `value` derived from its expression's AST node types:

- `literal`: a literal primitive (string, number, boolean, `null`,
  `undefined`), a signed number literal such as `-1`, or an interpolation whose
  parts are all literals. Interpolation is rendered as Angular renders it, with
  `null` and `undefined` as empty text.
- `empty`: a blank expression such as `[alt]=""`. This is different from the
  literal empty string `[alt]="''"`.
- `expression`: anything else (property reads, calls, pipes, operators,
  conditionals, safe navigation). Its value is unknown.

`resolveAngularAttribute(element, info, name)` returns one of three states:

- `missing`, with a span when a source definitely removes the attribute
- `known`, with the value and the deciding span
- `unresolved`, with a reason, every deciding span and the expression

Names match case-insensitively on HTML elements and exactly on SVG and MathML.

| Source | Result |
| --- | --- |
| Static `alt="x"`, `alt=""`, `alt` | Known (empty is known, not missing) |
| `[attr.alt]` literal / `null` or `undefined` | Known as `String(value)` / missing |
| `[alt]` or `[title]` literal string, number or boolean | Known |
| `[id]` literal string, number or boolean (every HTML element) | Known; `null`/`undefined` are unresolved |
| `[for]` or `[htmlFor]` on `label`; literal string, number or boolean | Known as the `for` attribute; `null`/`undefined` are unresolved |
| `[kind]` on `track`; literal string, number or boolean | Known as the `kind` attribute; `null`/`undefined` are unresolved |
| `[alt]` or `[title]` bound to `null` or `undefined` | Unresolved (`property-literal`) |
| `[tabindex]` or `[tabIndex]` integer literal, or integer string such as `'07'` (int32 range) | Known as the integer the `tabIndex` setter writes (`"7"`) |
| `[tabIndex]` other literals (`1.5`, `true`, `null`, `'abc'`) | Unresolved (`property-literal`) |
| `[type]` on `input`/`button`; literal string, number or boolean | Known; `null`/`undefined` are unresolved |
| `[hidden]`, or `[disabled]` on `button`, `fieldset`, `input`, `optgroup`, `option`, `select`, `textarea`: `true` / `false` / other literals | Known (present) / missing / unresolved |
| `[href]` on `a`/`area` | Unresolved (`property-binding`): Angular sanitizes the URL value |
| `[attr.hidden]="false"` | Known `"false"`; the attribute is present |
| Other property bindings with a matching name, such as `[aria-label]`, `[ariaLabel]`, `[role]`, or `[disabled]` on an element without a native `disabled` property | Unresolved (`property-binding`) |
| A property or two-way binding on a custom element (tag contains `-`) | Unresolved (`component-input`) |
| A blank expression | Unresolved (`empty-expression`) |
| Any non-literal expression | Unresolved (`expression`); never missing |

Bindings override static attributes. Several bindings, or several static
duplicates, must agree exactly; otherwise the result is unresolved
(`conflict`, or the shared reason when all of them are unresolved). Control
flow does not change values.

Native property semantics are modelled only where both Angular and the HTML
specification fix the result. Angular binds `[tabindex]` to the DOM `tabIndex`
property and `[for]` to `htmlFor` (`DomElementSchemaRegistry` `_ATTR_TO_PROP`),
and its DOM schema limits `disabled`, `type`, `href` and `htmlFor` to the
elements listed above. `HTMLLabelElement.htmlFor` reflects the `for`
attribute; `HTMLOutputElement.htmlFor` is a token list and is not modelled.
`HTMLTrackElement.kind` (a string on `track` in Angular's schema) sets the
`kind` attribute to the given value; its getter is limited to known values,
which does not affect the attribute. The HTML
specification's reflection rules (Common DOM interfaces, "Reflecting content
attributes in IDL attributes") say that `DOMString` and `long` setters always
write the attribute, a `long` as an integer string, and boolean setters add
the attribute for `true` and remove it for `false`. Conversions that are not
plainly deterministic (non-integer numbers, booleans and `null` assigned to
`tabIndex`) stay unresolved.

`resolveAngularExclusion(element, elementInfo, policy)` checks `hidden` and
`aria-hidden` on the element and its rendered ancestors, and
`role="none"`/`presentation` on the element only. `policy` selects which of the
three apply (`{ hidden, ariaHidden, presentationRole }`); a boolean means
`hidden` and `aria-hidden` plus, when true, the presentation role.

- Any definite exclusion means `excluded`.
- Otherwise, any unresolved value means `unresolved`. Each cause records the
  element, the attribute and its resolution with spans.
- Otherwise, the element is `included`.

Unrelated bindings and events never affect the result, and neither does markup
on `ng-container` or `ng-template`. Razor-only exclusions (`runat`, `asp-*`)
do not apply. How a detector treats an unresolved exclusion is decided per rule
(see "Angular detectors").

Value-resolution limitations:

- A directive input on a native element (for example `<img appX [alt]="'x'">`)
  is resolved as the DOM attribute. Directive host bindings can add attributes
  that the template does not show.
- Constant expressions (`'a' + 'b'`), conditionals with literal branches,
  `??` and `@let` values are not folded; they stay unresolved.
- A partly literal interpolation such as `aria-label="Edit {{ x }}"` is
  unresolved even though it cannot be blank.
- `i18n-*` attributes resolve to the source-language value.

`resolveAngularPresence(element, info, name)` answers a narrower question:
does the rendered element have the attribute at all, whatever its value? It
returns `present`, `absent` or `unknown` (with a reason and spans). Rules that
only test for an attribute's existence use it.

| Source | Presence |
| --- | --- |
| Static attribute | Present |
| `[attr.x]` literal `null` or `undefined` / other literal | Absent / present |
| `[attr.x]` expression or blank expression | Unknown (it may evaluate to `null`) |
| `[alt]`, `[title]` or `alt="{{ x }}"` on a native element | Present, because the DOM setter always writes the attribute (even `"null"`). A blank expression (`[alt]`, `[alt]=""`) is unknown. |
| `[tabindex]`/`[tabIndex]` on a native element, `[type]` on `input`/`button`, `[href]` on `a`/`area` | Present, for any non-blank expression (the setter always writes the attribute; `tabIndex = null` writes `"0"`) |
| `[hidden]`, or `[disabled]` on its native elements: literal `true` / `false` / other | Present / absent / unknown |
| Other property bindings, two-way bindings, custom-element inputs | Unknown |
| Several bindings | Present or absent only if they all agree; otherwise unknown |

Bindings override static attributes, so `alt="a" [attr.alt]="null"` is absent.

## Angular detectors

`src/accessibility/angularDetectors.ts` runs every detector that applies to
component templates (14 of the 18 rules) on the parsed template. Shared, route-independent
pieces live in `src/accessibility/detectorCore.ts`: the issue factory (IDs,
ranges, de-duplication, sorting), finding messages, the naming-attribute list
and each adapted rule's verdict. The HTML/Razor route uses the same pieces, so
equivalent static markup produces identical findings on both routes. The HTML
loop, its global exclusion and the Razor heuristics are otherwise unchanged.

**Three-valued verdicts.** Each rule computes `true`, `false` or `"unknown"`
for an element with Kleene logic (`and(false, unknown)` is `false`;
`or(true, unknown)` is `true`; otherwise unknown propagates).

- `true`: a finding with the HTML route's rule ID, message, severity,
  remediation and occurrence ID format, at the element's start tag
  (`inline-text-contrast`: at the foreground colour token, as on HTML).
- `false`: nothing.
- `"unknown"`: no finding, and one coverage notice at the element's start tag
  (where the finding would have been), citing the deciding sources, for
  example `Image Text Alternative not checked: depends on the runtime value of
  [hidden]="collapsed" on <div>.`

An unresolved value only produces a notice when it can change the verdict.
`<img [hidden]="collapsed" alt="Logo">` produces nothing, because `alt` is
present either way, and `<div hidden><img [attr.alt]="x"></div>` produces
nothing, because the definite exclusion wins.

**Outcome.**

| Status | Angular template |
| --- | --- |
| `analyzed` | Every applicable check finished within its supported scope and none is undecided. The result may contain findings. |
| `partial` | At least one check could not be decided in this file. Findings are kept, and each undecided check is a coverage notice. The `reason` gives the evidence and the number of undecided checks, for example `Angular component template (referenced by templateUrl in app.component.ts). 2 checks could not be decided by static analysis.` |
| `skipped` | Reliable analysis could not begin: the compiler is loading or unavailable, or the template has a parse error. |
| `failed` | An unexpected scanner error. |

- Zero findings is not accessibility compliance. An `analyzed` template has no
  confirmed findings and no undecided checks within the documented scope only.
- Inherent limits that apply to every template (child components, directive
  host bindings, external CSS, the document-level rules below) never make a
  template `partial` by themselves, as layouts and external CSS do not on the
  HTML route. Only checks undecided in this file do.
- The four document-level rules (`document-language`, `document-title`,
  `landmark-main`, `meta-viewport-zoom`) are not applicable to component
  templates and do not run on them (decision E9). Application entry pages such
  as `index.html` stay on the HTML route, where they run.
- Until Phase 4.8, every Angular template was `partial` with a file-level
  notice at 0:0 listing the adapted checks. That notice no longer exists.

| Rule | Angular status | Notes |
| --- | --- | --- |
| `image-text-alternative` | Supported (Phase 4.1) | Same verdict as HTML: no `alt` (any value) and no non-blank `aria-label`, `aria-labelledby` or `title`. `alt` uses presence; naming attributes use resolved values. |
| `iframe-name` | Supported (Phase 4.2) | Same verdict as HTML: no non-blank naming attribute and no `role` attribute of any value. Naming attributes use resolved values; `role` uses presence. |
| `tabindex-positive` | Supported (Phase 4.2) | Same verdict and message as HTML: a resolved `tabindex` that is an integer greater than 0 after trimming. Static, `[attr.tabindex]`, `[tabindex]`/`[tabIndex]` integer literals and literal interpolation are resolved. |
| `aria-hidden-focusable` | Supported (Phase 4.2) | Same verdict as HTML: the element's own resolved `aria-hidden` is `true` and it is focusable. A valid integer `tabindex` decides focusability; otherwise native focusability (`button`, `select`, `textarea`, `iframe`; `input` unless `type="hidden"`; `a` with an `href`; never with `disabled`). On anchors, a static `routerLink`, or one bound to a non-null literal, an array or object literal or an interpolation, counts as an `href`; it never removes one. |
| `clickable-non-interactive` | Partial (Phase 4.2) | Same verdict and message as HTML for a `div`/`span` with a static `onclick` or an element-level `(click)`/`on-click` handler: reported unless it has both a `tabindex` attribute (presence) and a non-blank `role`. Global listeners (`(document:click)`, `(window:click)`, `(body:click)`) are not element handlers. Partial because directive host bindings are not visible (see limitations). |
| `empty-heading` | Supported (Phase 4.3) | Same verdict and message as HTML: an `h1`–`h6` with no possible name from its naming attributes or content (see "Name from content"). Any `role` or a missing closing tag makes the heading possibly named, as on HTML. |
| `button-name` | Supported (Phase 4.3) | Same verdict and message as HTML: no possible name from naming attributes, content, a wrapping `<label>`, or a `<label for>` matching the button's `id` (label content is not validated, as on HTML). A dynamic `id` or `for` that may associate a label is undecided. |
| `link-name` | Supported (Phase 4.3) | Same verdict and message as HTML for an anchor with an `href` (presence, or `routerLink` evidence as for `aria-hidden-focusable`) and no possible name. A bound `routerLink` that may be nullish makes the `href` undecided. |
| `form-control-name` | Partial (Phase 4.4) | Same verdict and message as HTML for `select`, `textarea` and supported `input` types (a missing type is `text`; the type is lowercased, not trimmed; an unresolved `[type]` is undecided). A control is possibly named by a naming attribute, any `role`, a custom-element ancestor such as `mat-form-field` (undecided: the component may supply a label), a duplicate `id` that always renders with it (a duplicate that may render with it, including in another loop iteration, is undecided; Phase 4.6), or an associated label whose content may name it (see "Form control labels"). Partial because labels supplied by parent components or directives are not visible. |
| `table-headers` | Partial (Phase 4.5) | Same verdict and message as HTML for a native `table` with data cells (`td`) and no header cells (`th`). Cells belong to the nearest table; nested tables are checked on their own. See "Table cells and caption tracks". Partial because rows and headers supplied by components, projection, outlets or Angular Material cell definitions are not visible. Custom table components (`<mat-table>`, `<app-table>`) are not checked. |
| `media-captions` | Supported (Phase 4.5) | Same verdict and message as HTML: a `video` with no descendant `track` whose `kind` is `captions` (trimmed, case-insensitive; static, `[attr.kind]` or `[kind]`). `audio` is not checked, as on HTML. A caption track's source, language and content are not validated. |
| `heading-order` | Partial (Phase 4.6) | Same skip test (`level > previous + 1`) and message as HTML, against the immediately preceding rendered heading. See "Heading order". Partial because headings rendered by components, projection or outlets are not visible. |
| `duplicate-id` | Partial (Phase 4.6) | Same message as HTML for known, trimmed, non-empty ids (static, `[id]`, `[attr.id]`, literal interpolation) on HTML elements. See "Duplicate ids". Partial because dynamic ids and loop repetition can only be reported as undecided, and the analysis is limited to one template. |
| `inline-text-contrast` | Partial (Phase 4.7) | Same declaration subset, 3:1 threshold, message and token location as HTML for a `p` with direct text. Colours may also come from Angular styling bindings. See "Inline text contrast". Partial because component, global and directive styles are not visible, and many runtime styles can only be reported as undecided. |
| `document-language`, `document-title`, `landmark-main`, `meta-viewport-zoom` | Not applicable (E9) | Document-level rules for `<html>`, `<head>`, `<body>` and the viewport `<meta>`, which belong to the application's entry page, not to component templates. They are not run on Angular templates and never make a result partial. |

Detector status describes each check's supported static scope. It is not a
measure of WCAG coverage: 14 applicable detectors cover a small part of WCAG,
and a template without findings can still fail many success criteria.
| All other rules | Not yet available | Not run on Angular templates. Ordinary HTML and CSHTML still run them. |

Every rule is checked once per source element in every branch, loop and
fragment. Rules run in the HTML route's per-element order, so findings at the
same position are listed identically on both routes.

**Name from content** (`empty-heading`, `button-name`, `link-name`) follows the
HTML route's `mayHaveNameFromContent` order, three-valued:

| Content | Contribution |
| --- | --- |
| Static non-blank text; interpolated text with non-blank literal text (`Save {{ n }}`); a literal interpolation (`{{ 'Save' }}`) | Name |
| Blank text, `{{ '' }}`, `{{ null }}`; `script`/`style`/`template` | Nothing |
| Pure interpolation (`{{ label }}`, pipes) and ICU expressions | Undecided |
| A descendant's non-blank naming attribute (`aria-label`, `aria-labelledby`, `title`) | Name; dynamic values are undecided |
| A descendant image: missing `alt` (file-name fallback), non-blank `alt` / empty `alt` | Name / nothing; a dynamic `alt` is undecided. An image with a presentation role contributes nothing. |
| A descendant with `hidden` or `aria-hidden="true"` | Nothing; a dynamic value is undecided (strict D8) |
| Foreign content (`svg`, MathML) and embedded content (`input`, `select`, `textarea`, `object`, `iframe`, `canvas`, `audio`, `video`) | Name (possible), as on HTML |
| A custom element (`app-icon`, `mat-icon`) | Undecided, unless it has a non-blank naming attribute: its component renders the content |
| `<ng-content>` | Undecided: the parent component projects the content |
| An `ng-container` outlet (`*ngTemplateOutlet`, `[ngComponentOutlet]`, other directives) | Undecided |
| `[textContent]`/`[innerText]` with a string literal / any other value; `[innerHTML]` | Name if non-blank / undecided; undecided. The binding replaces the element's children. |
| Content under control flow the element does not share (`@if`, `@switch`, `@for`, `@defer` branches, `*ngIf`, `*ngFor`, `ng-template`, `<ng-content>` fallback) | Undecided when it would supply a name; nothing when it is empty in every rendering. `ng-container` alone does not affect rendering. |

Notices name the deciding source, for example `depends on the runtime value of
{{ label }}`, `depends on the content of <mat-icon>`, `depends on content
projected into <ng-content>` or `depends on conditional content (@if
(saving)) and 1 more`.

**Form control labels** (`form-control-name`) follow the HTML route's
`formControlMayHaveName`. A label is associated with a control when:

- its `for` matches the control's non-empty `id` (static, `[for]`/`[htmlFor]`,
  `[attr.for]`, `[id]`, `[attr.id]`), or
- it wraps the control and has no `for`.

An unresolved `for` or `id` is undecided while the other side could match. Two
unresolved values are never assumed to match or to differ. An explicit
(`for`/`id`) association also needs the label and control to render together:

| Relationship | Association |
| --- | --- |
| Different branches of one exclusive group (`@if`/`@else`, `@switch`) | None: they never render together |
| The label is under control flow the control does not share (`@if`, `*ngIf`, `ng-template`, …) | Undecided: `a conditional label (@if (x))` |
| The control is under a loop (`@for`, `*ngFor`) | Undecided: `an id repeated by @for (items)`, because every repetition renders the same id |
| The control alone is conditional, or both share the same control flow | As resolved |

An associated label names the control when its content may supply a name
(name from content, skipping the control itself) or when it is hidden
(conservatively possibly named, as on HTML). Angular form bindings
(`formControlName`, `[formControl]`, `[(ngModel)]`, `[formGroup]`) neither
supply nor suppress a name, and a placeholder is not a name. Custom form
components are not checked; only native controls are.

**Table cells and caption tracks** (`table-headers`, `media-captions`) look at
the element's rendered descendants, stopping at nested tables for
`table-headers`.

| Content | `table-headers` | `media-captions` |
| --- | --- | --- |
| Static content, or content under control flow the table/video shares | Data or header cell as on HTML | Caption track as on HTML |
| A data cell in a branch or loop (`@if`, `@for`, `*ngIf`, `*ngFor`) | Data: it renders inside this table whenever it renders | — |
| A header cell that renders whenever the data cell does (no control flow the data cell does not share, ignoring `ng-container`) | Covers it | — |
| A header cell in a mutually exclusive branch from the data cell | Does not cover it | — |
| A header cell or track under other control flow (`@if`, `@for`, `*ngIf`, `*ngFor`, `ng-template`) | Undecided: `a conditional header cell (…)`, `a header cell in a template fragment (…)` | Undecided: `a conditional caption track (…)` |
| A data cell in a template fragment (`ng-template`, `*matCellDef` and other structural directives) | Undecided: it may render elsewhere or not at all | — |
| Content inside a custom element, `<ng-content>`, an `ng-container` outlet, or `[innerHTML]` | May supply headers (undecided); never counted as data | May supply a track (undecided) |
| A dynamic `kind` | — | Undecided |

Angular Material tables (`<table mat-table>`) define their cells in
`*matHeaderCellDef`/`*matCellDef` fragments, so they are undecided; the
component library's rendering is not simulated.

**Rendering together** (`duplicate-id`, `heading-order`, and duplicate ids in
`form-control-name`). Two elements are compared by their control-flow paths
and their custom-element (projection) ancestors:

| Relationship | Meaning |
| --- | --- |
| Different branches of one exclusive group, rendered once | Never together |
| The same exclusive branches inside a shared loop or template fragment | May be together: each iteration or copy may take a different branch |
| The same control flow (ignoring `ng-container`) | Always together |
| One is nested under extra control flow or a component host the other lacks | Whenever the nested one renders, the other renders too |
| Both have control flow or hosts the other lacks, or a template fragment separates them | May be together: static analysis cannot tell (for example `@if (a)` and `@if (!a)` are not recognized as exclusive) |

**Duplicate ids.** Analysis is template-scoped: it compares ids within one
template and does not establish application-wide id uniqueness.

| Case | Result |
| --- | --- |
| Equal ids that are always together | Finding at the later element (as on HTML) |
| Equal ids where one is nested | Finding at the nested element, whose rendering implies the duplicate |
| Equal ids that may be together | Notice at the later element, citing the first possible duplicate |
| Equal ids in exclusive branches rendered once | Nothing |
| A static id inside `@for`/`*ngFor` (any loop, including an outer one around `@empty`) or a template fragment | Notice: the id may repeat. A loop's `track` expression does not make ids unique. |
| Unresolved ids (`[id]="expr"`, conflicts, component inputs) | One consolidated notice per template, on the first unresolved id that may collide (repeated, or possibly together with another id). Identical expressions are not assumed to produce identical ids, nor different expressions different ids. |
| `[attr.id]="null"`, absent, empty or blank ids | Ignored (the attribute is removed or empty). `[id]="null"` assigns the property, so it is unresolved. |

Hidden, `aria-hidden` and presentational elements keep their ids, so they are
not excluded.

**Heading order.** For each heading, earlier headings are scanned backwards
without enumerating rendering paths:

- Excluded headings (`hidden`, `aria-hidden`, presentation role) and headings in
  another branch of an exclusive group are skipped.
- A heading that renders whenever this heading renders is the guaranteed
  predecessor and ends the scan.
- Conditional, repeated, projected, fragment and possibly hidden (D8) headings
  are possible predecessors. A possible predecessor is dropped when a later
  heading that renders whenever it renders comes between them.
- When every branch of an exhaustive `@if`/`@else` or `@switch`/`@default`
  group has a heading that renders whenever its branch renders (one level
  deep), those headings together are the guaranteed predecessor. `@for`/`@empty`,
  `@defer` and nested groups are not treated as exhaustive.

| Situation | Result |
| --- | --- |
| A guaranteed predecessor exists and every candidate skips a level | Finding; the message names the guaranteed predecessor (the highest level of an exhaustive group) |
| …but a component, `<ng-content>` or outlet that may add headings starts between them | Notice |
| Some candidates skip | Notice citing the conditional predecessors |
| No guaranteed predecessor (the heading may be first, or it is in a template fragment rendered elsewhere) | At most a notice |
| A heading inside a loop | The first iteration is checked as above. Later iterations follow the previous iteration's last heading, which may take a different branch, so any skipping body heading adds a notice. |

**Inline text contrast.** The Angular route keeps the HTML check's scope: a
`p` with direct non-blank text and no child element, no inline-styled
ancestor, no stylesheet in the template, and an opaque `#rgb`/`#rrggbb`
foreground and background measuring below 3:1. It adds the colours that
Angular styling bindings set, using Angular's precedence (verified against the
Angular 18 runtime): `[style.color]` over a `[style]` map over the static
`style`, with template bindings above directive host bindings.

| Source | Result |
| --- | --- |
| Static `style` | Read as on HTML: exactly one hex `color` and one hex `background-color` and nothing else, or the paragraph is not checked |
| `[style.color]`, `[style.background-color]`, `[style.backgroundColor]` with a string literal | The colour, located inside the quotes |
| `[style]="{ color: '…' }"` | The colour, below `[style.color]` and above the static `style` |
| `[ngStyle]="{ color: '…' }"` | The colour, written over the static `style`; undecided when a template binding also sets the property (the last write wins) |
| A literal `undefined` in a template binding | The next lower source applies |
| `null` or `''` (and `undefined` in NgStyle) | The property is removed, including a static declaration |
| A lone `[attr.style]="null"` | The static `style` is removed |
| A colour expression, an opaque map (`[style]="m"`, `[ngStyle]="o"`, `style="color: {{ c }}"`) or any other `[attr.style]` | Undecided |
| A named, translucent or unit-suffixed colour, a number, or a string map | Not measured (as unsupported static declarations on HTML) |
| A binding to another property (`opacity`, `display`, `background`, `font-size`, …) | Constant: not checked (as a static declaration). Unresolved: undecided, because it may be `null` |
| A binding that only sets box geometry (`width`, `height`, `min-`/`max-` sizes, `margin`, `padding`) | Ignored, on the paragraph and on ancestors |
| A styling binding on an ancestor | Constant: not checked (as an inline-styled ancestor). `null`: ignored. Unresolved: undecided |
| Class bindings, `[ngClass]`, events and other attributes | Ignored, as static classes are on HTML |

Text and stylesheets:

- Static text and literal text around an interpolation (`Total {{ n }}`)
  count. Pure interpolation (`{{ message }}`) may render blank, so it is
  undecided. Conditional text, conditional child elements, `<ng-content>`,
  `ng-container` outlets and `[innerHTML]`/`[textContent]` are undecided.
- Angular removes `<style>` elements and relative `<link rel="stylesheet">`
  elements from the template and treats them as component styles. Either
  disables the check, as a detectable stylesheet does on HTML, and so does any
  other stylesheet link. Instead of skipping silently, the Angular route
  reports one notice per template, on the first relevant paragraph, when the
  stylesheet keeps the check from evaluating any paragraph it would otherwise
  measure or leave undecided, whatever the ratio: `Inline Text Contrast Review
  not checked: depends on a stylesheet in this template, so contrast was not
  evaluated for 2 paragraphs.` There is no notice when no paragraph is
  relevant. A bound `rel` on a link (which may load a stylesheet) gives one
  notice citing the binding. The HTML route is unchanged and skips silently.
- Other scope limits stay silent and are documented, as on HTML: colours other
  than opaque hex values, statically styled ancestors, and a static `style`
  with any other declaration. Replacing a hex colour by hand with a named
  colour therefore clears a finding without fixing it; the contrast fix itself
  only accepts hex colours.
- The check reports only pairs below 3:1, the large-text minimum, so a pair
  between 3:1 and 4.5:1 that fails for normal text is not reported.

**Fixes.** A finding's range is the effective foreground token, whether it is
in the static `style`, a `[style.color]` literal or an object literal, so the
existing hex-only contrast fix replaces the token in place. A static colour
that a binding may override is undecided, so no finding (and no fix) is
offered for runtime-dependent styles.

**Per-rule exclusion policy.** The HTML route skips an element for most rules
when `hidden` or `aria-hidden="true"` is on it or an ancestor, or when it has a
presentation role. On Angular templates each rule honours only the mechanisms
that make its check irrelevant: `hidden` removes an element from rendering,
`aria-hidden` removes it from the accessibility tree but not from the screen or
the focus order, and a presentation role is ignored on focusable elements.

| Rule | `hidden` (element or ancestor) | `aria-hidden="true"` (element or ancestor) | `none`/`presentation` role |
| --- | --- | --- | --- |
| `image-text-alternative` | Excludes | Excludes | Excludes |
| `iframe-name` | Excludes | Excludes | Any role skips the rule |
| `tabindex-positive` | Excludes | Does not exclude | Does not exclude |
| `aria-hidden-focusable` | Excludes | (the rule's subject: the element's own value) | Does not exclude |
| `clickable-non-interactive` | Excludes | Does not exclude | Does not exclude |
| `empty-heading` | Excludes | Excludes | Excludes (any role already makes it possibly named) |
| `table-headers` | Excludes | Excludes | Excludes (as on HTML) |
| `media-captions` | Excludes | Does not exclude | Does not exclude |
| `heading-order` | Excludes (heading or ancestor; excluded predecessors are skipped) | Excludes | Excludes (as on HTML) |
| `duplicate-id` | Does not exclude | Does not exclude | Does not exclude |
| `inline-text-contrast` | Excludes | Does not exclude | Does not exclude |
| `button-name`, `link-name`, `form-control-name` | Excludes | Excludes | Does not exclude: ignored on focusable elements (any role already makes them possibly named) |

An unresolved exclusion value (for example `[hidden]="collapsed"` on an
ancestor) produces a notice only when the rest of the verdict is a violation.

Intentional differences from the HTML route:

- Razor server-control exclusions (`runat`, `asp-*`) do not apply to Angular
  templates.
- `tabindex-positive` and `clickable-non-interactive` are reported on elements
  with `aria-hidden="true"` (on the element or an ancestor) or a presentation
  role. The HTML route skips them.
- `aria-hidden-focusable` is not reported inside a `hidden` ancestor. The HTML
  route checks only the element's own `hidden`.
- `media-captions` is reported on a video with `aria-hidden="true"` (on the
  video or an ancestor) or a presentation role: captions serve people who watch
  the video. The HTML route skips it.
- `table-headers` counts only a table's own cells. On the HTML route a header
  cell inside a nested table also counts for the outer table, so
  `<table><tr><td><table><tr><th>…` is reported only on the Angular route.
- `duplicate-id` counts ids on hidden, `aria-hidden` and presentational
  elements, which the HTML route skips. Razor `@` id skipping does not apply.
- `heading-order` reports a notice instead of a finding when component,
  projected or outlet content sits between the two headings.
- `inline-text-contrast` checks paragraphs with `aria-hidden="true"` or a
  presentation role (the text is still visible), ignores bound box geometry
  (a static `width` still leaves the paragraph unchecked, as on HTML), and
  reports pure interpolation (`{{ message }}`) as undecided where the HTML
  route reads it as literal text. A stylesheet gives one notice instead of
  silence.
- A `<style>` inside a native `<template>` still disables contrast on Angular
  (Angular extracts it as a component style); on HTML it is inert.

Limitations:

- A directive or component input that captures a native property binding
  (for example `[alt]`, `[disabled]` with a forms directive, or `[tabIndex]`)
  is treated as the DOM property.
- Directive host bindings and host listeners are not visible. A directive
  can add `tabindex`, `role`, `aria-*` or click handling that the template does
  not show, so `clickable-non-interactive` can report an element that a
  directive makes keyboard accessible, and other rules can miss attributes a
  directive adds. Findings are not suppressed because an element carries an
  unrecognized attribute that might be a directive (decision E8, rejected).
- `routerLink` is recognized by name. On an anchor it is evidence of an
  `href`; RouterLink's `tabindex` on non-anchor elements is not modelled.
- Elements rendered by child components and inline templates are not visible.
- Content in an exhaustive set of branches (for example `@if { Saving }
  @else { Save }`) is undecided, even though one branch always renders.
- Label association for `button-name` ignores control flow and label
  visibility, as on the HTML route.
- `form-control-name` cannot see labels in a parent component's template or
  labels supplied by directives, so a control labelled that way is reported.
  `aria-labelledby` targets are not validated, as on the HTML route.
- `table-headers` does not check header visibility, `scope` or whether a table
  is a layout table, as on the HTML route. Content that this template cannot
  see may add headers but is never counted as data, so a table whose rows are
  all projected or rendered by components is not reported.
- `media-captions` checks only that a caption track is declared. It does not
  load or validate the track file, and a track inside a custom element counts
  as possibly present.
- `duplicate-id` and `heading-order` cannot see ids and headings in parent or
  child components, so collisions and outline problems across components are
  not detected. Correlated conditions (`@if (a)` and `@if (!a)`) are treated as
  independent, which produces notices rather than findings. Loop cardinality is
  unknown.
- `form-control-name` indexes labels by their exact `for` value once per
  template. A control is compared only with wrapping labels, labels whose `for`
  may match its id, and labels with an unresolved `for`. When most labels and
  controls use dynamic `for`/`id` values, every pair is still a candidate (each
  notice cites every possible label), so such templates remain the slowest
  case (about 0.2–0.3 s for 300 of each on the development machine).
- `inline-text-contrast` reads inline styles only. Component, global and
  directive host styles, inheritance, `!important` stylesheet rules, background
  images, text shadows and computed styles are not evaluated, and colours
  other than opaque hex values are not measured. Font size and weight are not
  modelled; the 3:1 threshold is already the large-text minimum. A static
  `style` outside the measured subset is not checked even when a binding might
  remove the extra declaration.
- Presence is not quality: `[alt]="null"` renders `alt="null"` and passes,
  as any static `alt` value does on the HTML route.
- Notices are stored in the scan snapshot. The sidebar shows the `reason`,
  and notices are not published to Problems.
- Automated fix verification requires an `analyzed` rescan, so a fix in a
  template with any undecided check is reported as applied, not verified, and
  a fix that turns a finding into an undecided check is applied. A proposed
  static attribute does not take effect when a binding overrides it (for
  example a static `alt` with `[attr.alt]="null"`, or a static `tabindex` with
  `[tabIndex]`); the rescan keeps the finding. A change that moves the element
  outside a detector's scope (for example a `role` on an unnamed button) clears
  the finding and is reported as verified. Angular remediation verification is
  therefore not production-ready; see the Phase 5 integration items in the
  progress document.

## Legacy Razor smoke check

Use the **Run OPS AODA Agent** launch configuration and open
[`contact.cshtml`](../tests/fixtures/legacy/contact.cshtml) in its Extension
Development Host. Run **OPS AODA: Scan Current Page** and expect four findings
for the file. Use **OPS AODA: Show Scan Issues** to select the unnamed submit
button. Add `Send` before the closing `</button>` tag and pause. Expect three
findings and the old issue details to clear. Undo the edit to restore all four.
The legacy fixture notes list further smoke checks and expected skip outcomes.
[Legacy Razor fixtures](../tests/fixtures/legacy/README.md)


## Competition demo support

Leading `@page`, literal `Layout = null` setup, a title containing
`@ViewData["Title"]`, escaped `@@` in style blocks, and a standalone
`@Html.AntiForgeryToken()` call are recognized. The helper's generated output
is uninspected and produces a located coverage notice. General C# blocks,
branches, loops and other helpers retain explicit skip outcomes.

HTML files treat at signs literally. Recoverable missing whitespace between
attributes produces a partial outcome and excludes the affected opening tag.
Other parse errors retain the conservative skip behavior. Partial results carry
findings and immutable located coverage notices through current-page and
repository scans. Fix application on a partial result reports applied and
requires rendered verification. It does not claim complete verification.

The unchanged original `tests/fixtures/demo-index.cshtml` is the demo regression
fixture. Its chat input produces a form-control-name finding on line 370.
Add an explicit label and repeat the scan, then save and refresh the running
OPS application. Rehearse the field's accessible name, typing and keyboard
behavior with the installed Windows OPS tools. The actual Windows rehearsal
requires that environment.
