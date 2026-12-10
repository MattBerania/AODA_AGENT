const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { scanAccessibilityOutcome } = require('../dist/accessibility/scanner.js');

const fileUri = 'file:///repo/workspace/src/app/demo.component.html';
const template = { kind: 'angular', evidence: 'templateUrl', source: '/repo/workspace/src/app/demo.component.ts' };
const COVERAGE = 'Angular templates are currently checked for image-text-alternative only. Other checks are not yet available for Angular templates.';
let ready;

// The real compiler parses every template; nothing is mocked.
before(async () => {
  const ng = await import('@angular/compiler');
  ready = { status: 'ready', compiler: ng, version: ng.VERSION.full };
});

const scan = (source) => scanAccessibilityOutcome(source, fileUri, { template, angularCompiler: ready });
const scanHtml = (source) => scanAccessibilityOutcome(source, fileUri);

/** Offset of a zero-based line and UTF-16 character, treating \r\n, \r and \n as line breaks. */
function offset(source, line, character) {
  const starts = [0];
  for (let index = 0; index < source.length; index++) {
    if (source[index] === '\r' && source[index + 1] === '\n') index++;
    if (source[index] === '\r' || source[index] === '\n') starts.push(index + 1);
  }
  return starts[line] + character;
}
const text = (source, range) =>
  source.slice(offset(source, range.startLine, range.startCharacter), offset(source, range.endLine, range.endCharacter));

/** Findings and decision notices as source text. The file-level coverage notice is checked and omitted. */
function describe(source) {
  const outcome = scan(source);
  assert.equal(outcome.status, 'partial', source);
  assert.deepEqual(outcome.notices[0], { message: COVERAGE, range: { startLine: 0, startCharacter: 0, endLine: 0, endCharacter: 0 } });
  return {
    findings: outcome.issues.map((issue) => [issue.ruleId, text(source, issue.range)]),
    notices: outcome.notices.slice(1).map((notice) => [text(source, notice.range), notice.message]),
  };
}
const startTag = (source) => /<img\b[^>]*>/i.exec(source)[0];
const notice = (cause) => `Image Text Alternative not checked: depends on the runtime value of ${cause}.`;

test('definite missing text alternatives are findings at the image start tag', () => {
  for (const source of [
    '<img src="a.png">',
    '<img [src]="url">',
    '<IMG SRC="a.png">',
    // A literal null or undefined attribute binding removes the attribute, overriding the static one.
    '<img [attr.alt]="null">',
    '<img alt="Logo" [attr.alt]="undefined">',
    // Blank naming attributes do not name the image.
    '<img aria-label="  " title="">',
    '<img [attr.aria-label]="\'\'" [attr.title]="null">',
    // Literal values that do not exclude the image.
    '<img [hidden]="false">',
    '<img [attr.aria-hidden]="\'false\'" role="img">',
    '<div aria-hidden="false"><img src="a.png"></div>',
  ]) {
    assert.deepEqual(describe(source), { findings: [['image-text-alternative', startTag(source)]], notices: [] }, source);
  }
});

test('present alternatives, names and exclusions produce neither a finding nor a notice', () => {
  for (const source of [
    '<img alt="">',
    '<img alt>',
    '<img alt="Logo">',
    // A property binding always writes alt, even when its value is unknown.
    '<img [alt]="caption">',
    '<img [alt]="null">',
    '<img alt="{{ caption }}">',
    '<img bind-alt="caption">',
    '<img [attr.alt]="\'Logo\'">',
    '<img aria-label="Logo">',
    '<img [attr.aria-labelledby]="\'heading\'">',
    '<img title="Logo">',
    '<img hidden>',
    '<img [hidden]="true">',
    '<div hidden><img></div>',
    '<section aria-hidden="true"><div><img></div></section>',
    '<img role="presentation">',
    '<img role="none">',
    '<img [attr.role]="\'none\'">',
    // An unresolved value that cannot change the verdict is not reported.
    '<img [hidden]="collapsed" alt="Logo">',
    '<div [hidden]="closed"><img alt="x"></div>',
    '<img [alt]="caption" [attr.aria-hidden]="hide">',
    // A definite exclusion beats an unresolved value.
    '<div hidden><img [attr.alt]="altText"></div>',
    // Components and SVG images are not HTML images.
    '<app-image [src]="url"></app-image>',
    '<svg><image href="a.png"></image></svg>',
  ]) {
    assert.deepEqual(describe(source), { findings: [], notices: [] }, source);
  }
});

