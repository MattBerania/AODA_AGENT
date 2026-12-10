const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { scanAccessibilityOutcome } = require('../dist/accessibility/scanner.js');
const { getRule } = require('../dist/accessibility/rules.js');

const fileUri = 'file:///repo/workspace/src/app/demo.component.html';
const template = { kind: 'angular', evidence: 'templateUrl', source: '/repo/workspace/src/app/demo.component.ts' };
const CHECKS = 'image-text-alternative, iframe-name, tabindex-positive, aria-hidden-focusable, clickable-non-interactive';
const ADAPTED = CHECKS.split(', ');
const COVERAGE = `Angular templates are currently checked for ${CHECKS} only. Other checks are not yet available for Angular templates.`;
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
  // The clickable div is itself a definite clickable-non-interactive finding.
  assert.deepEqual(describe(source), { findings: [
    ['clickable-non-interactive', '<div [class.active]="on" [ngClass]="classes" (click)="open()">'],
    ['image-text-alternative', startTag(source)],
  ], notices: [] });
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
    `${CHECKS}. Other checks are not yet available for Angular templates, so coverage is incomplete.`;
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

/** One rule's findings (start-tag text) and notices ([start-tag text, cause]) on the Angular route. */
function forRule(source, ruleId) {
  const outcome = scan(source);
  assert.equal(outcome.status, 'partial', source);
  const prefix = `${getRule(ruleId).title} not checked: depends on the runtime value of `;
  return {
    findings: outcome.issues.filter((issue) => issue.ruleId === ruleId).map((issue) => text(source, issue.range)),
    notices: outcome.notices.slice(1).filter((notice) => notice.message.startsWith(prefix))
      .map((notice) => [text(source, notice.range), notice.message.slice(prefix.length, -1)]),
  };
}
const startTagOf = (source, tagName) => new RegExp(`<${tagName}\\b[^>]*>`, 'i').exec(source)[0];

/**
 * Rows are a source, or [source, tag] when the checked element is not the default tag.
 * Notice rows are [source, cause] or [source, cause, tag].
 */
function check(ruleId, defaultTag, { finding = [], clean = [], notice = [] }) {
  for (const row of finding) {
    const [source, tag = defaultTag] = Array.isArray(row) ? row : [row];
    assert.deepEqual(forRule(source, ruleId), { findings: [startTagOf(source, tag)], notices: [] }, source);
  }
  for (const source of clean) assert.deepEqual(forRule(source, ruleId), { findings: [], notices: [] }, source);
  for (const [source, cause, tag = defaultTag] of notice) {
    assert.deepEqual(forRule(source, ruleId), { findings: [], notices: [[startTagOf(source, tag), cause]] }, source);
  }
}

test('iframe-name: missing names are findings; names, roles and exclusions are not; dynamic names are notices', () => {
  check('iframe-name', 'iframe', {
    finding: [
      '<iframe src="a.html"></iframe>',
      '<iframe [src]="url"></iframe>',
      '<iframe title="  " aria-label=""></iframe>',
      // The binding overrides the static title and removes it.
      '<iframe title="Map" [attr.title]="null"></iframe>',
      '<iframe role="region" [attr.role]="null"></iframe>',
      '<div aria-hidden="false"><iframe></iframe></div>',
      '<iframe [hidden]="false"></iframe>',
      // Unrelated dynamic bindings do not suppress the finding.
      '<iframe [src]="url" [class.wide]="wide" (load)="loaded()" [style.height.px]="h"></iframe>',
    ],
    clean: [
      '<iframe title="Map"></iframe>',
      '<iframe [title]="\'Map\'"></iframe>',
      '<iframe [attr.aria-label]="\'Map\'"></iframe>',
      '<iframe aria-labelledby="map-heading"></iframe>',
      // Any role skips the rule (HTML parity), including an empty one.
      '<iframe role="presentation"></iframe>',
      '<iframe role=""></iframe>',
      '<iframe [attr.role]="\'region\'"></iframe>',
      '<iframe hidden></iframe>',
      '<iframe [hidden]="true"></iframe>',
      '<section aria-hidden="true"><iframe></iframe></section>',
      // A definite decision makes the unresolved title irrelevant.
      '<iframe [title]="frameTitle" role="none"></iframe>',
      '<div hidden><iframe [title]="frameTitle"></iframe></div>',
    ],
    notice: [
      ['<iframe [title]="frameTitle"></iframe>', '[title]="frameTitle"'],
      ['<iframe [attr.aria-label]="label"></iframe>', '[attr.aria-label]="label"'],
      ['<iframe [attr.role]="frameRole"></iframe>', '[attr.role]="frameRole"'],
      ['<iframe [role]="\'region\'"></iframe>', '[role]="\'region\'"'],
      ['<div [hidden]="collapsed"><iframe></iframe></div>', '[hidden]="collapsed" on <div>'],
      ['<iframe [title]="t" [attr.aria-label]="l"></iframe>', '[title]="t" and 1 more'],
    ],
  });
});

