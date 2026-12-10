# OPS AODA Agent: Angular Implementation Progress

**Status:** Phase 0 complete (2026-12-09). Phase 1 implemented and verified (2026-12-09); awaiting Matthew's review. Phase 2 implemented (2026-12-09); automated checks pass, and Matthew confirmed compiler loading and parsing in the Extension Development Host. Phase 3 implemented (2026-12-09); awaiting review.  
**Current phase:** Phase 3 — Dynamic value handling (Ready for review)  
**Owner:** Matthew  
**Target:** eApprovals (Angular 18)  
**Initial milestone:** Thursday, December 10, 2026

Read alongside [`implementation-plan.md`](implementation-plan.md) and the repository's applicable agent instructions.

## 1. Phase status

| Phase | Name | Status | Evidence / notes |
| --- | --- | --- | --- |
| 0 | Repository analysis | Complete | Baseline, inventory and design reviewed. Architecture and final decisions approved by Matthew on 2026-12-09 (Section 2). |
| 1 | Angular template identification | Ready for review | Implemented 2026-12-09. `npm run typecheck` exits 0. `npm test` passes 410 of 410 tests (394 existing + 16 new). Manual Extension Development Host check not performed. See the log entry. |
| 2 | Angular parsing | Ready for review | Implemented 2026-12-09 with `@angular/compiler@18.2.14` (dependency approval confirmed by Matthew). `npm run typecheck` exits 0. `npm test` passes 423 of 423 (410 existing, of which 3 expectations changed intentionally, + 13 new). **Extension Development Host:** Matthew confirmed (2026-12-09) that the compiler loads and `archive.component.html` parsed two elements. The other Section 8 manual steps are not recorded as performed. See the log entries. |
| 3 | Dynamic value handling | Ready for review | Implemented 2026-12-09 (decisions D1–D9 approved). `npm run typecheck` exits 0. `npm test` passes 435 of 435 (423 existing + 12 new). No extension-visible change, so no Extension Development Host check was needed. See the log entry. |
| 4 | Existing detector compatibility | Not started | Pending detector inventory and value handling |
| 5 | Scanner integration | Not started | Pending compatible detector implementation |
| 6 | Testing and validation | Not started | Incremental tests required in all earlier phases |

Allowed status values: Not started, In progress, Blocked, Ready for review, Complete. Mark Complete only after acceptance criteria and developer review are satisfied. Verify the repository before changing status; this initial table does not establish whether Angular work already exists in another session or branch.

## 2. Confirmed decisions

| Decision | Status / rationale |
| --- | --- |
| Angular 18 target | Confirmed by Matthew; eApprovals uses Angular 18 |
| Parser | Use `@angular/compiler` and `parseTemplate()` |
| Compiler version | **Conditionally approved 2026-12-09:** `@angular/compiler@18.2.14` for the proof of concept, subject to organizational dependency approval. Angular 18 is unsupported: angular.dev/reference/releases, checked 2026-12-09, says "Angular versions v2 to v20 are no longer supported". A maintained version (v21 LTS or v22) must be evaluated before enterprise deployment. |
| Module loading | **Approved 2026-12-09: strategy B.** The compiler is ESM-only, and a static import fails under `module: Node16` (TS1479, reproduced in Phase 0). Load it with a dynamic `import()` during extension initialization and keep scanning synchronous afterwards. Initialization failure must not affect HTML/CSHTML. |
| Detector scope | Adapt existing detectors before increasing WCAG coverage |
| Dynamic values | Distinguish missing, known and unresolved values without executing application code. **Approved 2026-12-09:** resolution is per detector and per relevant attribute. An unresolved value never suppresses unrelated definite violations, and unknown is neither compliance nor violation (plan Section 5). |
| Control flow | **Approved 2026-12-09:** preserve control-flow metadata and distinguish exclusive branches, independent conditionals, repeated elements and reusable fragments. Separate scopes are not assumed exclusive (plan Section 5.1). |
| Initial template scope | External Angular templates; inline TypeScript templates deferred |
| Template identification | **Approved 2026-12-09:** workspace configuration, then `templateUrl` references (preferred), then filename convention. Classification uses a cached index for automatic rescans (plan Phase 1). |
| Unrecognized HTML | **Final 2026-12-09:** the ordinary HTML route is preserved. Files are not skipped or reclassified solely because they contain Angular-like syntax. Project configuration and component template references take priority, and the limitation is documented. |
| Compiler unavailable | **Final 2026-12-09:** `skipped` with an explicit reason. Unexpected execution errors remain `failed`. |
| Unresolved values | **Final 2026-12-09:** no confirmed-violation diagnostics from unresolved values. Limitations are recorded through existing `ScanOutcome` mechanisms where practical. |
| Inline contrast (Angular) | **Final 2026-12-09:** enable narrow static inline analysis in Phase 4, subject to compatibility testing |
| Dependency gate | **Final 2026-12-09:** organizational dependency approval is required before installing `@angular/compiler`. **Satisfied 2026-12-09:** Matthew confirmed approval for 18.2.14; installed with an exact pin. |
| Compiler state delivery (Phase 2) | **Approved 2026-12-09:** the extension owns one loader and passes its state through `ScanOptions.angularCompiler`, so the scanner stays a pure function of its inputs (no module-level singleton) |
| Whitespace (Phase 2) | **Approved 2026-12-09:** `preserveWhitespaces: true` so every text node keeps its source span |
| Angular parse errors (Phase 2) | **Approved 2026-12-09:** any error-level compiler diagnostic produces `skipped` with the first error's location, matching the HTML route. A `partial` policy may be revisited in Phase 4. |
| Extension host verification (Phase 2) | **Approved 2026-12-09:** automated real-host run via `--extensionTestsPath`; replaced by a manual F5 check because VS Code was updating (see the Phase 2 log) |
| Phase 3 boundary (D1) | **Approved 2026-12-09:** resolver, exclusion helper and tests only. Angular outcomes stay `skipped`; `image-text-alternative` is wired in the Phase 5 slice step. |
| Attribute coverage (D2) | **Approved 2026-12-09:** generic resolver; explicit property semantics only for the image-slice attributes (`alt`, `title`, `hidden`). Others are added in Phase 4. |
| `[alt]`/`[title]` bound to `null`, `undefined` or a blank expression (D3) | **Approved 2026-12-09:** unresolved |
| ARIA and role property bindings (D4) | **Approved 2026-12-09:** `[aria-label]`, `[ariaLabel]` and `[role]` are unresolved |
| Conflicting sources (D5) | **Approved 2026-12-09:** unresolved |
| Signed number literals (D6) | **Approved 2026-12-09:** `-1` and `+2` are literals |
| HTML attribute name case (D7) | **Approved 2026-12-09:** lowercased in the adapter's parse5 `attrs`, as parse5 does |
| Unresolved exclusion for the image slice (D8) | **Approved 2026-12-09:** strict (no finding; a coverage notice later). The helper itself only reports `unresolved`; per-rule policy is reviewed in Phase 4. |
| Property bindings on custom elements (D9) | **Approved 2026-12-09:** unresolved (probably component inputs) |
| Fixtures | **Final 2026-12-09:** synthetic Angular 18 fixtures until authorized eApprovals templates are available |
| Scanning mode | Unrendered static analysis |
| HTML/Razor | Preserve existing support; further development paused |
| Architecture | **Approved 2026-12-09:** an Angular AST adapter feeding the existing detectors, with minimal detector changes, Angular metadata preserved, and original source locations (plan Section 4) |
| Sequencing | **Approved 2026-12-09:** end-to-end `image-text-alternative` slice before adapting the other detectors (plan Section 7) |
| Ownership | Matthew: scanner/rules/tests; Bradley: WCAG version UI and AI remediation; Amiya and Caleb: documentation/manual QA |

