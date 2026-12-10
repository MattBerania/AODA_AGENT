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
| `workspace/projects/admin/src/app/panel.html` | Angular | `templateUrl` in `admin-panel.ts` |
| `workspace/nested/apps/widget/src/widget.component.html` | Angular | Convention inside the nested workspace's `widget` project |
| `workspace/src/index.html`, `workspace/projects/admin/src/index.html` | HTML | Application entry documents from `angular.json` |
| `workspace/src/app/commented-view.html` | HTML | Only referenced from comments, strings and a computed `templateUrl` |
| `workspace/src/assets/help.html` | HTML | Angular-like syntax without workspace evidence |
| `workspace/nested/tools/preview.component.html` | HTML | Convention name outside the nested project roots |
| `plain/page.component.html`, `plain/page.html` | HTML | No `angular.json` |
