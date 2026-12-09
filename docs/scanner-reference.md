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
| `inline-text-contrast` | 1.4.3 | A limited HTML-only review check for declared foreground and background colours on paragraphs. |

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
the rendered colours, text size, and weight for WCAG 1.4.3.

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
  possibly empty findings list, or `skipped` or `failed` with a reason and an
  empty list. Use this API when reporting scan coverage.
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
  The summary counts analyzed, skipped, and failed files and reports reasons
  for files it could not analyze.
- Diagnostics and scan snapshots are stored by URI and tied to a document
  version. Editing a document invalidates its results. A supported active
  editor rescans after a 400 ms pause, and rescanning one file preserves other
  files' diagnostics.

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

Findings and proposed edits are tied to their source version. Issue navigation
checks the current snapshot, document version, and original source text. When
reviewing a Copilot proposal, inspect the target file, original tag, and
replacement before choosing **Apply fix**. **Verified** means the target buffer
matched the approved edit and a fresh scan cleared the finding at that location.
**Applied** reports a confirmed edit alongside the scan outcome. **Unverified**
means VS Code accepted the edit but the resulting buffer could not be confirmed.

## Angular template routing

Angular template scanning is under development
([implementation plan](angular/implementation-plan.md)). The extension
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
falls back to the HTML parser. Accessibility checks are not yet adapted to
Angular, so the outcome is always `skipped` with the evidence and the parse
result in its reason. It is never reported as clean.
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
| Ready, parsed | `skipped`: the element count, and that Angular checks are not yet available |
| Unexpected internal error | `failed` |

`parseAngularTemplate()` in `src/accessibility/angular.ts` calls
`parseTemplate()` with whitespace preserved. It reads the template text only
and never compiles or runs application code. An adapter converts the result
into parse5-shaped nodes that the existing detectors read:

- Only rendered elements (native elements and custom component hosts) and
  text become nodes. `attrs` holds static attributes only, with the first of
  any duplicates, as parse5 does. HTML element names are lowercased; SVG and
  MathML keep their namespace and case.
- Bindings (property, attribute, class, style, animation, two-way and
  interpolation), events, references and template variables are kept in
  `elementInfo` with their expressions, unevaluated expression ASTs and spans.
  Interpolated text and ICU expressions are text nodes marked as dynamic.
- `ng-container`, `ng-template`, `ng-content` and control-flow blocks are not
  DOM elements. Their children attach to the nearest rendered ancestor, and
  each node records a control-flow path: `exclusive` (branches of one `@if`,
  `@switch`, `@for`/`@empty` or `@defer` group), `conditional` (`*ngIf`,
  `ng-content` fallback), `repeated` (`@for`, `*ngFor`), `fragment`
  (`ng-template` and other structural directives) and `container`. Only
  branches of the same exclusive group are mutually exclusive.
- A `*directive` element is visited once even though Angular wraps it in a
  template that shares its attributes.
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