## 3. Repository baseline

Recorded 2026-12-09 during Phase 0. Evidence was gathered from the working tree, not from historical notes.

| Item | Result |
| --- | --- |
| Branch / commit inspected | `Angular_Integration` @ `5694347` |
| Working tree state | Untracked: `AODAgent.vsix`, `docs/angular/`. No tracked modifications. |
| Node / npm / TypeScript | Node v24.20.0, npm 11.19.0, TypeScript 7.0.2 (local). CI uses Node 24 (`.github/workflows/ci.yml`). |
| VS Code compatibility | `engines.vscode` is `^1.95.0`; `@types/vscode` is 1.95.0. Installed VS Code is 1.149.0. Extension host Node versions for the minimum and installed VS Code were not measured. |
| Build and module format | `tsc` compiles `src/` to `dist/` as CommonJS (`package.json` `"type": "commonjs"`, `module`/`moduleResolution` `Node16`, target ES2022). No bundler. No `.vscodeignore`; the existing VSIX contains `node_modules/` (including `parse5`) and also `src/`, `tests/`, `.vs/` and `.codex/`. |
| Runtime dependencies | `parse5@^7.3.0` only |
| Existing parsers and scanner entry points | `scanAccessibilityOutcome(source, fileUri)` / `scanAccessibility()` in `src/accessibility/scanner.ts`. parse5 with source locations is used, and Razor files receive offset-preserving masking first (`src/accessibility/razor.ts`). Routing is by URI extension (`.cshtml` or `.html`) inside `analyzeSource()`. |
| Existing finding and diagnostic contracts | `AccessibilityIssue`, `ScanOutcome` (`analyzed`/`partial`/`skipped`/`failed`), `CoverageNotice` in `src/types/accessibility.ts`; `ScanSnapshot`, `ScannerIntegration` in `src/types/scannerIntegration.ts`. The `src/scanResults.ts` module publishes diagnostics and immutable snapshots by URI and version. |
| Existing detector inventory | 18 rules in `src/accessibility/rules.ts` (verified count), all implemented inline in `analyzeSource()` against parse5 `Element` objects (Section 4). The Phase 0 report originally said 17 in error. |
| Test command and result | `npm test` (build + `node --test` over 7 files): **394 passed, 0 failed**, exit 0 |
| Type check / build command and result | `npm run typecheck`: exit 0, no diagnostics. `npm run build` runs as part of `npm test`: exit 0. |
| Angular compiler version | Conditionally approved: 18.2.14 (Section 2). Registry metadata: 18.2.14 is the latest 18.x release (ESM-only, Node `^18.19.1 \|\| ^20.11.1 \|\| >=22.0.0`, optional peer `@angular/core`, dependency `tslib`, MIT, about 9.2 MB unpacked). 21.2.27 needs Node `^20.19.0 \|\| ^22.12.0 \|\| >=24.0.0`. The latest, 22.3.2, needs Node `^22.22.3 \|\| ^24.15.0 \|\| >=26.0.0`. |
| Angular compiler proof of concept | Not performed with the real package (no dependency installs in Phase 0). A synthetic ESM-only package probe showed that a `Node16` static import fails typecheck (TS1479). `nodenext` emits `require()`, which runs on Node 24. A dynamic `import()` compiles and runs under both settings. |
| Current Angular behaviour | `.html` Angular templates are already discovered and scanned by the parse5 HTML route. A synthetic probe of 16 cases showed false positives (`[alt]="x"`, `[alt]="'Logo'"`, duplicate IDs across `@if`/`@else`) and false negatives (`routerLink` anchors, `(click)` on `div`, `[attr.tabindex]="3"`). parse5 also restructures non-HTML elements such as `ng-container` inside tables (foster parenting). |
| eApprovals template examples | Not available in this workspace (no `angular.json` or Angular sources present). Not inspected. |
| Pre-existing issues (not fixed) | (1) `AGENTS.md` lists 6 test files, but `npm test` also runs `tests/agentSidebar.test.cjs`. (2) There is no `.vscodeignore`, so the VSIX includes development files. (3) `.vs/` files are tracked in git. None blocks Angular work. Item 2 affects the VSIX size once the compiler is added. |

