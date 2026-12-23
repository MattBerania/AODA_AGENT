const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { scanAccessibilityOutcome } = require('../dist/accessibility/scanner.js');
const { getRule } = require('../dist/accessibility/rules.js');

const fileUri = 'file:///repo/workspace/src/app/demo.component.html';
const template = { kind: 'angular', evidence: 'templateUrl', source: '/repo/workspace/src/app/demo.component.ts' };
const CHECKS = 'aria-hidden-focusable, tabindex-positive, clickable-non-interactive, empty-heading, table-headers, media-captions, ' +
  'inline-text-contrast, image-text-alternative, ' +
  'button-name, link-name, iframe-name, form-control-name, heading-order, duplicate-id';
const ADAPTED = CHECKS.split(', ');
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

/**
 * An Angular outcome's decision notices. `analyzed` carries none; `partial` carries at least one, each at an
 * element (never the empty range the temporary file-level coverage notice used before Phase 4.8).
 */
function noticesOf(outcome, source) {
  if (outcome.status === 'analyzed') {
    assert.equal(outcome.notices, undefined, source);
    return [];
  }
  assert.ok(outcome.notices.length > 0, source);
  for (const { range } of outcome.notices) {
    assert.ok(range.startLine < range.endLine || range.startCharacter < range.endCharacter, source);
  }
  return outcome.notices;
}

