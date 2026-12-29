# Angular acceptance testing in an Extension Development Host

`npm run acceptance:angular` runs an opt-in acceptance check of Angular scanning
inside a real VS Code Extension Development Host. It is separate from
`npm test`, needs no extra dependencies and asserts results, not timings.

## What it verifies

The runner (`scripts/acceptance/edh-runner.cjs`) drives the real extension,
not a simulated VS Code API:

- extension activation, the `angular.json`/`templateUrl` classification index
  and Angular compiler loading;
- **OPS AODA: Scan Current Page** outcomes (`analyzed` or `partial`), findings,
  coverage notices and Problems diagnostics;
- automatic (debounced) rescans after editor edits, including transitions
  between `analyzed` and `partial`;
- native `<template>` content and the consolidated stylesheet notice, through
  edits to `replies.component.html`;
- **OPS AODA: Scan Repository** totals, the partially analyzed and "could not
  process" file lists, HTML routing of entry pages, and regression counts;
- file and folder renames and deletions, both in VS Code (`WorkspaceEdit`, as
  the Explorer does) and outside it (Node's `fs`, as git or a terminal does),
  including the cancellation of a pending automatic rescan (Phase 5 S1);
- `ScannerIntegration.verifyFinding` on a real applied edit (Phase 5 S4).

Edits are unsaved buffer edits that are reverted, and the run fails if any
document is left modified. The rename and delete checks change only the
disposable copy, after the repository checks.

It does not verify how notifications, the Problems panel or the sidebar look,
or a live Copilot fix. Those still need a person (see Section 8 of
[`implementation-progress.md`](implementation-progress.md)).

### Checks and their origin

The run has 26 checks. Checks 1–17 and 26 correspond one-to-one to the
temporary harness used for the Phase 4.8 acceptance run on 2026-12-11
(18 checks). No check was combined or removed. Five were renamed, and two were
made stricter. Checks 18–24 were added for Phase 5 S1 and check 25 for Phase 5 S4
on 2026-12-17.

| # | Check | Temporary harness (2026-12-11) | Difference |
| --- | --- | --- | --- |
| 1 | extension loaded | extension present | Renamed; reads the extension id from `package.json` |
| 2 | archive: analyzed, no findings or Problems | S1 | — |
| 3 | archive + `<img [attr.alt]>` (automatic rescan) | S2 auto rescan | — |
| 4 | archive + `<img [attr.alt]>`: explicit scan of the edited buffer | S2 explicit scan after edit | Stricter: the whole result (status, reason, findings, notices) must equal the automatic rescan's, for the current unsaved version (the original checked the status only) |
| 5 | archive: undo returns to analyzed | S2 undo | — |
| 6 | gallery: partial with a finding, no file-level notice | S3 | — |
| 7 | replies: inert native `<template>`, stylesheet notice | S4 | — |
| 8 | replies: delete `<style>` | S5a | — |
| 9 | replies: label added on line 11 | S5b | — |
| 10 | replies: `<template>` to `<ng-template>` | S5c | — |
| 11 | replies: undo restores the baseline | S5 revert | — |
| 12 | repository: totals | S6 totals | — |
| 13 | repository: partially analyzed files | S6 partial list | — |
| 14 | repository: files that could not be processed | S6 could-not-process list | — |
| 15 | repository: partial files keep notices and the reason | S6 reasons and notices | — |
| 16 | repository: entry pages and unidentified HTML stay on the HTML route | S6 HTML-route files | Stricter: each file's rule IDs instead of "analyzed"; `help.html` moved here from S7 |
| 17 | repository: regression findings | S7 regressions | `help.html` is checked in #16 instead |
| 18 | rename file (VS Code): Problems for the old path are removed | — | Added 2026-12-17 (Phase 5 S1) |
| 19 | rename folder (VS Code): files beneath it lose their Problems; other folders keep theirs | — | Added 2026-12-17 |
| 20 | delete file outside VS Code: the watcher removes its Problems | — | Added 2026-12-17 |
| 21 | delete folder outside VS Code: files beneath it lose their Problems | — | Added 2026-12-17 |
| 22 | pending rescan cancelled by a delete in VS Code | — | Added 2026-12-17; revised 2026-12-23. Whether the rescan was pending is established from events, not wall-clock time (see below). Then requires 0 publications, no current snapshot and 0 Problems for the deleted URI |
| 23 | delete outside VS Code during a pending rescan: no result remains | — | Added 2026-12-17. Watcher latency decides whether the rescan is cancelled or published and then removed, so only the final state is asserted. The report shows the number of publications (0 means cancelled) |
| 24 | rename the active page during a pending rescan: old path removed, new path rescanned | — | Added 2026-12-17. Timed like #22 with the rename event; the renamed document's own scan must still run |
| 25 | verifyFinding: a genuine fix in a partial template is resolved, and nothing is published | — | Added 2026-12-17 (Phase 5 S4). Calls the exported `ScannerIntegration.verifyFinding` after a real `WorkspaceEdit` adds an `alt` to `gallery.component.html`'s image (the template stays partial). Requires `resolved` at the confirmed version with no review flags, and the latest scan and Problems unchanged by the call. Runs before checks 18–24, which rename the gallery template |
| 26 | no document left modified | disposable copy left unsaved | Renamed (was #18). The temporary run also compared the copy with the fixtures afterwards; now each run uses a fresh copy that is deleted, and this check makes the run fail if any edit stays unsaved or unreverted |

**How check 22 establishes a pending rescan (revised 2026-12-23).** The first
version treated "delete event within 400 ms of the last change" as proof that
the rescan was pending. In practice that rule decided the result on VS Code's
delete latency, not on scanner behaviour. A timeline probe in the real host
showed why:
- VS Code's delete pipeline (`onWillDeleteFiles`, a contentless "no longer
  dirty" change, the disk delete, then `onDidDeleteFiles`) took 190–280 ms when
  warm and 735 ms on the first delete of a session.
- A debounced rescan that becomes due during that time either publishes first
  (the precondition was never established) or stays queued behind the delete
  event in a busy extension host (still pending, but more than 400 ms after the
  last change).

On the original check, 1 run in 3 failed (990 ms, 1 publication), and the other
two passed at 371 and 378 ms.

The check now:
1. Warms the pipeline by creating and deleting a scratch file through
   `WorkspaceEdit`.
2. Makes an unsaved edit, which invalidates results and schedules the rescan,
   then deletes the file through `WorkspaceEdit`.
3. Records the state in its own `onDidDeleteFiles` listener. The scanner's
   listener, registered at activation, has already handled the same event in
   the same dispatch, and a debounced rescan of the open, active page always
   publishes when it runs. So zero publications, no editor switch, and the
   document still open and active at that moment mean the rescan was still
   pending when the scanner processed the delete.
4. Waits well past the debounce, then requires 0 publications, no current
   snapshot and 0 Problems for the deleted URI.

If the rescan ran first, the attempt is reported as "precondition not
established" and repeated on a fresh file, up to three files. It is never
counted as cancelled.

Two limitations:
- This check cannot tell which mechanism cancelled the rescan. VS Code closes
  the deleted file's editor, so the scanner's removal listener, its close
  handler, the timer's open/active guard and the editor-change rescheduling
  all prevent a stale publication. The removal listener on its own is covered
  by `npm test` and by check 23, where the deleted buffer stays open.
- Check 24 (rename) still uses the wall-clock rule and can fail on a heavily
  loaded machine with a message showing the measured gap. Treat such a failure
  as "pending state not reproduced", not as a lifecycle defect, and rerun.

A failed run also reports a "harness error" row if a scenario throws. That row
is not counted as a check when every scenario completes.

## Running it

From the repository root, with VS Code installed and closed or open (the run
uses its own profile, so an open VS Code window is not affected):

```powershell
npm run acceptance:angular
```

The command builds the extension, then `scripts/acceptance-angular.cjs`:

1. Finds VS Code: `OPS_AODA_VSCODE` if set, otherwise the default Windows
   installation (`%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe` or
   `%ProgramFiles%\Microsoft VS Code\Code.exe`). On macOS or Linux, set
   `OPS_AODA_VSCODE` to the VS Code executable.
2. Creates a temporary directory (`%TEMP%\ops-aoda-acceptance-*`) holding a
   fresh disposable copy of the fixtures (the same copy that
   `npm run manual:workspace` makes), an isolated user-data directory and an
   empty extensions directory.
3. Launches VS Code with this repository as the development extension, all
   other extensions disabled and workspace trust off, and waits up to five
   minutes.
4. Prints one `PASS`/`FAIL` line per check (with expected and actual values on
   failure) and exits with code 0 only when every check passes.
5. Deletes the temporary directory. Pass `--keep` to keep it for debugging:
   `npm run build && node scripts/acceptance-angular.cjs --keep`.

The run never touches the tracked fixtures or the manual copy at
`%TEMP%\ops-aoda-manual`.

If VS Code is updating, the host may exit without a report; retry after the
update.

## Maintaining the expected results

All expected values are in the `EXPECTED` object at the top of
`scripts/acceptance/edh-runner.cjs`, with one-based line numbers as shown in the
editor. They describe the synthetic fixtures in `tests/fixtures/angular` and
`tests/fixtures/legacy`, so update them when:

- a fixture changes or is added (the repository totals, partial list and
  finding counts change);
- a detector, notice wording or outcome rule changes intentionally.

Before changing an expected value:

1. Confirm the change is intended and that `npm test` asserts the same
   behaviour through the scanner (`tests/angularTemplates.test.cjs` checks every
   fixture's findings and notices). The acceptance run complements those tests;
   it should not be the only evidence of a behaviour.
2. Update `EXPECTED` and keep each scenario's edits valid for the fixture
   (line numbers in `replies.component.html` are used by the edits too).
3. Run `npm run acceptance:angular` and check that the new values pass.

Do not loosen a check to make a failing run pass. A failure that the scanner
tests do not reproduce usually points at the extension integration
(classification, compiler loading, rescans or diagnostics) and should be
investigated.