## 4. Detector compatibility matrix

The Phase 0 assessment is based on reading `src/accessibility/scanner.ts` and `src/accessibility/rules.ts`. "HTML/Razor baseline" means that existing tests cover the rule. Angular status remains **Not assessed** until Phase 4 tests exist. The column "Phase 0 classification" is a planning estimate.

Shared parser coupling for all rules: detectors read parse5 `Element` fields (`tagName`, `attrs[{name,value}]`, `childNodes`, `parentNode`, `namespaceURI`, `sourceCodeLocation.startTag/endTag`). Razor dynamic values are detected by `value.includes("@")` (`scanner.ts` lines 173, 208, 221, 460, 538), and custom elements by `tagName.includes("-")` (lines 177, 207). Exclusions (`isExcluded`) use `hidden`, `aria-hidden="true"`, `runat`, `asp-*` and presentation roles.

| Detector ID | WCAG | Current approach | Angular adaptation needed | Static limitations | Phase 0 classification | Angular status |
| --- | --- | --- | --- | --- | --- | --- |
| `image-text-alternative` | 1.1.1 | `img` without `alt` or a naming attribute | Resolve `alt` from text attributes, `[alt]`, `[attr.alt]` and interpolation. Resolve naming attributes from `[attr.aria-*]`. `[attr.alt]="null"` means the attribute is missing. | A dynamic `alt` cannot be validated | Requires adaptation (attribute resolution only) | Not assessed |
| `button-name` | 4.1.2 | Naming attribute, label association, or content (`mayHaveNameFromContent`) | Count `{{ }}` text, `[textContent]`/`[innerHTML]` and ICU content as possible content. Treat bound naming attributes as possible names. Flatten control-flow and `ng-container` children. | Content inside components or projected content is unknown | Requires adaptation | Not assessed |
| `link-name` | 2.4.4, 4.1.2 | `a[href]` with no possible name | Treat `routerLink`, `[routerLink]`, `[href]` and `[attr.href]` as a link destination. Content handling is the same as `button-name`. | Router directives are inferred by name only | Requires adaptation | Not assessed |
| `iframe-name` | 4.1.2 | Nonblank `title` or ARIA naming attribute | Resolve `[title]`, `[attr.title]` and `[attr.aria-*]`. A dynamic `aria-hidden` makes the result uncertain. | — | Requires adaptation (attribute resolution only) | Not assessed |
| `form-control-name` | 4.1.2 | Label `for`/`id` association, wrapping label, naming attributes, `type` subset | Handle dynamic `[id]`, `[for]`/`[attr.for]`, a bound `[type]` (unknown type means skip), and Material wrappers such as `mat-form-field` (custom elements are already uncertain). | Labels supplied by parent components or directives are invisible | Requires adaptation | Not assessed |
| `inline-text-contrast` | 1.4.3 | Warning-level review check. It runs only on `.html` URIs whose own file has no `<style>` or `<link rel=stylesheet>` (`hasStylesheet`), and never on `.cshtml` (`tests/inlineContrast.test.cjs` lines 86–87 and 115–120). It reads a `<p>` that has only nonblank text children, no inline-styled ancestor, and a quoted `style` with exactly one hex `color` and one hex `background-color`. It reports ratios below 3:1 at the foreground token. The message reports *declared* values and asks for rendered review. | The adapter must supply the `style` attribute's source location (`sourceCodeLocation.attrs.style`) and raw text. `[style]`, `[style.color]`, `[style.background-color]`, `[attr.style]` and `[ngStyle]` on the paragraph or an ancestor make the result unknown (no finding), matching the existing ancestor-style exclusion. Interpolated text counts as text. | Component and global stylesheets are invisible. Inline declarations override non-`!important` stylesheet rules, so the declared pair is still measurable. Stylesheet `!important`, background images and opacity can change the rendered result, which the existing warning wording already defers to review. | **Requires adaptation (partial; reassessed 2026-12-09).** Static inline declarations stay analyzable. Whether to enable it on the Angular route needs a policy decision (Section 5). The existing file-local stylesheet gate would normally pass, but `.cshtml` is excluded entirely, possibly because layouts supply stylesheets (assumption; the reason is not documented in code). | Not assessed |
| `document-language` | 3.1.1 | Explicit `<html>` only | None. Component templates do not contain `<html>`, and `index.html` stays on the HTML route. | — | Directly reusable (normally not applicable) | Not assessed |
| `document-title` | 2.4.2 | Explicit `<head>` only | None. Angular titles come from routing or the Title service. | Cannot verify a runtime title | Directly reusable (normally not applicable) | Not assessed |
| `landmark-main` | 1.3.1, 2.4.1 | Explicit `<body>` only | None. Must not be extended to per-component checks. | App-level landmarks span templates | Directly reusable (normally not applicable) | Not assessed |
| `meta-viewport-zoom` | 1.4.4 | `<meta name=viewport>` content | None (the meta element belongs in `index.html`) | — | Directly reusable (normally not applicable) | Not assessed |
| `empty-heading` | 1.3.1, 2.4.6 | `mayHaveNameFromContent` on `h1`–`h6` | Same content adaptations as `button-name` | — | Requires adaptation | Not assessed |
| `heading-order` | 1.3.1, 2.4.6 | Source-order level jumps within one file | Exclusive branches (`@if`/`@else`, `@switch`, `*ngIf; else`) must not be compared as sequential | Headings from child components are invisible (the same limitation exists for Razor partials) | Requires adaptation (partial) | Not assessed |
| `clickable-non-interactive` | 2.1.1, 4.1.2 | `div`/`span` with `onclick` and missing `tabindex` or `role` | Recognize the `(click)` event binding. Treat bound `tabindex`/`role` as present. | Directive host bindings may add `tabindex`/`role` (false-positive risk) | Requires adaptation (partial) | Not assessed |
| `tabindex-positive` | 2.4.3 | Static integer `tabindex > 0` | Resolve literal `[tabindex]`, `[attr.tabindex]` and interpolation. Dynamic values produce no finding. | — | Requires adaptation (attribute resolution only) | Not assessed |
| `duplicate-id` | 4.1.1, 4.1.2 | Static IDs repeated in the file | Exclude dynamic IDs. Do not compare IDs across exclusive branches. IDs inside `@for`/`*ngFor` repeat at runtime but appear once in source. | Runtime duplication from loops cannot be reported reliably | Requires adaptation (partial) | Not assessed |
| `table-headers` | 1.3.1 | `table` containing `td` descendants but no `th` descendants | Traverse structural templates and `ng-container` (for example, Material `*matHeaderCellDef`). Header rows inside child components make the result uncertain. | — | Requires adaptation | Not assessed |
| `aria-hidden-focusable` | 1.3.1, 4.1.2 | Literal `aria-hidden="true"` on a focusable element | Resolve `[attr.aria-hidden]` literals. Treat `routerLink` as focusable. A dynamic `[disabled]` makes the result uncertain. | — | Requires adaptation | Not assessed |
| `media-captions` | 1.2.2 | `video` without `track[kind=captions]` | Traverse control flow inside `video`. Treat a bound `kind` as uncertain. | — | Requires adaptation (minor) | Not assessed |