test('tabindex-positive: literal values are resolved through native tabIndex semantics', () => {
  check('tabindex-positive', 'div', {
    finding: [
      '<div tabindex="3"></div>',
      '<div tabindex=" 2 "></div>',
      '<div [attr.tabindex]="4"></div>',
      '<div [attr.tabindex]="\'5\'"></div>',
      // [tabindex] binds the tabIndex property, whose setter always writes the attribute.
      '<div [tabindex]="6"></div>',
      '<div [tabIndex]="\'7\'"></div>',
      '<div tabindex="{{ 8 }}"></div>',
      '<div tabindex="1" [attr.tabindex]="2"></div>',
      '<div [attr.tabindex]="\'1\'" [tabIndex]="1"></div>',
      ['<app-widget tabindex="3"></app-widget>', 'app-widget'],
      // aria-hidden and presentation roles do not remove an element from the focus order (Angular route only).
      '<div aria-hidden="true" tabindex="1"></div>',
      ['<section aria-hidden="true"><span tabindex="1"></span></section>', 'span'],
      '<div role="presentation" tabindex="1"></div>',
      '<div [class.x]="on" (click)="go()" role="button" tabindex="9"></div>',
    ],
    clean: [
      '<div tabindex="0"></div>',
      '<div tabindex="-1"></div>',
      '<div tabindex="abc"></div>',
      '<div tabindex="+1"></div>',
      '<div tabindex=""></div>',
      '<div [tabIndex]="0"></div>',
      '<div [tabIndex]="-1"></div>',
      '<div [attr.tabindex]="null"></div>',
      '<div tabindex="3" [attr.tabindex]="null"></div>',
      '<div hidden tabindex="3"></div>',
      '<div hidden><span tabindex="2"></span></div>',
      '<div [hidden]="h" tabindex="0"></div>',
    ],
    notice: [
      ['<div [tabIndex]="order"></div>', '[tabIndex]="order"'],
      ['<div [attr.tabindex]="order"></div>', '[attr.tabindex]="order"'],
      // Literals whose integer conversion is not modelled stay unresolved.
      ['<div [tabIndex]="1.5"></div>', '[tabIndex]="1.5"'],
      ['<div [tabIndex]="true"></div>', '[tabIndex]="true"'],
      ['<div [tabIndex]="null"></div>', '[tabIndex]="null"'],
      ['<app-widget [tabIndex]="3"></app-widget>', '[tabIndex]="3"', 'app-widget'],
      ['<div [hidden]="h" tabindex="2"></div>', '[hidden]="h"'],
      ['<div [attr.tabindex]="1" [tabIndex]="2"></div>', '[attr.tabindex]="1" and 1 more'],
    ],
  });
  // Messages quote the resolved value, as the HTML route quotes the trimmed attribute.
  assert.equal(scan('<div [tabIndex]="\'07\'"></div>').issues[0].message.split('. ')[0], 'Element uses positive tabindex="7"');
  assert.equal(scan('<div tabindex=" 2 "></div>').issues[0].message, scanHtml('<div tabindex=" 2 "></div>').issues[0].message);
});