test('unresolved values that affect the verdict produce one notice at the image start tag', () => {
  for (const [source, cause] of [
    ['<img [attr.alt]="altText">', '[attr.alt]="altText"'],
    ['<img [alt]>', '[alt]'],
    ['<img [alt]="">', '[alt]=""'],
    ['<img [attr.aria-label]="label">', '[attr.aria-label]="label"'],
    ['<img [title]="tooltip">', '[title]="tooltip"'],
    ['<img [hidden]="collapsed">', '[hidden]="collapsed"'],
    ['<img [attr.role]="imageRole">', '[attr.role]="imageRole"'],
    ['<div [attr.aria-hidden]="hide"><img></div>', '[attr.aria-hidden]="hide" on <div>'],
    // Conflicting sources cite each of them.
    ['<img [alt]="caption" [attr.alt]="null">', '[alt]="caption" and 1 more'],
    ['<img [attr.alt]="altText" [attr.aria-label]="label">', '[attr.alt]="altText" and 1 more'],
    ['<img\n  [attr.alt]="first ||\n    second">', '[attr.alt]="first || second"'],
    [`<img [attr.alt]="${'a'.repeat(70)}">`, `[attr.alt]="${'a'.repeat(47)}…`],
    // Expressions are never evaluated.
    ['<img [attr.alt]="process.exit(1)">', '[attr.alt]="process.exit(1)"'],
  ]) {
    assert.deepEqual(describe(source), { findings: [], notices: [[startTag(source), notice(cause)]] }, source);
  }
});

test('unrelated dynamic attributes and events never suppress a definite finding', () => {
  const source = '<form [formGroup]="form" (ngSubmit)="save()"><div [class.active]="on" [ngClass]="classes" (click)="open()">' +
    '<img [src]="url" (load)="loaded()" [style.width.px]="width" [class.wide]="wide"></div></form>';
  assert.deepEqual(describe(source), { findings: [['image-text-alternative', startTag(source)]], notices: [] });
});

test('images are checked once in every branch, loop and fragment', () => {
  const names = ['if', 'elseif', 'else', 'for', 'empty', 'case', 'default', 'defer', 'placeholder',
    'ngif', 'ngfor', 'template', 'container', 'fallback'];
  const source = [
    '@if (a) { <img src="if.png"> } @else if (b) { <img src="elseif.png"> } @else { <img src="else.png"> }',
    '@for (x of xs; track x) { <img src="for.png"> } @empty { <img src="empty.png"> }',
    "@switch (mode) { @case ('a') { <img src=\"case.png\"> } @default { <img src=\"default.png\"> } }",
    '@defer { <img src="defer.png"> } @placeholder { <img src="placeholder.png"> }',
    '<img *ngIf="show" src="ngif.png"><img *ngFor="let item of items" src="ngfor.png">',
    '<ng-template #tpl><img src="template.png"></ng-template>',
    '<ng-container *ngIf="x"><img src="container.png"></ng-container>',
    '<ng-content><img src="fallback.png"></ng-content>',
  ].join('\n');
  const expected = names.map((name) => ['image-text-alternative',
    name === 'ngif' ? '<img *ngIf="show" src="ngif.png">'
      : name === 'ngfor' ? '<img *ngFor="let item of items" src="ngfor.png">'
      : `<img src="${name}.png">`]);
  assert.deepEqual(describe(source), { findings: expected, notices: [] });
});