Summary of the 18 detectors (corrected 2026-12-09):

- 4 are directly reusable but rarely applicable to component templates.
- 14 require adaptation, mostly attribute/binding resolution and control-flow metadata. Four of them are expected to be partial: `heading-order`, `duplicate-id`, `clickable-non-interactive` and `inline-text-contrast`.
- 0 are classified as not currently feasible.

The original Phase 0 summary ("4 / 12 / 1 = 17") miscounted the matrix rows.

Phase 3 (2026-12-09): value resolution for the `image-text-alternative` attributes (`alt`, `aria-label`, `aria-labelledby`, `title`, and the exclusion attributes `hidden`, `aria-hidden`, `role`) is available through `resolveAngularAttribute()` and `resolveAngularExclusion()`. No detector uses it yet, so every Angular status above remains **Not assessed**.

Duplicate IDs and heading-order follow the control-flow rules in plan Section 5.1. Report only what holds in every rendering in which the related elements appear. Exclusive branches are not compared. Independent, repeated and fragment-separated pairs are unknown.

Angular status values: Not assessed, Supported, Partial, Unsupported. Supported means the documented check works within its defined static-analysis scope, not that the entire WCAG success criterion can be verified automatically.

## 5. Current implementation evidence

### Files changed

- Phase 0 analysis changed only this progress document.
- After the Phase 0 review (2026-12-09), `docs/angular/implementation-plan.md` was updated at Matthew's request to record the approved decisions.
- No source, test, dependency or configuration changes were made.

### Tests and validation

Phase 0 baseline (2026-12-09): `npm run typecheck` passed with exit 0. `npm test` passed 394 of 394 tests with exit 0. See Section 3. The documentation-only revisions needed no re-run.

### Approved integration approach (2026-12-09, with refinements)

1. **Routing:** The extension layer classifies the file using a cached index (plan Phase 1) and passes an optional third argument to the scanner, for example `scanAccessibilityOutcome(source, fileUri, { kind: "angular-template" })`. The scanner stays pure and synchronous, and existing callers stay unchanged.
2. **Loading:** The compiler is loaded once with a dynamic `import()` during activation and is not awaited by HTML/CSHTML registration. While it is loading, or if loading fails, Angular files get an explicit non-clean outcome (`skipped` preferred; see Section 5 concerns). HTML/CSHTML are unaffected.
3. **Parsing:** A new module, `src/accessibility/angular.ts`, calls `parseTemplate()` without executing any code. Angular parse errors produce an explicit `skipped` outcome with a reason. Angular-classified files never fall back to parse5.
4. **Adapter:** The module converts the Angular AST into the parse5-shaped fields the detectors already read. It keeps Angular metadata (binding kind, expression, event bindings, references and control-flow path per plan Section 5.1) and computes line and UTF-16 column values from Angular source offsets against the original text.
5. **Values (revised):** The adapter records attribute sources (static, property, attribute and interpolation bindings) with their spans. Detectors resolve only the attributes they depend on (plan Section 5). This replaces the Phase 0 idea of mapping Angular dynamic values into the existing `value.includes("@")` checks. Those checks treat *any* dynamic ancestor or descendant attribute as uncertain, which would let `[formGroup]` or `[class.x]` suppress unrelated definite violations. Razor keeps its existing checks unchanged.
6. **Detectors:** The detector loop is extracted from `analyzeSource()` so that both routes share it. `image-text-alternative` is delivered end to end first (plan Section 7), followed by the per-rule adaptations from Section 4.

### Known limitations

- Runtime values from component variables, functions, pipes and external data cannot generally be determined from templates alone.
- Custom components, directives and host bindings may affect rendered semantics.
- Content projected into or rendered by child components is invisible to single-template analysis.
- Inline TypeScript templates are out of scope.
- Classification does not follow dynamically built `templateUrl` values or path aliases. It reads references from saved `.ts` files only. Files outside Angular projects use the HTML route.
- Static scanning cannot establish complete WCAG conformance.

### Open decisions and blockers

Approved items are recorded in Section 2. The following remain open:

| Item | Status / next action |
| --- | --- |
| Organizational dependency approval for `@angular/compiler@18.2.14` (+ `tslib`) | **Resolved 2026-12-09:** Matthew confirmed approval; installed 18.2.14 (exact) and `tslib@2.9.1`. `npm audit` reports 7 high-severity XSS/sanitization advisories for `@angular/compiler` ≤ 18.2.14 or ≤ 19.2.25 (for example GHSA-g93w-mfhg-p222, GHSA-jrmj-c5cx-3cw6, GHSA-v4hv-rgfq-gp49). They concern code Angular generates for running applications; the extension only calls `parseTemplate()`. 18.x will not receive fixes, so a maintained version must be evaluated before enterprise deployment. The VSIX will grow by about 9 MB, and there is no `.vscodeignore`. |
| Outcome when the compiler is unavailable | **Resolved 2026-12-09:** `skipped` with an explicit reason; unexpected errors stay `failed` (Section 2) |
| Ambiguous-syntax marker set and outcome | **Resolved 2026-12-09:** no syntax-based skip or reclassification. Unrecognized files stay on the HTML route, and the limitation is documented. |
| Surfacing unresolved per-element decisions | **Resolved 2026-12-09:** no confirmed-violation diagnostics from unresolved values. Limitations use existing `ScanOutcome` mechanisms where practical. The exact notice granularity will be settled per detector in Phases 3–4. |
| `inline-text-contrast` on the Angular route | **Resolved 2026-12-09:** enable narrow static analysis in Phase 4, subject to compatibility testing |
| Route-aware detector helpers | Accepted consequence of per-attribute resolution: `mayHaveNameFromContent`, `formControlMayHaveName` and the ID/`for` checks need a narrowly scoped Angular branch. Razor logic stays unchanged. |
| Angular 18.1 `@let` and block syntax options | **Verified 2026-12-09 (Phase 2):** in 18.2.14, `parseTemplate()` enables both block syntax and `@let` by default (`tokenizeBlocks: enableBlockSyntax ?? true`, `tokenizeLet: enableLetSyntax ?? true`). Tests cover `@let`. |
| Type-only imports under `Node16` | **Verified 2026-12-09 (Phase 2):** TypeScript 7.0.2 reports TS1541/TS1542 without the attribute. `import type … with { "resolution-mode": "import" }` type-checks, and the emitted CommonJS keeps a native `import()`. |
| CRLF / UTF-16 span fidelity of Angular source spans | **Verified 2026-12-09 (Phase 2):** Angular offsets index the original string (CRLF is not normalized in offsets). Ranges are recomputed from offsets; tests cover LF/CRLF, surrogate pairs and multiline tags. |
| Extension host ESM loading | **Partially verified 2026-12-09:** Matthew confirmed in the Extension Development Host that the compiler loads and `archive.component.html` parsed two elements. The other Section 8 steps (`help.html`, repository scan) and the minimum VS Code 1.95 host are not recorded as checked. Earlier, the automated `--extensionTestsPath` run could not start because VS Code 1.149.0 was mid-update. |
| eApprovals access and representative fixtures | Not available in this workspace; use synthetic fixtures until authorized samples are provided |
| Bradley coordination | Not required for Phases 1–4. `fixProposals.ts`/`agentUI.ts` depend only on `ruleId` and ranges, and the rule IDs are unchanged. Angular-specific fix safety (for example, proposing `alt` when `[alt]` exists) should be raised before Phase 5. |

## 6. Milestone progress

### Minimum target

- [x] Repository analysis completed and integration approach approved. *(Phase 0 approved and completed 2026-12-09.)*
- [ ] Compiler integration and Angular template routing verified. *(Template routing verified by automated tests 2026-12-09. Compiler integration verified with the real package in automated tests, and Matthew confirmed loading and parsing in the Extension Development Host 2026-12-09. Awaiting Phase 1/2 review.)*
- [ ] AST traversal and missing/known/unresolved value handling established. *(AST traversal and the adapter are complete (Phase 2). Value handling for the image-slice attributes is implemented (Phase 3), awaiting review.)*
- [ ] At least one existing detector works end to end on an Angular template with accurate source location.

### Stretch target

- [ ] All statically compatible existing detectors adapted.
- [ ] Current-file, repository-wide and automatic rescanning integrated.
- [ ] Angular automated tests established and existing regressions passing.
- [ ] Initial authorized eApprovals validation performed.

## 7. Implementation log

Append one entry per meaningful session or phase milestone. Keep entries factual and concise. Record actual commands/results, including failed or unrun checks. Never record secrets, internal source snippets or sensitive operational data in this document.

### Initial planning entry — December 9, 2026

- **Phase:** 0 (not started)
- **Summary:** Established Angular compatibility objectives, approved compiler direction, existing detector parity requirement, dynamic value policy and phased implementation scope.
- **Files changed:** Planning documents only; no source edits performed in this workflow.
- **Validation:** Repository, tests and build not inspected or run.
- **Decisions:** See Section 2.
- **Next action:** Run Phase 0 investigation in GitHub Copilot and review findings with Matthew before implementation.

### 2026-12-09 — Phase 0: Repository analysis

- **Status:** Ready for review
- **Branch / commit:** `Angular_Integration` @ `5694347`
- **Summary:** Inspected the build configuration, activation, scanner, Razor masking, rules, result storage, current-page and repository scanning, and the test harness. Inventoried all 17 detectors. Evaluated compiler versions from registry metadata and probed CommonJS/ESM interop with a synthetic package. Ran the existing scanner on 16 synthetic Angular-syntax templates to show current HTML-route behaviour.
- **Files changed and why:** `docs/angular/implementation-progress.md` only, to record the findings.
- **Tests / commands / actual results:** `npm run typecheck` exited 0. `npm test` passed 394 of 394 tests with exit 0. `npm view @angular/compiler@18 …` and `@latest` returned registry metadata. A synthetic ESM probe in the session folder showed TS1479 under `Node16`, a successful `require` under `nodenext`, and a successful dynamic `import()` under both.
- **Acceptance criteria satisfied / remaining:** The assessment, baseline, inventory and proposal are recorded. Remaining: developer review and the decisions in Section 5.
- **Decisions and rationale:** None made. Recommendations are listed in Section 5.
- **Limitations / blockers:** No real-package proof of concept (installs not permitted in Phase 0). The extension host Node version is not measured. No eApprovals samples are available.
- **Developer review:** Pending
- **Next action:** Matthew approves or adjusts the Section 5 decisions, then Phase 1 (template identification) starts.