test('aria-hidden-focusable: own aria-hidden plus tabindex or native focusability', () => {
  check('aria-hidden-focusable', 'button', {
    finding: [
      '<button aria-hidden="true">x</button>',
      '<button aria-hidden=" TRUE ">x</button>',
      '<button [attr.aria-hidden]="true">x</button>',
      '<button [attr.aria-hidden]="\'true\'">x</button>',
      '<button aria-hidden="true" [disabled]="false">x</button>',
      '<button aria-hidden="true" disabled tabindex="0">x</button>',
      ['<select aria-hidden="true"></select>', 'select'],
      ['<textarea aria-hidden="true"></textarea>', 'textarea'],
      ['<iframe aria-hidden="true"></iframe>', 'iframe'],
      ['<input aria-hidden="true">', 'input'],
      ['<input [type]="\'text\'" aria-hidden="true">', 'input'],
      ['<a href="/x" aria-hidden="true">x</a>', 'a'],
      ['<a [href]="url" aria-hidden="true">x</a>', 'a'],
      // RouterLink writes href on anchors; it only adds evidence of an href.
      ['<a routerLink="/x" aria-hidden="true">x</a>', 'a'],
      ['<a [routerLink]="\'/x\'" aria-hidden="true">x</a>', 'a'],
      ['<a href="/x" [routerLink]="link" aria-hidden="true">x</a>', 'a'],
      ['<div aria-hidden="true" tabindex="0"></div>', 'div'],
      ['<div aria-hidden="true" [tabIndex]="0"></div>', 'div'],
      // Unrelated dynamic bindings do not suppress the finding.
      '<button aria-hidden="true" [class.on]="on" (focus)="f()" [attr.data-id]="id">x</button>',
    ],
    clean: [
      '<button aria-hidden="false">x</button>',
      '<button>x</button>',
      '<button aria-hidden="true" disabled>x</button>',
      '<button aria-hidden="true" [disabled]="true">x</button>',
      '<button aria-hidden="true" tabindex="-1">x</button>',
      '<button aria-hidden="true" [tabIndex]="-1">x</button>',
      '<button aria-hidden="true" [attr.aria-hidden]="null">x</button>',
      '<input type="hidden" aria-hidden="true">',
      '<input [type]="\'hidden\'" aria-hidden="true">',
      '<a aria-hidden="true">x</a>',
      '<a [routerLink]="null" aria-hidden="true">x</a>',
      '<div aria-hidden="true"></div>',
      '<button hidden aria-hidden="true">x</button>',
      // Ancestor aria-hidden is not this rule's subject (HTML parity); ancestor hidden excludes (Angular route only).
      '<div aria-hidden="true"><button>x</button></div>',
      '<div hidden><button aria-hidden="true">x</button></div>',
    ],
    notice: [
      ['<button [attr.aria-hidden]="hide">x</button>', '[attr.aria-hidden]="hide"'],
      ['<button [aria-hidden]="\'true\'">x</button>', '[aria-hidden]="\'true\'"'],
      ['<button aria-hidden="true" [disabled]="busy">x</button>', '[disabled]="busy"'],
      ['<button aria-hidden="true" [hidden]="h">x</button>', '[hidden]="h"'],
      ['<input aria-hidden="true" [type]="kind">', '[type]="kind"', 'input'],
      ['<a aria-hidden="true" [routerLink]="link">x</a>', '[routerLink]="link"', 'a'],
      ['<a aria-hidden="true" [attr.href]="url">x</a>', '[attr.href]="url"', 'a'],
      // disabled is not a native property of anchors, so its effect is not modelled.
      ['<a href="/x" aria-hidden="true" [disabled]="true">x</a>', '[disabled]="true"', 'a'],
      ['<span aria-hidden="true" [attr.tabindex]="t"></span>', '[attr.tabindex]="t"', 'span'],
      ['<section [hidden]="closed"><button aria-hidden="true">x</button></section>', '[hidden]="closed" on <section>'],
    ],
  });
});

