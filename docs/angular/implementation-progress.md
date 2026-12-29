# OPS AODA Agent: Angular Implementation Progress

**Status:** Phase 0 complete (2026-12-09). Phases 1–3 implemented and accepted by Matthew (2026-12-09); outstanding verification items are listed in Section 1. Phase 4: steps 4.1–4.7 approved with manual verification passed (4.5 committed as `13c56de`, 4.6 as `cf5a1e6`, 4.7 as `d3be8cc`); step 4.8 committed by Matthew as `a2b38cc` (2026-12-17), with Matthew's review (gate E10) and visual UI verification still pending. Phase 5 in progress: scanner-side slices S0–S4 implemented and committed (`d8bcce3`, `53e7194`, `bc0a0a2`), S5 documentation ready for review; developer reviews, manual checks and Bradley's Apply integration remain (Section 1). Commits are not recorded as approvals.  
**Current phase:** Phase 5 — Scanner integration (In progress: scanner side complete pending review; Bradley's integration and manual checks outstanding)  
**Owner:** Matthew  
**Target:** eApprovals (Angular 18)  
**Initial milestone:** Thursday, December 10, 2026

Read alongside [`implementation-plan.md`](implementation-plan.md) and the repository's applicable agent instructions.

## 1. Phase status

| Phase | Name | Status | Evidence / notes |
| --- | --- | --- | --- |
| 0 | Repository analysis | Complete | Baseline, inventory and design reviewed. Architecture and final decisions approved by Matthew on 2026-12-09 (Section 2). |
| 1 | Angular template identification | Implemented | Implemented 2026-12-09; accepted by Matthew 2026-12-09. `npm run typecheck` exits 0. `npm test` passed 410 of 410 at the time (394 existing + 16 new). **Outstanding verification:** no dedicated Phase 1 Extension Development Host check is recorded. See the log entry. |
| 2 | Angular parsing | Implemented | Implemented 2026-12-09 with `@angular/compiler@18.2.14` (dependency approval confirmed by Matthew); accepted by Matthew 2026-12-09. `npm run typecheck` exits 0. `npm test` passed 423 of 423 at the time. **Extension Development Host:** Matthew confirmed (2026-12-09) that the compiler loads and `archive.component.html` parsed two elements. **Outstanding verification:** the other Section 8 manual steps, the minimum VS Code 1.95 host and VSIX packaging. See the log entries. |
| 3 | Dynamic value handling | Implemented | Implemented 2026-12-09 (decisions D1–D9 approved); accepted by Matthew 2026-12-09. `npm run typecheck` exits 0. `npm test` passed 435 of 435 at the time. No extension-visible change, so no Extension Development Host check was needed. See the log entry. |
| 4 | Existing detector compatibility | In progress | Plan and decisions E1–E7, E9–E10 approved 2026-12-09; E8 rejected (Section 2); silent dynamic-ID handling to be revisited before 4.6. **Step 4.1** (`image-text-alternative`) approved 2026-12-09: `npm test` 443 of 443; Matthew reported all five Extension Development Host checks passed. **Step 4.2** (`iframe-name`, `tabindex-positive`, `aria-hidden-focusable`, `clickable-non-interactive`) approved and manually verified by Matthew (committed as `3417064`). **Step 4.3** (`button-name`, `link-name`, `empty-heading`) approved (committed as `7e63f29`). **Step 4.4** (`form-control-name`) approved; Matthew completed the Extension Development Host verification successfully (2026-12-10; committed as `abfea08`). **Step 4.5** (`table-headers`, `media-captions`) approved and committed by Matthew as `13c56de` (`npm test` 465 of 465); Matthew reported the Extension Development Host verification passed (recorded 2026-12-11). **Step 4.6** (`heading-order`, `duplicate-id`; decisions F1–F8 approved 2026-12-11) approved; Matthew reported the Extension Development Host verification passed; committed as `cf5a1e6` (`npm test` 474 of 474). **Step 4.7** (`inline-text-contrast`) approved by Matthew (2026-12-11); he reported the Section 8 Extension Development Host verification passed. `npm run typecheck` exits 0; `npm test` passes 481 of 481 (474 existing, with intentional updates to the shared coverage text, the two "unadapted rule" examples (now `meta-viewport-zoom`) and the consistency test's new `status` fixture expectations; + 7 new). Committed as `d3be8cc`. **Step 4.8** (final outcome semantics, coverage reporting, native `<template>`, label index, repository summaries; decisions G1–G10 approved 2026-12-11) Ready for review; committed by Matthew as `a2b38cc` (2026-12-17, local branch, not pushed). Automated evidence re-run on `a2b38cc` (2026-12-17): `npm run typecheck` exits 0; `npm test` passes 488 of 488 (481 existing, with intentional updates for the outcome policy, the stylesheet notice, native-template parity and the repository summary; + 7 new); `npm run acceptance:angular` passes 18 of 18 checks (VS Code 1.151.0). **Outstanding:** Matthew's review (gate E10; the commit is not recorded as approval) and the visual UI verification in Section 8 (**pending**). See the log entries. |
| 5 | Scanner integration | In progress | **Scanner side implemented, review pending (2026-12-17 to 2026-12-23):** adapted-rule findings reach current-page, repository and automatic rescans through the existing paths (E1). S0 corrected the 4.8 records. S1 (`d8bcce3`) removes results for deleted and renamed files and folders, in VS Code and outside it, with provider-appropriate path case rules, and stops queued work from republishing them. S2 (`d8bcce3`) adds lifecycle, reclassification, repository-isolation and source-snippet tests. S3 (`53e7194`) adds `verifyAngularFinding()`; normal scan output was byte-identical in a golden comparison. S4 (`bc0a0a2`) adds `ScannerIntegration.verifyFinding`. S5 consolidated the documentation (uncommitted). **Automated evidence:** on `bc0a0a2` (2026-12-23), `npm run typecheck` exits 0 and `npm test` passes 512 of 512. `npm run acceptance:angular` passed 26 of 26 on 2026-12-17 (VS Code 1.151.0) on code identical to `bc0a0a2`; three reruns on 2026-12-23 were **blocked**: the host exited with code 1 without writing a report, so no check ran and acceptance is not recorded as passed for `bc0a0a2`; the cause is not established. **Manual evidence:** none for Phase 5. **Remaining before Complete:** Matthew's reviews (4.8 gate E10, S0–S2, S3, S4, S5); the Phase 4.8 visual checks and the Phase 5 rename/delete check (Section 8); a passing acceptance rerun; Bradley's adoption of `verifyFinding` in the Apply workflow and his agreement on its shape (Section 5 work split). The Bradley UI items (undecided checks, notice navigation, empty-state wording, overriding-binding prompts) are his remaining Phase 5 coordination items. |
| 6 | Testing and validation | Not started | Incremental tests required in all earlier phases |

Allowed status values: Not started, In progress, Blocked, Ready for review, Implemented, Complete. **Implemented** means the phase is implemented and accepted by Matthew, but the listed outstanding verification remains open. Mark Complete only after acceptance criteria, outstanding verification and developer review are satisfied. Verify the repository before changing status.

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
| Unresolved exclusion for the image slice (D8) | **Approved 2026-12-09:** strict (no finding; a coverage notice later). The helper itself only reports `unresolved`; per-rule policy is reviewed in Phase 4. **Retained 2026-12-10 (Matthew):** an unresolved `[hidden]`/`aria-hidden` stays strict for all rules, including on descendants that may supply a name. |
| RouterLink on non-anchor elements | **Deferred 2026-12-10 (Matthew):** RouterLink's `tabindex` and host behaviour on non-anchor elements are not modelled. |
| Property bindings on custom elements (D9) | **Approved 2026-12-09:** unresolved (probably component inputs) |
| Phase 4/5 boundary (E1) | **Approved 2026-12-09:** the `image-text-alternative` slice is Phase 4.1. Enabling it in `angularOutcome()` makes findings reach current-page, repository and automatic rescans through the existing paths; no scanning, result or extension module changes. The rest of Phase 5 is deferred. |
| Outcome during incremental adaptation (E2) | **Approved 2026-12-09:** every parsed Angular template is `partial`, with a file-level notice listing the available checks, until all detectors have a status (step 4.8). Completed static analysis is not reported as full coverage. |
| Notice policy (E3) | **Approved 2026-12-09:** three-valued verdicts; one located notice per (rule, element) only when an unresolved value can change the verdict, at the element's start tag. **Revisit before 4.6:** whether dynamic IDs are skipped silently in `duplicate-id`. |
| Presence semantics (E4) | **Approved 2026-12-09:** a property binding to a string-reflected attribute (`[alt]="x"`, `alt="{{ x }}"`) makes the attribute present; `[attr.alt]=expr` and a blank `[alt]` are unknown. D3 (the value stays unresolved) is unchanged. |
| Rule-specific exclusion (E5) | **Approved 2026-12-09:** per-rule `hidden` / `aria-hidden` / presentation-role policy on Angular; HTML keeps its global `isExcluded()`; differences are documented. Implemented in 4.2 (`ExclusionPolicy` in `angularValues.ts`, one policy per rule in `angularDetectors.ts`); the policy table is in `docs/scanner-reference.md`. |
| Reuse approach (E6) | **Approved 2026-12-09:** shared `detectorCore.ts` plus an Angular runner; the HTML loop is unchanged apart from extracting shared pieces. Supersedes Section 5 item 6 ("extract the detector loop"). |
| Additional property semantics (E7) | **Approved 2026-12-09.** Implemented in 4.2 where the rules need them, after verification against Angular 18.2.14's DOM schema and `_ATTR_TO_PROP` and the HTML specification's reflection rules: `[tabindex]`/`[tabIndex]` (integer literals), `type` on `input`/`button`, `disabled` on its native elements, `href` on `a`/`area` (presence only), and `routerLink` on anchors (an `href` only). `id`, `for`↔`htmlFor` and `kind` remain for later steps. **4.3/4.4 (2026-12-10):** `[id]` (string, every element) and `[for]`/`[htmlFor]` on `label` (`_ATTR_TO_PROP` maps `for` to `htmlFor`; Angular's schema lists `htmlFor` on `label`; `HTMLLabelElement.htmlFor` reflects `for`) are implemented. `kind` remains for 4.5. **4.5 (2026-12-10):** `[kind]` on `track` (string; Angular's schema lists `kind` on `track`; the `HTMLTrackElement.kind` setter writes the `kind` attribute as given) is implemented. |
| Probable-directive heuristic (E8) | **Rejected 2026-12-09.** An attribute containing uppercase letters is not evidence that a directive provides accessibility behaviour. Findings are not suppressed because an element carries a probable directive; directive-input and host-binding limitations are documented instead (`docs/scanner-reference.md`, "Angular detectors"). |
| Nested duplicate pairs (F1) | **Approved 2026-12-11:** a duplicate is a finding when one element necessarily renders alongside the other whenever the reported element renders (same control flow, or the reported element is nested under extra control flow or a component host). |
| Fragment repetition (F2) | **Approved 2026-12-11:** a static id in an `ng-template` or structural-directive fragment may render more than once: a notice. |
| Invisible content between headings (F3) | **Approved 2026-12-11:** a component, `<ng-content>` or outlet between a predecessor and a heading downgrades a would-be finding to a notice. |
| Exhaustive heading branches (F4) | **Approved 2026-12-11:** bounded, one level deep: `@if`/`@else` and `@switch`/`@default` (adapter `exhaustive` and `branches` fields). |
| `*ngFor` notice expression (F5) | **Approved 2026-12-11:** `*ngFor` steps carry the `ngForOf` expression. |
| Dynamic ids (F6) | **Approved 2026-12-11:** one consolidated notice per template when a collision is possible within the supported analysis scope. Replaces the earlier silent-skip exception to E3. Collision analysis is template-scoped. |
| Shared id index (F7) | **Approved 2026-12-11:** `duplicate-id` and `form-control-name` share one id index; a duplicate that may render with a control leaves its label association undecided. |
| Stress test (F8) | **Approved 2026-12-11:** included, without timing assertions. |
| Exclusivity across loop iterations | **Required 2026-12-11 (Matthew):** exclusive branches inside a shared loop or fragment are exclusive only within one iteration or copy. Implemented in `coexistence()`. |
| Angular styling precedence (4.7) | **Verified 2026-12-11** against the Angular style-precedence guide and `findStylingValue()`/`isStylingValuePresent()` in `@angular/core` 18.2.x `render3/instructions/styling.ts`: `[style.prop]` beats a `[style]` map, which beats the static `style`; template bindings beat directive host bindings. Only `undefined` delegates to a lower level; `null` and `''` remove the property, including a static declaration. NgStyle (`@angular/common`) writes with `Renderer2.setStyle`/`removeStyle` outside that order and removes on `null` or `undefined`. `[attr.style]` replaces the attribute. |
| Bound geometry (4.7) | **Approved 2026-12-11 (Matthew, Phase 4.7 review; re-confirmed as G4):** styling bindings that only set box geometry (`width`, `height`, `min-`/`max-` sizes, `margin*`, `padding*`) never affect the contrast verdict, so an unrelated layout binding never suppresses a finding. Static declarations keep the HTML subset exactly, so a static `width` still leaves the paragraph unchecked (documented difference). |
| Pure interpolation in contrast (4.7) | **Approved 2026-12-11 (Matthew, Phase 4.7 review):** a paragraph whose only text is `{{ expr }}` is undecided (notice), not "counts as text" as the Phase 4 plan table said: the value may render blank, and unresolved values never produce findings. Literal text around an interpolation counts. |
| Final outcome semantics (G1) | **Approved 2026-12-11:** an Angular template is `analyzed` when every applicable check is decided (findings allowed) and `partial` when at least one check is undecided in that file; `skipped` and `failed` are unchanged. The temporary file-level notice at 0:0 is removed; the partial reason is "Angular component template (…). N checks could not be decided by static analysis." Inherent limits and the not-applicable document rules never make a template partial. Matches E2 (plan §3.5); `ScanOutcome` is unchanged. |
| Stylesheet coverage (G2) | **Approved with modification 2026-12-11:** when a stylesheet keeps `inline-text-contrast` from being evaluated, one consolidated notice per template covers every otherwise relevant paragraph (insufficient, sufficient or undecided), on the first relevant paragraph. No notice without relevant paragraphs. HTML unchanged. |
| Intrinsic contrast limits (G3) | **Approved 2026-12-11:** unsupported colour formats, statically styled ancestors and static declarations outside the subset stay silent and documented. |
| Static vs bound geometry (G4) | **Approved 2026-12-11:** keep the documented difference. |
| Native `<template>` (G5) | **Approved 2026-12-11:** the adapter keeps a native HTML `<template>` element and skips its inert content (Angular's `DomRenderer.appendChild` writes to `template.content`, verified in `@angular/platform-browser` 18.2.x `dom_renderer.ts` lines 234–242). `ng-template` and SVG `<template>` are unaffected. |
| Label index (G6) | **Approved 2026-12-11:** per-scan label index by exact `for` value, a per-label naming cache (only when the control is outside the label) and an OR short-circuit on a definite name. No cross-scan caching. |
| Repository summaries (G7) | **Approved 2026-12-11:** partially analyzed files are listed separately from skipped and failed files ("could not process"). |
| Benchmark script (G8) | **Approved 2026-12-11:** `scripts/benchmark-angular.cjs` (`npm run benchmark:angular`), development only, no assertions. |
| Remediation verification tests (G9) | **Approved 2026-12-11:** in `tests/angularTemplates.test.cjs`, exercising Bradley's `createFixProposals()` unchanged. |
| Parser warnings (G10) | **Approved 2026-12-11:** documented as unused; handling not expanded. |
| Path matching for removals (H1) | **Required 2026-12-17 (Matthew, S1 review):** provider-appropriate comparison. Local `file` paths are case-insensitive except on Linux (VS Code's disk provider); other schemes compare exactly. Scheme, authority and directory boundaries are preserved. |
| Verification scope (H2) | **Required 2026-12-17 (Matthew, S3):** finding verification is Angular-only; HTML/CSHTML keep the existing verification, only through an explicit `unsupported` verdict; a missing Angular verification context is unverified, never the old logic (S5 correction, 2026-12-23). |
| Tag replacement (H3) | **Required 2026-12-17 (Matthew, S3):** a complete clickable `div` → `button` replacement is out of scope for the original `clickable-non-interactive` finding (`out-of-scope: not-applicable`), never `resolved`. Matching only selects a candidate; only rule evaluation can make a result `resolved`. |
| Empty `alt` (H4) | **Required 2026-12-17 (Matthew, S3):** an empty (or unknown) `alt` may satisfy `image-text-alternative`, but `resolved` carries the `decorative-image` review flag for the UI. |
| Verification integration (H5) | **Required 2026-12-17 (Matthew, S4):** `ScannerIntegration.verifyFinding` takes the full context (finding, applied edit, confirmed version), not only a rule ID and range; it is read-only and separate from publishing. Bradley's agreement on the shape is open. |
| Document-level rules on component templates (E9) | **Approved 2026-12-09:** `document-language`, `document-title`, `landmark-main` and `meta-viewport-zoom` are not applicable and not run (to be recorded at 4.8) |
| Review cadence (E10) | **Approved 2026-12-09:** stop for review after 4.1, 4.3, 4.6 and 4.8 |
| Phase status recording (E11) | **Approved 2026-12-09 with refinement:** Phases 1–3 are recorded as Implemented, with outstanding verification retained (Section 1) |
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

The Phase 0 assessment is based on reading `src/accessibility/scanner.ts` and `src/accessibility/rules.ts`. "HTML/Razor baseline" means that existing tests cover the rule. This is the historical Phase 0 assessment; its Angular status column was updated at each Phase 4 step. The final Phase 4.8 matrix follows it. The column "Phase 0 classification" is a planning estimate.

Shared parser coupling for all rules: detectors read parse5 `Element` fields (`tagName`, `attrs[{name,value}]`, `childNodes`, `parentNode`, `namespaceURI`, `sourceCodeLocation.startTag/endTag`). Razor dynamic values are detected by `value.includes("@")` (`scanner.ts` lines 173, 208, 221, 460, 538), and custom elements by `tagName.includes("-")` (lines 177, 207). Exclusions (`isExcluded`) use `hidden`, `aria-hidden="true"`, `runat`, `asp-*` and presentation roles.

| Detector ID | WCAG | Current approach | Angular adaptation needed | Static limitations | Phase 0 classification | Angular status |
| --- | --- | --- | --- | --- | --- | --- |
| `image-text-alternative` | 1.1.1 | `img` without `alt` or a naming attribute | Resolve `alt` from text attributes, `[alt]`, `[attr.alt]` and interpolation. Resolve naming attributes from `[attr.aria-*]`. `[attr.alt]="null"` means the attribute is missing. | A dynamic `alt` cannot be validated | Requires adaptation (attribute resolution only) | **Supported (Phase 4.1, 2026-12-09).** Shared verdict with HTML; `alt` by presence (E4), naming by resolved value; exclusion policy equals HTML's except the Razor-only `runat`/`asp-*`. Undecided verdicts produce notices. Tests: `tests/angularDetectors.test.cjs` (findings, no-finding, notice, control-flow, location and static-parity cases). Limitations: directive inputs capturing `[alt]`, child-component images, presence is not quality. |
| `button-name` | 4.1.2 | Naming attribute, label association, or content (`mayHaveNameFromContent`) | Count `{{ }}` text, `[textContent]`/`[innerHTML]` and ICU content as possible content. Treat bound naming attributes as possible names. Flatten control-flow and `ng-container` children. | Content inside components or projected content is unknown | Requires adaptation | **Supported (Phase 4.3, 2026-12-10).** Shared message with HTML; name from content follows `mayHaveNameFromContent` in three-valued form (see `docs/scanner-reference.md`, "Name from content"). Static and mixed text name; pure interpolation, ICU, custom elements, `<ng-content>`, `ng-container` outlets, `[innerHTML]` and conditional content are undecided. Labels: wrapping `<label>` or `<label for>`↔`id` (`[id]` literals resolve; dynamic `id`/`for` undecided). Exclusion: `hidden`, `aria-hidden` (element/ancestors). Differences: Razor `runat`/`asp-*` only. Tests: `tests/angularDetectors.test.cjs` and the `naming` fixture. |
| `link-name` | 2.4.4, 4.1.2 | `a[href]` with no possible name | Treat `routerLink`, `[routerLink]`, `[href]` and `[attr.href]` as a link destination. Content handling is the same as `button-name`. | Router directives are inferred by name only | Requires adaptation | **Supported (Phase 4.3, 2026-12-10).** Shared message with HTML; `href` by presence, plus `routerLink` evidence on anchors (static; non-null literal, array/object literal or interpolation binding); a possibly nullish `[routerLink]` or `[attr.href]` is undecided. Content as `button-name`. Exclusion and differences as `button-name`. Tests as above. |
| `iframe-name` | 4.1.2 | Nonblank `title` or ARIA naming attribute | Resolve `[title]`, `[attr.title]` and `[attr.aria-*]`. A dynamic `aria-hidden` makes the result uncertain. | — | Requires adaptation (attribute resolution only) | **Supported (Phase 4.2, 2026-12-09).** Shared verdict with HTML (naming attributes by resolved value; any `role` by presence skips). Exclusion: `hidden`, `aria-hidden` (element/ancestors); any role. Dynamic names, roles or exclusions that can change the verdict produce notices. Differences: Razor `runat`/`asp-*` only. Tests: `tests/angularDetectors.test.cjs` (finding, clean, notice, control-flow, location, parity) and the `interactions` fixture. |
| `form-control-name` | 4.1.2 | Label `for`/`id` association, wrapping label, naming attributes, `type` subset | Handle dynamic `[id]`, `[for]`/`[attr.for]`, a bound `[type]` (unknown type means skip), and Material wrappers such as `mat-form-field` (custom elements are already uncertain). | Labels supplied by parent components or directives are invisible | Requires adaptation | **Partial (Phase 4.4, 2026-12-10).** Shared supported-type list and message with HTML; three-valued port of `formControlMayHaveName`. Labels via `for`/`id` (static, `[for]`/`[htmlFor]`, `[attr.for]`, `[id]`, `[attr.id]`) or wrapping; unresolved values on either side are undecided. An explicit association is absent across exclusive branches and undecided for a conditional label or a control in a loop. A bound `[type]` is undecided (the Phase 4 plan's notice policy, rather than the Phase 0 "skip"). `mat-form-field` and other custom ancestors are undecided. Angular forms bindings neither name nor suppress. Exclusion: `hidden`, `aria-hidden` (element/ancestors). Differences: Razor `runat`/`asp-*` only. Partial: parent-component and directive labels are invisible. Tests: `tests/angularDetectors.test.cjs` and the `forms` fixture. |
| `inline-text-contrast` | 1.4.3 | Warning-level review check. It runs only on `.html` URIs whose own file has no `<style>` or `<link rel=stylesheet>` (`hasStylesheet`), and never on `.cshtml` (`tests/inlineContrast.test.cjs` lines 86–87 and 115–120). It reads a `<p>` that has only nonblank text children, no inline-styled ancestor, and a quoted `style` with exactly one hex `color` and one hex `background-color`. It reports ratios below 3:1 at the foreground token. The message reports *declared* values and asks for rendered review. | The adapter must supply the `style` attribute's source location (`sourceCodeLocation.attrs.style`) and raw text. `[style]`, `[style.color]`, `[style.background-color]`, `[attr.style]` and `[ngStyle]` on the paragraph or an ancestor make the result unknown (no finding), matching the existing ancestor-style exclusion. Interpolated text counts as text. | Component and global stylesheets are invisible. Inline declarations override non-`!important` stylesheet rules, so the declared pair is still measurable. Stylesheet `!important`, background images and opacity can change the rendered result, which the existing warning wording already defers to review. | **Requires adaptation (partial; reassessed 2026-12-09).** Static inline declarations stay analyzable. Whether to enable it on the Angular route needs a policy decision (Section 5). The existing file-local stylesheet gate would normally pass, but `.cshtml` is excluded entirely, possibly because layouts supply stylesheets (assumption; the reason is not documented in code). | **Partial (Phase 4.7, 2026-12-11).** Shared declaration reader, threshold and message with HTML (`readInlineDeclarations`, `contrastTooLow`, `inlineContrastMessage`); findings sit on the foreground token. Colours resolve under Angular styling precedence (Section 2): static `style`, `[style.color]`/`[style.background-color]` (and camelCase), `[style]` maps, and `[ngStyle]` object literals with literal values; `undefined` delegates, `null`/`''` remove. Unresolved colours, non-geometry style bindings, opaque maps, `[attr.style]`, NgStyle competing with a template binding, and unresolved ancestor styling are undecided. Text: static or mixed text applies; pure interpolation, conditional text or child elements, projection, outlets and `[innerHTML]`/`[textContent]` are undecided. Stylesheet gate: `<style>` and stylesheet links in the template (a bound `rel` is undecided). Exclusion: `hidden` only (approved E5 table). Differences: aria-hidden and presentation paragraphs are checked; bound geometry is ignored; Razor `runat`/`asp-*`. Partial: component, global and directive styles are invisible. Tests: `tests/angularDetectors.test.cjs` and the `status` fixture. |
| `document-language` | 3.1.1 | Explicit `<html>` only | None. Component templates do not contain `<html>`, and `index.html` stays on the HTML route. | — | Directly reusable (normally not applicable) | **Not applicable (E9, recorded Phase 4.8).** Not run on component templates; application entry pages stay on the HTML route, where it runs. |
| `document-title` | 2.4.2 | Explicit `<head>` only | None. Angular titles come from routing or the Title service. | Cannot verify a runtime title | Directly reusable (normally not applicable) | **Not applicable (E9, recorded Phase 4.8).** Not run on component templates; application entry pages stay on the HTML route, where it runs. |
| `landmark-main` | 1.3.1, 2.4.1 | Explicit `<body>` only | None. Must not be extended to per-component checks. | App-level landmarks span templates | Directly reusable (normally not applicable) | **Not applicable (E9, recorded Phase 4.8).** Not run on component templates; application entry pages stay on the HTML route, where it runs. |
| `meta-viewport-zoom` | 1.4.4 | `<meta name=viewport>` content | None (the meta element belongs in `index.html`) | — | Directly reusable (normally not applicable) | **Not applicable (E9, recorded Phase 4.8).** Not run on component templates; application entry pages stay on the HTML route, where it runs. |
| `empty-heading` | 1.3.1, 2.4.6 | `mayHaveNameFromContent` on `h1`–`h6` | Same content adaptations as `button-name` | — | Requires adaptation | **Supported (Phase 4.3, 2026-12-10).** Shared message with HTML; content as `button-name`. Exclusion: `hidden`, `aria-hidden`, presentation role (as HTML; any role already makes it possibly named). Differences: Razor `runat`/`asp-*` only. Tests as above. |
| `heading-order` | 1.3.1, 2.4.6 | Source-order level jumps within one file | Exclusive branches (`@if`/`@else`, `@switch`, `*ngIf; else`) must not be compared as sequential | Headings from child components are invisible (the same limitation exists for Razor partials) | Requires adaptation (partial) | **Partial (Phase 4.6, 2026-12-11).** Shared skip test and message with HTML. Bounded backward scan per heading: exclusive and excluded headings skipped; a heading that always renders with it is the guaranteed predecessor; conditional, repeated, projected, fragment and D8 headings are possible; later candidates shadow earlier ones that always render with them; exhaustive `@if`/`@else` and `@switch`/`@default` one level deep (F4). Finding only when a guaranteed predecessor exists, every candidate skips, and no component, projection or outlet sits in between (F3). Loop wrap-around adds notices only. Exclusion: `hidden`, `aria-hidden`, presentation role (as HTML). Partial: component headings are invisible. Tests: `tests/angularDetectors.test.cjs` and the `outline` fixture. |
| `clickable-non-interactive` | 2.1.1, 4.1.2 | `div`/`span` with `onclick` and missing `tabindex` or `role` | Recognize the `(click)` event binding. Treat bound `tabindex`/`role` as present. | Directive host bindings may add `tabindex`/`role` (false-positive risk) | Requires adaptation (partial) | **Partial (Phase 4.2, 2026-12-09).** Shared verdict and message with HTML. Element-level `(click)`/`on-click` or static `onclick`; `(document:click)`, `(window:click)` and `(body:click)` are ignored. `tabindex` by presence (`[tabIndex]` always writes it; `[attr.tabindex]=expr` is unknown); `role` by resolved non-blank value (`[role]` unresolved, D4). Exclusion: `hidden` only. Partial because directive host bindings/listeners are invisible; per E8, findings are not suppressed for probable directives. Differences: not excluded by `aria-hidden` or presentation roles. Tests as above. |
| `tabindex-positive` | 2.4.3 | Static integer `tabindex > 0` | Resolve literal `[tabindex]`, `[attr.tabindex]` and interpolation. Dynamic values produce no finding. | — | Requires adaptation (attribute resolution only) | **Supported (Phase 4.2, 2026-12-09).** Shared verdict and message with HTML. Static, `[attr.tabindex]`, `[tabindex]`/`[tabIndex]` integer literals (int32) and literal interpolation resolve; other literals and expressions produce notices. Exclusion: `hidden` only. Differences: not excluded by `aria-hidden` or presentation roles. Tests as above. |
| `duplicate-id` | 4.1.1, 4.1.2 | Static IDs repeated in the file | Exclude dynamic IDs. Do not compare IDs across exclusive branches. IDs inside `@for`/`*ngFor` repeat at runtime but appear once in source. | Runtime duplication from loops cannot be reported reliably | Requires adaptation (partial) | **Partial (Phase 4.6, 2026-12-11).** Shared message with HTML; trimmed known ids on HTML elements. Pairs: always together → finding (at the nested element, else the later); may be together (independent conditions, hosts, fragments, other iterations) → notice; exclusive once-rendered branches → nothing. Static id in a loop or fragment → notice. Dynamic ids → one consolidated notice per template when a collision is possible (F6). No exclusion (ids stay in the DOM). Differences: hidden/aria-hidden/presentation ids counted; no Razor `@` skipping. Partial: dynamic ids and repetition are undecided; template-scoped. Tests as above. |
| `table-headers` | 1.3.1 | `table` containing `td` descendants but no `th` descendants | Traverse structural templates and `ng-container` (for example, Material `*matHeaderCellDef`). Header rows inside child components make the result uncertain. | — | Requires adaptation | **Partial (Phase 4.5, 2026-12-10).** Shared verdict and message with HTML (`tableLacksHeaders`). Cells belong to the nearest table. A data cell is data whenever it renders (branches and loops), undecided in a template fragment or projected into a component. A header covers a data cell only if it renders whenever the data cell does; exclusive headers never cover; conditional, repeated and fragment headers are undecided. Components, `<ng-content>`, outlets and `[innerHTML]` may supply headers (undecided) but are never data. Angular Material tables are undecided (not simulated). Exclusion: `hidden`, `aria-hidden`, presentation role (as HTML). Differences: nested-table headers do not count for the outer table; Razor `runat`/`asp-*`. Partial: rows and headers from components, projection and Material are invisible. Tests: `tests/angularDetectors.test.cjs` and the `reports` fixture. |
| `aria-hidden-focusable` | 1.3.1, 4.1.2 | Literal `aria-hidden="true"` on a focusable element | Resolve `[attr.aria-hidden]` literals. Treat `routerLink` as focusable. A dynamic `[disabled]` makes the result uncertain. | — | Requires adaptation | **Supported (Phase 4.2, 2026-12-09).** Shared verdict and message with HTML: own resolved `aria-hidden="true"` and focusable (valid integer `tabindex`, else native focusability with `disabled`, input `type` and anchor `href`). Anchors: `[href]` is present; static `routerLink` or a non-null literal `[routerLink]` adds an `href` (E7), never removes one. Exclusion: `hidden` on the element or an ancestor. Differences: ancestor `hidden` excludes (HTML checks only the element's own). Tests as above. |
| `media-captions` | 1.2.2 | `video` without `track[kind=captions]` | Traverse control flow inside `video`. Treat a bound `kind` as uncertain. | — | Requires adaptation (minor) | **Supported (Phase 4.5, 2026-12-10).** Shared verdict and message with HTML (`isCaptionsKind`). Track `kind` resolves from static, `[attr.kind]` and `[kind]` (E7). Conditional, repeated and fragment tracks, tracks projected into components, and components, `<ng-content>`, outlets and `[innerHTML]` inside the video are undecided; a track that is never a caption track does not help. Media and track sources are ignored. Exclusion: `hidden` only (approved E5 table). Differences: not excluded by `aria-hidden` or presentation roles; Razor `runat`/`asp-*`. Tests as above. |

Summary of the 18 detectors (corrected 2026-12-09):

- 4 are directly reusable but rarely applicable to component templates.
- 14 require adaptation, mostly attribute/binding resolution and control-flow metadata. Four of them are expected to be partial: `heading-order`, `duplicate-id`, `clickable-non-interactive` and `inline-text-contrast`.
- 0 are classified as not currently feasible.

The original Phase 0 summary ("4 / 12 / 1 = 17") miscounted the matrix rows.

Phase 3 (2026-12-09): value resolution for the `image-text-alternative` attributes (`alt`, `aria-label`, `aria-labelledby`, `title`, and the exclusion attributes `hidden`, `aria-hidden`, `role`) is available through `resolveAngularAttribute()` and `resolveAngularExclusion()`.

Phase 4.1 (2026-12-09): `image-text-alternative` is Supported on the Angular route. Parsed Angular templates are `partial` with a notice listing the available checks (E2).

Phase 4.2 (2026-12-09): `iframe-name`, `tabindex-positive` and `aria-hidden-focusable` are Supported, and `clickable-non-interactive` is Partial.

Phase 4.3 (2026-12-10): `button-name`, `link-name` and `empty-heading` are Supported.

Phase 4.4 (2026-12-10): `form-control-name` is Partial.

Phase 4.5 (2026-12-10): `media-captions` is Supported and `table-headers` is Partial.

Phase 4.6 (2026-12-11): `heading-order` and `duplicate-id` are Partial.

Phase 4.7 (2026-12-11): `inline-text-contrast` is Partial. Angular compatibility count: **14 of the 14 applicable detectors** adapted (8 Supported, 6 Partial); the 4 document-level detectors are not applicable (E9, recorded at 4.8). Adapting every applicable detector does not make a template verified accessible: outcomes stay `partial` until step 4.8 settles the outcome policy, and undecided checks remain notices.

Duplicate IDs and heading-order follow the control-flow rules in plan Section 5.1. Report only what holds in every rendering in which the related elements appear. Exclusive branches are not compared. Independent, repeated and fragment-separated pairs are unknown.

Angular status values: Not assessed, Supported, Partial, Unsupported, Not applicable. Supported means the documented check works within its defined static-analysis scope, not that the entire WCAG success criterion can be verified automatically.

### Final Angular compatibility matrix (Phase 4.8, 2026-12-11)

Counts, verified against `ANGULAR_RULE_IDS` and `src/accessibility/rules.ts`: **8 Supported, 6 Partial, 4 Not applicable** (18 detectors). Detector status is not WCAG coverage: these checks address a small part of the WCAG success criteria, and a template without findings is not established as accessible. On Angular templates every rule ignores native `<template>` content (as on HTML) and never reports undecided checks as findings. "Tests" names the automated coverage: `D` = `tests/angularDetectors.test.cjs` (finding, no-finding and notice rows, control flow, exact ranges, HTML parity), `T` = `tests/angularTemplates.test.cjs` (fixtures, current-page vs repository consistency).

| Rule | WCAG | Angular applicability | Status | Supported scope | Important limitations | Differences from HTML/CSHTML | Tests |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `image-text-alternative` | 1.1.1 | Native `img` | Supported | `alt` presence (static, `[alt]`, `[attr.alt]`, interpolation); naming attributes by resolved value | Directive inputs capturing `[alt]`; presence is not quality | Razor `runat`/`asp-*` only | D; T (`gallery`, `replies` variants) |
| `iframe-name` | 4.1.2 | Native `iframe` | Supported | Naming attributes by value; any role skips | — | Razor only | D; T (`interactions`) |
| `tabindex-positive` | 2.4.3 | Any element | Supported | Static, `[attr.tabindex]`, `[tabIndex]` integer literals, literal interpolation | Expressions undecided | Not excluded by `aria-hidden`/presentation; Razor | D; T (`interactions`) |
| `aria-hidden-focusable` | 1.3.1, 4.1.2 | Any element | Supported | Own `aria-hidden="true"` and focusability (tabindex, native, `disabled`, `href`/`routerLink`) | `routerLink` by name | Ancestor `hidden` excludes | D; T (`interactions`) |
| `clickable-non-interactive` | 2.1.1, 4.1.2 | `div`/`span` with `onclick` or `(click)` | Partial | `tabindex` presence and non-blank `role` | Directive host bindings invisible (E8 rejected) | Not excluded by `aria-hidden`/presentation; Razor | D; T (`interactions`) |
| `empty-heading` | 1.3.1, 2.4.6 | `h1`–`h6` | Supported | Name from attributes and content (three-valued) | Component and projected content undecided; exhaustive branches undecided | Razor only | D; T (`naming`, `app`) |
| `button-name` | 4.1.2 | Native `button` | Supported | Attributes, content, wrapping or `for` labels | Component content undecided; label control flow ignored (parity) | Presentation role not excluded; Razor | D; T (`naming`, `widget`) |
| `link-name` | 2.4.4, 4.1.2 | `a` with `href` or `routerLink` | Supported | As `button-name`; `href` presence or `routerLink` evidence | `routerLink` recognized by name | As `button-name` | D; T (`naming`) |
| `form-control-name` | 4.1.2 | `input` (supported types), `select`, `textarea` | Partial | Naming attributes, role, wrapping/`for` labels (label index), duplicate ids, custom-element ancestors | Parent-component and directive labels invisible | Razor only | D; T (`forms`, `replies`) |
| `table-headers` | 1.3.1 | Native `table` | Partial | Own `td`/`th` with control flow; nested tables separate | Material, component and projected rows undecided; layout tables not detected | Nested-table headers do not count; Razor | D; T (`reports`) |
| `media-captions` | 1.2.2 | Native `video` | Supported | Descendant `track` with resolved `kind="captions"` | Track file not validated; `audio` not checked | Not excluded by `aria-hidden`/presentation; Razor | D; T (`reports`) |
| `heading-order` | 1.3.1, 2.4.6 | `h1`–`h6` | Partial | Bounded backward scan; exclusive, conditional, repeated, exhaustive (one level) | Component headings invisible; correlated conditions independent | Notice when component/projected content intervenes | D; T (`outline`) |
| `duplicate-id` | 4.1.1, 4.1.2 | Any HTML element | Partial | Known ids; coexistence analysis; loops; consolidated dynamic-id notice | Template-scoped; loop cardinality unknown | Hidden ids counted; no Razor `@` skipping | D; T (`outline`, `forms`) |
| `inline-text-contrast` | 1.4.3 | `p` with direct text | Partial | Hex `color`/`background-color` from static style and Angular styling precedence; below 3:1 at the foreground token; consolidated stylesheet notice | Inline styles only; hex only; 3:1 only (3–4.5:1 not reported); font size/weight not modelled | Not excluded by `aria-hidden`/presentation; bound geometry ignored; pure interpolation undecided; stylesheet notice instead of silence | D; T (`status`, `replies`) |
| `document-language` | 3.1.1 | Not applicable (E9) | Not applicable | Runs on entry pages (`index.html`, HTML route) | — | Not run on component templates | T (entry-page test) |
| `document-title` | 2.4.2 | Not applicable (E9) | Not applicable | As above | Runtime titles (Title service) invisible | As above | T (classification) |
| `landmark-main` | 1.3.1, 2.4.1 | Not applicable (E9) | Not applicable | As above | App landmarks span templates | As above | T (classification) |
| `meta-viewport-zoom` | 1.4.4 | Not applicable (E9) | Not applicable | As above | — | As above | D (outcome test); T (entry-page test) |

Phase 4.8 (2026-12-11): final matrix recorded; outcome semantics finalized (Section 2, G1).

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
6. **Detectors:** ~~The detector loop is extracted from `analyzeSource()` so that both routes share it.~~ *Superseded by E6 (2026-12-09):* shared pieces move to `detectorCore.ts` and an Angular runner applies them; the HTML loop stays. `image-text-alternative` is delivered end to end first (plan Section 7), followed by the per-rule adaptations from Section 4.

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
| Bradley coordination | **Consolidated 2026-12-23** into "Scanner integration handoff for Bradley" below (contract, current workflow behaviour, work split). History: the Phase 4.1–4.2 items (verification only on `analyzed`, overriding bindings, notices not shown) and the 2026-12-11 UI items (undecided-check list, consolidated-notice navigation, non-compliance wording) are carried there. Angular contrast findings keep the HTML contract (the range is the effective foreground hex token in a static `style`, a `[style.color]` literal or a `[style]`/`[ngStyle]` object literal), so the hex-only replacement edits it in place (tested in `tests/angularDetectors.test.cjs`). The live Copilot Apply flow on Angular contrast findings is not verified. |
| Probable-directive evidence (E8) | **Resolved 2026-12-09:** heuristic rejected; limitation documented. |
| RouterLink on non-anchor elements | **Deferred 2026-12-10 (Matthew).** RouterLink adds `tabindex="0"` to non-anchor hosts. It is not modelled, so `clickable-non-interactive` may report a `(click)` + `routerLink` `div` as missing `tabindex`. |
| Exhaustive branches in name from content | Open (low priority). `@if { A } @else { B }` and `@switch` with `@default` always render one branch, but content in them is undecided (notice). The adapter now records `exhaustive`/`branches` (Phase 4.6), so this could reuse the heading-order approach later. |
| Dynamic IDs in `duplicate-id` (E3 exception) | **Resolved 2026-12-11 (F6):** consolidated notice. |
| `form-control-name` label-loop cost | **Resolved 2026-12-11 (Phase 4.8, G6):** per-scan label index, naming cache and short-circuit. Byte-identical golden comparison over 623 templates; evaluation 85–96% faster on label-heavy templates (Section 7, 4.8 log). Dynamic `for`/`id` pairs remain O(controls × labels) by design: every pair is a genuine candidate and each notice cites every possible label. |
| Native `<template>` content on Angular | **Resolved 2026-12-11 (Phase 4.8, G5):** the adapter skips native template content, matching Angular's renderer and the HTML route. |
| Outcome once every applicable detector is adapted | **Resolved 2026-12-11 (Phase 4.8, G1):** `analyzed` when every applicable check is decided; `partial` with decision notices otherwise. |

### Scanner integration handoff for Bradley (consolidated 2026-12-23; Phases 4.8 and 5)

The canonical API guide is `docs/scanner-reference.md`, "Angular finding verification" (request fields, verdict table, adoption steps, code sketch). This section records the contract, the current workflow behaviour and who owns what. No change was made to Bradley's files (`agentUI.ts`, `fixProposals.ts`, `prototype/`) in Phases 4 and 5. The only addition to the integration contract is the additive `ScannerIntegration.verifyFinding` (S4).

**Contract (stable after Phase 4):**

- **Outcomes:** Angular templates are now `analyzed` (no notices, findings possible) or `partial` (findings plus at least one decision notice) once parsed; `skipped` while the compiler loads, when it is unavailable or on parse errors; `failed` on internal errors. The file-level notice at 0:0 is gone, and the partial `reason` reads "Angular component template (…). N checks could not be decided by static analysis."
- **Findings:** same rule IDs, messages, severities, remediation and occurrence-ID format as HTML; range = the element's start tag, except `inline-text-contrast` = the effective foreground hex token (static `style`, `[style.color]` literal, or `[style]`/`[ngStyle]` object literal).
- **Notices:** `{ message, range }` at the element's start tag, worded "<Rule title> not checked: depends on …". Consolidated, one per template: dynamic ids (`duplicate-id`) and stylesheets (`inline-text-contrast`). Never published to Problems.
- **Repository summary:** partially analyzed files are listed in their own information message; "could not process" lists only skipped and failed files.
- **Lifecycle (Phase 5 S1):** deleting or renaming a file or folder removes its snapshot, diagnostics and issue contexts, and an `IssueContext` for an old URI disappears.
- **Verification (Phase 5 S3/S4):** `verifyFinding(document, { finding, edit, confirmedVersion })` is read-only and Angular-only; other documents are `unsupported`.

**Current behaviour of the unchanged Apply workflow on Angular templates** (`tests/angularTemplates.test.cjs`, real `createFixProposals()`; it stays like this until `verifyFinding` is adopted):

| Change | Result today | With `verifyFinding` |
| --- | --- | --- |
| Supported fix, rescan analyzed | verified | `resolved` |
| Finding unchanged | applied ("still reports") | `remains` |
| Finding becomes an undecided check | applied (rescan partial) | `undecided` |
| Valid fix in a template with an unrelated undecided check | applied (rescan partial) | `resolved` |
| Static attribute overridden by a binding (`alt` beside `[attr.alt]="null"`) | applied ("still reports") | `remains` |
| Constant style binding token (`[style.color]="'#aaa'"` → `#595959`) | verified | `resolved` |
| Non-hex contrast reply | rejected at review | (not applied) |
| Change that moves the element outside the detector's scope (`role` on an unnamed button) | **verified, incorrectly** | `out-of-scope` |

Until Bradley adopts `verifyFinding`, Angular fixes reported as "verified" must not be described as verified remediation: the last row is still reported as verified.

**Work split (as of 2026-12-23):**

| Item | Owner | Status |
| --- | --- | --- |
| Distinguish "addressed" from "no longer checked"; verify per finding under `partial` | Matthew (scanner) | **Done:** `verifyAngularFinding()` (S3, `53e7194`) and `ScannerIntegration.verifyFinding` (S4, `bc0a0a2`) |
| Stale results after rename and delete | Matthew (scanner) | **Done:** S1 (`d8bcce3`) |
| Adopt `verifyFinding` in `approve()`: capture the `IssueContext` before `applyEdit`; confirm the replacement and read `document.version` together; verify immediately; verified only for `resolved`; preserve `reviewFlags` and request the decorative-image review; show `detail` (or `notice.message`) for every other verdict; existing verification only for an explicit `unsupported` verdict; no captured context or no verdict is unverified with a reason, never the old rescan-based result; keep calling `refreshDocument` | Bradley | **Not started** |
| Agree the `verifyFinding` request and result shape | Bradley and Matthew | **Open** (Bradley has not reviewed it) |
| "Undecided checks" list in the sidebar, grouped by rule and visually distinct from findings (the sidebar shows only `reason` today) | Bradley | Not started |
| Notice navigation: clickable notice ranges; whether a consolidated notice (dynamic ids) links to every cited source (that would need extra ranges on `CoverageNotice`, a contract change for both) | Bradley (contract change with Matthew) | Not started |
| Empty-state wording that does not imply compliance ("Aucun problème d'accessibilité à afficher"; the absence of findings in a partial outcome is not compliance) | Bradley | Not started |
| Fix prompts that edit or remove an overriding binding (`[attr.alt]`, `[tabIndex]`, `[attr.role]`, `[style.color]`) instead of adding a static attribute beside it | Bradley | Not started |
| Live Apply flow on Angular contrast tokens, including constant style-binding tokens, in the Extension Development Host | Bradley (or Matthew, optional Section 8 step) | Not verified |

Notices stay out of Problems unless Bradley and Matthew decide otherwise.

## 6. Milestone progress

### Minimum target

- [x] Repository analysis completed and integration approach approved. *(Phase 0 approved and completed 2026-12-09.)*
- [x] Compiler integration and Angular template routing verified. *(Template routing verified by automated tests 2026-12-09. Compiler integration verified with the real package in automated tests, and Matthew confirmed loading and parsing in the Extension Development Host 2026-12-09. Phases 1–2 accepted 2026-12-09; minimum VS Code host and VSIX packaging remain unverified.)*
- [x] AST traversal and missing/known/unresolved value handling established. *(Adapter complete (Phase 2). Value handling for the image-slice attributes (Phase 3) accepted 2026-12-09; presence resolution added in Phase 4.1. Other attributes follow in later Phase 4 steps.)*
- [x] At least one existing detector works end to end on an Angular template with accurate source location. *(`image-text-alternative`: verified in automated tests through the scanner, current-page refresh and repository scanning with exact ranges (Phase 4.1, 2026-12-09). Matthew confirmed all five Extension Development Host checks passed (2026-12-09).)*

### Stretch target

- [x] All statically compatible existing detectors adapted. *(14 of 14 applicable; the 4 document-level detectors recorded as not applicable (E9) in Phase 4.8. Phase 4.8 manual verification pending.)*
- [ ] Current-file, repository-wide and automatic rescanning integrated. *(Scanner side implemented and covered by automated tests and the real-host acceptance run, 26 of 26 on 2026-12-17 (Phase 5 S0–S4). Left unchecked until Matthew's review, the pending manual checks and Bradley's Apply integration are done.)*
- [x] Angular automated tests established and existing regressions passing. *(`npm test` 488 of 488 after Phase 4.8; 512 of 512 on `bc0a0a2` after Phase 5 S4 (2026-12-23); HTML/CSHTML detector expectations unchanged.)*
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

### 2026-12-09 — Phase 4.1: `image-text-alternative` vertical slice

- **Status:** Ready for review. Phase 4 overall: In progress.
- **Branch / commit:** `Angular_Integration` @ `553c05a` (Phase 3, committed by Matthew). Phase 4.1 changes are uncommitted on top of it.
- **Decisions applied:** E1–E7 and E9–E10 approved. E8 is not approved (revisit before 4.2). Silent dynamic-ID handling is to be revisited before 4.6. E11 is applied with the refinement in Section 1.
- **Summary:**
  - Parsed Angular templates now run the `image-text-alternative` detector.
  - Verdicts are three-valued: a definite violation is a finding identical to the HTML route's. An undecided verdict is one located coverage notice, and only when the unresolved value could change the verdict.
  - Every parsed Angular template is `partial` with a file-level notice listing the available checks (E2), so a completed static analysis is never presented as full coverage.
  - The finding reaches current-page, repository and automatic rescans through the existing paths (E1). No scanning, result, extension or Bradley files changed.
- **Files changed and why:**
  - `src/accessibility/detectorCore.ts` (new): shared, route-independent pieces:
    - `createIssueCollector()`, moved from `analyzeSource()` with identical IDs, ranges, de-duplication and sorting
    - `toSourceRange()`
    - `Tri` with `and`/`or`/`not` (boolean overloads, so HTML results stay boolean)
    - `NAMING_ATTRIBUTES`, `IMAGE_TEXT_ALTERNATIVE_MESSAGE` and `imageLacksTextAlternative()`
  - `src/accessibility/scanner.ts`:
    - The HTML loop uses the extracted collector, naming list, image verdict and message, with no behaviour change.
    - `angularOutcome()` runs `analyzeAngularTemplate()` and returns `partial` with the coverage notice and a summary reason.
  - `src/accessibility/angularValues.ts`:
    - `resolveAngularPresence()` (E4).
    - Source matching is factored into `sources()`, shared with `resolveAngularAttribute()` (unchanged results).
  - `src/accessibility/angularDetectors.ts` (new):
    - Three-valued facts that carry their causes.
    - The image verdict (HTML-equivalent exclusion policy).
    - `evaluateAngularTemplate()` returns internal decision records (rule, element, verdict, causes) so Phase 5 can present undecided checks without a contract change.
    - `analyzeAngularTemplate()` maps the records to findings and notices.
  - `tests/angularDetectors.test.cjs` (new, 8 tests); `tests/angularParsing.test.cjs` (3 expectations updated intentionally: parsed templates are `partial` and run only adapted rules); `tests/angularTemplates.test.cjs` (the consistency test now compares full findings and notices between current-page and repository scanning).
  - `tests/fixtures/angular/workspace/src/app/gallery/gallery.component.html` (new synthetic fixture: one definite finding, one undecided check) and its README row.
  - `package.json` (test script), `AGENTS.md` (test list), `docs/scanner-reference.md` ("Angular detectors", presence semantics, routing/parsing outcome text).
- **Tests / commands / actual results:**
  - `npm run typecheck` exited 0.
  - `npm test` passed 443 of 443 with exit 0 (435 existing, of which 4 tests' expectations changed intentionally, + 8 new).
  - No expectation in `tests/scanner.test.cjs` or `tests/inlineContrast.test.cjs` changed.
- **Acceptance criteria (Phase 4.1):**
  - Met, each with tests:
    - Definite missing alternatives are reported with HTML-identical issues (ID, range, message, metadata).
    - Every presence and exclusion case is covered: findings, no-finding cases and one-notice cases.
    - Unknown values produce no finding.
    - Unrelated dynamics (`[formGroup]`, `[class.x]`, `[ngClass]`, events, style bindings) never suppress a finding.
    - Definite exclusion beats an unresolved value.
    - Images are checked once per source element in every branch, loop and fragment.
    - Locations are exact with CRLF, surrogate pairs and multi-line start tags.
    - A 23-snippet static corpus gives identical image findings on both routes; the documented difference is Razor-only `runat`/`asp-*`.
    - Outcomes are `partial` with the coverage notice; parse errors and an unavailable compiler stay `skipped`.
    - Current-page and repository scanning produce identical Angular findings and notices; diagnostics match the findings.
  - **Remaining:** the Extension Development Host check (Section 8).
- **Deviations from the approved plan:**
  - E8 is not implemented (not approved).
  - Notices cite every span of a conflicting source ("… and 1 more").
  - The planned exclusion-policy table is deferred to 4.2, where the first rule with a different policy is adapted; 4.1 uses the HTML-equivalent policy directly.
  - One synthetic fixture was added to make the consistency test meaningful.
- **Limitations:**
  - Angular fixes report "applied", not "verified", while outcomes are `partial`, and a static `alt` proposal can be overridden by a binding. Both are recorded for Bradley in Section 5.
  - Notices are not shown in Problems; the sidebar shows the `reason`.
  - Directive inputs capturing `[alt]` and images rendered by child components are invisible.
  - Presence is not quality.
- **Developer review:** Approved by Matthew 2026-12-09. Matthew reported that all five Section 8 Extension Development Host checks passed (gallery finding and notice, automatic rescan after adding `alt`, `archive.component.html` partial with no findings, `help.html` on the HTML route, repository scan) and that `npm test` passed 443 of 443.
- **Next action:** Step 4.2 (approved 2026-12-09 with E8 rejected).

### 2026-12-09 — Phase 4.2: `iframe-name`, `tabindex-positive`, `aria-hidden-focusable`, `clickable-non-interactive`

- **Status:** Ready for review. Phase 4 overall: In progress.
- **Branch / commit:** `Angular_Integration` @ `f65a7ab` (Phase 4.1, committed by Matthew). Phase 4.2 changes are uncommitted on top of it.
- **Decisions applied:** E8 rejected: no probable-directive suppression; limitations documented. E5 per-rule exclusion implemented. E7 implemented for the properties these rules read.
- **Summary:**
  - Four more detectors run on parsed Angular templates through a per-rule table in `angularDetectors.ts`. Each rule has an exclusion policy, an applicability test, a three-valued verdict built from `detectorCore` functions shared with the HTML route, and the HTML route's message.
  - Notices appear only when an unresolved value can change a verdict; definite findings are never suppressed by unrelated bindings or events.
  - Outcomes remain `partial`; the coverage notice and reason now list the five available checks.
- **Native property semantics verified before modelling:**
  - Angular 18.2.14: `_ATTR_TO_PROP` maps `tabindex` to `tabIndex`. The DOM schema lists `#tabIndex` and `title` on every HTML element, `!disabled` only on `button`, `fieldset`, `input`, `optgroup`, `option`, `select` and `textarea`, `type` on `input`/`button` (and `a`), and `href` on `a`/`area`.
  - HTML specification, "Reflecting content attributes in IDL attributes" (fetched 2026-12-09): `DOMString` and `long` setters always set the content attribute, a `long` as an integer string; boolean setters set it for true and remove it for false.
  - Consequently: `[tabIndex]` integer literals are known and any non-blank `[tabIndex]` makes `tabindex` present; other `tabIndex` literals stay unresolved; `[href]` is present but its value is unresolved (Angular sanitizes URLs); `[disabled]` outside its native elements is unresolved.
- **Files changed and why:**
  - `src/accessibility/detectorCore.ts`: shared verdicts and messages for the four rules (`iframeLacksName`, `isPositiveTabIndex`/`positiveTabIndexMessage`, `parseTabIndex`, `isFocusable`, `isNativelyFocusable`, `isAriaHiddenTrue`, `clickableLacksKeyboardSupport`/`clickableMessage`, message constants), with boolean overloads.
  - `src/accessibility/scanner.ts`: the HTML loop uses those functions for the four rules (behaviour-preserving extraction; the local `isNativelyFocusable` became a thin `nativelyFocusable` wrapper).
  - `src/accessibility/angularValues.ts`: element-aware native property table (`DOM_PROPERTIES`, `PROPERTY_ALIASES`, `integerAttribute`) used by value and presence resolution; `ExclusionPolicy` for `resolveAngularExclusion()` (the boolean form is unchanged).
  - `src/accessibility/angularDetectors.ts`: rule table (`RULES`), `valueIs`, `focusable`, `anchorHasHref` (routerLink adds evidence only), `hasClickHandler` (element-level only); decisions carry the finding message.
  - `tests/angularDetectors.test.cjs`: 8 new tests (one per rule with finding/clean/notice tables, cross-rule independence, control flow, CRLF ranges, static parity with documented differences); coverage strings and one 4.1 expectation updated (the clickable `div` in the "unrelated dynamics" test is now itself a finding).
  - `tests/angularParsing.test.cjs`, `tests/angularTemplates.test.cjs`: reason text lists the five checks; the consistency test asserts the new `interactions` fixture's findings and notices.
  - `tests/fixtures/angular/workspace/src/app/interactions/interactions.component.html` (new) and its README row.
  - `docs/scanner-reference.md`: value table, verified semantics, exclusion-policy table, statuses, differences and limitations.
- **Tests / commands / actual results:**
  - `npm run typecheck` exited 0.
  - `npm test` passed 451 of 451 with exit 0 (443 existing, of which 3 tests' expectations changed intentionally, + 8 new).
  - No expectation in `tests/scanner.test.cjs` or `tests/inlineContrast.test.cjs` changed.
- **Acceptance criteria (step 4.2), each covered by tests:**
  - Positive, negative and unresolved cases for all four rules.
  - Literal, dynamic and conflicting bindings.
  - Per-rule exclusion policies.
  - Element-level versus `document:`/`window:`/`body:` click handlers.
  - Control flow (`@if`/`@else`, `@for`/`@empty`, `ng-template`, `ng-container *ngIf`, `*ngFor` hosts once).
  - Unrelated dynamic bindings never suppress findings.
  - Exact CRLF and multi-line ranges.
  - A 33-snippet static corpus gives identical findings and messages on both routes for all five adapted rules.
  - The documented differences are asserted explicitly.
  - Current-page and repository scanning produce identical findings and notices for the new fixture.
  - **Remaining:** the Extension Development Host check (Section 8).
- **Deviations from the approved plan:**
  - E8 not implemented (rejected).
  - `clickable-non-interactive` is Partial, as planned, but for directive visibility only.
  - `routerLink` only adds `href` evidence on anchors (it never removes a template `href`), a narrower reading of E7 that avoids directive-based suppression.
  - RouterLink's `tabindex` on non-anchors is not modelled (open item, Section 5).
  - `[tabIndex]` literals other than plain integers stay unresolved (conservative).
  - One synthetic fixture added.
- **Limitations:**
  - Directive inputs and host bindings/listeners are invisible.
  - An unresolved `[hidden]` on an ancestor turns element-local findings into notices (D8 strict), whereas `@if` does not; worth revisiting with Matthew.
  - Bradley items in Section 5 now also cover static attributes overridden by bindings.
- **Developer review:** Approved by Matthew; manual Extension Development Host verification reported as passed and committed as `3417064`. D8 strict handling retained and RouterLink non-anchor behaviour deferred (2026-12-10).
- **Next action:** Step 4.3.
- **Note (2026-12-10):** the committed `interactions.component.html` still contained the three Section 8 manual-check edits, so the consistency test failed at `3417064` (450 of 451). The fixture was restored to its intended content in step 4.3 with Matthew's approval.

### 2026-12-10 — Phase 4.3: `button-name`, `link-name`, `empty-heading`

- **Status:** Ready for review. Manual Extension Development Host verification **not yet performed**. Phase 4 overall: In progress.
- **Branch / commit:** `Angular_Integration` @ `3417064` (Phase 4.2). Phase 4.3 changes are uncommitted on top of it. The working tree also shows `AODAgent.vsix` deleted; that change predates this step and was left untouched.
- **Decisions applied:**
  - E8 rejected.
  - Strict D8 retained, including for descendants that may supply a name.
  - RouterLink on non-anchor elements deferred.
  - E5 per-rule exclusion and three-valued logic unchanged.
- **Summary:**
  - The three naming rules run on Angular templates through the existing rule table.
  - Name from content is a three-valued port of the HTML route's `mayHaveNameFromContent`, in the same order, with Angular-specific content sources:
    - interpolated and ICU text
    - custom elements
    - `<ng-content>`
    - `ng-container` outlets
    - `[textContent]`/`[innerText]`/`[innerHTML]`
    - content under control flow that the element does not share
  - Static non-blank text, literal text around an interpolation, and literal interpolations are known names. Everything that depends on runtime values or other templates is undecided and produces a notice, never a finding and never assumed compliance.
  - Rules now run in the HTML route's per-element order.
- **Files changed and why:**
  - `src/accessibility/angular.ts`: interpolated text records `staticText` and `value`; `nonNullish` marks array/object literals and interpolations; `contentOutlets` records `ng-container`s that a directive may fill (input bindings, or a structural directive other than `*ngIf`/`*ngFor`).
  - `src/accessibility/angularValues.ts`: `id` string reflection (Angular's schema lists `id` on `Element`).
  - `src/accessibility/detectorCore.ts`: `BUTTON_NAME_MESSAGE`, `LINK_NAME_MESSAGE`, `emptyHeadingMessage`, `NON_CONTENT_TAGS`, `EMBEDDED_CONTENT_TAGS`, `imageMayNameContent`.
  - `src/accessibility/scanner.ts`: the HTML route uses those shared pieces (behaviour-preserving extraction).
  - `src/accessibility/angularDetectors.ts`:
    - Content causes (`ContentReason`, described in notices).
    - Rule context with projection slots and outlets.
    - `rendered()`, `ownExclusion()`, `textMayName()`, `contentMayName()`, `descendantMayName()`, `mayHaveName()`, `buttonLabelled()`.
    - Three rules; RouterLink `nonNullish` evidence.
    - Rule order matches the HTML loop.
  - `tests/angularDetectors.test.cjs`:
    - 7 new tests: one per rule with finding/clean/notice tables, notice wording, control flow, CRLF/surrogate ranges, and static parity.
    - Updated: the coverage string, the "unadapted" example (now table/video/duplicate IDs), the 4.2 cross-rule order and the 4.2 parity guard.
    - One new 4.2 row for an array `[routerLink]`.
  - `tests/angularParsing.test.cjs`: binding/text metadata expectations (`nonNullish`, `staticText`, `value`), the "adapted rules" example (now `table-headers`) and reason text.
  - `tests/angularTemplates.test.cjs`: the new `naming` fixture's classification, findings and notices; the reason text.
  - `tests/fixtures/angular/workspace/src/app/naming/naming.component.html` (new) and README row; `interactions.component.html` restored.
  - `docs/scanner-reference.md`: statuses, "Name from content", exclusion rows, outlets, `id`, limitations.
- **Tests / commands / actual results:**
  - `npm run typecheck` exited 0.
  - `npm test` passed 458 of 458 with exit 0 (451 existing, with intentional expectation updates in 10 of them, + 7 new).
  - No expectation in `tests/scanner.test.cjs` or `tests/inlineContrast.test.cjs` changed.
- **Acceptance criteria (step 4.3), each covered by tests:**
  - Empty buttons, links and headings.
  - Static, literal and dynamic naming attributes.
  - Pure, mixed and literal interpolation; ICU.
  - Descendant image `alt` (missing, empty, non-blank, dynamic, presentation role).
  - Custom components, `<ng-content>` (with and without `select`), and outlets.
  - Conditional content: `@if`, `*ngIf`, `ng-template`, `@switch`, and empty conditional content.
  - RouterLink anchors: static, literal, array, interpolated, `null`, possibly nullish.
  - Hidden and `aria-hidden` descendants; unresolved visibility on descendants and ancestors (D8).
  - Labels, including dynamic `id`/`for`.
  - Unrelated dynamic bindings.
  - Control flow (6 copies each).
  - CRLF, surrogate-pair and multi-line ranges.
  - A 40-snippet static corpus gives identical findings on both routes; the only difference is Razor `runat`/`asp-*`.
  - Current-page and repository scanning agree on the `naming` fixture.
  - **Remaining:** the Extension Development Host check (Section 8).
- **Deviations from the approved plan:**
  - `contentOutlets` (adapter) was added to avoid false positives for `*ngTemplateOutlet`/`[ngComponentOutlet]` containers, which otherwise leave no trace in the parsed tree.
  - `nonNullish` lets array/interpolated `[routerLink]` count as an `href`. This also turns `aria-hidden-focusable` notices for such anchors into findings.
  - `id` reflection was added for label association (part of the approved E7 list).
  - The rule order was changed to match the HTML loop, so the coverage text lists checks in that order.
  - One synthetic fixture was added.
- **Self-review (false positives / false negatives):**
  - **False-positive controls:**
    - Undecided content never produces findings.
    - Hidden and `aria-hidden` descendants are excluded only on the descendant itself, so an unresolved ancestor binding is not double-counted.
    - Empty conditional content stays a finding only when it is empty in every rendering.
    - Outlets and projection are undecided.
  - **Remaining false-positive risks:**
    - Directive host bindings (`aria-label` from a directive).
    - Attribute directives that inject content into a native element (E8).
  - **False negatives** follow HTML parity:
    - SVG and embedded content count as possible names.
    - Label content and visibility are not validated.
    - A missing `alt` counts as a possible file-name fallback.
  - **Expected notice volume:** `{{ label }}` buttons, `mat-icon` buttons, `<h1>{{ title }}</h1>` and `@if/@else` labels produce notices.
- **Limitations:**
  - Exhaustive branches are undecided.
  - `[for]`/`[htmlFor]` property bindings are undecided until 4.4.
  - Angular fix verification and binding overrides remain recorded for Bradley.
- **Developer review:** Approved by Matthew and committed as `7e63f29` (2026-12-10).
- **Next action:** Step 4.4.

### 2026-12-10 — Phase 4.4: `form-control-name`

- **Status:** Ready for review. Manual Extension Development Host verification **not yet performed**. Phase 4 overall: In progress.
- **Branch / commit:** `Angular_Integration` @ `7e63f29` (Phase 4.3), clean tree before the step. `typecheck` exited 0 and `npm test` passed 458 of 458 before any change. Phase 4.4 changes are uncommitted.
- **Decisions applied:**
  - E8 rejected.
  - Strict D8.
  - RouterLink non-anchor behaviour deferred.
  - Three-valued logic and per-rule exclusion.
  - E7 `for`↔`htmlFor` semantics.
  - Partial outcomes.
- **Summary:**
  - `form-control-name` runs on Angular templates as a three-valued port of the HTML route's `formControlMayHaveName`, in the same order: naming attributes, role, custom-element ancestor, duplicate id, then each label.
  - **Association:** a label is associated through a matching `for`/`id` or by wrapping without `for`. An unresolved value on either side is undecided; two unresolved values are never assumed to match or to differ.
  - **Rendering together:** an explicit association is absent across exclusive branches. It is undecided for a conditional label, and for a control in a loop (repeated id).
  - **Label names:** an associated label names the control when its content may (Phase 4.3 name from content, skipping the control) or when it is hidden (HTML parity).
  - **Angular forms:** form bindings neither name nor suppress.
- **Native semantics verified:**
  - Angular 18.2.14 `_ATTR_TO_PROP` maps `for` to `htmlFor`.
  - The DOM schema lists `htmlFor` on `label` (a string) and on `output` (a token list, not modelled).
  - MDN / HTML `dom-label-htmlfor`: `htmlFor` reflects the `for` attribute.
- **Files changed and why:**
  - `src/accessibility/detectorCore.ts`: `FORM_CONTROL_NAME_MESSAGE`, `SUPPORTED_INPUT_TYPES`, `isSupportedFormControl()`.
  - `src/accessibility/scanner.ts`: the HTML route uses them (behaviour-preserving extraction).
  - `src/accessibility/angularValues.ts`: `htmlFor` string reflection on `label`, the `for`→`htmlFor` alias, and matching `[htmlFor]` to the `for` attribute. This also lets `button-name` label association resolve `[for]`/`[htmlFor]`.
  - `src/accessibility/angularDetectors.ts`:
    - the rule;
    - `supportedControl()`, `divergence()`, `labelAssociated()`, `formControlMayHaveName()`, `isAncestor()`;
    - name from content accepts an ignored control;
    - the `repeated-id` content reason.
  - `tests/angularDetectors.test.cjs`:
    - 3 new tests: finding/clean/notice tables, control flow and ranges, and static parity;
    - the shared coverage constant;
    - a `button-name` `[for]` assertion.
  - `tests/angularParsing.test.cjs` and `tests/angularTemplates.test.cjs`: reason text; the `forms` fixture's classification, findings and notices.
  - `tests/fixtures/angular/workspace/src/app/forms/forms.component.html` (new) and README.
  - **Manual testing isolation:**
    - `scripts/manual-workspace.cjs` (new) and the `npm run manual:workspace` script in `package.json`;
    - the `npm: manual:workspace` task in `.vscode/tasks.json`;
    - the **Run OPS AODA Agent (manual Angular copy)** configuration in `.vscode/launch.json`;
    - `AGENTS.md`.
  - `docs/scanner-reference.md`: status, "Form control labels", `[for]`/`[htmlFor]`, exclusion and limitations.
- **Tests / commands / actual results:**
  - `npm run typecheck` exited 0.
  - `npm test` passed 461 of 461 with exit 0.
  - `npm run manual:workspace` recreated a 29-file copy at `%TEMP%\ops-aoda-manual`; an edited copy was reset by re-running it, and `tests/fixtures` stayed unchanged.
  - No expectation in `tests/scanner.test.cjs` or `tests/inlineContrast.test.cjs` changed.
- **Acceptance criteria (step 4.4), each covered by tests:**
  - **Controls:** unnamed controls; supported and unsupported types; bound types; placeholders.
  - **Names:** static, literal and dynamic naming attributes.
  - **Labels:**
    - explicit, wrapping, mismatched, empty, misdirected (wrapping with another `for`) and empty-`for` labels;
    - constant and unresolved `[id]`/`[for]`/`[htmlFor]`/`[attr.for]`;
    - label content from interpolation, a component, hidden content and embedded content;
    - hidden labels and unresolved label visibility.
  - **Angular forms:** reactive and template-driven syntax; `mat-form-field`.
  - **Visibility:** unrelated dynamics; hidden controls and ancestors (D8).
  - **Control flow:** exclusive, conditional, shared, fragment and repeated relationships; exclusive duplicate ids.
  - **Ranges and parity:** exact CRLF/surrogate/multi-line ranges; a 27-snippet static corpus identical on both routes (only Razor `runat`/`asp-*` differs).
  - **Scanning paths:** current-page/repository consistency for the `forms` fixture.
  - **Remaining:** Section 8 manual check.
- **Deviations from the approved plan:**
  - A bound `[type]` is undecided (notice), following the approved Phase 4 plan rather than the Phase 0 matrix's "skip".
  - The duplicate-id check ignores ids in mutually exclusive branches.
  - The loop rule (a control's id inside `@for`/`*ngFor`) marks explicit associations undecided, a narrow step towards 4.6 without modelling duplicates generally.
  - A synthetic fixture and the manual-workspace script were added.
  - The fixture `forms.component.html` line 8 notice cites two sources, because its unresolved `[id]` could also match the conditional `alias` label.
- **Self-review:**
  - **False-positive controls:**
    - Every runtime-dependent association is undecided.
    - Exclusive-branch labels are never assumed to coexist; nor are conditional labels.
    - Custom ancestors are undecided.
    - A hidden label is possibly naming.
  - **Remaining false-positive risks:**
    - Labels in a parent component's template.
    - Directive-supplied labels or `aria-label`s (E8).
    - `matInput` without `mat-form-field`.
  - **False negatives (HTML parity):**
    - `aria-labelledby` targets and hidden-label content are not validated.
    - Duplicate ids count as possibly named.
    - A wrapping label's other embedded controls count as names.
  - **Expected notices:** `mat-form-field` inputs, `[id]`-bound controls with any `for` label in the template, and dynamic `aria-label`s.
- **Limitations:**
  - Labels supplied across components or by directives are not visible.
  - Repeated ids inside loops are undecided, not reported (4.6 will revisit dynamic/duplicate id coverage).
  - The manual launch configuration uses `${env:TEMP}` (Windows).
- **Developer review:** Approved by Matthew (2026-12-10); Extension Development Host verification completed successfully; committed as `abfea08`.
- **Next action:** Step 4.5.

### 2026-12-10 — Phase 4.5: `table-headers`, `media-captions`

- **Status:** Ready for review. Manual Extension Development Host verification **not yet performed**. Phase 4 overall: In progress.
- **Branch / commit:** `Angular_Integration` @ `abfea08` (Phase 4.4), clean tree before the step; `typecheck` exited 0 and `npm test` passed 461 of 461 before any change. Phase 4.5 changes are uncommitted.
- **Decisions applied:** E5 per-rule exclusion as approved in the Phase 4 plan (`table-headers`: `hidden`, `aria-hidden`, presentation role; `media-captions`: `hidden` only); strict D8; E7 for `[kind]`; E8 rejected; partial outcomes. Dynamic/repeated ID coverage left for 4.6.
- **Summary:**
  - Both rules run through the existing rule table, in the HTML loop's order (after `empty-heading`).
  - A shared `subtree()` traversal lists a table's or video's rendered descendants, stops at nested tables for `table-headers`, and records content the template cannot see: custom elements, `<ng-content>`, outlets and `[innerHTML]`.
  - **`table-headers`** checks each data cell, three-valued:
    - Is it data? Yes whenever it renders, even in branches and loops. Undecided in a template fragment or when projected into a component.
    - Is it covered? A header covers it when the header renders whenever the cell does (relationship from `divergence()`).
    - Exclusive headers never cover; conditional, repeated and fragment headers are undecided. Invisible content may supply headers but is never data.
  - **`media-captions`** resolves each track's `kind`. A conditional, repeated, fragment or component-projected track is undecided; invisible content inside the video is undecided.
- **Native semantics verified:**
  - Angular 18.2.14's schema: `track^[HTMLElement]|!default,kind,label,src,srclang`, so `kind` is a string property.
  - MDN / HTML `dom-track-kind`: the setter writes the `kind` attribute as given (`"CAPTIONS"`); the getter is limited to known values.
- **Files changed and why:**
  - `src/accessibility/detectorCore.ts`: `TABLE_HEADERS_MESSAGE`, `MEDIA_CAPTIONS_MESSAGE`, `isCaptionsKind`, `tableLacksHeaders`.
  - `src/accessibility/scanner.ts`: the HTML route uses them (behaviour-preserving extraction).
  - `src/accessibility/angularValues.ts`: `kind` string reflection on `track`.
  - `src/accessibility/angularDetectors.ts`:
    - `subtree()`, `insertedContent()` (factored out of `contentMayName()`), `hostCause()`;
    - `tableLacksHeadersFact()`, `videoHasCaptions()`;
    - an optional noun for `rendered()`;
    - two rules.
  - `tests/angularDetectors.test.cjs`: 4 new tests (one per rule with finding/clean/notice tables, control flow and ranges, static parity with documented differences); the shared coverage constant and "unadapted rule" example.
  - `tests/angularParsing.test.cjs`, `tests/angularTemplates.test.cjs`: reason text and example; the `reports` fixture's classification, findings and notices.
  - `tests/fixtures/angular/workspace/src/app/reports/reports.component.html` (new) and README.
  - `docs/scanner-reference.md`: statuses, "Table cells and caption tracks", `[kind]`, exclusion rows, differences and limitations.
- **Tests / commands / actual results:**
  - `npm run typecheck` exited 0.
  - `npm test` passed 465 of 465 with exit 0.
  - The manual-check edits in Section 8 were each run through the scanner beforehand, and the expected results come from those runs.
  - No expectation in `tests/scanner.test.cjs` or `tests/inlineContrast.test.cjs` changed.
- **Acceptance criteria (step 4.5), each covered by tests:**
  - **Tables:**
    - native tables with and without headers;
    - static, repeated and conditional data rows;
    - conditional, looped, fragment and exclusive headers;
    - headers and data in the same branch or loop iteration;
    - nested tables;
    - presentation, role and visibility exclusions (including D8);
    - Angular Material with and without a header cell definition;
    - `<mat-table>` and custom table components (not checked);
    - components, projection, outlets and `[innerHTML]`;
    - unrelated dynamic bindings.
  - **Video:**
    - missing tracks; non-caption kinds; missing `kind`;
    - constant and dynamic `[kind]`/`[attr.kind]`; binding overrides;
    - dynamic media and track sources;
    - conditional, looped, fragment and component-projected tracks;
    - projection and `[innerHTML]`;
    - `audio` and custom players (not checked);
    - exclusion policy.
  - **Both:**
    - control flow (6 copies each);
    - exact CRLF/surrogate/multi-line ranges;
    - a 22-snippet static corpus identical on both routes, with the documented differences asserted;
    - current-page/repository consistency for the `reports` fixture.
  - **Remaining:** Section 8 manual check.
- **Deviations from the approved plan:**
  - Cells belong to the nearest table on the Angular route, an intentional difference from the HTML route, which counts nested-table headers for the outer table. Requested for 4.5; documented.
  - Content the template cannot see is counted only as possible headers or tracks, never as data. This avoids notices for tables whose rows are all projected, matching the HTML route, which reports nothing without visible `td`.
  - `media-captions` uses the approved `hidden`-only exclusion, so `aria-hidden`/presentation videos are reported on the Angular route only.
  - A synthetic fixture was added.
- **Self-review:**
  - **False-positive controls:**
    - Exclusive headers are not assumed to coexist with data.
    - Fragment and component-projected data cells, Material tables, conditional or dynamic tracks, and invisible content are undecided.
    - Custom table and player components are not checked.
  - **False-positive risks:**
    - A directive or `*ngTemplateOutlet` on a non-`ng-container` element that renders headers is not visible (E8).
    - The nested-table difference reports a table whose only headers live in a nested table. This is a genuine missing-header pattern, but new compared with HTML.
  - **False negatives (HTML parity):**
    - hidden or empty headers count as headers;
    - `scope` and layout tables are not assessed;
    - a track inside a non-direct descendant counts;
    - track content is not validated.
  - **Expected notices:** Angular Material tables, `*ngFor` column headers, `*ngIf` headers and conditional tracks.
- **Limitations:**
  - Exhaustive header branches (`@if { th } @else { th }`) are undecided.
  - Rows rendered entirely by components or projection are not reported.
  - `*ngFor` steps show without their expression in notices, because the adapter records only the key binding.
- **Developer review:** Committed by Matthew as `13c56de` (2026-12-11). Matthew reported the Extension Development Host verification passed (recorded 2026-12-11 with the Phase 4.7 request).
- **Next action:** Step 4.6 (approved 2026-12-11).

### 2026-12-11 — Phase 4.6: `heading-order`, `duplicate-id`

- **Status:** Ready for review. Manual Extension Development Host verification **not yet performed**. Phase 4 overall: In progress.
- **Branch / commit:** `Angular_Integration` @ `13c56de` (Phase 4.5), clean tree; `typecheck` exited 0 and `npm test` passed 465 of 465 before any change. Phase 4.6 changes are uncommitted.
- **Decisions applied:** F1–F8 (Section 2); exclusivity across loop iterations; E5 per rule (`heading-order` as HTML; `duplicate-id` no exclusion); strict D8; E8 rejected; partial outcomes.
- **Summary:**
  - **`coexistence()`** classifies two elements as never, always or maybe rendered together, using control-flow paths and custom-element (projection) ancestors.
    - Exclusive branches are "never" only when no loop or fragment is shared; otherwise each iteration may take another branch.
    - A nested element always coexists with the element enclosing its control flow.
  - **Shared id index:** built once per template (`RuleContext.ids`); `form-control-name` now uses it.
  - **`duplicate-id`:**
    - findings for pairs that are always together, at the nested element, else the later one;
    - notices for possible pairs, citing the first;
    - "may repeat" notices for static ids in loops and fragments;
    - one consolidated notice for possibly colliding dynamic ids.
  - **`heading-order`:** a bounded backward scan with guaranteed and possible predecessors, shadowing, one-level exhaustive groups (F4), invisible content between headings (F3) and loop wrap-around notices.
  - Both rules run after the element-local rules, preserving the HTML route's ordering of findings at the same position.
- **Files changed and why:**
  - `src/accessibility/angular.ts`: exclusive steps record `branches` and `exhaustive`; `*ngFor` steps use the `ngForOf` expression (F5).
  - `src/accessibility/detectorCore.ts`: `duplicateIdMessage`, `headingOrderMessage`, `headingSkips`.
  - `src/accessibility/scanner.ts`: the HTML route uses them (behaviour-preserving extraction).
  - `src/accessibility/angularDetectors.ts`:
    - helpers: `hosts()` (cached), `repetition()`, `coexistence()`, `possibleDuplicate()`, `repeatedId()`;
    - analyses: `buildIdIndex()`, `analyzeDuplicates()`, `analyzeHeadingOrder()`;
    - lazy context fields (`ids`, `duplicates`, `headingOrder`) and memoized step descriptions;
    - two rules; rule messages receive the context;
    - `formControlMayHaveName()` uses the index and `coexistence()`.
  - `tests/angularDetectors.test.cjs`:
    - 9 new tests: duplicate ids (static, relationships, loops and iterations, dynamic), the form-control regression, the heading matrix, ranges, parity and the stress test;
    - the shared coverage constant and the "unadapted rule" example (now `inline-text-contrast`).
  - `tests/angularParsing.test.cjs`: "unadapted rule" example and reason text.
  - `tests/angularTemplates.test.cjs`: reason text; the `forms` fixture gains the consolidated dynamic-id notice; the new `outline` fixture's findings and notices.
  - `tests/fixtures/angular/workspace/src/app/outline/outline.component.html` (new) and README.
  - `docs/scanner-reference.md`: statuses, "Rendering together", "Duplicate ids", "Heading order", step fields, exclusion rows, differences and limitations.
- **Tests / commands / actual results:**
  - `npm run typecheck` exited 0.
  - `npm test` passed 474 of 474 with exit 0.
  - **Stress test:** 2,100 elements, 780 headings, 220 loops, 220 inputs sharing an id, 120 independent conditional headings. It passes with stable result counts and no timing assertion; about 1 s including parse in the test run.
  - **Profiling:** the stress template's shared-id section took about 0.35–0.39 s to evaluate, against 0.31–0.39 s for the 4.5 code on the same template. Most of that is the pre-existing 4.4 label loop. Before optimization (cached hosts, allocation-free `coexistence()`, one possible-duplicate cause per element, memoized step descriptions) 4.6 had added about 0.2 s.
  - Every manual-check edit in Section 8 was run through the scanner beforehand.
  - No expectation in `tests/scanner.test.cjs` or `tests/inlineContrast.test.cjs` changed.
- **Acceptance criteria (step 4.6), each covered by tests:**
  - **Duplicate ids:**
    - static, constant-bound and interpolated ids; trimming;
    - removed (`[attr.id]="null"`) vs property-assigned (`[id]="null"`) ids; empty and blank ids; binding overrides;
    - same-block, nested (`@if`, `*ngIf`, `@switch`, `@defer`, nested `@if`, projection, `ng-container`), exclusive (`@if`/`@else`, `@else if`, `@switch`, `@defer`), independent, host-separated and fragment pairs;
    - single loops, `*ngFor`, nested loops, `track` expressions, same-iteration pairs, loop vs outside;
    - exclusive branches inside a loop (cross-iteration); `@empty` at top level and inside an outer loop;
    - consolidated dynamic notices (several, identical expressions, in a loop, no possible collision);
    - hidden ids counted; unrelated dynamics.
  - **`form-control-name`:** possible duplicates now undecided (independent `@if`, cross-iteration); coexisting and exclusive duplicates unchanged.
  - **Heading order:**
    - valid, skip, decreasing and first-heading sequences;
    - conditional (`@if`, `*ngIf`) predecessors and headings;
    - exclusive headings; exhaustive `@if`/`@else`, `@else if … @else` and `@switch`/`@default`;
    - non-exhaustive and two-level groups; mixed exhaustive groups;
    - a heading that may be first; D8 on a predecessor and on the heading; hidden, aria-hidden and presentation headings;
    - loop first iteration, wrap-around (`@for`, `*ngFor`, branches inside loops), repeated predecessors, shadowing;
    - fragments, projected predecessors, components, `<ng-content>` and outlets between headings (F3).
  - **Both:**
    - exact CRLF/surrogate/multi-line ranges;
    - a 15-snippet static parity corpus, with the documented differences asserted;
    - current-page/repository consistency for the `outline` fixture;
    - the stress test.
  - **Remaining:** Section 8 manual check.
- **Self-review:**
  - **Bugs found and fixed during the review:**
    - An exhaustive group whose branches disagree produced an undecided verdict with no cause (this would have thrown at notice time). Tests were added.
    - A template without headings would have used a missing heading as a fallback cause owner.
  - **Loop and branch relationships:**
    - Exclusive branches inside a shared loop or fragment are "maybe".
    - `@empty` repeats only inside an outer loop.
    - Heading scans skip other branches only within one iteration; cross-iteration transitions are covered by wrap-around.
  - **False-positive controls:**
    - Findings require definite coexistence or a guaranteed predecessor with every candidate skipping.
    - Invisible content downgrades heading findings.
    - Dynamic ids are never findings.
  - **False-positive risks:**
    - a nested duplicate whose inner element never actually renders (accepted per F1, consistent with element-local rules);
    - duplicate ids intentionally rendered under mutually exclusive conditions the scanner cannot correlate (these give notices, not findings).
  - **False-negative risks:**
    - cross-component collisions and outlines;
    - two-level exhaustive groups (notices);
    - SVG ids are not checked (HTML parity).
- **Deviations from the approved plan:**
  - The heading matrix row `<h1><h2 [hidden]="x"><h4>` is a finding, not a notice: both possible predecessors skip. The D8 notice case is `<h1><h2 [hidden]="x"><h3>`.
  - Only the first possible duplicate is cited per element (performance and notice noise; the verdict is unchanged).
  - `RuleContext` gained lazy analyses, and rule messages receive the context.
- **Limitations:**
  - Template-scoped collision analysis.
  - Correlated conditions are treated as independent.
  - One level of exhaustive groups.
  - Component headings are invisible.
  - The pre-existing `form-control-name` label-loop cost (Section 5).
- **Developer review:** Approved by Matthew (2026-12-11); he reported the Section 8 Extension Development Host verification passed; committed as `cf5a1e6`.
- **Next action:** Step 4.7 (approved 2026-12-11).

### 2026-12-11 — Phase 4.7: `inline-text-contrast`

- **Status:** Approved (implemented 2026-12-11; manual verification passed 2026-12-11).
- **Branch / commit:** `Angular_Integration`; committed by Matthew as `d3be8cc` on top of `cf5a1e6`. Baseline verified before changes: clean tree, `npm run typecheck` exit 0, `npm test` 474 of 474.
- **Summary:**
  - `inline-text-contrast` runs on the Angular route with the HTML check's subset, threshold, message and token location.
  - Colours come from the static `style` or from Angular styling bindings under Angular's precedence, verified against the Angular guide and the 18.2.x runtime source (Section 2).
  - Every applicable detector is now adapted (14 of 14: 8 Supported, 6 Partial). Outcomes stay `partial`; 4.8 settles the outcome policy.
- **Behaviour (three-valued):**
  - **Finding:** a `<p>` with direct non-blank text and no child element, no inline-styled ancestor, no stylesheet in the template, no other declaration (box geometry bindings aside), and an effective opaque hex foreground and background measuring below 3:1. Reported at the effective foreground token.
  - **Precedence:** `[style.prop]` over a `[style]` map over the static `style`. `undefined` delegates; `null` and `''` remove. NgStyle object literals override the static style; NgStyle and a template binding on the same property is undecided (write order). A lone `[attr.style]="null"` removes the static style; any other `[attr.style]` is undecided.
  - **Undecided (notice at the start tag):** an unresolved colour, a non-geometry style binding with an unresolved value (it may be null), opaque `[style]`/`[ngStyle]` maps and style interpolation, unresolved ancestor styling, a bound `rel` on a `<link>`, pure interpolated text, conditional text or child elements, projection, outlets, `[innerHTML]`/`[textContent]`, and an unresolved `hidden` (D8).
  - **Not checked (silent, as HTML):** a static `style` outside the subset, constant values outside the subset (named or translucent colours, units, numbers, unparsed strings, other constant declarations), a missing colour, element children, statically styled ancestors, stylesheets, `hidden`.
  - **Unrelated dynamics never suppress:** events, class bindings, `[ngClass]`, attribute and id bindings, references, geometry style bindings.
- **Files changed and why:**
  - `src/accessibility/inlineContrast.ts`: `readInlineDeclarations()` split out of `readInlineContrast()` (unchanged behaviour).
  - `src/accessibility/detectorCore.ts`: `relLoadsStylesheet`, `contrastTooLow`, `inlineContrastMessage`.
  - `src/accessibility/scanner.ts`: the HTML route uses them (behaviour-preserving extraction).
  - `src/accessibility/angular.ts`: the template keeps its `source` and a `stylesheets` flag (Angular removes `<style>` and relative stylesheet links from the nodes); object-literal bindings record their `entries`.
  - `src/accessibility/angularDetectors.ts`:
    - style resolution: `cssProperty()`, `boundStyleValue()`, `addsDeclaration()`, `ownStyles()`;
    - applicability: `paragraphHasOnlyText()`, `ancestorStyled()`, the lazy template `stylesheet` fact;
    - `contrastVerdict()` (memoized per paragraph) and the rule, placed in the HTML route's order;
    - an optional rule `location`, so a finding can sit on a token rather than the start tag.
  - `tests/angularDetectors.test.cjs`: 7 new tests (precedence, unrelated bindings, text, ancestors/visibility/stylesheets, control flow and ranges, the fix token contract, parity); the shared coverage constant and the "unadapted rule" example (now `meta-viewport-zoom`).
  - `tests/angularParsing.test.cjs`: "unadapted rule" example and reason text.
  - `tests/angularTemplates.test.cjs`: reason text; the new `status` fixture's findings (exact ranges) and notices.
  - `tests/fixtures/angular/workspace/src/app/status/status.component.html` (new) and README.
  - `docs/scanner-reference.md`: status row, "Inline text contrast" section, exclusion row, differences and limitations.
- **Tests / commands / actual results:**
  - `npm run typecheck` exited 0.
  - `npm test` passed 481 of 481 with exit 0.
  - Every manual-check edit in Section 8 was run through the scanner beforehand.
  - No expectation in `tests/scanner.test.cjs` or `tests/inlineContrast.test.cjs` changed.
- **Acceptance criteria (step 4.7), each covered by tests:**
  - static insufficient and sufficient contrast; the 3:1 boundary and message rounding (parity corpus);
  - constant foreground and background bindings (dash-case, camelCase, padded literals, uppercase hex);
  - dynamic colour bindings; precedence (binding over static, map over static, `undefined` delegation through map and static);
  - removal (`null`, `''`, map `null`, NgStyle `undefined`, `[attr.style]="null"`);
  - supported (`[style]`/`[ngStyle]` object literals) and unsupported (opaque, string, interpolated) map forms;
  - static, mixed, constant, pure-interpolated and conditional text; child elements; projection, outlets, `[innerHTML]`;
  - visibility (`hidden`, `[hidden]` literal and unresolved, ancestor `[attr.hidden]`); aria-hidden/presentation not excluded;
  - ancestor styling (static, constant, unresolved, removal, geometry); stylesheets (`<style>`, `<style>` in `@if`, relative and absolute links, `alternate StyleSheet`, bound `rel`, non-stylesheet links);
  - unrelated attributes, events and geometry; once per source element in branches, loops and fragments;
  - exact CRLF, surrogate-pair and multi-line token and notice ranges;
  - the remediation token contract (replace the token, rescan, no finding) for static, bound, map and NgStyle sources;
  - a 27-snippet static parity corpus (including the existing inline-contrast cases and CRLF/LF ranges, compared as whole issues), with the documented differences asserted;
  - current-page/repository consistency for the `status` fixture.
  - **Remaining:** Section 8 manual check.
- **Self-review:**
  - **Bug found and fixed during development:** projected or outlet content was counted only as possible child elements, so `<p style="…"><ng-content></ng-content></p>` was silently unchecked. It now also counts as possible text (notice).
  - **Precedence and uncertainty:** each source is resolved per property; an unresolved source is undecided only when every other condition would give a finding (Kleene AND), and decided `false` conditions drop it.
  - **False-positive controls:** findings require an effective, located, opaque hex pair; a colour that any source may override is undecided; constant values outside the subset are not measured; static parity holds for every HTML test case.
  - **False-positive risks:** component, global and directive host styles are invisible (as on HTML for external CSS); a static colour beside an unrecognized directive that sets styles; text-shadow or background images from stylesheets.
  - **False-negative risks:** constant colours written as named or `rgb()` values; a static `style` outside the subset whose extra declaration a binding removes; ancestor host bindings of components; NgStyle and template bindings competing (notice).
- **Deviations from the approved plan:**
  - The Phase 4 plan table said "interpolated text counts as text" and "style bindings on the `p` … make the result unknown". Now pure interpolation is a notice, and constant bindings are resolved under verified precedence (findings at the bound token). Both follow the 4.7 instructions.
  - Bound box geometry is ignored (Section 2, for review); static geometry still leaves the paragraph unchecked.
  - `AngularDecision` and `AngularRule` gained an optional location; the adapter gained `source`, `stylesheets` and `entries`.
- **Limitations:**
  - Inline styles only; component, global and directive host styles, inheritance and computed styles are not evaluated.
  - Only opaque hex colours; font size and weight are not modelled (the 3:1 threshold already holds for large text).
  - `<template>` content is checked on Angular (pre-existing for every rule; Section 5).
- **Developer review:** Approved by Matthew (2026-12-11); he reported the Section 8 Extension Development Host verification passed. Committed as `d3be8cc`.
- **Next action:** Step 4.8 (planned and approved 2026-12-11).

### 2026-12-11 — Phase 4.8: final compatibility, reliability and performance review

- **Status:** Ready for review (implemented 2026-12-11; committed 2026-12-17; visual UI verification and developer review pending).
- **Branch / commit:** `Angular_Integration`, committed by Matthew as `a2b38cc` on top of `d3be8cc` (2026-12-17; the branch has no upstream, so it is not pushed). Baseline verified before changes: clean tree, `npm run typecheck` exit 0, `npm test` 481 of 481.
- **Post-commit verification on `a2b38cc` (2026-12-17):** clean tree; `npm run typecheck` exit 0; `npm test` 488 of 488; `npm run acceptance:angular` 18 of 18 checks (VS Code 1.151.0); tree still clean afterwards. This verifies the committed code, not the visual items in Section 8.
- **Summary:**
  - **G1 outcome semantics:** Angular templates are `analyzed` when every applicable check is decided (findings allowed) and `partial` when a check is undecided in that file. The temporary 0:0 coverage notice is removed, with new partial wording. `ScanOutcome` is unchanged; E2 and E9 are fulfilled.
  - **G2 stylesheet notice:** a stylesheet that keeps `inline-text-contrast` from evaluating relevant paragraphs gives one consolidated notice (insufficient, sufficient and undecided paragraphs all count). HTML is unchanged.
  - **G5 native `<template>`:** the adapter skips inert content, which fixes false positives (`duplicate-id`, `image-text-alternative`, `link-name`, `clickable-non-interactive`) and false negatives (inert labels, `<th>`, caption tracks and headings that satisfied checks).
  - **G6 label index:** `form-control-name` uses a per-scan label index, a naming cache and a short-circuit, with byte-identical results.
  - **G7 repository summaries:** partially analyzed files are listed separately from "could not process".
  - **G8 benchmark:** `scripts/benchmark-angular.cjs`.
  - **G9 remediation tests:** integration tests run Bradley's unchanged fix workflow.
  - **G3, G4, G10:** documented.
- **Files changed and why:**
  - `src/accessibility/scanner.ts`: `angularOutcome()` outcome policy (G1); unused import removed.
  - `src/accessibility/angular.ts`: native `<template>` content is not visited (G5); template doc comment.
  - `src/accessibility/angularDetectors.ts`:
    - `LabelIndex`, `buildLabelIndex()`, `labelCandidates()`, naming cache and short-circuit in `formControlMayHaveName()` (G6);
    - `contrastVerdict()` now also returns `relevant`; `contrastStylesheetNotice()`, the `stylesheet` content reason and the lazy context field (G2);
    - `ANGULAR_RULE_IDS` comment.
  - `src/repositoryScanning.ts`: separate partial and "could not process" messages (G7).
  - `scripts/benchmark-angular.cjs` (new) and `package.json` (`benchmark:angular`) (G8).
  - Acceptance harness (added 2026-12-17, approved by Matthew): `scripts/acceptance-angular.cjs`, `scripts/acceptance/edh-runner.cjs`, `package.json` (`acceptance:angular`), `scripts/manual-workspace.cjs` (now also exports `createDisposableWorkspace()`; `npm run manual:workspace` is unchanged), `docs/angular/acceptance-testing.md`, and notes in `README.md` and the fixtures README.
  - Tests:
    - `tests/angularDetectors.test.cjs`: `noticesOf()` replaces the 0:0-notice helpers; a new outcome test; the stylesheet consolidation test; the native-template parity test; the label-index test; stylesheet rows moved from clean to notice; the `<template>` parity difference removed.
    - `tests/angularParsing.test.cjs`: analyzed outcomes.
    - `tests/angularTemplates.test.cjs`: per-fixture analyzed/partial expectations; the `replies` fixture; entry-page, automatic-rescan and remediation-verification tests.
    - `tests/repositoryScanning.test.cjs`: the partial demo expectation (intended G7 change) and a mixed-outcome summary test.
  - Fixture: `tests/fixtures/angular/workspace/src/app/replies/replies.component.html` (new) and README.
  - Docs: this document, `implementation-plan.md`, `scanner-reference.md` and `README.md`.
- **Tests / commands / actual results:**
  - `npm run typecheck` exited 0.
  - `npm test` passed 488 of 488 with exit 0 (481 existing + 7 new).
  - No expectation changed in `tests/scanner.test.cjs`, `tests/inlineContrast.test.cjs`, `tests/currentPageScanning.test.cjs`, `tests/fixProposals.test.cjs` or `tests/agentSidebar.test.cjs`. The one `tests/repositoryScanning.test.cjs` expectation that changed is the approved G7 message split.
  - **Intentional Angular expectation changes:**
    - analyzed instead of partial for decided templates;
    - no 0:0 notice;
    - stylesheet notices instead of silence;
    - native-template parity.
    - The consistency test showed that `app.component.html` (`{{ title }}` heading) and `widget.component.html` (`{{ label }}` button) remain partial because of genuinely undecided checks that the always-partial outcome had hidden.
  - **G6 golden comparison** (temporary script, not committed):
    - Run immediately before and after G6, independently of the other 4.8 changes.
    - Corpus: 623 templates (every Angular fixture, the four benchmark templates and 600 seeded random label/control templates mixing static, dynamic, empty and wrapping labels, controls, branches, loops, fragments, projection and `mat-form-field`).
    - It compared finding IDs, ranges, messages, notices and their order: byte-identical (923,855 bytes; 1,104 findings including 537 `form-control-name`; 2,896 notices including 1,333 `form-control-name`).
  - **G6 benchmark** (`scripts/benchmark-angular.cjs`, medians of 15 runs per pass; before = 2 passes, after = 3 passes, same machine; timings are noisy):

    | Template | Parse before → after (ms) | Evaluate before (ms) | Evaluate after (ms) | Change |
    | --- | --- | --- | --- | --- |
    | stress (61 KB) | 55–65 → 40–60 | 444–457 | 222–293 (median 263) | about −42% |
    | form500 (unique labels) | 13.5–14.9 → 15.5–25.0 | 61–63 | 7.7–9.9 (8.9) | about −86% |
    | shared220 (one shared id) | 2.4–2.7 → 2.6–5.7 | 109–127 | 4.5–10.0 (5.5) | about −95% |
    | dynamic300 (dynamic `for`/`id`) | 11–26 → 11–14 | 570–640 | 212–315 (290) | about −52% |

    Parsing code did not change; its differences are noise. After all 4.8 changes, two more passes gave stress 253–264, form500 8–10, shared220 6, dynamic300 275–309 ms evaluation: no regression from G1, G2 or G5. The dynamic300 profile is dominated by building the cause lists each notice needs (each of the 300 notices cites 300 possible labels); that worst case is inherent and documented.
  - Every manual-check edit in Section 8 was run through the scanner beforehand.
- **Acceptance criteria (step 4.8), each covered by tests:**
  - outcome matrix (analyzed with and without findings, partial wording, skipped);
  - stylesheet consolidation (insufficient, sufficient, undecided and maybe-hidden candidates; non-candidates; no notice without candidates; bound `rel`; HTML unchanged);
  - native-template parity for `duplicate-id`, labels, `heading-order`, `table-headers`, `media-captions`, `button-name`, image, link, click, iframe and contrast; the template's own `id`; exact range; `ng-template` and SVG unaffected;
  - label-index paths and the cache hazard;
  - entry page with document-level rules;
  - automatic rescan analyzed ↔ partial;
  - the remediation verification matrix;
  - repository summary categories;
  - current-page and repository consistency for every fixture, including `replies`.
  - **Remaining:** Section 8 manual check.
- **Self-review:**
  - **False positives:**
    - native-template content no longer reports;
    - the stylesheet notice is never a finding;
    - partial outcomes still carry their confirmed findings.
  - **False negatives:**
    - inert labels, headers, tracks and headings no longer satisfy checks;
    - the stylesheet guard is now visible;
    - remaining silent scope limits are documented (G3).
  - **Outcome semantics:** analyzed means no undecided check, never compliance; parse and compiler states still skip.
  - **Coverage reporting:** notices stay out of Problems; consolidation keeps volume down; the notice wording says "not evaluated".
  - **Label equivalence:** proven by construction (every excluded label returns `false` in `labelAssociated()`) and by the golden comparison; candidates are deduplicated and sorted by source position, so cause order is unchanged.
  - **Performance:** no regression; one inherent worst case remains.
  - **Integration:** no type changes; Bradley's files are unchanged.
  - **Verification gap found:** moving an element outside a detector's scope is reported as verified; recorded as a required Phase 5 integration item (Section 5 handoff).
- **Deviations from the approved plan:**
  - The partial reason says "could not be decided by static analysis" (the plan said "were not decided by static analysis").
  - `app.component.html` and `widget.component.html` stay partial (genuine notices).
- **Limitations:**
  - Angular remediation verification is not production-ready (scope-escape edits verify).
  - Templates dominated by dynamic `for`/`id` pairs remain the slowest case.
  - Parser warnings are unused (G10).
  - Content an application clones from a native `<template>` at runtime is not analyzed.
- **Developer review:** Pending (gate E10). The commit `a2b38cc` is not recorded as approval.
- **Automated acceptance verification (2026-12-11, harness added to the repository 2026-12-17):**
  - **Method:** an opt-in harness, `npm run acceptance:angular` (`scripts/acceptance-angular.cjs` launcher, `scripts/acceptance/edh-runner.cjs` runner, documented in [`acceptance-testing.md`](acceptance-testing.md)). It runs inside a real Extension Development Host: the installed VS Code with `--extensionDevelopmentPath`, `--extensionTestsPath`, an isolated temporary profile and extensions directory, `--disable-extensions` and `--disable-workspace-trust`, against a fresh disposable copy of the fixtures. No dependency was added; it is not part of `npm test`; its temporary directory is deleted after every run.
  - **What it drives:** the real extension: activation, the `angular.json`/`templateUrl` classification index, compiler loading, `opsAoda.scanCurrentPage`, debounced automatic rescans after editor edits, the Problems diagnostics and `opsAoda.scanRepository`.
  - **Runs:**
    - 2026-12-11, temporary version, VS Code 1.150.0: 18 of 18 checks passed.
    - 2026-12-17, committed version, VS Code 1.151.0: 17 of 17 checks passed. That count was one short because the "explicit scan after the edit" check had been dropped, not folded into the automatic-rescan check as first recorded. The Section 8 step "add the line, pause, then scan" was therefore not covered. The check was restored (stricter: the explicit scan must equal the automatic rescan for the current unsaved version), and the rerun on 2026-12-17 passed 18 of 18. The check-by-check mapping is in [`acceptance-testing.md`](acceptance-testing.md).
    - The first 2026-12-17 run failed one check because of a wrong expected value in the new script: the entry pages report the HTML-route `landmark-main`. The check now asserts that rule (stronger evidence that document-level rules run there); the scanner did not change.
    - The failure path was also exercised: exit code 1, the mismatch printed, temporary files removed.
  - **No save:** edits are unsaved buffer edits, reverted with `workbench.action.files.revert`; the run fails if any document stays modified.
  - **Not covered by the harness:** the notification, Problems and sidebar rendering (the message formats are covered by `npm test`), and a live Copilot fix.
- **Remaining for Matthew:** visual UI verification (notifications, Problems highlighting, sidebar), which is **pending** until Matthew performs it (Section 8); optionally a live Copilot fix; and the 4.8 review (gate E10).
- **Next action:** Matthew reviews 4.8 and performs the remaining manual items in Section 8 (review gate E10). Phase 5 must not start without approval. *(2026-12-17: Matthew approved Phase 5 slices S0–S2 only; the 4.8 review and visual verification remain pending.)*

### 2026-12-17 — Phase 5: S0–S2 (status records, rename/delete lifecycle, integration tests)

- **Status:** Implemented; committed by Matthew as `d8bcce3` (2026-12-17). Developer review pending.
- **Branch / commit:** `Angular_Integration`, `d8bcce3` on top of `a2b38cc`. Baseline before changes: clean tree; `npm run typecheck` exit 0; `npm test` 488 of 488; `npm run acceptance:angular` 18 of 18.
- **Summary:**
  - **S0:** the 4.8 records now cite commit `a2b38cc` and the post-commit automated evidence. The visual UI verification and the E10 review stay pending; the commit is not recorded as approval.
  - **S1 (gaps found by code inspection, each demonstrated by a failing test first):**
    - before: no `onDidRenameFiles` handling, so a renamed file's findings stayed in Problems;
    - before: deletions outside VS Code were not observed; a repository rescan cleared only files that an earlier repository scan in the session had found;
    - before: queued work (the debounced rescan, compiler-wait refresh, reclassification refresh, and repository files not yet reached) could republish a deleted URI while an editor still held its buffer;
    - before: the template index never forgot classified URIs.
  - **S2:** tests for gaps in existing coverage (no source change was needed): the Angular parse-error round trip, Angular→HTML reclassification of the active page, Angular repository isolation (parse error and parser failure), and stored source text for Angular findings.
- **Files changed and why:**
  - `src/scanResults.ts`:
    - `ignoresPathCase()` and `isSameOrWithin()`: scheme and authority must match, with directory boundaries. Local `file` paths follow VS Code's disk provider, which sets `PathCaseSensitive` only on Linux (`diskFileSystemProvider.ts`, checked 2026-12-17), so they are case-insensitive on Windows and macOS. Other schemes compare exactly, because the extension API exposes no provider case capability. VS Code's internal `extUriBiasedIgnorePathCase` guesses case-insensitive for non-`file` schemes; we deliberately do not copy that guess. The platform is a parameter (default `process.platform`), so tests exercise both rules on any OS (CI runs on Linux).
    - *Correction (review, 2026-12-17):* the first S1 version compared every path case-insensitively, which merged distinct paths on case-sensitive file systems.
    - `removeFiles()` reuses `remove()`, which already drops the per-URI attempt token, so an in-flight repository open is superseded. Also added: `onDidRemoveFiles` and `trackRemovals()`.
    - Rename handling: the old path is announced; a replaced target is cleared without announcing, so the renamed document's scheduled scan still runs.
    - A delete-only `**/*` watcher: a deleted folder is reported once, so the pattern cannot filter by extension.
  - `src/currentPageScanning.ts`: on removal, cancel a matching debounced scan, prune the compiler-wait set and call `templates.forget()`.
  - `src/repositoryScanning.ts`: track removals from before index and compiler waits and discovery; skip files removed after discovery. The loop body is unchanged apart from indentation and one comment.
  - `src/angularTemplates.ts`: `AngularTemplateIndex.forget()`.
  - Tests: `tests/scanResults.test.cjs` (5), `tests/currentPageScanning.test.cjs` (1), `tests/angularParsing.test.cjs` (1), `tests/angularTemplates.test.cjs` (5); fakes for `onDidRenameFiles` and `createFileSystemWatcher` in `tests/helpers/scanHost.cjs` and `tests/scanResults.test.cjs`.
  - Acceptance harness: checks 18–24 (rename and delete) in `scripts/acceptance/edh-runner.cjs`; the final "no document left modified" check is now #25.
  - Docs: this document, `implementation-plan.md` (status line), `docs/scanner-reference.md` (lifecycle, path rules and limits) and `acceptance-testing.md`.
  - No change to detectors, rule IDs, Angular semantics, `ScanOutcome`, `AccessibilityIssue`, `scanAccessibility()`, `opsAoda.scanCurrentPage` or Bradley's files (`agentUI.ts`, `fixProposals.ts`, `prototype/`).
- **Automated evidence:**
  - `npm run typecheck` exit 0; `npm test` 500 of 500 (488 existing, unchanged + 12 new).
  - Regression evidence:
    - with the first S1 version's `src/` changes stashed, the 6 S1 tests then present failed and the other 492 passed;
    - removing only `templates.forget()` fails the index test; removing only the compiler-wait pruning fails the compiler test;
    - forcing `ignoresPathCase()` to `true` fails the two case-sensitive tests; forcing it to `false` fails the Windows-casing test and the rule test;
    - the 4 S2 tests pass on the original source, as expected for coverage of existing behaviour.
  - `npm run acceptance:angular` (real Extension Development Host, VS Code 1.151.0, disposable copy): 25 of 25.
    - The first run with the new checks failed #22 (24 of 25): it timed the rescan as pending from `applyEdit` resolution (813 ms), although the result itself had 0 publications and 0 Problems. The check now times the delete and rename events against the document's last content change.
    - The rerun passed 25 of 25 with these measured values:
      - rename file: 3 Problems → 0, renamed file 0;
      - rename folder: 2 → 0, the other folder keeps 3;
      - external file delete: 4 → 0;
      - external folder delete: 2 → 0, others kept;
      - VS Code delete: event 331 ms after the last change, 0 publications;
      - external delete during a pending rescan: 0 publications (cancelled in this run);
      - active-page rename: event 180 ms after the last change, old path 0 Problems and 0 publications, new path rescanned with 1.
    - A second run on the final tree also passed 25 of 25: VS Code delete event 243 ms after the last change, external delete 0 publications, active-page rename event 259 ms after the last change.
- **Manual evidence:** none. Matthew has not performed a manual rename/delete check (Section 8, step 4).
- **Acceptance criteria (S1/S2):** file and folder renames; replaced rename targets; external deletion; Windows drive-letter and folder casing; separate results for case-distinct paths on Linux and on remote schemes; scheme, authority and prefix boundaries; disposal (watcher disposed, late events ignored); unrelated results preserved; no republication from a pending automatic scan, the compiler-wait refresh, a reclassification refresh, an in-flight repository open or a not-yet-reached repository file; a renamed document's own scheduled scan still runs. S2: skipped parse errors keep no stale Problems entries and recover; reclassified templates use the HTML route; one template's parse error or parser failure does not stop the others; stored `originalText` equals the CRLF start tag and the `[style.color]` token.
- **Limitations:**
  - See `docs/scanner-reference.md`: watcher exclusions and workspace scope; an open buffer of a deleted file is rescanned on a new request; remote or virtual file systems that ignore case keep results when a deletion is reported in different case; case-sensitive macOS volumes are treated as case-insensitive, as VS Code does.
  - A file deleted and recreated during a repository scan is skipped until the next scan.
  - Bulk deletions raise one event per path; not benchmarked.
  - Acceptance checks #22 and #24 depend on event timing within the 400 ms debounce and can fail on a heavily loaded machine (see `acceptance-testing.md`).
  - #23 asserts only the final state, because watcher latency decides whether the rescan is cancelled.
- **S3/S4 design:** superseded by the S3 entry below. The earlier examples wrongly gave a verdict for a matched candidate (for example "matches that table, so `resolved`"); matching only selects a candidate, and only rule evaluation can make a result `resolved`.
- **Developer review:** Pending. Committed by Matthew as `d8bcce3`; the commit is not recorded as approval.
- **Next action:** see the S3 entry.

### 2026-12-17 — Phase 5: S3 (scanner-side verification of one Angular finding)

- **Status:** Implemented; committed by Matthew as `53e7194` (2026-12-17). Developer review pending.
- **Branch / commit:** `Angular_Integration`, `53e7194` on top of `d8bcce3` (S0–S2). Baseline: clean tree; `npm test` 500 of 500.
- **Summary:**
  - `verifyAngularFinding(source, fileUri, documentVersion, request, options)` in `src/accessibility/findingVerification.ts`, which is pure and has no VS Code dependency.
  - Input:
    - the original finding (`issue`, `originalText` and the version it was reported for, as in `IssueContext`);
    - the applied edit (`ProposedFix` fields);
    - the version at which the applied edit was confirmed;
    - the post-edit text and current version.
  - Output: `FindingVerification`, whose `status` is one of `resolved` (with `reviewFlags`), `remains` (with the current finding), `undecided` (with a notice), `out-of-scope` (`not-applicable`, `excluded` or `conservative`), `ambiguous`, `not-found`, `stale`, `mismatch`, `unavailable` or `unsupported`.
  - Every result carries `documentVersion` and `detail`.
- **How it works:**
  1. **Context checks:**
     - not an Angular template → `unsupported`;
     - current version ≠ confirmed version → `stale`;
     - different files or a different finding, an edit made against another version, or a confirmed version not after the edit's → `mismatch`;
     - parser not ready → `unavailable`.
  2. **Rebuild the version the edit was made against.** The post-edit text must contain the replacement at the edit's start. Replacing it with the edit's `originalText` must reproduce the edit range, and the finding's `originalText` must sit at the finding's range; otherwise `mismatch`.
  3. **Confirm the finding.** The rebuilt version is scanned and must report this exact finding (same occurrence ID and rule); otherwise `mismatch`. Its decision identifies the original element.
  4. **Edit shape.** The edit covers either the finding's own range (a start tag, or a colour token inside one) or the original element's whole span. Anything else is `ambiguous`.
  5. **Candidate selection, which is structural** (never "the replacement contains an element with this tag"):
     - *Finding-range edit:* the element at the original start offset must have the same tag. Its start tag must cover the edit as before, and its end tag must be the original end tag shifted by the edit's length change. Every other element the edit inserts must lie inside it.
     - *Whole-element edit:* exactly one outermost element must span exactly the replacement. If the region has no element, the result is `not-found`.
     - Otherwise `ambiguous`. An edited template that no longer parses is `unavailable`.
  6. **Rule evaluation** with `evaluateAngularTarget()`. It runs the scan's own steps for one rule and element, with the whole edited template as context, so `duplicate-id` and `heading-order` compare with the other elements:
     - the rule does not apply → `out-of-scope: not-applicable`;
     - definite violation → `remains`;
     - undecided verdict → `undecided`, with the scan's notice;
     - definitely excluded → `out-of-scope: excluded`;
     - otherwise the rule's `confirmable` fact decides it:
       - `false`: a conservative shortcut definitely decided the verdict → `out-of-scope: conservative`;
       - `unknown`: another element's runtime value may change it → `undecided`;
       - `true` → `resolved`.
  7. **`decorative-image` flag:** an `image-text-alternative` result that is `resolved` while `alt` is present but empty or of unknown value carries `reviewFlags: ["decorative-image"]`.
- **`confirmable`, per rule** (it only names facts `violates` already uses; normal scans never read it):
  - **Naming shortcut in `mayHaveName()`:** any role or a missing end tag counts as a possible name. Used by `empty-heading` and `button-name`.
  - **`link-name`:** also no `href` (`anchorHasHref()`).
  - **`iframe-name`:** any role.
  - **`form-control-name`:** an unsupported input type (`supportedControl()`) or any role.
  - **`table-headers`:** no data cells. `dataCells()` was extracted from `tableLacksHeadersFact()` so both use the same logic.
  - **`inline-text-contrast`:** colours outside the measured declarations (`contrastVerdict().relevant`), or a stylesheet (unknown when it may apply).
  - **`duplicate-id`:** unknown when the element's own id, or any dynamic id that may render with it, is unresolved. The consolidated F6 notice sits on one element, so another element's lack of a notice is not proof.
  - A shortcut or exclusion that only *may* apply does not block `resolved`: a decided `false` holds for every runtime value of the facts the check considers.
- **What `resolved` proves:** for the edited element, at the confirmed version, the rule applies, the element is not definitely excluded, no conservative shortcut definitely applies, and the violation is decided false. It does not prove WCAG conformance, runtime behaviour, the quality of a name, or anything about other rules or elements. With `decorative-image`, the detector accepted an empty or unknown `alt`; only a person can confirm the image is decorative.
- **Corrected examples** (matching selects a candidate; the verdict column comes from rule evaluation, and each row is covered by a test):

  | Case | Edit | Candidate selection | Rule evaluation → verdict |
  | --- | --- | --- | --- |
  | Start tag with inserted children | `table-headers` on `<table class="totals">`; replacement `<table class="totals"><thead><tr><th>Item</th></tr></thead>` | Same offset and tag; the original `</table>` still closes it; `thead`/`tr`/`th` lie inside → the original table | A header covers the data cell → `resolved` |
  | Replacement with several elements, same tag first | Replacement `<table class="new"><tr><th>H</th></tr></table><table class="totals">` | The table at the offset closes inside the replacement, not with the original end tag | None → `ambiguous` |
  | Leading whitespace | `\n<table class="totals"><thead>…` | No table starts at the original offset | None → `ambiguous` |
  | Sibling inserted | `<img src="a.png">` (whole element) → `<img src="b.png" alt="B"><img src="a.png">` | Two outermost elements | None → `ambiguous` |
  | Clickable `div` replaced by a button | Whole element `<div (click)="open()">Open</div>` → `<button type="button" (click)="open()">Open</button>` | Exactly one element spans the replacement: the `button` | `clickable-non-interactive` does not apply → `out-of-scope: not-applicable` (not verified; `button-name` applies to the new button) |
  | Contrast token in an existing paragraph | `#999999` → `#595959` in a static `style`, or in `[style.color]="'…'"` | Same `p`; its start tag still contains the token; same end tag | Measured, sufficient → `resolved` |
  | Same, still too light | `#999999` → `#aaaaaa` | Same `p` | → `remains` (the current finding on `#aaaaaa`) |
  | Same, non-hex | `#999999` → `red` | Same `p` | Unsupported format, a shortcut → `out-of-scope: conservative` |
  | Role on an unnamed button | `<button type="button">` → `<button type="button" role="presentation">` | Same element | The naming shortcut applies → `out-of-scope: conservative` (was "verified" in 4.8) |
  | Dynamic id elsewhere | `<span id="a">` → `<span id="b">` with `<p [id]="sectionId">` in the template | Same element | No finding and no notice on the span, but `confirmable` is unknown → `undecided` |
  | Element removed | Whole `<img>` → `Logo` | No element in the replacement | → `not-found` |
  | Start tag without its end tag | `<h3>` → `<h2>` (start tag only) | — | The edited template does not parse → `unavailable` |
  | Stale version | Confirmed at version 2; the document is at 3 | — | → `stale` |
  | Mismatched context | For example, the finding's `originalText` is not at its range, or the edit was made against another version | — | → `mismatch` |
- **Files changed and why:**
  - `src/accessibility/findingVerification.ts` (new): the verifier.
  - `src/accessibility/angularDetectors.ts`:
    - `createRuleContext()` extracted from `evaluateAngularTemplate()`, with no behaviour change;
    - `dataCells()` extracted from `tableLacksHeadersFact()`;
    - optional `confirmable`/`shortcut` on rules;
    - `evaluateAngularTarget()`;
    - `describeCauses()` factored out of the notice text, unchanged;
    - `analyzeAngularTemplate()` also returns `noticeFor` (additive).
  - `src/types/accessibility.ts`: `FindingVerificationRequest`, `FindingVerification` and `FindingReviewFlag` (additive).
  - `tests/angularDetectors.test.cjs`: 7 tests.
  - Docs: this document, `docs/scanner-reference.md`.
  - Unchanged: `scanner.ts`, `ScanOutcome`, `AccessibilityIssue`, `scanAccessibility()`, `opsAoda.scanCurrentPage`, HTML/CSHTML detectors and Bradley's files (`agentUI.ts`, `fixProposals.ts`, `prototype/`).
- **Tests / commands / actual results:**
  - `npm run typecheck` exit 0; `npm test` 507 of 507 (500 existing, unchanged + 7 new).
  - **Normal scan output is unchanged:** a temporary golden script (not committed) scanned every fixture on the HTML route and on the Angular route, plus 1,500 seeded random Angular templates mixing every adapted rule's constructs (1,555 entries; 676 findings; 428 notices). The output was byte-identical before and after S3 (SHA-256 `223bfce6…f35`), both after the refactor and after the final change.
  - A test checks, for every element and rule of every Angular fixture (more than 1,000 pairs), that `evaluateAngularTarget()` reports a violation exactly when the scan reports a finding, and is undecided whenever the scan gives a notice.
  - Not run: the acceptance harness (S3 has no extension-visible change until S4).
- **Limitations:**
  - Correspondence is deliberately strict. A replacement with leading whitespace, or a whole-element replacement wrapped in text, is `ambiguous` even when a person would call it the same element; the fix workflow could trim replacements.
  - A start-tag-only tag change (such as `h3` → `h2`) breaks the template; heading fixes need whole-element edits.
  - `heading-order` has no `confirmable`: its predecessor set cannot change through an edit of the heading itself.
  - The verifier scans the template twice (before and after the edit).
  - Verdicts are Angular-only; HTML/CSHTML keep the existing fix-workflow verification, including its known scope-escape gap.
- **Developer review:** Pending.
- **Next action:** see the S4 entry.

### 2026-12-17 — Phase 5: S4 (`ScannerIntegration.verifyFinding`)

- **Status:** Implemented; committed by Matthew as `bc0a0a2` (2026-12-23). Developer review pending. Bradley's adoption in the Apply workflow not started; `fixProposals.ts`, `agentUI.ts` and `prototype/` are unchanged.
- **Branch / commit:** `Angular_Integration`, `bc0a0a2` on top of `53e7194` (S3). Baseline: clean tree; `npm test` 507 of 507.
- **Summary:**
  - `ScannerIntegration.verifyFinding(document, request): FindingVerification` (additive) takes the complete S3 context: `finding` (an `IssueContext` fits), `edit` (the applied `ProposedFix`) and `confirmedVersion`.
  - It is synchronous. It reads `document.version` and then `getText()` with no asynchronous step between them, and classifies with the same `templates.classify()` and `compiler.state()` as `scanDocument()`.
  - It returns the scanner's `FindingVerification` unchanged (status, `detail`, `reviewFlags`, `issue`, `notice`, `scope`) as a frozen copy.
  - It never calls `results.set()`, fires `onDidChangeScan`, touches diagnostics or cancels a pending rescan.
  - A closed document is `unavailable`; an unsupported file type or a non-Angular classification is `unsupported`.
  - Changes across asynchronous work are caught by the version check: any change after `confirmedVersion` is `stale`.
- **S3 refinements found during integration (`findingVerification.ts`):**
  - An `unclassified` document (index still initializing) is now `unavailable` with the index's reason. It was `unsupported`, which would have sent a possible Angular template to the HTML/Razor verification.
  - An unavailable compiler's reason is now included in `detail`.
- **Files changed:**
  - `src/types/scannerIntegration.ts`: the method and its contract.
  - `src/currentPageScanning.ts`: implementation and `frozenVerification()`.
  - `src/accessibility/findingVerification.ts`: the refinements above.
  - `tests/angularTemplates.test.cjs`: 5 integration tests through the real current-page scanner, shared result store and compiler.
  - `scripts/acceptance/edh-runner.cjs`: check #25.
  - Docs: `docs/scanner-reference.md` (API, request fields, verdict-handling table, usage example), `acceptance-testing.md`, this document and `implementation-plan.md`.
- **Tests / commands / actual results:**
  - `npm run typecheck` exit 0; `npm test` 512 of 512 (507 existing, unchanged + 5 new).
  - New tests:
    - a genuine fix in a partial template is `resolved` and equals the direct scanner result; nothing is published, and the pending automatic rescan still runs afterwards;
    - `remains`, `undecided`, `out-of-scope` (`conservative`, `not-applicable` for a complete `div` → `button`) with their details;
    - `decorative-image` flags (frozen);
    - a change after confirmation (across an `await`) is `stale`;
    - a forged later `confirmedVersion` with a changed replacement, another finding, another version, another file, or a wrong `originalText` is `mismatch`;
    - a closed document is `unavailable`;
    - an unavailable compiler (with its reason) and a loading compiler are `unavailable`;
    - HTML, Razor and non-HTML files are `unsupported`; a pending classification is `unavailable`.
  - `npm run acceptance:angular` (VS Code 1.151.0): 26 of 26.
    - New check #25: after a real `WorkspaceEdit` added an `alt` to `gallery.component.html`'s image, `api.verifyFinding` returned `resolved` at the confirmed version 2 with no review flags. The template stays partial, so the existing workflow would only report "applied". The latest scan and Problems were unchanged by the call.
    - Checks 22–24 measured 338 ms, 0 publications and 85 ms.
  - Normal scan output: `scanner.ts`, the detectors and the scan paths were not changed in S4, so no golden comparison was needed.
- **Limitations:**
  - `confirmedVersion` is the caller's anchor. If a caller claims a later version than the one its confirmation saw, an unrelated later edit outside the replacement cannot be detected (the verdict then describes the current buffer); a change to the replacement is still `mismatch`.
  - The finding's `IssueContext` must be captured before the edit is applied, because any buffer change removes stored contexts.
  - `templates.classify()` records the URI for reclassification refreshes, as scanning does.
  - Not manually verified by a person.
- **Developer review:** Pending.
- **Next action:** see the S5 entry.

### 2026-12-23 — Phase 5: S5 (documentation and Bradley handoff consolidation)

- **Status:** Ready for review. Documentation only; no implementation behaviour changed.
- **Branch / commit:** `Angular_Integration` @ `bc0a0a2` (S4, committed by Matthew), clean tree before S5; S5 uncommitted. The branch has no upstream (not pushed).
- **Summary:**
  - `docs/scanner-reference.md`, "Angular finding verification", is now the single API guide for Bradley. It has:
    - seven adoption steps: capture the `IssueContext` before `applyEdit`; confirm the replacement and read `document.version` together; call `verifyFinding` immediately; verified only for `resolved`; keep `reviewFlags` and request the decorative-image review; show `detail` for every other verdict; existing verification only for an explicit `unsupported` verdict, while no captured context or no verdict is unverified with a reason; keep calling `refreshDocument`, because verification publishes nothing;
    - a verdict table with the fix-workflow result and the reason to show for each status;
    - a code sketch in `approve()` order.
  - Section 5's handoff consolidates the earlier "Required before …", "Before Phase 5" and "During Phase 5" paragraphs and the Bradley coordination row into:
    - the contract, now including lifecycle and verification;
    - the current workflow behaviour beside the `verifyFinding` verdict for each case;
    - a work split separating completed scanner work from Bradley's outstanding items.
  - Section 1, the header status, Section 2 (decisions H1–H5 from Matthew's S1–S4 instructions), the milestones, the S4 entry and Section 8 are updated. Pending manual checks and reviews stay listed.
  - **Correction (Matthew's review, 2026-12-23):** the first S5 sketch sent `!verdict || verdict.status === "unsupported"` to the old rescan-based verification, so a missing Angular context would have fallen back to it. The guide, its verdict table (new "no verdict" row) and the sketch now distinguish four cases:
    - no captured context, or no verdict → unverified, with a reason;
    - an explicit `unsupported` → the existing HTML/CSHTML verification;
    - `resolved` → verified, with the decorative-image review;
    - every other verdict → its status and `detail`.

    The corrected sketch typechecks against the real types (temporary file, deleted). No documentation file keeps a contradictory fallback rule.
- **Final evidence (2026-12-23, on `bc0a0a2`):**
  - `npm run typecheck` exit 0; `npm test` 512 of 512.
  - `npm run acceptance:angular` **blocked, not passed**: three attempts (10:47, about 10:50 and 10:55) each printed "The host exited with code 1 without a report", so no check ran. The cause is not established. Observed facts: `code --version` reports 1.151.0 (commit `b0a88f1ae0`) and exits 0; a second version folder (`5333c1dd67`) was written to the installation directory at 10:46 the same morning, with an updater log at 10:42; 14 `Code` processes were running, including the VS Code instance hosting this session. A pending update applied on restart is a possible explanation, not a confirmed one.
  - The last real-host run, 26 of 26 on 2026-12-17 (VS Code 1.151.0), ran on code identical to `bc0a0a2`: only documentation changed after that run.
  - Rerun `npm run acceptance:angular` after fully restarting VS Code. If it still exits without a report, run `npm run build && node scripts/acceptance-angular.cjs --keep` and inspect the kept profile's logs.
  - The code sketch in `docs/scanner-reference.md` was typechecked against the real types through a temporary file, since deleted.
- **Phase 5 acceptance criteria (plan Section 6):**

  | Criterion | Evidence | Status |
  | --- | --- | --- |
  | Angular findings produced, displayed and refreshed through the existing entry points | Automated tests; real-host acceptance checks 2–17 (2026-12-17) | Met by automated evidence; the visual display check is pending (Section 8, Phase 4.8 items) |
  | Stale diagnostics handled (edits, rename, delete, reclassification, compiler load, parse errors, outcome transitions) | S1/S2 tests; acceptance checks 18–24 | Met by automated evidence; the manual rename/delete check is pending |
  | One failing file does not prevent repository analysis | S2 test (parse error and parser failure); existing HTML tests | Met |
  | Source locations and snippets match Angular template text | S2 snippet test; detector range tests | Met |
  | Findings compatible with the remediation contract; Angular fix-safety concerns coordinated with Bradley | `verifyFinding` (S3/S4); handoff in Section 5 | **Scanner side met; not met end to end.** The unchanged Apply workflow still reports a scope change as verified until Bradley adopts `verifyFinding` |
  | Existing HTML/Razor workflows pass regression tests | `npm test` 512 of 512; HTML/CSHTML expectations unchanged | Met |

- **Remaining Phase 5 gaps:**
  - Bradley's Apply integration and his agreement on the `verifyFinding` shape.
  - Matthew's reviews: 4.8 (gate E10), S0–S2, S3, S4 and S5.
  - The Phase 4.8 visual checks and the Phase 5 rename/delete manual check.
  - A passing acceptance rerun on `bc0a0a2` or later (blocked on 2026-12-23; cause not established).
  - Bradley's UI items: undecided checks, notice navigation, empty-state wording, overriding-binding prompts, and the live contrast Apply flow.
  - Outside Phase 5 but still open: the minimum VS Code 1.95 host and VSIX packaging (Phases 1–2), and eApprovals validation (Phase 6).
- **Limitations:**
  - `confirmedVersion` is trusted as given (S4 entry).
  - Correspondence is strict (S3 entry).
  - The S1 limits are in `docs/scanner-reference.md`.
  - The acceptance checks 22 and 24 depend on timing.
- **Developer review:** Pending.
- **Next action:** Matthew reviews S5 and shares the Section 5 handoff and the scanner-reference guide with Bradley; reruns the acceptance suite after fully restarting VS Code; performs the pending manual checks (Section 8). Phase 5 stays In progress until those and Bradley's integration are done.

### 2026-12-23 — Phase 5: acceptance check 22 (pending rescan + delete in VS Code) made deterministic

- **Status:** Ready for review. Harness only: `scripts/acceptance/edh-runner.cjs` and `acceptance-testing.md`. No scanner, extension or test-suite change; the production debounce is unchanged.
- **Branch / commit:** `main` @ `0955334` (PR #3 merged), clean before the change; uncommitted. VS Code 1.151.1.
- **Report:** on merged `main`, the acceptance run passed 25 of 26. Check 22 failed: "delete event 815 ms after the last change; 0 publications; 0 Problems".
- **Cause (the harness, not the scanner):**
  - Check 22 used "the delete event arrived within 400 ms of the last change" as a stand-in for "the rescan was pending".
  - A temporary timeline probe in the real host (not committed) measured VS Code's delete pipeline (`onWillDeleteFiles`, a contentless "no longer dirty" change, the disk delete, then `onDidDeleteFiles`) at 190–280 ms warm and 735 ms on the first delete of a session. In that cold case the rescan published at 426 ms, before `onWillDeleteFiles` at 448 ms.
  - The reported 815 ms run, with 0 publications, is the opposite case: the timer was overdue but still queued behind the delete event, so the rescan was pending and was cancelled, yet the rule called it a failure.
  - The original check, rerun 3 times, failed once (990 ms, 1 publication) and passed twice at 371 and 378 ms.
  - The scanner left no stale publication or Problems entry in any run.
- **Change:** check 22 now:
  - warms the delete pipeline with a scratch file;
  - establishes the pending state from events: in its own `onDidDeleteFiles` listener (the scanner's runs first in the same dispatch) it requires 0 publications, no editor switch, and the document still open and active;
  - requires 0 publications, no current snapshot and 0 Problems after waiting well past the debounce;
  - reports an attempt whose rescan ran first as "precondition not established" and repeats it on a fresh file (up to three); such an attempt never passes.
- **Validation:** `npm run acceptance:angular`, 3 runs: 26 of 26 each. Check 22 established a pending rescan on the first file every time.
- **Mutation checks** (temporary edits to `src/currentPageScanning.ts`, reverted; `git diff -- src` empty):
  - debounce 50 ms: all three attempts "precondition not established", check failed;
  - the removal cancellation, close cancellation, timer guard and editor-change rescheduling all removed: the pending attempt then saw a stale publication and a current snapshot, check failed;
  - any one of those paths left in place prevents the stale publication.
- **Limitations:**
  - The check cannot attribute the cancellation to the removal listener, because VS Code closes the deleted file's editor; `npm test` and check 23 cover that listener.
  - Check 24 (rename) still uses the wall-clock rule, unchanged here.
- **Developer review:** Pending.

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

Phase 4.8 is implemented, committed by Matthew as `a2b38cc` (2026-12-17) and ready for review; the commit is not recorded as approval. The opt-in acceptance run in a real Extension Development Host (`npm run acceptance:angular`, VS Code 1.151.0, 18 of 18 checks) passed on 2026-12-17 before the commit and again on `a2b38cc`, covering the scenarios in step 2 below; rerun it after any change that affects them (see [`acceptance-testing.md`](acceptance-testing.md)). **Visual UI verification is pending**: Matthew has not yet performed the items below. Phases 4.1–4.7 are approved with manual verification passed (4.7 committed as `d3be8cc`); Phases 1–3 are implemented, with outstanding verification listed in Section 1. Earlier phases' manual checks need not be repeated: the shared behaviour that changed (outcomes, native templates, label association, repository summaries) is covered below.

**Remaining for Matthew: visual UI verification, pending (about five minutes):**

1. Launch **Run OPS AODA Agent (manual Angular copy)**.
2. Open `replies.component.html` and run **OPS AODA: Scan Current Page**. Confirm:
   - the notification reads "OPS AODA partial scan. 1 findings. … 1 check could not be decided by static analysis.";
   - Problems shows one entry on line 11;
   - the sidebar shows "Partial scan." with the same reason.
3. Delete line 1 and rescan. Confirm:
   - "OPS AODA found 2 accessibility findings.";
   - the contrast warning highlights only `#999999` on line 8.
   - Undo afterwards.
4. Open `archive.component.html` and scan. Confirm "Analyzed with no confirmed findings from the implemented checks."
5. Run **OPS AODA: Scan Repository**. Confirm three messages:
   - the summary ("analyzed 12, skipped 4, partial 10");
   - "OPS AODA partially analyzed …" listing the 10 Angular templates;
   - a warning "OPS AODA could not process:" listing only the 4 skipped legacy files.
6. Optional: a live Copilot fix for the contrast warning after step 3. A valid hex proposal should report "verified".

The detailed steps below remain for reference; the automated harness verified their scanner and extension results.

1. Review:
   - `angularOutcome()` in `src/accessibility/scanner.ts`
   - `labelCandidates()`, `buildLabelIndex()` and `formControlMayHaveName()`, and `contrastStylesheetNotice()`, in `src/accessibility/angularDetectors.ts`
   - the native `<template>` check in `visitElement()` in `src/accessibility/angular.ts`
   - the repository summary in `src/repositoryScanning.ts`
   - the Bradley handoff in Section 5
2. **Manual Phase 4.8 check (Extension Development Host).** Select **Run OPS AODA Agent (manual Angular copy)** and press F5. It recreates `%TEMP%\ops-aoda-manual` and opens it. Wait for the compiler to load. Edit only this copy. Use **OPS AODA: Scan Current Page** to see each file's message; automatic rescans update Problems without a message.
   - **Analyzed outcome:** open `workspace/src/app/legacy/archive.component.html` and scan.
     - Expect "Analyzed with no confirmed findings from the implemented checks." and no Problems entries.
     - Add a new line 4: `<img [attr.alt]="caption">`. Pause, then scan.
       - Expect "OPS AODA partial scan. 0 findings. Angular component template (*.component.html in a project configured by angular.json). 1 check could not be decided by static analysis."
       - The sidebar shows "Partial scan." with the same reason.
     - Undo and scan: the analyzed message returns.
   - **Partial outcome with a finding:** open `gallery.component.html` and scan.
     - Expect "OPS AODA partial scan. 1 findings. … 1 check could not be decided by static analysis."
     - Expect one Problems entry (**Image Text Alternative**, line 3).
     - There is no longer a notice listing the checks.
   - **Native template and stylesheet:** open `workspace/src/app/replies/replies.component.html` and scan.
     - Expect "OPS AODA partial scan. 1 findings. … 1 check could not be decided by static analysis."
     - Expect one Problems entry: **Form Control Accessible Name** on line 11. The `<label for="query">` on line 7 is inside the native `<template>`, so it is inert.
     - Expect no entry for the `<img>` on line 5, and no duplicate-id entry for `id="summary"` on lines 6 and 9.
     - The undecided check (not in Problems) is on line 9: "Inline Text Contrast Review not checked: depends on a stylesheet in this template, so contrast was not evaluated for 2 paragraphs."
   - Automatic rescans, one edit at a time, undoing each before the next (scan after each to see the message):

     | Edit | Expected |
     | --- | --- |
     | Delete line 1 (`<style>…</style>`) | Analyzed: "OPS AODA found 2 accessibility findings." **Inline Text Contrast Review** on (new) line 8, highlighting `#999999` ("measures 2.85:1"); **Form Control Accessible Name** on line 10. No notices. |
     | Line 11: replace with `  <label for="query">Search</label><input id="query" type="search">` | The form-control entry disappears; partial with 0 findings and the line-9 stylesheet notice ("1 check could not be decided…") |
     | Line 4: `<template id="reply-row">` → `<ng-template id="reply-row">`, and line 8: `</template>` → `</ng-template>` | `ng-template` content is analyzed. **Image Text Alternative** appears on line 5; the form-control entry disappears (the label may render). "4 checks could not be decided…": duplicate-id on lines 6 and 9, the stylesheet on line 9, a conditional label on line 11. |

   - **Repository scan:** run **OPS AODA: Scan Repository**. Expected from the fixture classifications:
     - An information message: "26 files discovered, 26 processed, 36 confirmed findings, 0 failed. Files attempted 26, analyzed 12, skipped 4, partial 10. Coverage is incomplete. …"
     - A second information message: "OPS AODA partially analyzed (findings are reported; some checks were not decided):" listing exactly the 10 Angular templates `app`, `forms`, `gallery`, `interactions`, `naming`, `outline`, `replies`, `reports`, `status` and `widget`, each with its "N checks could not be decided by static analysis" reason.
     - A warning "OPS AODA could not process:" listing only the 4 skipped legacy files (`malformed-markup.cshtml`, `orders.cshtml`, `unsupported-conditional.cshtml`, `_Layout.cshtml`), and no Angular template.
     - Report the actual numbers if they differ.
   - **Regressions:**
     - `outline.component.html`: 2 findings.
     - `status.component.html`: 3 findings.
     - `forms.component.html`: 3 findings.
     - `workspace/src/assets/help.html`: analyzed (HTML route).
     - `legacy/contact.cshtml`: 4 findings.
   - Optional, for coordination with Bradley (not part of the scanner verification): on the replies template after deleting line 1, ask for a Copilot fix on the contrast warning. A valid hex proposal should report "verified" (the rescan is analyzed). Record what happens.
   - Relaunch the configuration or run `npm run manual:workspace` to restore the copy, and confirm `git status` shows no changes under `tests/fixtures`.
   - Record the results for 4.8 in Section 1 and the log entry.
3. After 4.8 is approved: Phase 4 is complete when its acceptance criteria hold (Section 1). Phase 5 (scanner integration validation, including the Bradley items in Section 5) must not start without approval. *(2026-12-17: Matthew approved slices S0–S2, now Ready for review; see the Phase 5 log entry.)*
4. **Phase 5 — remaining for Matthew** (scanner side committed as `d8bcce3`, `53e7194` and `bc0a0a2`; S5 docs uncommitted):
   - **Rerun `npm run acceptance:angular`** after fully restarting VS Code; expect 26 of 26 (see [`acceptance-testing.md`](acceptance-testing.md)). The three 2026-12-23 attempts exited without a report before any check ran (cause not established); if it persists, use `--keep` and inspect the kept profile's logs.
   - **Manual rename/delete check (pending):** in **Run OPS AODA Agent (manual Angular copy)**, run **OPS AODA: Scan Repository**, rename `status.component.html` in the Explorer, and delete `legacy/contact.cshtml` from a terminal. Problems should drop both files' entries and not bring them back. Pending-rescan cancellation needs sub-second timing, so only the automated checks 22–24 cover it. Record the result as manual evidence.
   - **Reviews (pending):**
     - S1: `removeFiles()`, `ignoresPathCase()` and `isSameOrWithin()` in `src/scanResults.ts`; the removal listener in `registerCurrentPageScanning()`; the removal checks in `scanRepositoryFiles()`.
     - S3: `verifyAngularFinding()` and `correspondingElement()` in `src/accessibility/findingVerification.ts`; `evaluateAngularTarget()` and the rules' `confirmable` facts in `src/accessibility/angularDetectors.ts`.
     - S4: `verifyFinding` in `src/currentPageScanning.ts` and its contract in `src/types/scannerIntegration.ts`.
     - S5: the handoff in Section 5 and "Angular finding verification" in `docs/scanner-reference.md`.
   - **Bradley:** share the Section 5 handoff and the scanner-reference guide; agree the `verifyFinding` shape; he adopts it in `approve()` and takes the UI items in the work split. Phase 5 stays In progress until then.