### 2026-12-09 — Phase 0: Review refinements incorporated

- **Status:** Ready for review (documentation only)
- **Branch / commit:** `Angular_Integration` @ `5694347`
- **Summary:** Matthew approved the architecture with 10 refinements. Both Angular documents now record:
  - the adapter design
  - conditional approval of compiler 18.2.14, with its lifecycle note
  - loading strategy B
  - the classification order and performance requirement
  - conservative handling of unrecognized HTML
  - the per-detector/per-attribute value policy
  - the control-flow metadata model
  - the corrected detector count
  - the reassessed `inline-text-contrast`
  - `image-text-alternative`-first sequencing
- **Files changed and why:** `docs/angular/implementation-plan.md` (approved decisions; Sections 2, 4, 5, 5.1, Phases 1–2, Section 7) and this document.
- **Tests / commands / actual results:**
  - Verified that `rules.ts` defines 18 rules (grep count).
  - Fetched angular.dev/reference/releases, which states "Angular versions v2 to v20 are no longer supported".
  - `npm view @angular/compiler@21` showed 21.2.27 with Node `^20.19.0 || ^22.12.0 || >=24.0.0`.
  - Grepped tests for Angular-like markers; all `@if` cases target `.cshtml`.
  - No build or test re-run (documentation only).
- **Corrections:** The detector count is 18, not 17. `inline-text-contrast` moved from "not currently feasible" to "requires adaptation (partial)". `<ng-template>` is now treated as a reusable fragment, not an exclusive branch. Per-attribute uncertainty replaces the Phase 0 proposal to reuse the broad `includes("@")` checks.
- **Limitations / blockers:** Organizational dependency approval blocks Phase 2. Open items are listed in Section 5.
- **Developer review:** Pending final review of the revised documents
- **Next action:** Once Matthew approves, start Phase 1 (classification only; no compiler needed).

### 2026-12-09 — Phase 0 complete; final decisions recorded

- **Status:** Phase 0 Complete. Phase 1 has not started; its approach is proposed and awaiting approval.
- **Summary:** Matthew approved Phase 0 with six final decisions:
  1. An unavailable compiler produces `skipped`; unexpected errors produce `failed`.
  2. No syntax-based skip or reclassification of HTML.
  3. Unresolved values produce no confirmed-violation diagnostics.
  4. Inline contrast is enabled in Phase 4, subject to testing.
  5. Dependency approval is required before installing the compiler.
  6. Synthetic Angular 18 fixtures are used until eApprovals samples are authorized.
- **Files changed:** `docs/angular/implementation-plan.md` and this document (documentation only).
- **Verification:** The working tree still matches Phase 0 (`5694347`, no tracked changes). Bradley's code calls only `scanner.refreshDocument` (`src/fixProposals.ts` line 173), not the repository or classification functions.
- **Next action:** Matthew reviews the Phase 1 approach.

### 2026-12-09 — Phase 1: Angular template identification

- **Status:** Ready for review
- **Branch / commit:** `Angular_Integration` @ `5694347` plus uncommitted changes (nothing committed)
- **Approved choices:** two-stage readiness; all `.ts` files (excluding `.d.ts`) inside Angular workspaces, prefiltered on the text `templateUrl`.
- **Summary:** Classification is based on workspace evidence: `angular.json` context, entry documents, literal `templateUrl` references (strongest evidence), then the `*.component.html` naming convention within project roots. It runs from a cached index kept current by file watchers. Identified templates and unclassified files produce `skipped` outcomes with explicit reasons and are never analyzed as HTML or reported clean. Ordinary HTML and CSHTML behaviour is unchanged. No compiler, parser or detector changes were made.
- **Files changed and why:**
  - `src/angularTemplates.ts` (new): pure helpers (`extractTemplateUrls`, `resolveTemplateUrl`, `parseAngularWorkspace`, `classifyTemplatePath`) and `createAngularTemplateIndex()` (two-stage build, watchers, `classify`, `takeReclassified`, `ready`).
  - `src/types/accessibility.ts`: `TemplateClassification` and `ScanOptions` types.
  - `src/accessibility/scanner.ts`: optional `options` parameter on `scanAccessibilityOutcome` that returns `skipped` for Angular or unclassified routing. Detectors are unchanged.
  - `src/currentPageScanning.ts`, `src/repositoryScanning.ts`: optional `templates` argument. Both call the same `classify()`. Current-page scanning rescans the active page or removes stale results when a classification changes. The repository command awaits `ready()` only when an index is supplied, which preserves the existing synchronous discovery behaviour that a test relies on.
  - `src/extension.ts`: creates one index and passes it to both scanning paths.
  - `tests/angularTemplates.test.cjs` (new, 16 tests) and `tests/fixtures/angular/` (synthetic Angular 18 workspace with a nested workspace, a second project, entry documents, ambiguous HTML and plain HTML; see its README).
  - `tests/helpers/scanHost.cjs`: optional `templates` argument.
  - `package.json`: test script includes the new file.
  - `AGENTS.md`: test list.
  - `docs/scanner-reference.md`: routing documentation.
- **Tests / commands / actual results:**
  - `npm run typecheck` exited 0.
  - `npm test` passed 410 of 410 tests with exit 0.
  - One regression was found and fixed during implementation: an unconditional `await templates?.ready()` delayed discovery when no index was supplied.
- **Acceptance criteria:**
  - Met, each with automated tests: conventional and non-conventional templates, ordinary HTML in Angular workspaces, entry documents, HTML outside workspaces, nested and multi-root workspaces, ambiguous syntax, CSHTML, index updates and invalidation, and current-file/repository consistency.
  - Not performed: a manual check in the Extension Development Host.
