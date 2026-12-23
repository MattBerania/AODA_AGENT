# OPS AODA Agent: Angular Implementation Plan

**Status:** Approved direction; Phase 0 complete; Phases 1–3 implemented and accepted (outstanding verification in the progress document); Phase 4 in progress (steps 4.1–4.7 approved with manual verification passed; step 4.8 final compatibility review ready for review and committed as `a2b38cc` on 2026-12-17 (review and visual verification pending), 2026-12-11: 14 applicable detectors adapted (8 Supported, 6 Partial), 4 document-level detectors not applicable, Angular outcomes `analyzed` or `partial` by undecided checks); Phase 5 in progress (scanner side S0–S4 committed as `d8bcce3`, `53e7194` and `bc0a0a2`; S5 documentation ready for review, 2026-12-23; Bradley's Apply integration, reviews and manual checks outstanding)  
**Target application:** eApprovals (Angular 18)  
**Development owner:** Matthew  
**Initial milestone:** Thursday, December 10, 2026 — Angular scanning implemented or actively being implemented

## 1. Purpose

OPS AODA Agent is an existing VS Code extension for detecting accessibility issues, reporting WCAG findings, and supporting developer-reviewed remediation. The project is intended for eventual enterprise use within the Ontario Public Service (OPS).

The current objective is to extend the existing scanning functionality to Angular applications. Establish compatibility with existing accessibility detectors before introducing new WCAG detectors. Preserve existing HTML and ASP.NET Razor (.cshtml) functionality without expanding its coverage during this initiative.

This is a compatibility expansion, not a replacement of the scanning engine or a complete WCAG conformance assessment.

## 2. Confirmed decisions

- Support Angular 18 applications, initially eApprovals.
- Use `@angular/compiler` and its `parseTemplate()` API for Angular template parsing.
- **Compiler version (conditionally approved 2026-12-09):** use `@angular/compiler@18.2.14` for the initial proof of concept, subject to organizational dependency approval. Angular 18 is outside the Angular support window: angular.dev/reference/releases, checked 2026-12-09, states that "Angular versions v2 to v20 are no longer supported". Before enterprise deployment, evaluate a maintained version (currently v21 LTS until about 2027-06, or v22 active). Confirm that it parses representative Angular 18 templates without behavioural differences and that its Node `engines` range fits the extension host (21.x needs `^20.19.0 || ^22.12.0 || >=24.0.0`; 22.x needs `^22.22.3 || ^24.15.0 || >=26.0.0`).
- **Module loading (approved: strategy B):** the compiler is ESM-only and the extension builds to CommonJS (`module: Node16`). Load it once with a dynamic `import()` during extension initialization and keep scanning synchronous after that. Loading must not block or affect HTML/CSHTML scanning, and a loading failure must not affect them either. See Phase 2.
- **Integration (approved):** use an Angular AST adapter that feeds the existing detectors, keeping detector changes minimal and preserving Angular-specific metadata and original source locations. See Section 4.
- **Template identification (approved):** classify templates using workspace configuration, `templateUrl` references and filename conventions. Explicit references take precedence over naming conventions. Classification must stay fast during automatic rescanning. See Phase 1.
- **Unrecognized HTML (approved):** unrecognized `.html` files keep the ordinary HTML route. Ambiguous Angular syntax is handled conservatively, and classification limitations are documented. See Phase 1.
- **Vertical slice first (approved):** deliver `image-text-alternative` end to end on Angular templates before adapting the remaining detectors. See Section 7.
- Adapt existing detectors before expanding WCAG coverage.
- Support static analysis of dynamic Angular values, including known literal expressions and explicit representation of unresolved values.
- Scan unrendered external Angular templates initially. Do not build or execute the target application.
- Reuse existing findings, metadata, diagnostic and scanning contracts where practical.
- Keep architectural changes incremental and justified by actual repository constraints.
- Angular ESLint may be consulted as reference material, but adding it as a dependency is not part of the approved scope.

## 3. Scope and ownership

| In scope | Out of scope for this initiative |
| --- | --- |
| Angular 18 external templates | Inline templates embedded in TypeScript |
| Angular template identification and parsing | General TypeScript/component logic analysis |
| Static and dynamic attribute interpretation | Runtime evaluation of expressions or application code |
| Existing detector compatibility | New WCAG detectors or expanded HTML/Razor coverage |
| Current-file, repository and automatic rescanning | Rendered/browser-based scanning |
| Findings, diagnostics, automated tests | React, Visual Studio and other IDE integrations |
| Preservation of existing behaviour | WCAG version dropdown/tabs, AI chat and fix workflow redesign |

Matthew owns scanner, parser, rule compatibility, metadata as needed, diagnostics, rescanning and automated tests. Bradley owns the WCAG version UI and AI/remediation workflows. Coordinate necessary interface changes with Bradley; do not independently redesign his features. Amiya and Caleb own start-up documentation and manual QA, initially targeting eApprovals.

## 4. Architecture direction

```text
Angular external template (original source)
    -> Angular template identification / scanner routing
    -> @angular/compiler parseTemplate()
    -> Angular AST traversal and attribute/value interpretation
    -> Existing detectors (reuse or adapt where applicable)
    -> Existing WCAG findings and source ranges
    -> Existing diagnostics, storage and rescan workflows
```

Preserve the existing HTML/Razor routes. Do not introduce a universal framework abstraction solely for hypothetical future support. Any common contract must preserve source locations and the distinction between missing, known and unresolved values.

**Approved design (Phase 0 review, 2026-12-09):** an Angular AST adapter.

- The existing detectors in `src/accessibility/scanner.ts` read parse5 `Element` fields: `tagName`, `attrs`, `childNodes`, `parentNode`, `namespaceURI` and `sourceCodeLocation`. The adapter converts the Angular AST into these fields so that detector logic is reused with minimal changes.
- The adapter keeps Angular-specific metadata beside each element instead of discarding it. This includes binding kind and expression per attribute source, event bindings, template references, and control-flow context (Section 5.1).
- Source locations come from Angular source-span offsets. Lines and UTF-16 columns are computed against the original template text, so the existing `AccessibilityIssue` ranges and occurrence IDs keep their meaning.
- Where per-attribute dynamic semantics (Section 5) cannot be expressed through the parse5 shape, detectors receive a narrowly scoped, route-aware helper. HTML/Razor behaviour stays unchanged.

## 5. Dynamic value policy

The scanner must distinguish:

| State | Meaning | Example |
| --- | --- | --- |
| Missing | No relevant attribute or binding is found | `<img [src]="imageUrl">` (no explicit alt) |
| Known | The value can be determined safely from source | `alt="Logo"`, `[alt]="'Logo'"` |
| Unresolved | A binding or expression exists, but its runtime value is unknown | `[alt]="description"`, `alt="{{ description }}"` |

A conceptual type, to be adapted to existing repository conventions:

```ts
type AttributeValue =
  | { kind: 'missing' }
  | { kind: 'static'; value: string | number | boolean | null }
  | { kind: 'dynamic'; expression: string };
```

Retain binding type and relevant source spans separately where needed; the value alone is not sufficient to model Angular property, attribute, class and style binding semantics.

### Resolution requirements

- Handle static attributes, property bindings, attribute bindings and interpolation.
- Safely recognize string, number, boolean and null literals from the Angular expression AST.
- Consider additional simple constant expressions only if deterministic, safe and justified; otherwise leave unresolved.
- Do not execute or evaluate arbitrary application code, functions, pipes, component variables, external data or workspace configuration.
- Interpret null, empty strings and booleans according to the attribute/property and rule in question. For example, `[attr.aria-label]="null"` removes the attribute, whereas native property bindings may have different semantics.
- Do not automatically treat `alt=""` as a violation; decorative-image context matters.
- A dynamic binding is not proof that a valid accessible value exists at runtime. Do not classify an unknown value as confirmed compliance or a confirmed violation solely because its value is unknown.
- If unresolved values prevent a detector from deciding, record the limitation through the existing scan-result contract or a minimally necessary extension. Keep manual-review/unknown states distinct from confirmed findings; do not introduce misleading violation counts.
- Continue reporting independently verifiable violations even when other values in the same template are unresolved.
- Treat custom components, directives, conditional rendering and cross-template references conservatively. Do not infer their rendered semantics without evidence.

### Per-detector, per-attribute resolution (approved 2026-12-09)

- Each detector declares which attributes it depends on for each element and how each binding kind maps to missing, known or unresolved for that attribute. Example for `image-text-alternative`: `alt="x"`, `[alt]="'x'"` and `[attr.alt]="'x'"` are known, `[attr.alt]="null"` is missing, and `[alt]="expr"` and `alt="{{ expr }}"` are unresolved.
- An unresolved value affects only the decisions that depend on that attribute. It never suppresses an unrelated definite violation on the same element, an ancestor or a descendant. For example, `<form [formGroup]="form">` must not suppress `form-control-name` findings inside the form.
- An unknown value is neither confirmed compliance nor a confirmed violation. It produces no finding and is not counted as clean coverage for that decision.
- The existing Razor heuristics are intentionally broad: any `@` value on an ancestor or descendant makes naming uncertain. They remain unchanged for `.cshtml`. The Angular route uses attribute-relevant uncertainty, and the difference is documented in the compatibility matrix.
- **Final decision (2026-12-09):** unresolved dynamic values never generate confirmed-violation diagnostics. Record relevant analysis limitations through the existing `ScanOutcome` mechanisms (`partial` with located `CoverageNotice`s, or explicit reasons) where practical. Do not change the `ScanOutcome` contract without approval and coordination with Bradley.

### 5.1 Control-flow metadata (approved 2026-12-09)

The adapter records each element's control-flow path from the template root. The scanner must distinguish these relationships:

| Relationship | Sources | Rendering assumption |
| --- | --- | --- |
| Mutually exclusive branches | `@if` / `@else if` / `@else`; `@switch` cases and `@default`; `@for` body vs `@empty`; `@defer` main vs `@placeholder` / `@loading` / `@error` | At most one branch in the same group renders at a time |
| Independent conditional blocks | Separate `@if` blocks; `*ngIf` without a locally resolved `else` | Any combination may render, including both or neither |
| Repeated elements | `@for`; `*ngFor` | Zero to many instances; one source element may produce several runtime elements |
| Reusable template fragments | `<ng-template>` (including `else`, outlet and component-input targets) | Zero to many instances, anywhere. Never assume a fragment is mutually exclusive with other content. |

Rules:

- Separate template scopes are not mutually exclusive unless the scanner proves exclusivity from the same control-flow group. Two elements are exclusive only when their paths diverge at different branches of one exclusive group.
- Element-local checks, such as `image-text-alternative`, report definite violations regardless of conditional or repeated context. Conditional rendering does not suppress a violation.
- Relationship checks report only what holds in every rendering in which the related elements appear. For example, `duplicate-id` reports a pair only when both elements share an identical control-flow path. It does not report exclusive pairs (they cannot coexist). Pairs that are independent, repeated or fragment-separated are unknown and not reported. `heading-order` must not compare across exclusive branches or treat a conditional heading as always present.
- Resolving `*ngIf="cond; else tpl"` against a local `#tpl` as an exclusive pair is a possible later enhancement. Until then, treat the target as a reusable fragment.

## 6. Implementation phases

Implement and verify each phase incrementally. Testing belongs in every phase, not only Phase 6. Consult the repository's existing `AGENTS.md`, applicable Copilot instructions and current source before making changes.

### Phase 0 — Repository analysis (investigation only)

**Objective:** Understand the current implementation and validate the integration approach.

- Inspect package/build configuration, extension activation, parsers, scanner dispatch, existing detectors, metadata, findings, diagnostic ranges, result storage and rescan paths.
- Identify existing tests, test commands, and CI requirements. Run the appropriate baseline checks where permitted and record actual results.
- Inventory every existing detector and identify dependencies on the HTML/Razor parser, source offsets, DOM relationships, attribute values and styles.
- Investigate Angular compiler version selection, module loading/bundling, Angular 18 syntax compatibility and dependency approval needs.
- Determine how Angular templates can be identified reliably in the target workspace, using authorized representative examples if available.
- Propose minimal file-level changes, integration contracts, test strategy, sequencing and risks. Flag any decision requiring Matthew's approval.

**Acceptance criteria:** Repository-specific assessment, baseline results (or explicit blockers), detector inventory, proposed integration design and implementation plan are available. No source or dependency changes during Phase 0. Stop for developer review before Phase 1.

### Phase 1 — Angular template identification

**Objective:** Route Angular external templates to the correct parser while preserving existing file support.

- Determine appropriate Angular workspace/project detection using actual repository and target application structure.
- Identify external templates using component template references and/or validated project conventions. Do not assume all `.html` files in a workspace are Angular templates or all Angular templates use `.component.html`.
- Consider nested/multiple Angular projects, unsaved current-file content and file classification changes where relevant.
- Preserve existing exclusions, HTML/Razor routes and unsupported-file handling.
- Establish explicit fallback or unknown classification behaviour when evidence is insufficient. Do not silently report unanalyzed files as clean.

**Approved classification order (2026-12-09):**

1. **Workspace configuration.** Read the nearest `angular.json` as data, never as executable code, to find Angular project roots and source roots. The configured `index` file stays on the HTML route.
2. **Explicit reference (strongest evidence).** Treat an `.html` file as an Angular template when a `.ts` file in an Angular project references it through `templateUrl`. Extract the reference statically from the text and resolve it relative to the `.ts` file.
3. **Filename convention (weaker evidence).** If no reference resolves, treat `*.component.html` under an Angular project source root as an Angular template.
4. **Unrecognized.** Any other `.html` file keeps the existing HTML route.

**Ambiguous syntax (final decision, 2026-12-09):** do not skip or reclassify an ordinary HTML file solely because it contains Angular-like syntax, such as binding attribute names, `{{ }}` or block syntax. Classification relies on project configuration and component template references. An unrecognized file with Angular-like syntax keeps the HTML route. This is a documented limitation: the HTML route can misread such syntax, as verified in Phase 0.

**Performance:** build the classification index once (at initialization or the first repository scan) and cache it. Update it incrementally when `angular.json` or `.ts` files are created, changed or deleted. A debounced automatic rescan performs only an in-memory lookup and never walks the workspace.

**Classification limitations to document:**

- `templateUrl` values built dynamically or resolved through path aliases are not followed.
- References are read from saved `.ts` files, so unsaved component edits are not reflected until saved.
- Files outside any Angular project fall back to the HTML route.
- An unrecognized `.html` file containing Angular-like syntax is scanned as ordinary HTML, so its findings may be unreliable.

**Acceptance criteria:** Representative Angular templates, ordinary HTML, Razor and excluded files route correctly in tests; ambiguous cases have documented behaviour; existing routing tests pass.

### Phase 2 — Angular parsing

**Objective:** Parse and traverse external templates with accurate original source locations.

- Add the approved compiler dependency and verify build, module loading and extension packaging as applicable.
- **Loading (strategy B):** at activation, start a dynamic `import()` of the compiler without blocking HTML/CSHTML registration or scanning. Store the loaded module so that `scanAccessibilityOutcome` stays synchronous and free of VS Code dependencies.
- While the compiler is loading, or if loading fails, Angular-classified files return an explicit non-clean outcome with a reason. HTML/CSHTML results are unaffected. Rescan open Angular documents once loading completes.
- **Final decision (2026-12-09):** an unavailable compiler returns `skipped` with an explicit reason. Unexpected execution errors remain `failed`, preserving the distinction between an unavailable dependency and a scanner failure. Report a loading failure once.
- **Dependency gate:** do not install the compiler until organizational dependency approval is recorded.
- Verify in Phase 2 whether type-only imports need a `resolution-mode` attribute under `Node16`.
- Use `parseTemplate()` without compiling or running the target application.
- Traverse native elements, attributes, property/attribute/event bindings, interpolation, structural directives (`*ngIf`, `*ngFor`), modern Angular 18 control flow (`@if`, `@for`, `@switch`, including applicable branches), and `ng-template` structures.
- Recognize custom components without assuming their runtime output.
- Preserve hierarchy, source spans and original text; avoid duplicate traversal/findings caused by structural directive desugaring.
- Handle compiler diagnostics, malformed input and unsupported constructs using explicit failed/partial/skipped outcomes as appropriate.

**Acceptance criteria:** Representative Angular 18 syntax parses and traverses correctly; nested elements are visited once as intended; diagnostic offsets map to original template text; malformed templates fail gracefully; existing tests pass.

### Phase 3 — Dynamic value handling

**Objective:** Supply detectors with reliable missing/known/unresolved value information.

- Implement the dynamic value policy in Section 5 using the Angular AST and existing scanner contracts.
- Handle literal bindings, interpolation, null/empty/boolean semantics and unresolved expressions conservatively.
- Preserve event and binding information needed by existing detectors without assuming dynamic handlers or values are valid.
- Add focused tests for each state, including attributes with conflicting or multiple sources where applicable.

**Acceptance criteria:** Static and literal values are evaluated correctly for supported contexts; unknown expressions remain unknown; dynamic bindings do not cause spurious missing-attribute findings; no application code executes; existing tests pass.

### Phase 4 — Existing detector compatibility

**Objective:** Achieve functional parity for existing rules wherever static Angular analysis permits.

- Use the Phase 0 inventory to evaluate every existing detector.
- **Final decision (2026-12-09):** enable narrow static `inline-text-contrast` analysis on the Angular route, subject to compatibility testing.
- **Fixtures (final decision, 2026-12-09):** use synthetic Angular 18 fixtures until authorized eApprovals templates are available.
- Reuse detector logic and WCAG metadata whenever possible. Adapt parser-dependent portions or introduce narrowly scoped helpers if justified.
- Evaluate static and dynamic semantics, control-flow boundaries, DOM relationships, custom components, and existing visual-rule limitations where applicable.
- Preserve existing rule IDs, severity and remediation contracts unless a justified change is approved.
- Maintain a compatibility matrix: detector ID/name, HTML/Razor baseline, Angular status (supported/partial/unsupported), reason, tests and limitations.
- Write equivalent positive and negative Angular fixtures for each compatible detector. Document intentional differences rather than forcing unsafe parity.

**Acceptance criteria:** Every existing detector has an explicit compatibility status; supported checks pass Angular tests; partial/unsupported checks are documented and not misrepresented; existing HTML/Razor regression tests pass. No new WCAG detectors are introduced.

### Phase 5 — Scanner integration

**Objective:** Make Angular scanning available within the existing extension workflow.

- Integrate with current-file and repository-wide scanning, automatic rescanning, findings storage and VS Code diagnostics.
- Verify source locations and source snippets against Angular template text.
- Ensure rescanning replaces stale findings and handles deleted/renamed files, parse errors and transitions between clean/partial/skipped states according to the existing lifecycle.
- Preserve per-file error isolation, exclusions and existing scanner behaviour.
- Confirm findings remain compatible with the current remediation integration contract. Coordinate any Angular-specific fix safety concerns with Bradley; do not implement his UI/AI responsibilities.

**Acceptance criteria:** Angular findings are produced, displayed and refreshed through existing scan entry points; stale diagnostics are handled correctly; one failing file does not prevent repository analysis; existing HTML/Razor workflows pass regression tests.

### Phase 6 — Testing and validation

**Objective:** Establish reliability for initial enterprise QA.

- Run full automated unit/integration tests, type checking, build and packaging checks available in the repository.
- Test equivalent HTML/Angular examples, known/dynamic/missing values, nested control flow, malformed templates, source offsets, multiple files and rescanning.
- Verify LF/CRLF and relevant Unicode source offsets where diagnostic ranges depend on them.
- Review false positives and false negatives, supported coverage and partial/skipped scan behaviour.
- Validate on authorized eApprovals Angular 18 files if accessible. Keep internal source and findings within approved workplace tools and repositories; use synthetic fixtures for committed tests unless otherwise authorized.
- Record exact validation results, limitations, blockers and remaining QA work for Amiya and Caleb.

**Acceptance criteria:** Available checks pass or failures are explicitly documented; coverage matrix is current; representative Angular scanning is validated (or access blockers are recorded); the implementation is ready for initial manual QA, not declared fully WCAG-compliant or approved for enterprise deployment.

## 7. Initial milestone and sequencing

By Thursday, December 10, 2026, the team expects Angular scanning to be implemented or actively being implemented. The following are proposed minimum and stretch targets, not a guarantee of full completion by that date.

**Minimum target:**

- Complete repository analysis and agree on the integration approach.
- Validate compiler integration and Angular template routing.
- Establish AST traversal and missing/known/unresolved value handling.
- Demonstrate at least one existing detector working end to end on an Angular template with an accurate finding location.

**Stretch target:**

- Adapt all statically compatible existing detectors.
- Integrate current-file, repository-wide and automatic rescanning.
- Establish Angular tests and preserve the existing regression suite.
- Begin authorized eApprovals validation.

If necessary, deliver a narrow vertical slice before broad detector adaptation. Record what is actually working, in progress or blocked. Do not sacrifice reliability or silently reduce coverage to meet the date.

**Approved sequencing (2026-12-09): `image-text-alternative` vertical slice first.**

1. Phase 1: classification and routing, with no compiler dependency required.
2. Phase 2: compiler loading, parsing and the adapter, including control-flow metadata, source locations and failure outcomes.
3. Phase 3: value resolution for the attributes that `image-text-alternative` depends on (`alt`, `aria-label`, `aria-labelledby`, `title`, and the exclusion attributes `hidden`, `aria-hidden` and `role`).
4. Phase 5 (slice only): the image finding appears through current-page scanning, repository scanning and automatic rescans, with an accurate range.
5. Phase 4 and the rest of Phase 5: adapt the remaining detectors using the Phase 0 matrix, then complete integration.

**Refinement (E1, approved 2026-12-09):** the existing scanning paths already pass the classification and compiler state to the scanner, so step 4 needs no Phase 5 code. It is delivered as Phase 4 step 4.1. Phase 4 then proceeds in reviewed steps (4.2–4.8), and the remaining Phase 5 scope is unchanged. The step breakdown, the three-valued notice policy (E3), presence semantics (E4), rule-specific exclusion (E5) and the reuse approach (E6) are recorded in `implementation-progress.md` Section 2.

## 8. Engineering and collaboration requirements

- Reuse before rewriting; compatibility before new coverage; accuracy before finding quantity.
- Follow repository conventions and keep changes focused. Avoid unrelated refactors, formatting churn and dependency upgrades.
- Do not execute untrusted target application code or load arbitrary workspace configuration as executable code.
- Review dependency licensing, security, provenance and package/runtime compatibility using approved organizational processes.
- Preserve supported HTML and Razor behaviour. Report skipped and partial scans transparently; absence of findings does not prove accessibility compliance.
- Keep tests close to each change and run relevant checks before claiming completion.
- Do not send OPS source code, secrets or sensitive data to unapproved services. Do not commit sensitive test fixtures or logs.
- Explain significant implementation decisions and trade-offs so Matthew can review and learn from them.
- Do not create commits, push, install unrelated dependencies or proceed to another phase without the developer's authorization.

## 9. GitHub Copilot workflow

Use the existing repository-wide instructions rather than duplicating them. In each new session, explicitly reference this plan and `implementation-progress.md`.

1. Read applicable agent instructions, this plan and the progress document.
2. Inspect current code and verify recorded state; do not assume the previous session's summary is correct.
3. Work only on the assigned phase. Explain the proposed changes, assumptions, trade-offs and validation approach before editing source.
4. Obtain developer approval for implementation and any material deviations from the approved plan.
5. Implement the agreed scope, add tests and run relevant checks.
6. Explain the result, list changed files, actual test outputs, limitations and unresolved questions.
7. Update `implementation-progress.md` with evidence and the next recommended step. Stop for review before starting another phase.

If this plan conflicts with current repository reality, security constraints or higher-priority instructions, surface the conflict and propose a resolution rather than silently proceeding.