test('finding and notice ranges are exact with CRLF, surrogate pairs and multi-line start tags', () => {
  const source = '<p>😀 <img [attr.alt]="a"></p>\r\n<div>\r\n  <img\r\n    src="a.png"\r\n    class="x">\r\n</div>';
  const outcome = scan(source);
  assert.deepEqual(outcome.issues.map((issue) => issue.range), [{ startLine: 2, startCharacter: 2, endLine: 4, endCharacter: 14 }]);
  assert.equal(text(source, outcome.issues[0].range), '<img\r\n    src="a.png"\r\n    class="x">');
  assert.deepEqual(outcome.notices[1].range, { startLine: 0, startCharacter: 6, endLine: 0, endCharacter: 26 });
  assert.equal(text(source, outcome.notices[1].range), '<img [attr.alt]="a">');
});

test('static markup gives the same image findings on the HTML and Angular routes', () => {
  const only = (outcome) => outcome.issues.filter((issue) => issue.ruleId === 'image-text-alternative');
  const corpus = [
    '<img src="a.png">',
    '<img src=a.png>',
    '<img src="a.png"/>',
    '<IMG SRC="a.png">',
    '<img alt="">',
    '<img alt>',
    '<img alt="a" alt="b">',
    '<img aria-label="  " title="">',
    '<img aria-labelledby="h1">',
    '<img title="Logo">',
    '<img hidden>',
    '<div hidden><span><img></span></div>',
    '<div aria-hidden="true"><img></div>',
    '<div aria-hidden="false"><img></div>',
    '<img aria-hidden=" TRUE ">',
    '<img role="presentation">',
    '<img role=" None ">',
    '<img role="img">',
    '<p>one <img src="a.png"> two <img src="b.png" alt="b"></p>',
    '<table><tr><td><img src="a.png"></td></tr></table>',
    '<ul>\r\n  <li><img\r\n    src="a.png"></li>\r\n</ul>',
    '<p>😀😀 <img src="a.png"></p>',
    '<svg><image href="a.png"></image></svg>',
  ];
  for (const source of corpus) {
    const html = only(scanHtml(source));
    assert.deepEqual(only(scan(source)), html, source);
  }
  // At least one corpus entry must actually produce a finding on both routes.
  assert.ok(corpus.filter((source) => only(scanHtml(source)).length > 0).length >= 8);

  // Documented difference: Razor server-control exclusions (runat, asp-*) apply only to the HTML/Razor route.
  for (const source of ['<div runat="server"><img src="a.png"></div>', '<img src="a.png" asp-append-version="true">']) {
    assert.deepEqual(only(scanHtml(source)), [], source);
    assert.equal(only(scan(source)).length, 1, source);
  }
});

test('Angular outcomes stay partial while detectors are adapted; unadapted rules are not reported', () => {
  const prefix = 'Angular component template (referenced by templateUrl in demo.component.ts). Static analysis completed for ' +
    'image-text-alternative. Other checks are not yet available for Angular templates, so coverage is incomplete.';
  // A clean template is still partial: completed static analysis is not full coverage.
  const clean = '<main><h1>Title</h1></main>';
  assert.deepEqual(scan(clean), {
    status: 'partial', issues: [], reason: prefix,
    notices: [{ message: COVERAGE, range: { startLine: 0, startCharacter: 0, endLine: 0, endCharacter: 0 } }],
  });
  assert.equal(scan('<img [attr.alt]="a">').reason, `${prefix} 1 check depends on runtime values and was not decided.`);
  assert.equal(scan('<img [attr.alt]="a"><img [hidden]="h">').reason, `${prefix} 2 checks depend on runtime values and were not decided.`);

  // Rules not yet adapted run on the HTML route only.
  const unadapted = '<button></button><div id="a"></div><div id="a"></div><h1></h1>';
  assert.ok(scanHtml(unadapted).issues.length >= 3);
  assert.deepEqual(scan(unadapted).issues, []);

  // Findings use the same rule metadata and message as the HTML route.
  const [angular] = scan('<img src="a.png">').issues;
  const [html] = scanHtml('<img src="a.png">').issues;
  assert.deepEqual(angular, html);
});