- **Limitations:**
  - Computed or alias-resolved `templateUrl` values are not followed.
  - References are read from saved `.ts` files only.
  - `templateUrl` references outside an `angular.json` directory are ignored.
  - Paths are compared case-insensitively and without the URI scheme.
  - Deleting a folder may not emit per-file `.ts` delete events, so references from deleted components can persist until the next rebuild.
  - `templateUrl` detection does not distinguish `@Component` from other objects.
  - Regular-expression literals containing quotes could confuse the comment and string scanner (unlikely in component files).
  - Each identified template appears in the repository scan's "could not process" warning until Phase 2.
- **Developer review:** Pending
- **Next action:** Matthew reviews Phase 1. Phase 2 requires organizational dependency approval for `@angular/compiler@18.2.14`.

### 2026-12-09 — Phase 2: Angular parsing

- **Status:** Ready for review. Automated checks pass. The Extension Development Host check is outstanding (manual).
- **Branch / commit:** `Angular_Integration` @ `6358895` (Phase 1, committed by Matthew). Phase 2 changes are uncommitted on top of it.
- **Summary:** Added the real Angular compiler, a background loader, and `parseAngularTemplate()`. It converts `parseTemplate()` output into parse5-shaped elements and text for the existing detectors. Angular metadata, control-flow paths and original source locations are kept alongside. Angular templates never fall back to parse5. Every Angular outcome is `skipped` (or `failed` on an internal error) until detectors are adapted. HTML and CSHTML behaviour is unchanged.
- **AST facts verified against 18.2.14 before implementing** (source on GitHub, then the installed package):
  - Block syntax and `@let` are on by default.
  - HTML errors return `nodes: []`, while binding and expression errors return nodes plus errors.
  - `*directive` wraps the host in a `Template` that **reuses the host's** `attributes`/`inputs`/`outputs` arrays (`templateAttrs.length > 0`). `<ng-template>` has `templateAttrs: []`.
  - `ng-container` is an `Element`. Namespaces arrive as `:svg:path`.
  - Default leading trivia makes text `sourceSpan.start` skip whitespace, so `fullStart` is used for text.
  - Void elements have `endSourceSpan: null`. Self-closing tags reuse the start span. An implicitly closed `<p>` has a `sourceSpan` covering only its start tag.
  - Duplicate attributes are both kept, with no error.
  - Importing the module calls `publishFacade(global)`.
- **Files changed and why:**
  - `package.json` / `package-lock.json`: `@angular/compiler` `18.2.14` (exact); the new test file in `npm test`. npm's reformatting of `package.json` was reverted.
  - `src/accessibility/angularCompiler.ts` (new): `createAngularCompilerLoader()` with an injectable importer and states `loading`/`ready`/`unavailable`. Loads once, never rejects, and checks that `parseTemplate` exists.
  - `src/accessibility/angular.ts` (new): `parseAngularTemplate()`, `createLineMap()`, and a `TmplAstVisitor` adapter. Implementing the visitor interface makes TypeScript check that every node type is handled. Unexpected nodes throw, which produces `failed`.
  - `src/types/accessibility.ts`: `ScanOptions.angularCompiler`.
  - `src/accessibility/scanner.ts`: `angularOutcome()`. The Angular route now runs inside the `try`, so internal errors become `failed`.
  - `src/currentPageScanning.ts`: passes the compiler state. Templates skipped while loading are rescanned (active page) or removed (other results) once loading settles, reusing the Phase 1 refresh path.
  - `src/repositoryScanning.ts`: passes the state; the command awaits `compiler.load()` before discovery.
  - `src/extension.ts`: starts the load without awaiting it; shows one warning if loading fails.
  - `tests/angularParsing.test.cjs` (new, 13 tests, real compiler); `tests/angularTemplates.test.cjs` (3 reason-text expectations updated intentionally; the consistency test now uses the real compiler); `tests/helpers/scanHost.cjs` (optional `compiler`).
  - `AGENTS.md` (test list); `docs/scanner-reference.md` (Angular parsing section).
- **Tests / commands / actual results:**
  - `npm run typecheck` exited 0.
  - `npm test` passed 423 of 423 with exit 0.
  - The built output's only runtime reference to the compiler is the dynamic `import()` in `dist/accessibility/angularCompiler.js`.
  - `npm audit` reported 1 high-severity package (`@angular/compiler`, 7 advisories; see Section 5).
  - The Extension Development Host run (`Code.exe <fixture workspace> --extensionDevelopmentPath --extensionTestsPath`, temporary profile, `--disable-extensions`) failed twice before activation with "Code is currently being updated". Not performed.
- **Acceptance criteria:**
  - Met in automated tests with the real compiler: representative Angular 18 syntax parses and traverses, and each element is visited once (including `*ngFor`/`*ngIf` hosts). Covered syntax includes static markup, all binding kinds, events, interpolation, ICU, structural directives, `@if`/`@else if`/`@else`, `@for`/`@empty`, `@switch`, `@defer`, `@let`, nested templates, `ng-container`, `ng-content` and custom components.
  - Exclusive, conditional, repeated, fragment and container steps are recorded. Separate blocks get separate group IDs.
  - Source locations: offsets map to the original text for LF/CRLF, UTF-16 surrogate pairs, multiline attributes, nested control flow, closing tags, and void, self-closing and implicitly closed elements.
  - Malformed templates produce `skipped` with a located reason; compiler unavailable or failing to initialize produces `skipped`; internal errors produce `failed`. HTML and CSHTML outcomes are identical with any compiler state.
  - Remaining: the compiler load in the supported extension host (manual check).
- **Limitations:**
  - Every Angular template is `skipped` until detectors are adapted (Phase 4), so the repository summary lists each one as not analyzed.
  - `#ref` targets of `else`/`ngTemplateOutlet` are recorded but not resolved.
  - `ngSwitchCase` and other non-`ngIf`/`ngFor` structural directives are treated as fragments.
  - Unescaped `@`, `{` and `}` in text are parse errors (same as Angular).
  - The compiler sets `globalThis.ng.ɵcompilerFacade` in the shared extension host.
  - The minimum supported VS Code (1.95) host was not tested.
  - VSIX packaging was not checked.