/** Findings and decision notices as source text. */
function describe(source) {
  const outcome = scan(source);
  return {
    findings: outcome.issues.map((issue) => [issue.ruleId, text(source, issue.range)]),
    notices: noticesOf(outcome, source).map((notice) => [text(source, notice.range), notice.message]),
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
  assert.deepEqual(noticesOf(outcome)[0].range, { startLine: 0, startCharacter: 6, endLine: 0, endCharacter: 26 });
  assert.equal(text(source, noticesOf(outcome)[0].range), '<img [attr.alt]="a">');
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

test('Angular outcomes: analyzed when every applicable check is decided, partial when a check is undecided', () => {
  const { ANGULAR_RULE_IDS } = require('../dist/accessibility/angularDetectors.js');
  // All 14 applicable detectors run; the 4 document-level detectors are not applicable (E9).
  assert.deepEqual(ANGULAR_RULE_IDS, ADAPTED);
  const prefix = 'Angular component template (referenced by templateUrl in demo.component.ts).';
  // A clean template is analyzed. Zero findings means the implemented checks found nothing, not compliance.
  assert.deepEqual(scan('<main><h1>Title</h1></main>'), { status: 'analyzed', issues: [] });
  assert.deepEqual(scan(''), { status: 'analyzed', issues: [] });
  // An analyzed outcome may carry findings.
  const analyzed = scan('<img src="a.png"><h1>Title</h1>');
  assert.equal(analyzed.status, 'analyzed');
  assert.deepEqual(analyzed.issues.map(({ ruleId }) => ruleId), ['image-text-alternative']);
  // Undecided checks make it partial, with only the decision notices (no file-level coverage notice).
  const partial = scan('<img src="a.png"><img [attr.alt]="a">');
  assert.equal(partial.status, 'partial');
  assert.equal(partial.reason, `${prefix} 1 check could not be decided by static analysis.`);
  assert.deepEqual(partial.issues.map(({ ruleId }) => ruleId), ['image-text-alternative']);
  assert.deepEqual(partial.notices.map(({ range }) => range.startCharacter), [17]);
  assert.equal(scan('<img [attr.alt]="a"><img [hidden]="h">').reason, `${prefix} 2 checks could not be decided by static analysis.`);
  // Parse errors and an unavailable compiler still skip.
  assert.equal(scan('<div>@if (x) {</div>').status, 'skipped');
  assert.equal(scanAccessibilityOutcome('<img>', fileUri, { template }).status, 'skipped');

  // Document-level rules run on the HTML route only.
  const unadapted = '<meta name="viewport" content="user-scalable=no">';
  assert.deepEqual(scanHtml(unadapted).issues.map(({ ruleId }) => ruleId), ['meta-viewport-zoom']);
  assert.deepEqual(scan(unadapted), { status: 'analyzed', issues: [] });

  // Findings use the same rule metadata and message as the HTML route.
  const [angular] = scan('<img src="a.png">').issues;
  const [html] = scanHtml('<img src="a.png">').issues;
  assert.deepEqual(angular, html);
});

/** One rule's findings (start-tag text) and notices ([start-tag text, cause]) on the Angular route. */
function forRule(source, ruleId) {
  const outcome = scan(source);
  const prefix = `${getRule(ruleId).title} not checked: depends on `;
  const cause = (message) => {
    const rest = message.slice(prefix.length, -1);
    // Value causes are quoted source text; content causes keep their description.
    return rest.startsWith('the runtime value of ') ? rest.slice('the runtime value of '.length) : rest;
  };
  return {
    findings: outcome.issues.filter((issue) => issue.ruleId === ruleId).map((issue) => text(source, issue.range)),
    notices: noticesOf(outcome, source).filter((notice) => notice.message.startsWith(prefix))
      .map((notice) => [text(source, notice.range), cause(notice.message)]),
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
      ['<a [routerLink]="[\'/x\', id]" aria-hidden="true">x</a>', 'a'],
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
      ['aria-hidden-focusable', '<div aria-hidden="true" tabindex="1" (click)="go()">'],
      ['tabindex-positive', '<div aria-hidden="true" tabindex="1" (click)="go()">'],
      ['clickable-non-interactive', '<div aria-hidden="true" tabindex="1" (click)="go()">'],
    ], notices: [],
  });
  // One unresolved source can leave several rules undecided; each gets its own notice.
  const source = '<iframe [attr.aria-hidden]="h"></iframe>';
  assert.deepEqual(describe(source), { findings: [], notices: [
    ['<iframe [attr.aria-hidden]="h">',
      'Focusable Element Hidden from Assistive Tech not checked: depends on the runtime value of [attr.aria-hidden]="h".'],
    ['<iframe [attr.aria-hidden]="h">', 'iframe Accessible Name not checked: depends on the runtime value of [attr.aria-hidden]="h".'],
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
  assert.deepEqual(noticesOf(outcome)[0].range, { startLine: 5, startCharacter: 0, endLine: 6, endCharacter: 14 });
  assert.equal(text(source, noticesOf(outcome)[0].range), '<iframe\r\n  [title]="t">');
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
  for (const ruleId of ['iframe-name', 'tabindex-positive', 'aria-hidden-focusable', 'clickable-non-interactive']) {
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

test('empty-heading: static, literal and descendant content; dynamic, projected, component and conditional content are notices', () => {
  check('empty-heading', 'h2', {
    finding: [
      '<h2></h2>',
      '<h2>   </h2>',
      '<h2>&nbsp;</h2>',
      '<h2><span></span></h2>',
      '<h2><img src="a.png" alt=""></h2>',
      '<h2><img src="a.png" alt="Logo" role="presentation"></h2>',
      '<h2><span hidden>Title</span></h2>',
      '<h2><span aria-hidden="true">Title</span></h2>',
      '<h2>{{ \'\' }}</h2>',
      '<h2>{{ null }}</h2>',
      '<h2 aria-label=" " [attr.title]="null"></h2>',
      '<h2 [textContent]="\'\'"></h2>',
      // Conditional content that is empty in every rendering cannot supply a name.
      '<h2>@if (open) { <span></span> }</h2>',
      ['<div aria-hidden="false"><h3></h3></div>', 'h3'],
      // Unrelated dynamic bindings and events do not suppress the finding.
      '<h2 [class.big]="big" (click)="toggle()" [attr.data-id]="id"><span [ngClass]="classes"></span></h2>',
    ],
    clean: [
      '<h2>Title</h2>',
      '<h2>Total {{ count }}</h2>',
      '<h2>{{ \'Title\' }}</h2>',
      '<h2 aria-label="Title"></h2>',
      '<h2 [attr.aria-label]="\'Title\'"></h2>',
      '<h2 title="Title"></h2>',
      '<h2 [textContent]="\'Title\'"></h2>',
      '<h2><img src="a.png" alt="Logo"></h2>',
      '<h2><img [alt]="\'Logo\'"></h2>',
      // A missing alt may fall back to the file name; the image rule reports it.
      '<h2><img src="a.png"></h2>',
      '<h2><span aria-label="Title"></span></h2>',
      '<h2><svg></svg></h2>',
      '<h2><ng-container>Title</ng-container></h2>',
      '<h2>Title @if (x) { <app-badge></app-badge> }</h2>',
      '<h2><span [hidden]="h">A</span>B</h2>',
      '<h2><app-icon aria-label="Title"></app-icon></h2>',
      // Any role makes the heading's naming rules uncertain (HTML parity).
      '<h2 role="presentation"></h2>',
      '<h2 role="heading"></h2>',
      '<h2 hidden></h2>',
      '<div hidden><h2></h2></div>',
      '<section aria-hidden="true"><h2></h2></section>',
      '<h2 [hidden]="h">Title</h2>',
    ],
    notice: [
      ['<h2>{{ title }}</h2>', '{{ title }}'],
      ['<h2>\n  {{ title | translate }}\n</h2>', '{{ title | translate }}'],
      ['<h2>{count, plural, =0 {none} other {many}}</h2>', '{count, plural, =0 {none} other {many}}'],
      ['<h2><app-title></app-title></h2>', 'the content of <app-title>'],
      ['<h2><ng-content></ng-content></h2>', 'content projected into <ng-content>'],
      ['<h2><ng-content select="[title]"></ng-content></h2>', 'content projected into <ng-content select="[title]">'],
      ['<h2>@if (loaded) { Title }</h2>', 'conditional content (@if (loaded))'],
      ['<h2><span *ngIf="show">Title</span></h2>', 'conditional content (*ngIf="show")'],
      ['<h2><ng-template [ngIf]="x"><span>T</span></ng-template></h2>', 'conditional content (<ng-template>)'],
      ['<h2 [attr.aria-label]="label"></h2>', '[attr.aria-label]="label"'],
      ['<h2 [textContent]="title"></h2>', '[textContent]="title"'],
      ['<h2><img [src]="u" [alt]="caption"></h2>', '[alt]="caption" on <img>'],
      ['<h2><span [hidden]="busy">Title</span></h2>', '[hidden]="busy" on <span>'],
      ['<div [hidden]="h"><h2></h2></div>', '[hidden]="h" on <div>'],
      ['<h2 [attr.role]="r"></h2>', '[attr.role]="r"'],
      ['<h2><app-icon aria-hidden="true"></app-icon>{{ t }}</h2>', '{{ t }}'],
    ],
  });
});

test('button-name: names, labels and content; dynamic names and content are notices', () => {
  check('button-name', 'button', {
    finding: [
      '<button></button>',
      '<button type="button"><span class="icon"></span></button>',
      '<button><img src="i.png" alt=""></button>',
      '<button><span aria-hidden="true">x</span></button>',
      '<button>{{ \'\' }}</button>',
      '<button [attr.aria-label]="null"></button>',
      '<label for="other">Save</label><button id="save"></button>',
      '<button [id]="\'save\'"></button><label for="other">Save</label>',
      '<button>@if (x) { <span></span> }</button>',
      '<div aria-hidden="false"><button></button></div>',
      '<button (click)="save()" [class.primary]="p" [disabled]="busy" [attr.data-id]="id"></button>',
    ],
    clean: [
      '<button>Save</button>',
      '<button>Save {{ count }}</button>',
      '<button aria-label="Close"></button>',
      '<button [attr.aria-label]="\'Close\'"><mat-icon>close</mat-icon></button>',
      '<button title="Close"></button>',
      '<button><img src="x.svg" alt="Close"></button>',
      '<button><svg></svg></button>',
      '<label for="b">Save</label><button id="b"></button>',
      '<button [id]="\'b\'"></button><label [attr.for]="\'b\'">Save</label>',
      '<label>Save <button></button></label>',
      // A presentation role is ignored on a focusable button, but any role makes its naming uncertain (HTML parity).
      '<button role="presentation"></button>',
      '<button hidden></button>',
      '<button aria-hidden="true"></button>',
      '<div hidden><button></button></div>',
      '<button [textContent]="\'Save\'"></button>',
      '<button>Save @if (x) { <app-badge></app-badge> }</button>',
      '<button [hidden]="h">Save</button>',
    ],
    notice: [
      ['<button>{{ label }}</button>', '{{ label }}'],
      ['<button>{{ \'SAVE\' | translate }}</button>', '{{ \'SAVE\' | translate }}'],
      ['<button><mat-icon>close</mat-icon></button>', 'the content of <mat-icon>'],
      ['<button><ng-content></ng-content></button>', 'content projected into <ng-content>'],
      ['<button>@if (saving) { Saving } @else { Save }</button>', 'conditional content (@if (saving)) and 1 more'],
      ['<button [attr.aria-label]="label"></button>', '[attr.aria-label]="label"'],
      ['<button [ariaLabel]="label"></button>', '[ariaLabel]="label"'],
      ['<button [id]="buttonId"></button><label for="x">Save</label>', '[id]="buttonId"'],
      ['<label [attr.for]="target">Save</label><button id="b"></button>', '[attr.for]="target" on <label>'],
      ['<button><span [hidden]="busy">Save</span></button>', '[hidden]="busy" on <span>'],
      ['<button [attr.aria-hidden]="h"></button>', '[attr.aria-hidden]="h"'],
      ['<button [innerHTML]="html"></button>', '[innerHTML]="html"'],
      ['<button><img [src]="u" [attr.alt]="altText"></button>', '[attr.alt]="altText" on <img>'],
      // Outlet directives render content that is not in the template's children.
      ['<button><ng-container *ngTemplateOutlet="icon"></ng-container></button>', 'content rendered into <ng-container> by a directive'],
      ['<button><ng-container [ngComponentOutlet]="iconComponent"></ng-container></button>',
        'content rendered into <ng-container> by a directive'],
    ],
  });
  // An empty *ngIf container renders nothing in any case.
  assert.deepEqual(forRule('<button><ng-container *ngIf="x"></ng-container></button>', 'button-name'),
    { findings: ['<button>'], notices: [] });
});

test('link-name: href and RouterLink anchors; dynamic links and content are notices', () => {
  check('link-name', 'a', {
    finding: [
      '<a href="/x"></a>',
      '<a href=""></a>',
      '<a [href]="url"></a>',
      // RouterLink writes href on anchors; array literals and interpolations are never nullish.
      '<a routerLink="/x"></a>',
      '<a [routerLink]="\'/x\'"><i class="icon"></i></a>',
      '<a [routerLink]="[\'/users\', id]"></a>',
      '<a routerLink="/users/{{ id }}"></a>',
      '<a href="/x"><img src="i.png" alt=""></a>',
      '<a href="/x"><span hidden>Home</span></a>',
      '<a href="/x" (click)="go()" [class.active]="active" [attr.data-id]="id"></a>',
    ],
    clean: [
      '<a href="/x">Home</a>',
      '<a>Home</a>',
      '<a></a>',
      '<a [routerLink]="null"></a>',
      '<a [attr.href]="null"></a>',
      '<a routerLink="/x" aria-label="Home"></a>',
      '<a routerLink="/x"><img src="h.svg" alt="Home"></a>',
      '<a routerLink="/x">{{ \'Home\' }}</a>',
      '<a routerLink="/x">Page {{ n }}</a>',
      '<a href="/x" [textContent]="\'Home\'"></a>',
      '<a href="/x" hidden></a>',
      '<a href="/x" aria-hidden="true"></a>',
      '<a href="/x" role="button"></a>',
    ],
    notice: [
      ['<a [routerLink]="link"></a>', '[routerLink]="link"'],
      ['<a [routerLink]="link">{{ label }}</a>', '[routerLink]="link" and 1 more'],
      ['<a routerLink="/x">{{ label }}</a>', '{{ label }}'],
      ['<a [attr.href]="url"></a>', '[attr.href]="url"'],
      ['<a routerLink="/x"><app-icon></app-icon></a>', 'the content of <app-icon>'],
      ['<a routerLink="/x"><span *ngIf="show">Home</span></a>', 'conditional content (*ngIf="show")'],
      ['<a routerLink="/x"><img [src]="logo" [alt]="logoAlt"></a>', '[alt]="logoAlt" on <img>'],
      ['<a routerLink="/x" [attr.aria-label]="label"></a>', '[attr.aria-label]="label"'],
      ['<nav [hidden]="closed"><a href="/x"></a></nav>', '[hidden]="closed" on <nav>'],
    ],
  });
});

test('Phase 4.3 notices describe content causes', () => {
  assert.deepEqual(describe('<button><mat-icon>close</mat-icon></button>').notices, [[
    '<button>', 'Button Accessible Name not checked: depends on the content of <mat-icon>.',
  ]]);
  assert.deepEqual(describe('<h2>@switch (mode) { @case (\'a\') { A } @default { B } }</h2>').notices, [[
    '<h2>', 'Empty Heading not checked: depends on conditional content (@case (\'a\')) and 1 more.',
  ]]);
  assert.deepEqual(describe('<a routerLink="/x"><span>{{ label }}</span></a>').notices, [[
    '<a routerLink="/x">', 'Link Accessible Name not checked: depends on the runtime value of {{ label }} on <span>.',
  ]]);
});

test('Phase 4.3 rules are checked once in every branch, loop and fragment', () => {
  const blocks = [
    ['@if (a) {', '} @else {', '}'],
    ['@for (x of xs; track x) {', '} @empty {', '}'],
    ['<ng-template #tpl>', '', '</ng-template>'],
    ['<ng-container *ngIf="x">', '', '</ng-container>'],
  ];
  const body = '<button></button><a href="/x"></a><h2></h2>';
  const source = blocks.map(([open, middle, close]) => `${open} ${body} ${middle}${middle ? ' ' + body + ' ' : ''}${close}`).join('\n');
  const findings = scan(source).issues.map((issue) => issue.ruleId);
  for (const ruleId of ['button-name', 'link-name', 'empty-heading']) {
    assert.equal(findings.filter((id) => id === ruleId).length, 6, ruleId);
  }
});

test('Phase 4.3 finding and notice ranges are exact with CRLF, surrogate pairs and multi-line start tags', () => {
  const source = '<p>😀 <button\r\n  type="button"\r\n  (click)="go()"></button></p>\r\n<h2>\r\n  {{ title }}\r\n</h2>';
  const outcome = scan(source);
  assert.deepEqual(outcome.issues.map(({ ruleId, range }) => [ruleId, range]),
    [['button-name', { startLine: 0, startCharacter: 6, endLine: 2, endCharacter: 17 }]]);
  assert.equal(text(source, outcome.issues[0].range), '<button\r\n  type="button"\r\n  (click)="go()">');
  assert.deepEqual(noticesOf(outcome).map(({ range }) => range), [{ startLine: 3, startCharacter: 0, endLine: 3, endCharacter: 4 }]);
});

test('static markup gives the same Phase 4.3 findings on both routes', () => {
  const named = (outcome) => outcome.issues.filter((issue) => ['button-name', 'link-name', 'empty-heading'].includes(issue.ruleId));
  const corpus = [
    '<button></button>',
    '<button> </button>',
    '<button>Save</button>',
    '<button aria-label=" "></button>',
    '<button title="t"></button>',
    '<button><span></span></button>',
    '<button><img src="a.png" alt=""></button>',
    '<button><img src="a.png"></button>',
    '<button><img src="a.png" alt="x"></button>',
    '<button><img src="a.png" alt="x" role="none"></button>',
    '<button><span hidden>x</span></button>',
    '<button><span aria-hidden="true">x</span><span aria-hidden="false"></span></button>',
    '<button><span aria-label="x"></span></button>',
    '<button><svg></svg></button>',
    '<button><input></button>',
    '<button><app-icon></app-icon></button>',
    '<button role="presentation"></button>',
    '<button hidden></button>',
    '<button aria-hidden="true"></button>',
    '<label for="b">x</label><button id="b"></button>',
    '<label for="c">x</label><button id="b"></button>',
    '<label>x<button></button></label>',
    '<button id=""></button><label for="">x</label>',
    '<a href="/x"></a>',
    '<a></a>',
    '<a href="/x">Home</a>',
    '<a href="/x"><img src="a.png" alt=""></a>',
    '<a href=""></a>',
    '<a href="/x" role="link"></a>',
    '<a href="/x" aria-hidden="true"></a>',
    '<h1></h1>',
    '<h2>T</h2>',
    '<h3><span> </span></h3>',
    '<h4 aria-label="x"></h4>',
    '<h5 role="none"></h5>',
    '<div hidden><h6></h6></div>',
    '<h1>&nbsp;</h1>',
    '<section aria-hidden="true"><h2></h2><button></button></section>',
    '<ul>\r\n  <li><a\r\n    href="/x"></a></li>\r\n</ul>',
    '<p>😀😀 <button></button></p>',
  ];
  for (const source of corpus) assert.deepEqual(named(scan(source)), named(scanHtml(source)), source);
  for (const ruleId of ['button-name', 'link-name', 'empty-heading']) {
    assert.ok(corpus.some((source) => scanHtml(source).issues.some((issue) => issue.ruleId === ruleId)), ruleId);
  }
  // Documented difference: Razor server-control exclusions apply to the HTML/Razor route only.
  const source = '<div runat="server"><button></button></div>';
  assert.deepEqual(named(scanHtml(source)), []);
  assert.deepEqual(named(scan(source)).map(({ ruleId }) => ruleId), ['button-name']);
});

test('form-control-name: names, labels, types and Angular forms syntax', () => {
  check('form-control-name', 'input', {
    finding: [
      '<input>',
      '<input type="text">',
      '<input type="EMAIL">',
      '<input type="">',
      '<input type="checkbox">',
      '<input disabled>',
      ['<select><option>One</option></select>', 'select'],
      ['<textarea>Notes</textarea>', 'textarea'],
      // A placeholder is not a name.
      '<input placeholder="Name">',
      '<input aria-label=" ">',
      '<input [attr.aria-label]="null">',
      '<input [attr.aria-label]="\'\'">',
      '<input [type]="\'email\'">',
      '<input [attr.type]="\'text\'">',
      '<input [attr.type]="null">',
      // Mismatched, absent, empty or misdirected labels.
      '<label for="first">First</label><input id="last">',
      '<label>Name</label><input>',
      '<label for="n"></label><input id="n">',
      '<label for="n"><span aria-hidden="true">Name</span></label><input id="n">',
      '<label for="other">Name <input id="n"></label>',
      '<label><input></label>',
      '<label for="">Name</label><input id="">',
      '<label [for]="\'a\'">A</label><input [id]="\'b\'">',
      '<label [htmlFor]="\'a\'">A</label><input id="b">',
      // A label in a mutually exclusive branch never renders with the control.
      '@if (a) { <label for="n">Name</label> } @else { <input id="n"> }',
      // Angular form bindings never supply a name, and unrelated dynamics never suppress the finding.
      '<form [formGroup]="form"><input formControlName="email"></form>',
      '<input [formControl]="email">',
      '<input [(ngModel)]="name" name="name">',
      '<input matInput formControlName="x" [class.error]="invalid" (blur)="touch()" [attr.data-id]="id">',
      '<div aria-hidden="false"><input></div>',
    ],
    clean: [
      '<input type="hidden">',
      '<input type="submit">',
      '<input type="button">',
      '<input type="image">',
      // The type is lowercased but not trimmed (HTML parity).
      '<input type=" text ">',
      '<input [type]="\'hidden\'">',
      '<input aria-label="Name">',
      '<input [attr.aria-label]="\'Name\'">',
      '<input aria-labelledby="name-heading">',
      '<input title="Name">',
      '<input [title]="\'Name\'">',
      '<label for="n">Name</label><input id="n">',
      '<input id="n"><label for="n">Name</label>',
      '<label>Name <input></label>',
      '<label><span>Name</span><input></label>',
      // [for] binds htmlFor, which reflects the for attribute.
      '<label [for]="\'n\'">Name</label><input id="n">',
      '<label [htmlFor]="\'n\'">Name</label><input [id]="\'n\'">',
      '<label [attr.for]="\'n\'">Name</label><input [attr.id]="\'n\'">',
      // HTML parity: a naming attribute on the label, a hidden label and embedded content count as possible names.
      '<label for="n" aria-label="Name"></label><input id="n">',
      '<label for="n" hidden>Name</label><input id="n">',
      '<label for="n"><img src="i.png" alt="Name"></label><input id="n">',
      '<label for="n">{{ \'Name\' }}</label><input id="n">',
      '<label for="n">Name {{ suffix }}</label><input id="n">',
      // A label outside the control's control flow renders whenever the control does.
      '<label for="n">Name</label> @if (x) { <input id="n"> }',
      '@if (x) { <label for="n">Name</label><input id="n"> }',
      '<ng-template #tpl><label for="n">Name</label><input id="n"></ng-template>',
      '<input role="combobox">',
      '<input hidden>',
      '<div hidden><input></div>',
      '<input aria-hidden="true">',
      '<section aria-hidden="true"><select></select></section>',
      // Duplicate ids that can render together prevent a definite association (HTML parity).
      '<input id="d"><span id="d"></span>',
    ],
    notice: [
      ['<input [attr.aria-label]="label">', '[attr.aria-label]="label"'],
      ['<input [ariaLabel]="label">', '[ariaLabel]="label"'],
      ['<input [type]="kind">', '[type]="kind"'],
      ['<input [id]="fieldId"><label for="email">Email</label>', '[id]="fieldId"'],
      ['<label [for]="target">Email</label><input id="email">', '[for]="target" on <label>'],
      ['<label [htmlFor]="target">Email</label><input [id]="fieldId">', '[htmlFor]="target" on <label> and 1 more'],
      ['<label [attr.for]="target">Email <input></label>', '[attr.for]="target" on <label>'],
      ['<mat-form-field><mat-label>Email</mat-label><input matInput formControlName="email"></mat-form-field>',
        'a label that <mat-form-field> may provide'],
      ['<label for="n">{{ label }}</label><input id="n">', '{{ label }} on <label>'],
      ['<label for="n"><app-label-text></app-label-text></label><input id="n">', 'the content of <app-label-text>'],
      ['<label for="n" [hidden]="h"></label><input id="n">', '[hidden]="h" on <label>'],
      ['<label for="n" *ngIf="show">Name</label><input id="n">', 'a conditional label (*ngIf="show")'],
      ['@if (x) { <label for="n">Name</label> } <input id="n">', 'a conditional label (@if (x))'],
      ['<label for="n">Name</label> @for (item of items; track item) { <input id="n"> }', 'an id repeated by @for (items)'],
      ['<div [hidden]="h"><input></div>', '[hidden]="h" on <div>'],
      ['<input [attr.aria-hidden]="h">', '[attr.aria-hidden]="h"'],
    ],
  });
  // Ids in mutually exclusive branches are not duplicates of each other.
  assert.deepEqual(forRule('@if (a) { <input id="d"> } @else { <input id="d"> }', 'form-control-name').findings,
    ['<input id="d">', '<input id="d">']);
  // button-name label association also uses the for/htmlFor semantics.
  assert.deepEqual(forRule('<label [for]="\'b\'">Save</label><button id="b"></button>', 'button-name'), { findings: [], notices: [] });
});

test('form-control-name is checked once in every branch, loop and fragment, with exact ranges', () => {
  const blocks = [
    ['@if (a) {', '} @else {', '}'],
    ['@for (x of xs; track x) {', '} @empty {', '}'],
    ['<ng-template #tpl>', '', '</ng-template>'],
    ['<ng-container *ngIf="x">', '', '</ng-container>'],
  ];
  const body = '<input><select></select>';
  const source = blocks.map(([open, middle, close]) => `${open} ${body} ${middle}${middle ? ' ' + body + ' ' : ''}${close}`).join('\n');
  assert.equal(scan(source).issues.filter((issue) => issue.ruleId === 'form-control-name').length, 12);

  const multiline = '<p>😀 <input\r\n  type="email"\r\n  formControlName="email"></p>\r\n<textarea\r\n  [attr.aria-label]="l"></textarea>';
  const outcome = scan(multiline);
  assert.deepEqual(outcome.issues.map(({ ruleId, range }) => [ruleId, range]),
    [['form-control-name', { startLine: 0, startCharacter: 6, endLine: 2, endCharacter: 26 }]]);
  assert.equal(text(multiline, outcome.issues[0].range), '<input\r\n  type="email"\r\n  formControlName="email">');
  assert.deepEqual(noticesOf(outcome).map(({ range }) => range), [{ startLine: 3, startCharacter: 0, endLine: 4, endCharacter: 24 }]);
});

test('static markup gives the same form-control-name findings on both routes', () => {
  const controls = (outcome) => outcome.issues.filter((issue) => issue.ruleId === 'form-control-name');
  const corpus = [
    '<input>',
    '<input type="text"><input type="TEL"><input type=" text "><input type="submit"><input type="hidden">',
    '<select></select><textarea></textarea>',
    '<input aria-label=" "><input aria-label="Name"><input title="T"><input aria-labelledby="h">',
    '<input role="textbox">',
    '<label for="n">Name</label><input id="n">',
    '<label for="n"></label><input id="n">',
    '<label for="m">Name</label><input id="n">',
    '<label>Name <input></label>',
    '<label><input></label>',
    '<label for="x">Name <input id="n"></label>',
    '<label for="">Name</label><input id="">',
    '<label for="n" hidden></label><input id="n">',
    '<div hidden><label for="n"></label></div><input id="n">',
    '<label for="n" aria-label="Name"></label><input id="n">',
    '<label for="n"><span aria-hidden="true">Name</span></label><input id="n">',
    '<label for="n"><img src="a.png" alt=""></label><input id="n">',
    '<label for="n"><img src="a.png"></label><input id="n">',
    '<label for="n"><select></select></label><input id="n">',
    '<input id="d"><input id="d">',
    '<label for="d">D</label><input id="d"><input id="d">',
    '<app-field><input></app-field>',
    '<fieldset><legend>Name</legend><input></fieldset>',
    '<input hidden><div aria-hidden="true"><textarea></textarea></div>',
    '<input role="presentation">',
    '<ul>\r\n  <li><input\r\n    type="email"></li>\r\n</ul>',
    '<p>😀😀 <input></p>',
  ];
  for (const source of corpus) assert.deepEqual(controls(scan(source)), controls(scanHtml(source)), source);
  assert.ok(corpus.filter((source) => controls(scanHtml(source)).length > 0).length >= 10);
  // Documented difference: Razor server-control exclusions apply to the HTML/Razor route only.
  const source = '<div runat="server"><input></div>';
  assert.deepEqual(controls(scanHtml(source)), []);
  assert.equal(controls(scan(source)).length, 1);
});

test('table-headers: data cells need a header that renders with them; Angular control flow, Material and projection', () => {
  check('table-headers', 'table', {
    finding: [
      '<table><tr><td>x</td></tr></table>',
      '<table><tbody><tr><td>{{ value }}</td></tr></tbody></table>',
      '<table><ng-container><tr><td>x</td></tr></ng-container></table>',
      // Repeated or conditional data rows still render inside this table.
      '<table><tr *ngFor="let r of rows"><td>{{ r }}</td></tr></table>',
      '<table>@for (r of rows; track r) { <tr><td>{{ r }}</td></tr> }</table>',
      // A header in a mutually exclusive branch never renders with the data.
      '<table>@if (x) { <tr><th>H</th></tr> } @else { <tr><td>d</td></tr> }</table>',
      // Headers belong to the nearest table: a nested table's header does not cover the outer data.
      '<table><tr><td><table><tr><th>H</th></tr></table></td></tr></table>',
      '<table role="grid"><tr><td>x</td></tr></table>',
      '<table [hidden]="false"><tr><td>x</td></tr></table>',
      '<div aria-hidden="false"><table><tr><td>x</td></tr></table></div>',
      // Unrelated dynamic bindings and events do not suppress the finding.
      '<table [class.striped]="s" [attr.data-id]="id" (click)="select()"><tr [ngClass]="c"><td [attr.colspan]="n">x</td></tr></table>',
    ],
    clean: [
      '<table><tr><th>H</th></tr><tr><td>x</td></tr></table>',
      '<table><tr><th>H</th></tr><tr *ngFor="let r of rows"><td>{{ r }}</td></tr></table>',
      '<table><thead><tr><th>H</th></tr></thead>@for (r of rows; track r) { <tr><td>{{ r }}</td></tr> }</table>',
      // A header in the same branch or loop iteration renders whenever the data does.
      '<table>@if (x) { <tr><th>H</th></tr><tr><td>d</td></tr> }</table>',
      '<table>@for (r of rows; track r) { <tr><th>{{ r.name }}</th><td>{{ r.value }}</td></tr> }</table>',
      '<table><tr><th>H</th></tr></table>',
      '<table></table>',
      // Header visibility is not checked, as on HTML.
      '<table><tr><th hidden>H</th><td>x</td></tr></table>',
      // Content this template cannot see is not counted as data.
      '<table><app-rows></app-rows></table>',
      '<table><ng-content></ng-content></table>',
      '<table><tr><th>H</th></tr><tr><td><table><tr><th>I</th></tr><tr><td>y</td></tr></table></td></tr></table>',
      '<table hidden><tr><td>x</td></tr></table>',
      '<div hidden><table><tr><td>x</td></tr></table></div>',
      '<table aria-hidden="true"><tr><td>x</td></tr></table>',
      '<table role="presentation"><tr><td>x</td></tr></table>',
      '<table role="none"><tr><td>x</td></tr></table>',
      '<table [attr.role]="\'presentation\'"><tr><td>x</td></tr></table>',
      '<app-data-table [rows]="rows"></app-data-table>',
      '<mat-table [dataSource]="rows"></mat-table>',
    ],
    notice: [
      ['<table><thead *ngIf="showHeader"><tr><th>H</th></tr></thead><tr><td>x</td></tr></table>',
        'a conditional header cell (*ngIf="showHeader")'],
      ['<table>@if (showHeader) { <tr><th>H</th></tr> } <tr><td>x</td></tr></table>', 'a conditional header cell (@if (showHeader))'],
      ['<table><tr>@for (c of cols; track c) { <th>{{ c }}</th> }</tr>@for (r of rows; track r) { <tr><td>{{ r }}</td></tr> }</table>',
        'a conditional header cell (@for (cols))'],
      ['<table><ng-template #h><tr><th>H</th></tr></ng-template><tr><td>x</td></tr></table>',
        'a header cell in a template fragment (<ng-template>)'],
      ['<table><ng-template #row><tr><td>x</td></tr></ng-template></table>', 'a data cell in a template fragment (<ng-template>)'],
      // Angular Material defines cells in template fragments; their rendering is not simulated.
      ['<table mat-table [dataSource]="rows"><ng-container matColumnDef="name"><th mat-header-cell *matHeaderCellDef>Name</th>' +
        '<td mat-cell *matCellDef="let row">{{ row.name }}</td></ng-container><tr mat-header-row *matHeaderRowDef="cols"></tr>' +
        '<tr mat-row *matRowDef="let row; columns: cols"></tr></table>', 'a header cell in a template fragment (*matHeaderCellDef) and 1 more'],
      ['<table mat-table [dataSource]="rows"><ng-container matColumnDef="name"><td mat-cell *matCellDef="let row">{{ row.name }}</td>' +
        '</ng-container></table>', 'a data cell in a template fragment (*matCellDef)'],
      ['<table><ng-content></ng-content><tr><td>x</td></tr></table>', 'content projected into <ng-content>'],
      ['<table><app-header-row></app-header-row><tr><td>x</td></tr></table>', 'the content of <app-header-row>'],
      ['<table><app-section><tr><td>x</td></tr></app-section></table>', 'the content of <app-section>'],
      ['<table><ng-container *ngTemplateOutlet="header"></ng-container><tr><td>x</td></tr></table>',
        'content rendered into <ng-container> by a directive'],
      ['<table><thead [innerHTML]="headHtml"></thead><tr><td>x</td></tr></table>', '[innerHTML]="headHtml" on <thead>'],
      ['<div [hidden]="h"><table><tr><td>x</td></tr></table></div>', '[hidden]="h" on <div>'],
      ['<table [attr.role]="r"><tr><td>x</td></tr></table>', '[attr.role]="r"'],
    ],
  });
});

test('media-captions: caption tracks, kind bindings, conditional tracks and inserted content', () => {
  check('media-captions', 'video', {
    finding: [
      '<video src="a.mp4"></video>',
      '<video [src]="url" controls (play)="played()" [class.wide]="wide" [muted]="true" [attr.data-id]="id"></video>',
      '<video><track kind="subtitles" src="s.vtt"></video>',
      '<video><track src="s.vtt"></video>',
      '<video><track [kind]="\'descriptions\'"></video>',
      '<video><track [attr.kind]="null" src="c.vtt"></video>',
      // The binding overrides the static attribute.
      '<video><track kind="captions" [attr.kind]="null"></video>',
      // A dynamic track source is not evidence of captions.
      '<video><track [src]="captionUrl" kind="chapters"></video>',
      // A conditional track that is never a caption track cannot supply captions.
      '<video>@if (x) { <track kind="subtitles"> }</video>',
      // aria-hidden and presentation roles do not remove the need for captions (Angular route only).
      '<video aria-hidden="true"></video>',
      '<div aria-hidden="true"><video></video></div>',
      '<video role="presentation"></video>',
      '<video [attr.aria-hidden]="h"></video>',
    ],
    clean: [
      '<video><track kind="captions" src="c.vtt"></video>',
      '<video><track kind=" CAPTIONS "></video>',
      '<video><track [kind]="\'captions\'" [src]="captionUrl"></video>',
      '<video><track [attr.kind]="\'captions\'"></video>',
      '<video><track kind="{{ \'captions\' }}"></video>',
      '<video><source src="a.mp4"><track kind="captions"></video>',
      '<video><ng-container><track kind="captions"></ng-container></video>',
      '<video hidden></video>',
      '<video [hidden]="true"></video>',
      '<div hidden><video></video></div>',
      '<audio></audio>',
      '<app-player [src]="url"></app-player>',
    ],
    notice: [
      ['<video><track [kind]="trackKind"></video>', '[kind]="trackKind" on <track>'],
      ['<video><track [attr.kind]="k" src="c.vtt"></video>', '[attr.kind]="k" on <track>'],
      ['<video><track kind="captions" *ngIf="hasCaptions"></video>', 'a conditional caption track (*ngIf="hasCaptions")'],
      ['<video>@if (hasCaptions) { <track kind="captions"> }</video>', 'a conditional caption track (@if (hasCaptions))'],
      ['<video>@for (t of tracks; track t.src) { <track [kind]="t.kind" [src]="t.src"> }</video>',
        'a conditional caption track (@for (tracks)) and 1 more'],
      ['<video><ng-template #t><track kind="captions"></ng-template></video>', 'a conditional caption track (<ng-template>)'],
      ['<video><ng-content></ng-content></video>', 'content projected into <ng-content>'],
      ['<video><app-captions></app-captions></video>', 'the content of <app-captions>'],
      ['<video><app-captions><track kind="captions"></app-captions></video>', 'the content of <app-captions>'],
      ['<video [innerHTML]="markup"></video>', '[innerHTML]="markup"'],
      ['<div [hidden]="h"><video></video></div>', '[hidden]="h" on <div>'],
    ],
  });
});

test('Phase 4.5 rules are checked once in every branch, loop and fragment, with exact ranges', () => {
  const blocks = [
    ['@if (a) {', '} @else {', '}'],
    ['@for (x of xs; track x) {', '} @empty {', '}'],
    ['<ng-template #tpl>', '', '</ng-template>'],
    ['<ng-container *ngIf="x">', '', '</ng-container>'],
  ];
  const body = '<table><tr><td>x</td></tr></table><video></video>';
  const source = blocks.map(([open, middle, close]) => `${open} ${body} ${middle}${middle ? ' ' + body + ' ' : ''}${close}`).join('\n');
  const findings = scan(source).issues.map((issue) => issue.ruleId);
  for (const ruleId of ['table-headers', 'media-captions']) assert.equal(findings.filter((id) => id === ruleId).length, 6, ruleId);

  const multiline = '<p>😀</p>\r\n<table\r\n  class="totals">\r\n  <tr><td>1</td></tr>\r\n</table>\r\n<video\r\n  controls><track [kind]="k"></video>';
  const outcome = scan(multiline);
  assert.deepEqual(outcome.issues.map(({ ruleId, range }) => [ruleId, range]),
    [['table-headers', { startLine: 1, startCharacter: 0, endLine: 2, endCharacter: 17 }]]);
  assert.equal(text(multiline, outcome.issues[0].range), '<table\r\n  class="totals">');
  assert.deepEqual(noticesOf(outcome).map(({ range }) => range), [{ startLine: 5, startCharacter: 0, endLine: 6, endCharacter: 11 }]);
});

test('static markup gives the same table-headers and media-captions findings on both routes, except documented differences', () => {
  const ids = ['table-headers', 'media-captions'];
  const relevant = (outcome) => outcome.issues.filter((issue) => ids.includes(issue.ruleId));
  const corpus = [
    '<table><tr><td>x</td></tr></table>',
    '<table><tr><th>H</th><td>x</td></tr></table>',
    '<table><thead><tr><th>H</th></tr></thead><tbody><tr><td>x</td></tr></tbody></table>',
    '<table></table><table><tr><th>H</th></tr></table>',
    '<table><caption>C</caption><tr><td>x</td></tr></table>',
    '<table hidden><tr><td>x</td></tr></table>',
    '<div aria-hidden="true"><table><tr><td>x</td></tr></table></div>',
    '<table role="presentation"><tr><td>x</td></tr></table>',
    '<table role="grid"><tr><td>x</td></tr></table>',
    '<table><tr><th hidden>H</th><td>x</td></tr></table>',
    '<table><tr><th>H</th></tr><tr><td><table><tr><th>I</th></tr><tr><td>y</td></tr></table></td></tr></table>',
    '<table><tr><th>H</th></tr><tr><td><table><tr><td>y</td></tr></table></td></tr></table>',
    '<ul>\r\n  <li><table\r\n    class="x"><tr><td>1</td></tr></table></li>\r\n</ul>',
    '<p>😀😀</p><table><tr><td>x</td></tr></table>',
    '<video></video>',
    '<video src="a.mp4" controls>\r\n  <source src="a.webm">\r\n</video>',
    '<video><track kind="captions"></video>',
    '<video><track kind="Captions "></video>',
    '<video><track kind="subtitles"></video><video><track></video>',
    '<video><div><track kind="captions"></div></video>',
    '<video hidden></video>',
    '<div hidden><video></video></div>',
  ];
  for (const source of corpus) assert.deepEqual(relevant(scan(source)), relevant(scanHtml(source)), source);
  for (const ruleId of ids) assert.ok(corpus.some((source) => scanHtml(source).issues.some((issue) => issue.ruleId === ruleId)), ruleId);

  const found = (outcome) => relevant(outcome).map(({ ruleId }) => ruleId);
  for (const [source, html, angular] of [
    // Headers belong to the nearest table on the Angular route; the HTML route counts any descendant th.
    ['<table><tr><td><table><tr><th>H</th></tr></table></td></tr></table>', [], ['table-headers']],
    // aria-hidden and presentation roles do not exclude media-captions on the Angular route.
    ['<video aria-hidden="true"></video>', [], ['media-captions']],
    ['<div aria-hidden="true"><video></video></div>', [], ['media-captions']],
    ['<video role="presentation"></video>', [], ['media-captions']],
    // Razor server-control exclusions apply to the HTML/Razor route only.
    ['<div runat="server"><table><tr><td>x</td></tr></table></div>', [], ['table-headers']],
  ]) {
    assert.deepEqual(found(scanHtml(source)), html, source);
    assert.deepEqual(found(scan(source)), angular, source);
  }
});

/** duplicate-id findings and notices as [start offset, cause] on single-line sources. */
function duplicates(source) {
  const outcome = scan(source);
  const prefix = 'Duplicate Element ID not checked: depends on ';
  return {
    findings: outcome.issues.filter((issue) => issue.ruleId === 'duplicate-id').map((issue) => offset(source, issue.range.startLine, issue.range.startCharacter)),
    notices: noticesOf(outcome).filter((notice) => notice.message.startsWith(prefix))
      .map((notice) => [offset(source, notice.range.startLine, notice.range.startCharacter), notice.message.slice(prefix.length, -1)]),
  };
}
const nth = (source, needle, index = 0) => {
  let position = -1;
  for (let count = 0; count <= index; count++) position = source.indexOf(needle, position + 1);
  return position;
};

test('duplicate-id: static and constant ids, removal and property semantics, and no exclusion', () => {
  for (const [source, needle, index = 0] of [
    ['<div id="a"></div><span id="a"></span>', '<span'],
    ['<div [id]="\'a\'"></div><span [attr.id]="\'a\'"></span>', '<span'],
    ['<div id="a"></div><p id="{{ \'a\' }}"></p>', '<p'],
    // Ids are trimmed, as on the HTML route.
    ['<div id=" a "></div><span id="a"></span>', '<span'],
    // Ids stay in the document when an element is hidden, aria-hidden or presentational (Angular route only).
    ['<div hidden id="a"></div><span id="a"></span>', '<span'],
    ['<div aria-hidden="true" id="a"></div><span role="presentation" id="a"></span>', '<span'],
    // Unrelated dynamic bindings and events do not suppress the finding.
    ['<div id="a" [class.x]="c" (click)="f()"></div><span id="a" [ngClass]="k" [attr.data-id]="d"></span>', '<span'],
  ]) {
    assert.deepEqual(duplicates(source), { findings: [nth(source, needle, index)], notices: [] }, source);
  }
  // Three copies: every later copy is reported, as on HTML.
  const three = '<i id="a"></i><b id="a"></b><u id="a"></u>';
  assert.deepEqual(duplicates(three).findings, [nth(three, '<b'), nth(three, '<u')]);
  for (const source of [
    '<div id="a"></div><span id="b"></span>',
    // [attr.id]="null" removes the attribute; empty and blank ids are ignored, as on HTML.
    '<div [attr.id]="null"></div><span [attr.id]="null"></span>',
    '<div id=""></div><span id=""></span>',
    '<div id="  "></div><span id="  "></span>',
    // A binding overrides the static id.
    '<div id="a" [id]="\'b\'"></div><span id="a"></span>',
    '<div id="a" [attr.id]="null"></div><span id="a"></span>',
    // A single dynamic id cannot collide with anything in this template.
    '<div [id]="fieldId"></div>',
  ]) {
    assert.deepEqual(duplicates(source), { findings: [], notices: [] }, source);
  }
  const message = scan('<div id=" a "></div><span id="a"></span>').issues[0].message;
  assert.equal(message, scanHtml('<div id=" a "></div><span id="a"></span>').issues[0].message);
});

test('duplicate-id: control-flow relationships', () => {
  // A finding when one element renders whenever the other (the reported one) renders.
  for (const [source, needle] of [
    ['@if (x) { <div id="a"></div><span id="a"></span> }', '<span'],
    ['@if (x) { <div id="a"></div> } <span id="a"></span>', '<div'],
    ['<div id="a"></div> @if (x) { <span id="a"></span> }', '<span'],
    ['<div id="a"></div><span *ngIf="x" id="a"></span>', '<span'],
    ['<div id="a"></div> @switch (m) { @case (1) { <span id="a"></span> } }', '<span'],
    ['<div id="a"></div> @defer { <span id="a"></span> }', '<span'],
    ['<div id="a"></div> @if (x) { @if (y) { <span id="a"></span> } }', '<span'],
    ['<div id="a"></div><app-panel><span id="a"></span></app-panel>', '<span'],
    ['<ng-container><div id="a"></div></ng-container><span id="a"></span>', '<span'],
  ]) {
    assert.deepEqual(duplicates(source), { findings: [nth(source, needle)], notices: [] }, source);
  }
  // Mutually exclusive branches that render once never coexist.
  for (const source of [
    '@if (x) { <div id="a"></div> } @else { <span id="a"></span> }',
    '@if (x) { <div id="a"></div> } @else if (y) { <span id="a"></span> }',
    '@switch (m) { @case (1) { <div id="a"></div> } @default { <span id="a"></span> } }',
    '@defer { <div id="a"></div> } @placeholder { <span id="a"></span> }',
  ]) {
    assert.deepEqual(duplicates(source), { findings: [], notices: [] }, source);
  }
  // Independent conditions, component hosts and template fragments may or may not coexist.
  for (const [source, cause] of [
    ['@if (x) { <div id="a"></div> } @if (y) { <span id="a"></span> }', 'id="a" on <div> (line 1), which may render with it (@if (y))'],
    ['<div *ngIf="x" id="a"></div><span *ngIf="y" id="a"></span>', 'id="a" on <div> (line 1), which may render with it (*ngIf="y")'],
    ['<app-x><div id="a"></div></app-x><app-y><span id="a"></span></app-y>',
      'id="a" on <div> (line 1), which may render with it (projected into <app-y>)'],
  ]) {
    assert.deepEqual(duplicates(source), { findings: [], notices: [[nth(source, '<span'), cause]] }, source);
  }
  const fragment = '<div id="a"></div><ng-template #t><span id="a"></span></ng-template>';
  assert.deepEqual(duplicates(fragment), { findings: [], notices: [[nth(fragment, '<span'),
    'id="a" on <div> (line 1), which may render with it (<ng-template>) and 1 more']] });
  assert.deepEqual(duplicates('<ng-template #t><b id="f"></b></ng-template>').notices.map(([, cause]) => cause),
    ['an id in a template fragment (<ng-template>) that may render more than once']);
});

test('duplicate-id: loops, nested loops, @empty and exclusivity across iterations', () => {
  for (const [source, needle, cause] of [
    ['@for (i of items; track i) { <input id="q"> }', '<input', 'an id repeated by @for (items)'],
    ['<li *ngFor="let i of items" id="x"></li>', '<li', 'an id repeated by *ngFor="items"'],
    // Nested loops cite the innermost loop.
    ['@for (g of groups; track g) { @for (i of g.items; track i) { <b id="x"></b> } }', '<b', 'an id repeated by @for (g.items)'],
    // A loop's track expression does not make ids unique.
    ['@for (i of items; track i.id) { <b id="x"></b> }', '<b', 'an id repeated by @for (items)'],
  ]) {
    assert.deepEqual(duplicates(source), { findings: [], notices: [[nth(source, needle), cause]] }, source);
  }
  // A pair in the same iteration is a finding; each copy may also repeat.
  const pair = '@for (i of items; track i) { <div id="a"></div><span id="a"></span> }';
  assert.deepEqual(duplicates(pair), { findings: [nth(pair, '<span')], notices: [[nth(pair, '<div'), 'an id repeated by @for (items)']] });
  // A loop element and an element outside it coexist whenever the loop renders an iteration.
  const outside = '<p id="a"></p> @for (i of items; track i) { <b id="a"></b> }';
  assert.deepEqual(duplicates(outside).findings, [nth(outside, '<b')]);

  // Exclusive branches are exclusive only within one iteration.
  const iterations = '@for (i of items; track i.id) { @if (i.a) { <input id="email"> } @else { <select id="email"></select> } }';
  assert.deepEqual(duplicates(iterations), { findings: [], notices: [
    [nth(iterations, '<input'), 'an id repeated by @for (items)'],
    [nth(iterations, '<select'), 'an id repeated by @for (items) and 1 more'],
  ] });
  // The cross-iteration pair is the second cause of the <select> notice; form-control-name cites it directly.
  const iterationScan = scan(iterations).notices.find((notice) => notice.message.startsWith('Form Control Accessible Name'));
  assert.match(iterationScan.message, /id="email" on <select> \(line 1\), which may render with it in another iteration of @for \(items\)/);

  // @empty renders at most once at the top level, but repeats inside another loop.
  const empty = '@for (i of items; track i) { <a id="x"></a> } @empty { <p id="x"></p> }';
  assert.deepEqual(duplicates(empty), { findings: [], notices: [[nth(empty, '<a'), 'an id repeated by @for (items)']] });
  const nestedEmpty = '@for (g of gs; track g) { @for (i of g.items; track i) { <a id="x"></a> } @empty { <p id="x"></p> } }';
  assert.deepEqual(duplicates(nestedEmpty), { findings: [], notices: [
    [nth(nestedEmpty, '<a'), 'an id repeated by @for (g.items)'],
    [nth(nestedEmpty, '<p'), 'an id repeated by @for (gs) and 1 more'],
  ] });
});

test('duplicate-id: dynamic ids get one consolidated notice when a collision is possible', () => {
  const several = '<div [id]="a"></div><span [id]="b"></span><p id="c"></p><i [attr.id]="d"></i>';
  assert.deepEqual(duplicates(several), { findings: [], notices: [[0, 'the runtime value of [id]="a" and 2 more']] });
  // Identical expressions are not assumed to produce the same id.
  assert.deepEqual(duplicates('<div [id]="fid"></div><span [id]="fid"></span>'),
    { findings: [], notices: [[0, 'the runtime value of [id]="fid" and 1 more']] });
  // A dynamic id inside a loop may repeat.
  const loop = '@for (i of items; track i) { <div [id]="\'row-\' + i"></div> }';
  assert.deepEqual(duplicates(loop).notices.map(([, cause]) => cause), ['the runtime value of [id]="\'row-\' + i"']);
  // A property assignment of null renders an id; removing the attribute does not.
  assert.equal(duplicates('<div [id]="null"></div><span id="x"></span>').notices.length, 1);
  assert.equal(duplicates('<div [attr.id]="null"></div><span id="x"></span>').notices.length, 0);
  // No collision is possible with ids that never render at the same time.
  assert.deepEqual(duplicates('@if (x) { <div [id]="a"></div> } @else { <p id="c"></p> }'), { findings: [], notices: [] });
});

test('form-control-name uses the shared id index; possible duplicates are undecided', () => {
  // Intentional 4.6 changes: a duplicate that may render with the control, including in another iteration,
  // leaves its label association undecided instead of silently counting as possibly named (or being ignored).
  assert.deepEqual(forRule('@if (a) { <input id="d"> } @if (b) { <span id="d"></span> }', 'form-control-name'), {
    findings: [], notices: [['<input id="d">', 'id="d" on <span> (line 1), which may render with it (@if (b))']],
  });
  assert.deepEqual(forRule('@for (i of items; track i) { @if (i.a) { <input id="e"> } @else { <span id="e"></span> } }',
    'form-control-name'), { findings: [], notices: [['<input id="e">',
    'id="e" on <span> (line 1), which may render with it in another iteration of @for (items)']] });
  // Unchanged: a coexisting duplicate counts as possibly named; an exclusive one is ignored.
  assert.deepEqual(forRule('<input id="d"><span id="d"></span>', 'form-control-name'), { findings: [], notices: [] });
  assert.deepEqual(forRule('@if (a) { <input id="d"> } @else { <span id="d"></span> }', 'form-control-name').findings,
    ['<input id="d">']);
});

test('heading-order: sequences, branches, loops, fragments, projection and visibility', () => {
  check('heading-order', 'h3', {
    finding: [
      '<h1>A</h1><h3>B</h3>',
      ['<h2>A</h2><h4>B</h4>', 'h4'],
      // A conditional heading is compared with the heading that always precedes it.
      '<h1>A</h1> @if (x) { <h3>B</h3> }',
      '<h1>A</h1><h3 *ngIf="x">B</h3>',
      // The first loop iteration follows the heading before the loop.
      '<h1>A</h1> @for (i of items; track i) { <h3>B</h3> }',
      // Every possible predecessor skips a level.
      ['<h2>A</h2> @if (a) { <h1>x</h1> } <h4>B</h4>', 'h4'],
      ['<h1>A</h1><h2 [hidden]="x">B</h2><h4>C</h4>', 'h4'],
      // An exhaustive group always renders one of its headings.
      ['<h1>A</h1> @if (a) { <h2>x</h2> } @else { <h2>y</h2> } <h4>B</h4>', 'h4'],
      // Within one branch, the branch's own heading precedes.
      '@if (a) { <h1>x</h1><h3>y</h3> } @else { <h2>z</h2> }',
      // A hidden heading is not part of the sequence.
      '<h1>A</h1><h2 hidden>B</h2><h3>C</h3>',
      '<h1>A</h1><h2 aria-hidden="true">B</h2><h3>C</h3>',
      '<h1 [class.big]="b">A</h1><h3 (click)="t()" [attr.data-id]="i">B</h3>',
    ],
    clean: [
      '<h1>A</h1><h2>B</h2><h3>C</h3>',
      '<h3>A</h3><h1>B</h1>',
      '<h3>First</h3>',
      // Mutually exclusive headings are not consecutive.
      '@if (a) { <h1>x</h1> } @else { <h3>y</h3> }',
      '@if (a) { <h3>A</h3> } <h1>B</h1>',
      '<h1>A</h1> @if (a) { <h2>x</h2> } @else { <h2>y</h2> } <h3>B</h3>',
      '<h1>A</h1> @switch (m) { @case (1) { <h2>x</h2> } @default { <h2>y</h2> } } <h3>B</h3>',
      '<h1>A</h1> @if (a) { <h2>x</h2> } @else if (b) { <h2>y</h2> } @else { <h2>z</h2> } <h3>B</h3>',
      // A later heading in the same rendering always comes between an earlier one and this heading.
      '<h3>A</h3> @for (i of items; track i) { <h2>x</h2><h3>y</h3> } <h4>C</h4>',
      '<h1>A</h1><h3 hidden>B</h3>',
      '<div hidden><h1>A</h1><h3>B</h3></div>',
      '<h1>A</h1><h3 role="presentation">B</h3>',
    ],
    notice: [
      // An exhaustive group whose branches disagree is undecided, citing its branches.
      ['@if (a) { <h1>x</h1> } @else { <h2>y</h2> } <h3>B</h3>', 'a conditional <h1> (@if (a)) and 1 more'],
      ['<h2>A</h2> @if (a) { <h2>x</h2> } @else { <h3>y</h3> } <h4>B</h4>', 'a conditional <h2> (@if (a)) and 1 more', 'h4'],
      ['<h1>A</h1> @if (x) { <h2>B</h2> } <h3>C</h3>', 'a conditional <h2> (@if (x))'],
      ['<h1>A</h1><h2 *ngIf="x">B</h2><h3>C</h3>', 'a conditional <h2> (*ngIf="x")'],
      ['<h1>A</h1> @if (a) { <h2>x</h2> } @else if (b) { <h2>y</h2> } <h3>B</h3>', 'a conditional <h2> (@if (a)) and 1 more'],
      // An exhaustive group counts only when every branch has a heading, one level deep.
      ['<h1>A</h1> @if (a) { <h2>x</h2> } @else { <p>y</p> } <h3>B</h3>', 'a conditional <h2> (@if (a))'],
      ['<h1>A</h1> @if (a) { @if (b) { <h2>x</h2> } @else { <h2>y</h2> } } @else { <h2>z</h2> } <h3>B</h3>',
        'a conditional <h2> (@if (a)) and 2 more'],
      // A heading that may be first is never a definite skip.
      ['@if (a) { <h1>A</h1> } <h3>B</h3>', 'a conditional <h1> (@if (a))'],
      ['<h1>A</h1><h2 [hidden]="x">B</h2><h3>C</h3>', '[hidden]="x" on <h2>'],
      ['<h1>A</h1><h3 [hidden]="h">B</h3>', '[hidden]="h"'],
      ['<h1>A</h1> @for (i of items; track i) { <h2>x</h2> } <h3>B</h3>', 'a conditional <h2> (@for (items))'],
      // Later iterations follow the previous iteration's last heading, which may take another branch.
      ['@for (i of items; track i) { <h3>B</h3><h1>C</h1> }', 'the last heading of the previous iteration of @for (items)'],
      ['<section *ngFor="let s of sections"><h3>B</h3><h1>C</h1></section>',
        'the last heading of the previous iteration of *ngFor="sections"'],
      ['@for (i of items; track i) { @if (i.a) { <h1>x</h1> } @else { <h3>y</h3> } }',
        'the last heading of the previous iteration of @for (items)'],
      ['<h1>A</h1><ng-template #t><h3>B</h3></ng-template>', 'where the template fragment (<ng-template>) renders'],
      ['<h1>A</h1><app-card><h2>x</h2></app-card><h3>B</h3>', 'an <h2> projected into <app-card>'],
      // Content this template cannot see may add headings between them (F3).
      ['<h1>A</h1><app-intro></app-intro><h3>B</h3>', 'the content of <app-intro>'],
      ['<h1>A</h1><ng-content></ng-content><h3>B</h3>', 'content projected into <ng-content>'],
      ['<h1>A</h1><ng-container *ngTemplateOutlet="t"></ng-container><h3>B</h3>', 'content rendered into <ng-container> by a directive'],
      ['<div [hidden]="h"><h1>A</h1><h3>B</h3></div>', '[hidden]="h" on <div>'],
    ],
  });
  assert.equal(scan('<h2>A</h2> @if (a) { <h1>x</h1> } <h4>B</h4>').issues[0].message.split('. ')[0],
    'Heading level skipped from <h2> to <h4>');
  assert.equal(scan('<h1>A</h1> @if (a) { <h2>x</h2> } @else { <h2>y</h2> } <h4>B</h4>').issues[0].message.split('. ')[0],
    'Heading level skipped from <h2> to <h4>');
});

test('Phase 4.6 finding and notice ranges are exact with CRLF, surrogate pairs and multi-line start tags', () => {
  const source = '<p>😀</p>\r\n<h1>A</h1>\r\n<h3\r\n  class="x">B</h3>\r\n<div id="a"></div><span\r\n  id="a"></span>\r\n@if (x) { <h2>C</h2> }\r\n<h4>D</h4>';
  const outcome = scan(source);
  assert.deepEqual(outcome.issues.map(({ ruleId, range }) => [ruleId, range]), [
    ['heading-order', { startLine: 2, startCharacter: 0, endLine: 3, endCharacter: 12 }],
    ['duplicate-id', { startLine: 4, startCharacter: 18, endLine: 5, endCharacter: 9 }],
  ]);
  assert.equal(text(source, outcome.issues[1].range), '<span\r\n  id="a">');
  assert.deepEqual(noticesOf(outcome).map(({ range }) => range), [{ startLine: 7, startCharacter: 0, endLine: 7, endCharacter: 4 }]);
});

test('static markup gives the same heading-order and duplicate-id findings on both routes, except documented differences', () => {
  const ids = ['heading-order', 'duplicate-id'];
  const relevant = (outcome) => outcome.issues.filter((issue) => ids.includes(issue.ruleId));
  const corpus = [
    '<h1>A</h1><h3>B</h3>',
    '<h1>A</h1><h2>B</h2><h3>C</h3><h2>D</h2><h4>E</h4>',
    '<h3>A</h3><h1>B</h1><h2>C</h2>',
    '<h2>A</h2><h6>B</h6>',
    '<h1>A</h1><h2 hidden>B</h2><h3>C</h3>',
    '<h1>A</h1><div aria-hidden="true"><h2>B</h2></div><h3>C</h3>',
    '<h1>A</h1><h2 role="none">B</h2><h4>C</h4>',
    '<h1></h1><h3></h3>',
    '<div id="a"></div><span id="a"></span>',
    '<div id="a"></div><span id="b"></span><p id="a"></p><i id="a"></i>',
    '<div id=" a "></div><span id="a"></span>',
    '<div id=""></div><span id=""></span>',
    '<svg><g id="a"></g></svg><div id="a"></div>',
    '<ul>\r\n  <li id="x"></li><li\r\n    id="x"></li>\r\n</ul>\r\n<h1>A</h1>\r\n<h3\r\n  class="y">B</h3>',
    '<p>😀😀</p><h2>A</h2><h4>B</h4>',
  ];
  for (const source of corpus) assert.deepEqual(relevant(scan(source)), relevant(scanHtml(source)), source);
  for (const ruleId of ids) assert.ok(corpus.some((source) => scanHtml(source).issues.some((issue) => issue.ruleId === ruleId)), ruleId);

  const found = (outcome) => relevant(outcome).map(({ ruleId }) => ruleId);
  for (const [source, html, angular] of [
    // Hidden, aria-hidden and presentational elements keep their ids (Angular route only).
    ['<div hidden id="a"></div><span id="a"></span>', [], ['duplicate-id']],
    ['<div aria-hidden="true"><b id="a"></b></div><span id="a"></span>', [], ['duplicate-id']],
    // Component content between headings may add headings (F3): a notice on the Angular route.
    ['<h1>A</h1><app-intro></app-intro><h3>B</h3>', ['heading-order'], []],
    // Razor server-control exclusions apply to the HTML/Razor route only.
    ['<div runat="server"><b id="a"></b></div><span id="a"></span>', [], ['duplicate-id']],
  ]) {
    assert.deepEqual(found(scanHtml(source)), html, source);
    assert.deepEqual(found(scan(source)), angular, source);
  }
});

test('large templates with nested control flow give stable results (stress test, no timing assertion)', () => {
  const sections = [];
  for (let index = 0; index < 220; index++) {
    sections.push(`<section><h2>Section ${index}</h2>@if (show${index}) { <h3>Detail</h3> }` +
      `@for (row of rows${index}; track row.id) { <div id="row-${index}"><input id="field"><span [id]="dynamic${index}"></span>` +
      `<h4>Row</h4></div> } @empty { <p id="empty-${index}">None</p> }<label for="field">Field</label></section>`);
  }
  for (let index = 0; index < 120; index++) sections.push(`@if (flag${index}) { <h${2 + (index % 3)}>Conditional</h${2 + (index % 3)}> }`);
  const source = sections.join('\n');
  const outcome = scan(source);
  assert.equal(outcome.status, 'partial');
  // Every static id inside a loop may repeat; the 220 "field" inputs coexist with each other only across sections.
  const counts = {};
  for (const issue of outcome.issues) counts[issue.ruleId] = (counts[issue.ruleId] ?? 0) + 1;
  assert.equal(counts['duplicate-id'] ?? 0, 0);
  assert.equal(counts['heading-order'] ?? 0, 0);
  const duplicateNotices = outcome.notices.filter((notice) => notice.message.startsWith('Duplicate Element ID'));
  // 220 row ids and 220 field ids may repeat, plus one consolidated notice for the dynamic ids.
  assert.equal(duplicateNotices.length, 441);
});

/** inline-text-contrast findings as [offset, token, ratio] and notices as [start tag, cause]. */
function contrast(source) {
  const outcome = scan(source);
  const prefix = 'Inline Text Contrast Review not checked: depends on ';
  const cause = (message) => {
    const rest = message.slice(prefix.length, -1);
    return rest.startsWith('the runtime value of ') ? rest.slice('the runtime value of '.length) : rest;
  };
  return {
    findings: outcome.issues.filter((issue) => issue.ruleId === 'inline-text-contrast').map((issue) => [
      offset(source, issue.range.startLine, issue.range.startCharacter), text(source, issue.range), /measures ([\d.]+):1/.exec(issue.message)[1],
    ]),
    notices: noticesOf(outcome).filter((notice) => notice.message.startsWith(prefix)).map((notice) => [text(source, notice.range), cause(notice.message)]),
  };
}
const LOW = 'color:#aaa; background-color:#fff';
/** Rows are [source, token, ratio]; the token occurs once in the source. */
function contrastFindings(rows) {
  for (const [source, token, ratio] of rows) {
    assert.deepEqual(contrast(source), { findings: [[source.indexOf(token), token, ratio]], notices: [] }, source);
  }
}
const contrastClean = (sources) => {
  for (const source of sources) assert.deepEqual(contrast(source), { findings: [], notices: [] }, source);
};
/** Rows are [source, cause]; the notice is at the paragraph's start tag. */
function contrastNotices(rows) {
  for (const [source, cause] of rows) {
    assert.deepEqual(contrast(source), { findings: [], notices: [[startTagOf(source, 'p'), cause]] }, source);
  }
}

test('inline-text-contrast: static and bound colours follow Angular styling precedence', () => {
  contrastFindings([
    [`<p style="${LOW}">Text</p>`, '#aaa', '2.32'],
    // [style.prop] overrides the static declaration; camelCase and padded literals are located exactly.
    ['<p style="color:#000; background-color:#fff" [style.color]="\'#bbb\'">Text</p>', '#bbb', '1.92'],
    ['<p [style.color]=" \'#bbb\' " [style.backgroundColor]="\'#fff\'">Text</p>', '#bbb', '1.92'],
    ['<p [style.color]="\'#AAA\'" [style.background-color]="\'#ffffff\'">Text</p>', '#AAA', '2.32'],
    // undefined delegates to the next source: the map, then the static style.
    [`<p style="${LOW}" [style.color]="undefined">Text</p>`, '#aaa', '2.32'],
    ['<p style="color:#000; background-color:#fff" [style]="{ color: \'#bbb\' }">Text</p>', '#bbb', '1.92'],
    ['<p style="color:#000; background-color:#fff" [style]="{ color: \'#bbb\' }" [style.color]="undefined">Text</p>', '#bbb', '1.92'],
    ['<p [style]="{ color: \'#bbb\', \'background-color\': \'#fff\' }">Text</p>', '#bbb', '1.92'],
    // NgStyle writes over the static style.
    ['<p style="color:#000; background-color:#fff" [ngStyle]="{ \'color\': \'#bbb\', \'width.px\': w }">Text</p>', '#bbb', '1.92'],
    ['<p style="background-color:#fff" [style]="null" [ngStyle]="{ color: \'#bbb\' }">Text</p>', '#bbb', '1.92'],
  ]);
  contrastClean([
    `<p style="color:#767676; background-color:#fff">Text</p>`,
    `<p style="${LOW}" [style.color]="'#000'">Text</p>`,
    `<p style="${LOW}" [style]="{ color: '#000' }">Text</p>`,
    // null and '' remove the property, including the static declaration; NgStyle also removes on undefined.
    `<p style="${LOW}" [style.color]="null">Text</p>`,
    `<p style="${LOW}" [style.color]="''">Text</p>`,
    `<p style="${LOW}" [style]="{ color: null }">Text</p>`,
    `<p style="${LOW}" [ngStyle]="{ color: undefined }">Text</p>`,
    `<p style="${LOW}" [attr.style]="null">Text</p>`,
    // Values outside the measured subset: named, translucent and unit-suffixed colours, numbers, strings and constant declarations.
    '<p [style.color]="\'red\'" style="background-color:#fff">Text</p>',
    '<p [style.color]="\'#aaa8\'" style="background-color:#fff">Text</p>',
    '<p [style.color]="0" style="background-color:#fff">Text</p>',
    `<p style="${LOW}" [style.opacity]="0.5">Text</p>`,
    `<p style="${LOW}" [style]="'width: 1px'">Text</p>`,
    `<p style="color: {{ '#aaa' }}; background-color:#fff">Text</p>`,
    // A static declaration outside the subset is not checked, whatever the bindings (HTML parity).
    `<p style="${LOW}; opacity:.5" [style.opacity]="o">Text</p>`,
    // An unresolved colour does not matter when the other colour is missing.
    '<p [style.color]="c">Text</p>',
    '<p [style.background-color]="bg" style="color:#fff; background-color:#fff; color:#000">Text</p>',
  ]);
  contrastNotices([
    [`<p style="${LOW}" [style.color]="c">Text</p>`, '[style.color]="c"'],
    [`<p style="${LOW}" [style.background-color]="bg">Text</p>`, '[style.background-color]="bg"'],
    [`<p style="${LOW}" [style.color]="">Text</p>`, '[style.color]=""'],
    [`<p style="${LOW}" [style.background]="bg">Text</p>`, '[style.background]="bg"'],
    [`<p style="${LOW}" [style.opacity]="o">Text</p>`, '[style.opacity]="o"'],
    [`<p style="${LOW}" [style.display]="d">Text</p>`, '[style.display]="d"'],
    [`<p style="${LOW}" [style]="m">Text</p>`, '[style]="m"'],
    ['<p style="color: {{ c }}; background-color:#fff">Text</p>', 'style="color: {{ c }}; background-color:#fff"'],
    [`<p style="${LOW}" [ngStyle]="o">Text</p>`, '[ngStyle]="o"'],
    [`<p style="${LOW}" [ngStyle]="{ color: c }">Text</p>`, '[ngStyle]="{ color: c }"'],
    // NgStyle and a template binding writing the same property: the last write wins at runtime.
    ['<p [ngStyle]="{ color: \'#bbb\' }" [style.color]="\'#bbb\'" style="background-color:#fff">Text</p>',
      '[ngStyle]="{ color: \'#bbb\' }" and 1 more'],
    [`<p style="${LOW}" [attr.style]="s">Text</p>`, '[attr.style]="s"'],
  ]);
});

test('inline-text-contrast: unrelated bindings, events and geometry never suppress a finding', () => {
  contrastFindings([
    `<p style="${LOW}" (click)="go()" [class.on]="on" [ngClass]="classes" [attr.title]="t" [id]="i" #ref>Text</p>`,
    `<p style="${LOW}" [style.width.px]="w" [style.maxWidth]="m" [style]="{ 'margin-top': m }">Text</p>`,
    `<p style="${LOW}" [ngStyle]="{ 'width.px': w, 'padding.em': p }">Text</p>`,
    `<div [style.width.%]="w" [class.wide]="wide" (click)="go()"><p style="${LOW}">Text</p></div>`,
    `<div [style.opacity]="null" [ngStyle]="null"><p style="${LOW}">Text</p></div>`,
    `<p style="${LOW}">Text</p><p [style.color]="c">Other</p>`,
  ].map((source) => [source, '#aaa', '2.32']));
});

test('inline-text-contrast: text applicability follows the HTML check; dynamic and conditional content is undecided', () => {
  contrastFindings([
    `<p style="${LOW}">Total {{ n }}</p>`,
    `<p style="${LOW}">{{ 'Ready' }}</p>`,
    `<p style="${LOW}">Text @if (x) { more }</p>`,
    `@for (x of xs; track x) { <p style="${LOW}">Text</p> }`,
  ].map((source) => [source, '#aaa', '2.32']));
  contrastClean([
    `<p style="${LOW}"></p>`,
    `<p style="${LOW}"> </p>`,
    `<p style="${LOW}">{{ '' }}</p>`,
    `<p style="${LOW}">Text <b>bold</b></p>`,
    `<p style="${LOW}">Text <app-badge></app-badge></p>`,
    `<p style="${LOW}"><ng-container>Text <b>bold</b></ng-container></p>`,
  ]);
  contrastNotices([
    [`<p style="${LOW}">{{ msg }}</p>`, '{{ msg }}'],
    [`<p style="${LOW}">@if (x) { Shown }</p>`, 'conditional text (@if (x))'],
    [`<p style="${LOW}"><ng-container *ngIf="x">Shown</ng-container></p>`, 'conditional text (*ngIf="x")'],
    [`<p style="${LOW}">Text @if (x) {<b>!</b>}</p>`, 'a conditional child element (@if (x))'],
    [`<p style="${LOW}"><ng-content></ng-content></p>`, 'content projected into <ng-content>'],
    [`<p style="${LOW}">Text <ng-container *ngTemplateOutlet="tpl"></ng-container></p>`, 'content rendered into <ng-container> by a directive'],
    [`<p style="${LOW}" [innerHTML]="html"></p>`, '[innerHTML]="html"'],
  ]);
});

test('inline-text-contrast: ancestor styling, visibility exclusions and stylesheets', () => {
  contrastFindings([
    // aria-hidden and presentation roles do not exclude contrast on the Angular route (approved policy).
    `<p style="${LOW}" aria-hidden="true">Text</p>`,
    `<p style="${LOW}" role="presentation">Text</p>`,
    `<p style="${LOW}" [attr.aria-hidden]="a">Text</p>`,
    `<p style="${LOW}" [hidden]="false">Text</p>`,
    `<link rel="icon" href="favicon.ico"><p style="${LOW}">Text</p>`,
  ].map((source) => [source, '#aaa', '2.32']));
  contrastClean([
    `<div style="width:1px"><p style="${LOW}">Text</p></div>`,
    `<div [style.opacity]="0.5"><p style="${LOW}">Text</p></div>`,
    `<div [style]="'color: red'"><p style="${LOW}">Text</p></div>`,
    `<p style="${LOW}" hidden>Text</p>`,
    `<div hidden><p style="${LOW}">Text</p></div>`,
    `<p style="${LOW}" [hidden]="true">Text</p>`,
  ]);
  // Phase 4.8: a stylesheet keeps the check from being evaluated; it is reported, not silently skipped.
  const sheet = 'a stylesheet in this template, so contrast was not evaluated for 1 paragraph';
  contrastNotices([
    [`<style>p { color: black }</style><p style="${LOW}">Text</p>`, sheet],
    [`@if (print) { <style>p { color: black }</style> }<p style="${LOW}">Text</p>`, sheet],
    [`<link rel="stylesheet" href="site.css"><p style="${LOW}">Text</p>`, sheet],
    [`<link rel="alternate StyleSheet" href="https://example.com/site.css"><p style="${LOW}">Text</p>`, sheet],
    [`<div [style.opacity]="fade"><p style="${LOW}">Text</p></div>`, '[style.opacity]="fade" on <div>'],
    [`<div [style]="m"><p style="${LOW}">Text</p></div>`, '[style]="m" on <div>'],
    [`<div [ngStyle]="{ color: c }"><p style="${LOW}">Text</p></div>`, '[ngStyle]="{ color: c }" on <div>'],
    [`<p style="${LOW}" [hidden]="h">Text</p>`, '[hidden]="h"'],
    [`<div [attr.hidden]="h"><p style="${LOW}">Text</p></div>`, '[attr.hidden]="h" on <div>'],
    [`<link [rel]="r" href="site.css"><p style="${LOW}">Text</p>`, '[rel]="r" on <link>'],
  ]);
});

test('inline-text-contrast: a stylesheet yields one consolidated notice covering every relevant paragraph', () => {
  const source = [
    '<style>p { color: black }</style>',
    '<p>Plain text.</p>',
    '<p style="color: red; background-color: #fff">Named colour.</p>',
    '<div style="opacity: .5"><p style="color:#aaa; background-color:#fff">Styled ancestor.</p></div>',
    '<p style="color:#aaa; background-color:#fff" hidden>Hidden.</p>',
    '<p style="color:#aaa; background-color:#fff">Text <b>child</b></p>',
    '<p style="color:#aaa; background-color:#fff" [hidden]="h">Maybe hidden.</p>',
    '<p style="color:#aaa; background-color:#fff">Insufficient.</p>',
    '<p style="color:#000; background-color:#fff">Sufficient.</p>',
    '<p style="color:#aaa; background-color:#fff" [style.color]="c">Unresolved.</p>',
  ].join('\n');
  // Candidates: maybe hidden, insufficient, sufficient and unresolved. The notice sits on the first definite one.
  assert.deepEqual(contrast(source), { findings: [], notices: [[
    '<p style="color:#aaa; background-color:#fff">',
    'a stylesheet in this template, so contrast was not evaluated for 4 paragraphs',
  ]] });
  assert.equal(noticesOf(scan(source), source)[0].range.startLine, 7);
  // No relevant paragraph: no notice.
  for (const quiet of [
    '<style>p { color: black }</style><p>Plain</p><p style="color: red; background-color: #fff">Named</p>',
    `<style>p { color: black }</style><p style="${LOW}" hidden>Hidden</p>`,
    '<link rel="stylesheet" href="site.css"><img alt="">',
  ]) assert.deepEqual(contrast(quiet), { findings: [], notices: [] }, quiet);
  // A bound rel may load a stylesheet: one notice for the template, citing the binding.
  assert.deepEqual(contrast(`<link [rel]="r" href="site.css"><p style="${LOW}">A</p><p style="color:#000; background-color:#fff">B</p>`),
    { findings: [], notices: [[`<p style="${LOW}">`, '[rel]="r" on <link>']] });
  // The HTML route is unchanged: the stylesheet disables the check silently.
  assert.deepEqual(scanHtml(source).issues.filter(({ ruleId }) => ruleId === 'inline-text-contrast'), []);
  assert.equal(scanHtml(source).status, 'analyzed');
});

test('inline-text-contrast is checked once in every branch, loop and fragment, with exact token ranges', () => {
  const blocks = [
    ['@if (a) {', '} @else {', '}'],
    ['@for (x of xs; track x) {', '} @empty {', '}'],
    ['<ng-template #tpl>', '', '</ng-template>'],
    ['<ng-container *ngIf="x">', '', '</ng-container>'],
  ];
  const body = `<p style="${LOW}">Text</p>`;
  const source = blocks.map(([open, middle, close]) => `${open} ${body} ${middle}${middle ? ' ' + body + ' ' : ''}${close}`).join('\n');
  assert.equal(scan(source).issues.filter(({ ruleId }) => ruleId === 'inline-text-contrast').length, 6);

  const multiline = '<p>😀</p>\r\n<p title="😀"\r\n  [style.color]="\'#bbb\'"\r\n  style="background-color:#fff">Bound.</p>\r\n<p style="background-color:#fff;\r\n  color: #aaa" [style.opacity]="o">Notice.</p>';
  const outcome = scan(multiline);
  assert.deepEqual(outcome.issues.map(({ ruleId, range }) => [ruleId, range]),
    [['inline-text-contrast', { startLine: 2, startCharacter: 18, endLine: 2, endCharacter: 22 }]]);
  assert.equal(text(multiline, outcome.issues[0].range), '#bbb');
  assert.deepEqual(noticesOf(outcome).map(({ range }) => range), [{ startLine: 4, startCharacter: 0, endLine: 5, endCharacter: 35 }]);
  assert.equal(text(multiline, noticesOf(outcome)[0].range), '<p style="background-color:#fff;\r\n  color: #aaa" [style.opacity]="o">');
});

test('inline-text-contrast findings keep the token contract used by contrast fixes', () => {
  // Replacing the reported token with a passing colour removes the finding, for static and bound sources alike.
  for (const source of [
    `<p style="${LOW}">Text</p>`,
    '<p [style.color]="\'#aaa\'" style="background-color:#fff">Text</p>',
    '<p [style]="{ color: \'#aaa\', \'background-color\': \'#fff\' }">Text</p>',
    '<p style="background-color:#fff" [ngStyle]="{ color: \'#aaa\' }">Text</p>',
  ]) {
    const [issue] = scan(source).issues;
    assert.equal(issue.ruleId, 'inline-text-contrast', source);
    assert.match(text(source, issue.range), /^#[\da-f]{3}$/i, source);
    assert.equal(issue.severity, 'warning');
    assert.deepEqual(issue.wcagCriteria, ['1.4.3']);
    assert.match(issue.message, /^Declared foreground #aaa on background #fff measures 2\.32:1\. Check the rendered colours/);
    const start = offset(source, issue.range.startLine, issue.range.startCharacter);
    const end = offset(source, issue.range.endLine, issue.range.endCharacter);
    const fixed = source.slice(0, start) + '#595959' + source.slice(end);
    assert.deepEqual(scan(fixed).issues, [], fixed);
  }
});

test('static markup gives the same inline-text-contrast findings on both routes, except documented differences', () => {
  const relevant = (outcome) => outcome.issues.filter((issue) => issue.ruleId === 'inline-text-contrast');
  const paragraph = (style, body = 'Your request has been received.') => `<p style="${style}">${body}</p>`;
  const corpus = [
    "<P STYLE = ' BACKGROUND-COLOR : #ffffff ; \t CoLoR : #AAA ; '> Notice </P>",
    paragraph('color:#959595; background-color:#fff'),
    paragraph('color:#949494; background-color:#fff'),
    paragraph('color:#767676; background-color:#fff'),
    ...[
      'color:#aaa', 'background-color:#fff', 'color:#aaa; COLOR:#bbb; background-color:#fff',
      'color:#aaa; background-color:#fff; background-color:#111', 'color:var(--text); background-color:#fff',
      'color:black; background-color:#fff', 'color:#aaa8; background-color:#fff', 'color:#aaa; background:#fff',
      'color:#aaa!important; background-color:#fff', 'color:#aaa; background-color:#fff; opacity:.5',
      'color:#aaa; /* comment */ background-color:#fff', 'color:&#35;aaa; background-color:#fff',
    ].map((style) => paragraph(style)),
    '<p style=color:#aaa;background-color:#fff>Text</p>',
    '<div style="color:#aaa; background-color:#fff">Text</div>',
    paragraph(LOW, ' \t '),
    paragraph(LOW, 'Prefix <em>nested text</em>'),
    '<div hidden>' + paragraph(LOW) + '</div>',
    '<div style="opacity:.5">' + paragraph(LOW) + '</div>',
    '<link rel="alternate StyleSheet" href="/site.css">' + paragraph(LOW),
    '<style>@media print { p { color: black } }</style>' + paragraph(LOW),
    '<section>\r\n  <p class="note"\r\n     style="background-color:#fff;\r\n            color: #aaa">CRLF.</p>\r\n</section>',
  ];
  for (const newline of ['\r\n', '\n']) {
    corpus.push(['😀 <p title="😀" style="color:#aaa; background-color:#fff">First.</p>', '<p style="background-color:#fff;', '  color: #aaa">Second.</p>'].join(newline));
  }
  for (const source of corpus) assert.deepEqual(relevant(scan(source)), relevant(scanHtml(source)), source);
  assert.ok(corpus.filter((source) => relevant(scanHtml(source)).length > 0).length >= 4);

  const found = (outcome) => relevant(outcome).map(({ ruleId }) => ruleId);
  for (const [source, html, angular] of [
    // aria-hidden and presentation roles do not exclude inline-text-contrast on the Angular route.
    [`<p style="${LOW}" aria-hidden="true">Text</p>`, [], ['inline-text-contrast']],
    [`<div aria-hidden="true"><p style="${LOW}">Text</p></div>`, [], ['inline-text-contrast']],
    [`<p style="${LOW}" role="none">Text</p>`, [], ['inline-text-contrast']],
    // Razor server-control exclusions apply to the HTML/Razor route only.
    [`<div runat="server"><p style="${LOW}">Text</p></div>`, [], ['inline-text-contrast']],
    // The HTML route reads {{ msg }} as literal text; on Angular it is a runtime value (notice).
    [`<p style="${LOW}">{{ msg }}</p>`, ['inline-text-contrast'], []],
  ]) {
    assert.deepEqual(found(scanHtml(source)), html, source);
    assert.deepEqual(found(scan(source)), angular, source);
  }
});

test('native <template> content is inert on both routes; ng-template and SVG templates are still analyzed', () => {
  const ruleIds = (outcome) => outcome.issues.map(({ ruleId }) => ruleId);
  // Each pair: [source, rules reported on both routes]. Content inside <template> neither reports nor
  // satisfies anything: no ids, labels, names, headings, header cells, caption tracks or contrast text.
  for (const [source, expected] of [
    ['<div id="a"></div><template><span id="a"></span></template>', []],
    ['<template id="t"></template><div id="t"></div>', ['duplicate-id']],
    ['<template><label for="q">Query</label></template><input id="q">', ['form-control-name']],
    ['<h1>T</h1><template><h2>X</h2></template><h3>Y</h3>', ['heading-order']],
    ['<table><tr><td>x</td></tr><template><tr><th>H</th></tr></template></table>', ['table-headers']],
    ['<video><template><track kind="captions"></template></video>', ['media-captions']],
    ['<button><template>Save</template></button>', ['button-name']],
    ['<template><img><a href="/x"></a><div (click)="go()"></div><iframe></iframe></template>', []],
    [`<template><p style="${LOW}">Text</p></template>`, []],
    [`<p style="${LOW}">Text<template>x</template></p>`, []],
    ['<template>@if (a) { <img> } <ng-content></ng-content></template><TEMPLATE><img></TEMPLATE>', []],
  ]) {
    const angular = scan(source);
    assert.deepEqual(ruleIds(angular), expected, source);
    assert.deepEqual(noticesOf(angular, source), [], source);
    assert.deepEqual(ruleIds(scanHtml(source)), expected, source);
  }
  // A template's own attributes still count, and ranges are exact.
  const own = scan('<p>😀</p>\r\n<template\r\n  id="t"><img></template><div id="t"></div>');
  assert.deepEqual(own.issues.map(({ ruleId, range }) => [ruleId, range]),
    [['duplicate-id', { startLine: 2, startCharacter: 25, endLine: 2, endCharacter: 37 }]]);
  // ng-template and SVG <template> content is analyzed as before.
  assert.deepEqual(ruleIds(scan('<ng-template><img></ng-template>')), ['image-text-alternative']);
  assert.deepEqual(ruleIds(scan('<svg><template><a href="/x"></a></template></svg><img>')), ['image-text-alternative']);
});

test('form-control-name label index: every association path is kept, deduplicated and in source order', () => {
  const rule = 'form-control-name';
  for (const [source, findings, notices] of [
    // Several labels share one `for`: any naming label names the control.
    ['<label for="a"></label><label for="a">Name</label><input id="a">', [], []],
    ['<label for="a"></label><input id="a">', ['<input id="a">'], []],
    // Empty and differently spaced `for` values never match (exact matching, as on HTML).
    ['<label for="">Empty</label><input id="">', ['<input id="">'], []],
    ['<label for=" a">Name</label><input id="a">', ['<input id="a">'], []],
    // A wrapping label whose `for` names another control does not label the wrapped one.
    ['<label for="b">Wrap <input id="a"></label>', ['<input id="a">'], []],
    // Unresolved `for` with a known id, and a known `for` with an unresolved id, stay undecided.
    ['<label [for]="f">Name</label><input id="a">', [], [['<input id="a">', '[for]="f" on <label>']]],
    ['<label for="a">Name</label><input [id]="d">', [], [['<input [id]="d">', '[id]="d"']]],
    // Without an id, an unresolved `for` cannot reach the control.
    ['<label [for]="f">Name</label><input>', ['<input>'], []],
    // A wrapping label with an unresolved `for` is reached once, through both index paths.
    ['<label [for]="f">Wrap <input id="a"></label>', [], [['<input id="a">', '[for]="f" on <label>']]],
    // The cached naming of a label is never reused for the control it wraps (whose own content is skipped).
    ['<input id="b"><label [for]="f"><input id="a"></label>', ['<input id="a">'], [['<input id="b">', '[for]="f" on <label>']]],
    // Mutually exclusive branches never associate.
    ['@if (x) { <label for="a">Name</label> } @else { <input id="a"> }', ['<input id="a">'], []],
  ]) {
    assert.deepEqual(forRule(source, rule), { findings, notices }, source);
  }
});

// ---- Fix verification (Phase 5 S3) ----
const { verifyAngularFinding } = require('../dist/accessibility/findingVerification.js');
const { evaluateAngularTemplate, evaluateAngularTarget, ANGULAR_RULE_IDS } = require('../dist/accessibility/angularDetectors.js');
const { parseAngularTemplate, createLineMap } = require('../dist/accessibility/angular.js');

const spanAt = (source, text) => {
  const start = source.indexOf(text);
  assert.ok(start >= 0, text);
  return { start, end: start + text.length };
};

/**
 * Apply `replacement` over the `nth` finding of `ruleId` in `before` (or over `target`, an offset span such as
 * the whole element), exactly as the fix workflow does, and verify it at the confirmed version.
 */
function verifyFix(before, ruleId, replacement, { target, nth = 0, request: adjust = (request) => request, version = 2, options } = {}) {
  const issue = scan(before).issues.filter((finding) => finding.ruleId === ruleId)[nth];
  assert.ok(issue, `${ruleId} finding in ${before}`);
  const findingSpan = {
    start: offset(before, issue.range.startLine, issue.range.startCharacter),
    end: offset(before, issue.range.endLine, issue.range.endCharacter),
  };
  const span = target ?? findingSpan;
  const map = createLineMap(before);
  const [from, to] = [map(span.start), map(span.end)];
  const after = before.slice(0, span.start) + replacement + before.slice(span.end);
  const request = adjust({
    finding: { issue, originalText: before.slice(findingSpan.start, findingSpan.end), documentVersion: 1 },
    edit: {
      issueId: issue.id, fileUri, documentVersion: 1, replacementText: replacement, originalText: before.slice(span.start, span.end),
      range: { startLine: from.line, startCharacter: from.character, endLine: to.line, endCharacter: to.character },
    },
    confirmedVersion: 2,
  });
  const result = verifyAngularFinding(after, fileUri, version, request, options ?? { template, angularCompiler: ready });
  return { result, after, issue };
}

test('fix verification: genuine fixes are resolved by rule evaluation, including cross-element rules', () => {
  const cases = [
    // [rule, before, replacement, target text (whole element) or undefined (the finding's range)]
    ['image-text-alternative', '<img src="a.png">', '<img src="a.png" alt="Logo">'],
    ['button-name', '<button type="button"></button>', '<button type="button" aria-label="Save">'],
    ['clickable-non-interactive', '<div (click)="open()">Open</div>', '<div (click)="open()" tabindex="0" role="button">'],
    ['inline-text-contrast', '<p style="background-color:#fff;color:#999999">Text</p>', '#595959'],
    ['inline-text-contrast', '<p [style.color]="\'#999999\'" style="background-color:#fff">Text</p>', '#595959'],
    // duplicate-id and heading-order are decided against the other elements of the edited template.
    ['duplicate-id', '<div id="a"></div>\n<span id="a"></span>', '<span id="b">'],
    ['heading-order', '<h1>A</h1>\n<h3>B</h3>', '<h2>B</h2>', '<h3>B</h3>'],
    // A start tag with inserted children keeps its original end tag, so it is still the original table.
    ['table-headers', '<table class="totals"><tr><td>1</td></tr></table>', '<table class="totals"><thead><tr><th>Item</th></tr></thead>'],
    // An exclusion that only may apply does not matter once the violation is decided false.
    ['image-text-alternative', '<img src="a.png">', '<img src="a.png" alt="Logo" [hidden]="collapsed">'],
  ];
  for (const [ruleId, before, replacement, whole] of cases) {
    const { result, after } = verifyFix(before, ruleId, replacement, whole ? { target: spanAt(before, whole) } : {});
    assert.equal(result.status, 'resolved', `${ruleId}: ${after}\n${result.detail}`);
    assert.deepEqual(result.reviewFlags, [], after);
    assert.equal(result.documentVersion, 2);
    assert.ok(!scan(after).issues.some((finding) => finding.ruleId === ruleId), after);
  }
  // Verified per finding: an unrelated undecided check leaves the template partial, not the fix unverified.
  const { result, after } = verifyFix('<img src="a.png">\n<img [attr.alt]="caption">', 'image-text-alternative', '<img src="a.png" alt="Logo">');
  assert.equal(scan(after).status, 'partial');
  assert.equal(result.status, 'resolved');
});

test('fix verification: an empty or possibly empty alt satisfies the check but is flagged for decorative review', () => {
  for (const [replacement, flags] of [
    ['<img src="a.png" alt="">', ['decorative-image']],
    ['<img src="a.png" alt="  ">', ['decorative-image']],
    ['<img src="a.png" [alt]="caption">', ['decorative-image']],
    ['<img src="a.png" [attr.alt]="\'\'">', ['decorative-image']],
    ['<img src="a.png" alt="Logo">', []],
    ['<img src="a.png" aria-label="Logo">', []],
  ]) {
    const { result } = verifyFix('<img src="a.png">', 'image-text-alternative', replacement);
    assert.equal(result.status, 'resolved', replacement);
    assert.deepEqual(result.reviewFlags, flags, replacement);
  }
});

test('fix verification: remaining violations and undecidable checks are never resolved', () => {
  let { result, after } = verifyFix('<p style="background-color:#fff;color:#999999">Text</p>', 'inline-text-contrast', '#aaaaaa');
  assert.equal(result.status, 'remains');
  assert.equal(text(after, result.issue.range), '#aaaaaa');
  assert.deepEqual(result.issue, scan(after).issues[0]);
  // A static alt does not override the binding that removes it.
  ({ result } = verifyFix('<img src="a.png" [attr.alt]="null">', 'image-text-alternative', '<img src="a.png" alt="Logo" [attr.alt]="null">'));
  assert.equal(result.status, 'remains');
  // The new id duplicates another element.
  ({ result } = verifyFix('<div id="a"></div><div id="b"></div><span id="a"></span>', 'duplicate-id', '<span id="b">'));
  assert.equal(result.status, 'remains');

  ({ result, after } = verifyFix('<img src="a.png">', 'image-text-alternative', '<img src="a.png" [attr.alt]="caption">'));
  assert.equal(result.status, 'undecided');
  assert.deepEqual(result.notice, scan(after).notices[0]);
  // A dynamic id may collide with the new id. The scan's consolidated notice sits on the <p>, not on the
  // edited <span>, so the absence of a notice there must not count as a fix.
  ({ result, after } = verifyFix('<p [id]="sectionId"></p>\n<div id="a"></div>\n<span id="a"></span>', 'duplicate-id', '<span id="b">'));
  assert.equal(result.status, 'undecided');
  assert.match(result.notice.message, /^Duplicate Element ID fix not confirmed: depends on the runtime value of \[id\]="sectionId" on <p>\.$/);
  assert.deepEqual(scan(after).notices.map(({ range }) => range.startLine), [0]);
});

test('fix verification: scope changes are out of scope, never resolved', () => {
  const cases = [
    // [rule, before, replacement, target text or undefined, expected scope]
    // Any role makes a button "possibly named", so this button is still unnamed but no longer checked.
    ['button-name', '<button type="button"></button>', '<button type="button" role="presentation">', undefined, 'conservative'],
    ['image-text-alternative', '<img src="a.png">', '<img src="a.png" hidden>', undefined, 'excluded'],
    ['image-text-alternative', '<img src="a.png">', '<img src="a.png" aria-hidden="true">', undefined, 'excluded'],
    ['link-name', '<a href="/help"></a>', '<a>', undefined, 'conservative'],
    ['form-control-name', '<input type="text">', '<input type="hidden">', undefined, 'conservative'],
    ['inline-text-contrast', '<p style="background-color:#fff;color:#999999">Text</p>', 'red', undefined, 'conservative'],
    // The complete element replaced by a button: the clickable-div rule no longer applies, so the original
    // finding is not verified as fixed (the button is subject to button-name instead).
    ['clickable-non-interactive', '<div (click)="open()">Open</div>', '<button type="button" (click)="open()">Open</button>',
      '<div (click)="open()">Open</div>', 'not-applicable'],
    ['table-headers', '<table><tr><td>1</td></tr></table>', '<table><tr><th>1</th></tr></table>', '<table><tr><td>1</td></tr></table>', 'conservative'],
  ];
  for (const [ruleId, before, replacement, whole, scope] of cases) {
    const { result, after } = verifyFix(before, ruleId, replacement, whole ? { target: spanAt(before, whole) } : {});
    assert.deepEqual([result.status, result.scope], ['out-of-scope', scope], `${ruleId}: ${after}\n${result.detail}`);
    // The scan reports nothing, which is exactly why a missing finding is not proof of a fix.
    assert.ok(!scan(after).issues.some((finding) => finding.ruleId === ruleId), after);
  }
  const { result } = verifyFix('<div (click)="open()">Open</div>', 'clickable-non-interactive',
    '<button type="button" (click)="open()">Open</button>', { target: spanAt('<div (click)="open()">Open</div>', '<div (click)="open()">Open</div>') });
  assert.equal(result.detail, 'Keyboard-Inaccessible Click Handler does not apply to the <button> that replaced the <div>, so the original finding is not verified as fixed.');
});

test('fix verification: a replacement containing an element with the same tag is not the original element', () => {
  const table = '<table class="totals"><tr><td>1</td></tr></table>';
  for (const [before, ruleId, replacement, whole, status] of [
    // A new table at the same position closes before the original content; the original table follows it.
    [table, 'table-headers', '<table class="new"><tr><th>H</th></tr></table><table class="totals">', undefined, 'ambiguous'],
    // Leading whitespace moves the start tag away from the original position.
    [table, 'table-headers', '\n<table class="totals"><thead><tr><th>Item</th></tr></thead>', undefined, 'ambiguous'],
    // A sibling inserted before the start tag: an <img> still starts at the position, but not the original one.
    ['<p><img src="a.png"></p>', 'image-text-alternative', '<img src="b.png" alt="B"><img src="a.png">', undefined, 'ambiguous'],
    // A start-tag edit that also inserts a sibling after the start tag's element.
    ['<span id="a"></span><div id="a"></div>', 'duplicate-id', '<div id="b"></div><div id="a">', undefined, 'ambiguous'],
    // A whole element replaced by two elements, or removed.
    ['<img src="a.png">', 'image-text-alternative', '<img src="a.png" alt="A"><img src="c.png">', '<img src="a.png">', 'ambiguous'],
    ['<p>x</p><img src="a.png">', 'image-text-alternative', 'Logo', '<img src="a.png">', 'not-found'],
  ]) {
    const { result, after } = verifyFix(before, ruleId, replacement, whole ? { target: spanAt(before, whole) } : {});
    assert.equal(result.status, status, `${after}\n${result.detail}`);
  }
  // An edit range that is neither the finding's range nor its whole element: the start tag plus a child's start tag.
  let { result } = verifyFix('<button type="button"><span></span></button>', 'button-name', '<button type="button" aria-label="Save"><span>',
    { target: { start: 0, end: '<button type="button"><span>'.length } });
  assert.equal(result.status, 'ambiguous');
  assert.equal(result.detail, "The edit covers neither the finding's range nor its whole element.");
  // The edited template no longer parses: a start tag changed without its end tag.
  ({ result } = verifyFix('<h1>A</h1>\n<h3>B</h3>', 'heading-order', '<h2>'));
  assert.equal(result.status, 'unavailable');
  assert.match(result.detail, /^The edited template does not parse \(line 2, column 6: Unexpected closing tag "h3"/);
});

test('fix verification: stale versions and mismatched source or edit context are rejected', () => {
  const before = '<img src="a.png">';
  const fix = '<img src="a.png" alt="Logo">';
  const status = (options) => verifyFix(before, 'image-text-alternative', fix, options).result;
  assert.equal(status({ version: 3 }).status, 'stale');
  assert.equal(status({ version: 3 }).detail, 'The document is at version 3, but the edit was confirmed at version 2.');
  // Confirmed at the version the edit was made against (the document is still at that version).
  const confirmedEarly = (request) => ({ ...request, confirmedVersion: 1 });
  for (const [adjust, detail] of [
    [(request) => ({ ...request, edit: { ...request.edit, documentVersion: 0 } }), /made against version 0, not version 1/],
    [(request) => ({ ...request, edit: { ...request.edit, issueId: 'other' } }), /different finding/],
    [(request) => ({ ...request, edit: { ...request.edit, fileUri: 'file:///other.component.html' } }), /different files/],
    [confirmedEarly, /cannot be confirmed at or before/],
    [(request) => ({ ...request, edit: { ...request.edit, replacementText: '<img src="a.png" alt="Other">' } }), /does not contain the applied replacement/],
    [(request) => ({ ...request, edit: { ...request.edit, originalText: '<img src="b.png">' } }), /finding's source text is not at its range/],
    [(request) => ({ ...request, finding: { ...request.finding, originalText: '<img>' } }), /finding's source text is not at its range/],
    [(request) => ({ ...request, finding: { ...request.finding, issue: { ...request.finding.issue, ruleId: 'button-name' } } }),
      /version before the edit does not report this finding/],
    [(request) => ({ ...request, finding: { ...request.finding, issue: { ...request.finding.issue, ruleId: 'landmark-main' } } }),
      /landmark-main is not checked on Angular templates/],
  ]) {
    const result = status({ request: adjust, version: adjust === confirmedEarly ? 1 : 2 });
    assert.equal(result.status, 'mismatch', String(detail));
    assert.match(result.detail, detail);
  }
  // HTML and Razor keep their existing verification; the parser must be ready.
  assert.equal(status({ options: { template: { kind: 'html' } } }).status, 'unsupported');
  assert.equal(status({ options: { template, angularCompiler: { status: 'loading' } } }).status, 'unavailable');
});

test('fix verification uses the same evaluation as the scan for every fixture element and rule', () => {
  const { readdirSync, readFileSync, statSync } = require('node:fs');
  const { join } = require('node:path');
  const walk = (dir) => readdirSync(dir).flatMap((name) => statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]);
  let compared = 0;
  for (const file of walk(join(__dirname, 'fixtures', 'angular')).filter((path) => path.endsWith('.html'))) {
    const parsed = parseAngularTemplate(ready.compiler, readFileSync(file, 'utf8'), fileUri);
    if (parsed.status !== 'parsed') continue;
    const decisions = evaluateAngularTemplate(parsed.template);
    for (const element of parsed.template.elements) {
      for (const ruleId of ANGULAR_RULE_IDS) {
        const decision = decisions.find((candidate) => candidate.element === element && candidate.ruleId === ruleId);
        const { kind } = evaluateAngularTarget(parsed.template, ruleId, element);
        // A finding is exactly a violation; a notice is always undecided.
        assert.equal(kind === 'violation', decision?.verdict === true, `${file} ${ruleId} <${element.tagName}>`);
        if (decision?.verdict === 'unknown') assert.equal(kind, 'undecided', `${file} ${ruleId} <${element.tagName}>`);
        compared++;
      }
    }
  }
  assert.ok(compared > 1000, String(compared));
});