test('clickable-non-interactive: element-level (click) handlers on div and span', () => {
  check('clickable-non-interactive', 'div', {
    finding: [
      '<div (click)="go()"></div>',
      ['<span (click)="go()">x</span>', 'span'],
      ['<span on-click="go()">x</span>', 'span'],
      '<div onclick="go()"></div>',
      '<div (click)="go()" tabindex="0"></div>',
      '<div (click)="go()" role="button"></div>',
      '<div (click)="go()" tabindex="0" role="  "></div>',
      '<div (click)="go()" role="button" [attr.tabindex]="null"></div>',
      // An unresolved tabindex cannot fix the missing role.
      '<div (click)="go()" [attr.tabindex]="t"></div>',
      '<div (click)="go()" [tabIndex]="t"></div>',
      // aria-hidden and presentation roles do not add keyboard support (Angular route only).
      '<div aria-hidden="true" (click)="go()"></div>',
      '<div role="presentation" (click)="go()"></div>',
      '<div *ngIf="open" (click)="go()"></div>',
      '<div [class.active]="a" [ngClass]="c" (mouseenter)="h()" [attr.data-x]="d" (click)="go()"></div>',
    ],
    clean: [
      '<div (click)="go()" tabindex="0" role="button"></div>',
      '<div (click)="go()" [tabIndex]="0" [attr.role]="\'button\'"></div>',
      '<div (click)="go()" [tabIndex]="t" role="button"></div>',
      // Global listeners are not handlers on the element.
      '<div (document:click)="close()"></div>',
      '<div (window:click)="close()"></div>',
      '<div (body:click)="close()"></div>',
      '<div (dblclick)="x()"></div>',
      '<div (keydown.enter)="go()"></div>',
      '<button (click)="go()">x</button>',
      '<a (click)="go()">x</a>',
      '<app-card (click)="open()"></app-card>',
      '<div hidden (click)="go()"></div>',
      '<section hidden><span (click)="go()">x</span></section>',
    ],
    notice: [
      ['<div (click)="go()" tabindex="0" [attr.role]="r"></div>', '[attr.role]="r"'],
      ['<div (click)="go()" tabindex="0" [role]="\'button\'"></div>', '[role]="\'button\'"'],
      ['<div (click)="go()" role="button" [attr.tabindex]="t"></div>', '[attr.tabindex]="t"'],
      ['<div (click)="go()" [attr.tabindex]="t" [attr.role]="r"></div>', '[attr.tabindex]="t" and 1 more'],
      ['<div [hidden]="h" (click)="go()"></div>', '[hidden]="h"'],
    ],
  });
  assert.equal(scan('<span (click)="go()">x</span>').issues[0].message, scanHtml('<span onclick="go()">x</span>').issues[0].message);
});

test('rules are evaluated independently on the same element', () => {
  assert.deepEqual(describe('<iframe aria-hidden="true"></iframe>'),
    { findings: [['aria-hidden-focusable', '<iframe aria-hidden="true">']], notices: [] });
  assert.deepEqual(describe('<div aria-hidden="true" tabindex="1" (click)="go()"></div>'), {
    findings: [
      ['tabindex-positive', '<div aria-hidden="true" tabindex="1" (click)="go()">'],
      ['aria-hidden-focusable', '<div aria-hidden="true" tabindex="1" (click)="go()">'],
      ['clickable-non-interactive', '<div aria-hidden="true" tabindex="1" (click)="go()">'],
    ], notices: [],
  });
  // One unresolved source can leave several rules undecided; each gets its own notice.
  const source = '<iframe [attr.aria-hidden]="h"></iframe>';
  assert.deepEqual(describe(source), { findings: [], notices: [
    ['<iframe [attr.aria-hidden]="h">', 'iframe Accessible Name not checked: depends on the runtime value of [attr.aria-hidden]="h".'],
    ['<iframe [attr.aria-hidden]="h">',
      'Focusable Element Hidden from Assistive Tech not checked: depends on the runtime value of [attr.aria-hidden]="h".'],
  ] });
});

test('Phase 4.2 rules are checked once in every branch, loop and fragment', () => {
  const blocks = [
    ['@if (a) {', '} @else {', '}'],
    ['@for (x of xs; track x) {', '} @empty {', '}'],
    ['<ng-template #tpl>', '', '</ng-template>'],
    ['<ng-container *ngIf="x">', '', '</ng-container>'],
  ];
  const body = '<iframe></iframe><div tabindex="2"></div><button aria-hidden="true">x</button><span (click)="go()">x</span>';
  const source = blocks.map(([open, middle, close]) => `${open} ${body} ${middle}${middle ? ' ' + body + ' ' : ''}${close}`).join('\n');
  const findings = scan(source).issues.map((issue) => issue.ruleId);
  const copies = 6;
  for (const ruleId of ['iframe-name', 'tabindex-positive', 'aria-hidden-focusable', 'clickable-non-interactive']) {
    assert.equal(findings.filter((id) => id === ruleId).length, copies, ruleId);
  }
  // *ngIf and *ngFor hosts are checked once.
  assert.deepEqual(describe('<div *ngFor="let x of xs" (click)="go()" tabindex="3"></div>').findings.map(([id]) => id),
    ['tabindex-positive', 'clickable-non-interactive']);
});