- **Developer review:** Pending
- **Next action:** Matthew runs the manual check in Section 8 and reviews Phase 2. Phase 3 (dynamic value handling) must not start without approval.

### 2026-12-09 — Phase 2: Extension Development Host evidence

- **Status:** Phase 2 remains Ready for review.
- **Summary:** Matthew reported that the Angular compiler loads in the Extension Development Host and that `archive.component.html` parsed two elements. No other manual steps from Section 8 (the `help.html` scan, the repository scan, `process.versions.node`) are recorded as performed. The minimum VS Code (1.95) host and VSIX packaging remain unchecked.
- **Out of scope (Matthew, 2026-12-09):** cleanup of the committed `AODAgent.vsix` and of the `.vscode/launch.json` workspace argument.

### 2026-12-09 — Phase 3: Dynamic value handling

- **Status:** Ready for review
- **Branch / commit:** `Angular_Integration` @ `f0efd1d` (Phase 2, committed by Matthew). Phase 3 changes are uncommitted on top of it.
- **Summary:** Added static, never-evaluating resolution of attribute values to missing, known or unresolved, plus an exclusion helper. Both are pure and are not yet used by any detector. Angular outcomes, HTML/CSHTML behaviour, `ScanOutcome`, the rules and Bradley's files are unchanged.
- **AST facts verified against 18.2.14 before implementing (installed package):**
  - Static attribute names keep their case (`ALT`), and so do `[attr.ALT]` names.
  - `alt="{{ e }}"` is a property binding with an `Interpolation`.
  - `null` and `undefined` are `LiteralPrimitive`s; `-1` is `Unary(-, 1)`.
  - `[alt]=""` is an `EmptyExpr` with no error.
  - Pipes, conditionals, `??` and `!` are separate node types.
  - A template literal is a parse error in 18.
  - `[aria-label]` parses as a property binding.
  - `ngNonBindable` content arrives as static text.
- **Files changed and why:**
  - `src/accessibility/angular.ts`:
    - `AngularBinding.value` (`literal` / `empty` / `expression`), derived from AST node types only.
    - HTML attribute names are lowercased in parse5 `attrs` and `sourceCodeLocation.attrs` (D7); `elementInfo` keeps the source spelling.
  - `src/accessibility/angularValues.ts` (new):
    - `resolveAngularAttribute()` and `resolveAngularExclusion()`.
    - Type-only imports, so the built module requires nothing.
  - `tests/angularValues.test.cjs` (new, 11 tests, real compiler). `tests/angularParsing.test.cjs`: binding-value assertions and one new test for attribute-name case.
  - `package.json` (test script), `AGENTS.md` (test list), `docs/scanner-reference.md` ("Angular value resolution").
- **Tests / commands / actual results:** `npm run typecheck` exited 0. `npm test` passed 435 of 435 with exit 0.
- **Acceptance criteria:**
  - Met, each with tests:
    - Static and literal values resolve correctly, and unknown expressions stay unresolved.
    - Dynamic bindings never resolve to missing. The only exceptions are `[attr.x]="null"`/`undefined` and `[hidden]="false"`.
    - Unrelated bindings and control flow do not change results.
    - Spans index the original text (CRLF tested).
    - No expression is evaluated (`process.exit(1)` stays unresolved), and the built resolver loads nothing.
  - No Extension Development Host check was needed, because nothing visible in the extension changed.
- **Deviations from the approved plan (refinements, no scope change):**
  - `AngularBindingValue` has a third kind, `empty`, at Matthew's request, so a blank expression is distinct from `''`.
  - An unresolved result carries a `reason` and every deciding span (`spans`), not one span.
  - A `missing` result carries the span of a source that removes the attribute.
  - Exclusion causes record the element, attribute and resolution, for future coverage notices.
  - A property or two-way binding on a custom element is reported as `component-input` whatever its value.
  - The planned span and no-execution test items are folded into the CRLF/SVG test and the execution test (12 new tests in total, as estimated).
- **Limitations:**
  - Directive inputs and host bindings on native elements are not modelled.
  - Constant expressions, literal conditionals, `??` and `@let` are not folded.
  - Partly literal interpolation is unresolved.
  - `i18n-*` uses source-language values.
  - The exclusion helper ignores Razor-only `runat`/`asp-*`.
  - D8's strict policy is applied by detectors in Phase 4/5, not by the helper.
- **Developer review:** Pending
- **Next action:** Matthew reviews Phase 3. Phase 4 (and the Phase 5 slice) must not start without approval.

### Entry template (copy for future sessions)

<!--
### YYYY-MM-DD — Phase N: Title

- **Status:**
- **Branch / commit:**
- **Summary:**
- **Files changed and why:**
- **Tests / commands / actual results:**
- **Acceptance criteria satisfied / remaining:**
- **Decisions and rationale:**
- **Limitations / blockers:**
- **Developer review:**
- **Next action:**
-->

## 8. Next session

Phase 3 is implemented and ready for review. Phases 1 and 2 also await Matthew's formal review.

1. Review `src/accessibility/angularValues.ts`, the `bindingValue()` and `literal()` methods in `src/accessibility/angular.ts`, and `tests/angularValues.test.cjs`.
2. Optional manual Phase 2 checks that are not yet recorded. In the Extension Development Host, open the `tests/fixtures/angular/workspace` folder:
   - Scan `src/assets/help.html`. Expect an analyzed result with an `image-text-alternative` finding (the documented HTML-route limitation).
   - Run **OPS AODA: Scan Repository**. Expect no "still loading" reasons and no failures.
3. Phase 4 (detector compatibility) and the Phase 5 `image-text-alternative` slice must not start until Matthew approves Phase 3. They will apply the D8 strict policy and decide per rule how unresolved exclusions are treated.
