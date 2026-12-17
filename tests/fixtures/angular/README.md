# Synthetic Angular 18 fixtures

Synthetic, non-confidential templates for Angular template identification and
detector tests (`tests/angularTemplates.test.cjs`). They model Angular 18 syntax
and project layout only; no file is copied from eApprovals. Nothing here is
built or executed.

| Path | Expected classification | Evidence |
| --- | --- | --- |
| `workspace/src/app/app.component.html` | Angular | `templateUrl` in `app.component.ts` |
| `workspace/src/app/approvals/summary-view.html` | Angular | `templateUrl` in `approval-summary.ts` (non-conventional names) |
| `workspace/src/app/legacy/archive.component.html` | Angular | Filename convention inside the `portal` project root |
| `workspace/src/app/gallery/gallery.component.html` | Angular | Filename convention. Contains one definite `image-text-alternative` finding (line 3) and one undecided check (`[attr.alt]="emptyText"`, line 7). |
| `workspace/src/app/interactions/interactions.component.html` | Angular | Filename convention. Phase 4.2 rules: `iframe-name` (line 2), `tabindex-positive` and `clickable-non-interactive` (line 4) and `aria-hidden-focusable` (line 6) findings; undecided `iframe-name` (line 3) and `aria-hidden-focusable` (line 7); a `(document:click)` span that is not reported (line 5). |
| `workspace/src/app/naming/naming.component.html` | Angular | Filename convention. Phase 4.3 rules: `empty-heading` (line 2), `button-name` (line 4) and `link-name` (lines 7 and 9) findings; undecided checks for interpolated text (line 3), a component's content (line 5), a bound `alt` (line 10), conditional content (line 11) and a bound `[hidden]` (line 12). |
| `workspace/src/app/forms/forms.component.html` | Angular | Filename convention. Phase 4.4 `form-control-name`: findings on lines 2, 7 and 10; labelled controls on lines 4 and 5; a hidden input (line 12) that is not checked; undecided checks for a bound `[id]` (line 8), a `mat-form-field` wrapper (line 9), a bound `aria-label` (line 11) and a conditional label (line 14). |
| `workspace/src/app/reports/reports.component.html` | Angular | Filename convention. Phase 4.5: `table-headers` finding (line 2) and `media-captions` finding (line 23); a table with a header and `@for` rows (line 5) and a captioned video (line 24) that are not reported; undecided checks for a conditional header (line 11), an Angular Material table (line 15), a bound track `[kind]` (line 25) and a conditional caption track (line 26). |
| `workspace/src/app/outline/outline.component.html` | Angular | Filename convention. Phase 4.6: `heading-order` finding (line 3) and `duplicate-id` finding (line 13); an exhaustive `@if`/`@else` heading group (line 8) and mutually exclusive ids (line 14) that are not reported; undecided checks for a conditional preceding heading (line 7), component content between headings (line 11), an id repeated by `@for` (line 15) and a dynamic id (line 16). |
| `workspace/src/app/status/status.component.html` | Angular | Filename convention. Phase 4.7 `inline-text-contrast`: findings on lines 2, 4 (a bound `[style.color]` literal) and 8 (unrelated bindings); sufficient contrast (line 3), a removed colour (line 13) and a paragraph with a child element (line 14) that are not reported; undecided checks for a bound colour (line 5), interpolated text (line 6), a bound `[hidden]` (line 7), an `[ngStyle]` background (line 9) and a bound ancestor opacity (line 11). |
| `workspace/src/app/replies/replies.component.html` | Angular | Filename convention. Phase 4.8: native `<template>` content (lines 4–8) is inert, so its `<img>`, `id="summary"` and `<label for="query">` are not analyzed; a `form-control-name` finding (line 11) because the only label is inert; a `<style>` (line 1) that keeps contrast from being evaluated, reported as one notice on line 9 covering 2 paragraphs. |
| `workspace/projects/admin/src/app/panel.html` | Angular | `templateUrl` in `admin-panel.ts` |
| `workspace/nested/apps/widget/src/widget.component.html` | Angular | Convention inside the nested workspace's `widget` project |
| `workspace/src/index.html`, `workspace/projects/admin/src/index.html` | HTML | Application entry documents from `angular.json` |
| `workspace/src/app/commented-view.html` | HTML | Only referenced from comments, strings and a computed `templateUrl` |
| `workspace/src/assets/help.html` | HTML | Angular-like syntax without workspace evidence |
| `workspace/nested/tools/preview.component.html` | HTML | Convention name outside the nested project roots |
| `plain/page.component.html`, `plain/page.html` | HTML | No `angular.json` |

These files are automated regression fixtures; do not edit them for manual testing. Run `npm run manual:workspace` (or the **Run OPS AODA Agent (manual Angular copy)** launch configuration) to recreate a disposable copy outside the repository at `%TEMP%\ops-aoda-manual`.

The expected results in `scripts/acceptance/edh-runner.cjs` (`npm run acceptance:angular`) describe these fixtures. Update them when a fixture changes; see `docs/angular/acceptance-testing.md`.