test('Phase 4.2 finding and notice ranges are exact with CRLF and multi-line start tags', () => {
  const source = '<p>😀</p>\r\n<div\r\n  (click)="go()"\r\n  tabindex="4">\r\n</div>\r\n<iframe\r\n  [title]="t"></iframe>';
  const outcome = scan(source);
  assert.deepEqual(outcome.issues.map(({ ruleId, range }) => [ruleId, range]), [
    ['tabindex-positive', { startLine: 1, startCharacter: 0, endLine: 3, endCharacter: 15 }],
    ['clickable-non-interactive', { startLine: 1, startCharacter: 0, endLine: 3, endCharacter: 15 }],
  ]);
  assert.equal(text(source, outcome.issues[0].range), '<div\r\n  (click)="go()"\r\n  tabindex="4">');
  assert.deepEqual(outcome.notices[1].range, { startLine: 5, startCharacter: 0, endLine: 6, endCharacter: 14 });
  assert.equal(text(source, outcome.notices[1].range), '<iframe\r\n  [title]="t">');
});

test('static markup gives the same Phase 4.2 findings on both routes, except documented exclusion differences', () => {
  const adapted = (outcome) => outcome.issues.filter((issue) => ADAPTED.includes(issue.ruleId));
  const corpus = [
    '<iframe src="a.html"></iframe>',
    '<iframe title="Map"></iframe>',
    '<iframe title=" " role=""></iframe>',
    '<iframe aria-label="Map" hidden></iframe>',
    '<div aria-hidden="true"><iframe></iframe></div>',
    '<iframe role="presentation"></iframe>',
    '<div tabindex="3"></div>',
    '<span tabindex=" 12 "></span>',
    '<div tabindex="0"></div><div tabindex="-2"></div><div tabindex="x"></div>',
    '<div hidden><p tabindex="5">x</p></div>',
    '<app-widget tabindex="2"></app-widget>',
    '<button aria-hidden="true">x</button>',
    '<button aria-hidden="true" disabled>x</button>',
    '<button aria-hidden="true" tabindex="-1">x</button>',
    '<div aria-hidden="true" tabindex="0"></div>',
    '<div aria-hidden="true" tabindex="abc"></div>',
    '<a href="/x" aria-hidden="true">x</a>',
    '<a aria-hidden="true">x</a>',
    '<input aria-hidden="true">',
    '<input type=" HIDDEN " aria-hidden="true">',
    '<select aria-hidden="true"></select><textarea aria-hidden="true"></textarea>',
    '<iframe aria-hidden="true" title="Map"></iframe>',
    '<div aria-hidden="true"><button>x</button></div>',
    '<button hidden aria-hidden="true">x</button>',
    '<div onclick="go()"></div>',
    '<span onclick="go()" tabindex="0"></span>',
    '<div onclick="go()" role="button"></div>',
    '<div onclick="go()" role="button" tabindex="0"></div>',
    '<div onclick="go()" role=" " tabindex="0"></div>',
    '<p onclick="go()"></p>',
    '<div hidden><span onclick="go()"></span></div>',
    '<ul>\r\n  <li><div\r\n    onclick="go()" tabindex="2"></div></li>\r\n</ul>',
    '<p>😀😀 <span onclick="go()" tabindex="7"></span></p>',
  ];
  for (const source of corpus) assert.deepEqual(adapted(scan(source)), adapted(scanHtml(source)), source);
  for (const ruleId of ADAPTED.slice(1)) {
    assert.ok(corpus.some((source) => scanHtml(source).issues.some((issue) => issue.ruleId === ruleId)), ruleId);
  }

  // Documented differences: the HTML route's global exclusion versus the Angular per-rule policy.
  const ids = (outcome) => adapted(outcome).map(({ ruleId }) => ruleId);
  for (const [source, html, angular] of [
    // aria-hidden and presentation roles do not exclude tabindex-positive or clickable-non-interactive.
    ['<div aria-hidden="true"><span tabindex="2"></span></div>', [], ['tabindex-positive']],
    ['<div role="none" tabindex="2"></div>', [], ['tabindex-positive']],
    ['<div aria-hidden="true"><div onclick="go()"></div></div>', [], ['clickable-non-interactive']],
    ['<span role="presentation" onclick="go()"></span>', [], ['clickable-non-interactive']],
    // An ancestor's hidden excludes aria-hidden-focusable.
    ['<div hidden><button aria-hidden="true">x</button></div>', ['aria-hidden-focusable'], []],
    // Razor server-control exclusions apply to the HTML/Razor route only.
    ['<div runat="server" tabindex="2"></div>', [], ['tabindex-positive']],
    ['<iframe asp-src="x"></iframe>', [], ['iframe-name']],
  ]) {
    assert.deepEqual(ids(scanHtml(source)), html, source);
    assert.deepEqual(ids(scan(source)), angular, source);
  }
});
