const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { parseAngularTemplate, createLineMap } = require('../dist/accessibility/angular.js');
const { createAngularCompilerLoader } = require('../dist/accessibility/angularCompiler.js');
const { scanAccessibilityOutcome } = require('../dist/accessibility/scanner.js');
const { registerRepositoryScanning, SCAN_REPOSITORY_COMMAND } = require('../dist/repositoryScanning.js');
const { makeDocument, makeHost } = require('./helpers/scanHost.cjs');

const SVG = 'http://www.w3.org/2000/svg';
const HTML = 'http://www.w3.org/1999/xhtml';
const fileUri = 'file:///repo/workspace/src/app/demo.component.html';
const template = { kind: 'angular', evidence: 'templateUrl', source: '/repo/workspace/src/app/demo.component.ts' };
let ng;
let ready;

// Every test uses the real compiler package; nothing is mocked except failure scenarios.
before(async () => {
  ng = await import('@angular/compiler');
  ready = { status: 'ready', compiler: ng, version: ng.VERSION.full };
});

function parse(source) {
  const result = parseAngularTemplate(ng, source, fileUri);
  assert.equal(result.status, 'parsed', JSON.stringify(result.errors));
  return result.template;
}
const slice = (source, location) => source.slice(location.startOffset, location.endOffset);
const find = (parsed, tagName) => parsed.elements.find((element) => element.tagName === tagName);
const steps = (info) => info.controlFlow.map((step) =>
  `${step.kind}:${step.label}${step.branch === undefined ? '' : '#' + step.branch}`);

test('static markup and custom components become parse5-shaped elements with hierarchy', () => {
  const source = '<header class="top"><app-user-card id="me" [user]="u"></app-user-card><img src="a.png" alt="Logo"></header>';
  const parsed = parse(source);
  assert.deepEqual(parsed.elements.map((element) => element.tagName), ['header', 'app-user-card', 'img']);
  const [header, card, img] = parsed.elements;
  assert.equal(header.parentNode, parsed.fragment);
  assert.deepEqual(header.childNodes, [card, img]);
  assert.equal(img.parentNode, header);
  assert.equal(img.namespaceURI, HTML);
  assert.deepEqual(img.attrs, [{ name: 'src', value: 'a.png' }, { name: 'alt', value: 'Logo' }]);
  // Bindings are kept as Angular metadata, never as static parse5 attributes.
  assert.deepEqual(card.attrs, [{ name: 'id', value: 'me' }]);
  assert.deepEqual(parsed.elementInfo.get(card).bindings.map(({ name, kind }) => [name, kind]), [['user', 'property']]);
  assert.deepEqual(parsed.elementInfo.get(img).controlFlow, []);
});

test('bindings and events keep their kind, expression, source spans and unevaluated AST', () => {
  const source = '<img [alt]="title" [attr.aria-label]="\'Hi\'" title="Hello {{ name }}" [class.on]="c"\n' +
    '  [style.width.px]="w" [(ngModel)]="m" [@fade]="st" alt="Static" alt="Duplicate"\n' +
    '  (click)="go($event)" (window:resize)="r()">';
  const parsed = parse(source);
  const [img] = parsed.elements;
  const info = parsed.elementInfo.get(img);
  assert.deepEqual(img.attrs, [{ name: 'alt', value: 'Static' }]);
  assert.deepEqual(info.attributes.map(({ name, value }) => [name, value]), [['alt', 'Static'], ['alt', 'Duplicate']]);
  assert.deepEqual(info.bindings.map(({ name, kind, interpolation, unit, expression }) => [name, kind, interpolation, unit, expression]), [
    ['alt', 'property', false, null, 'title'],
    ['aria-label', 'attribute', false, null, "'Hi'"],
    ['title', 'property', true, null, 'Hello {{ name }}'],
    ['on', 'class', false, null, 'c'],
    ['width', 'style', false, 'px', 'w'],
    ['ngModel', 'two-way', false, null, 'm'],
    ['fade', 'animation', false, null, 'st'],
  ]);
  const label = info.bindings[1];
  assert.ok(label.ast instanceof ng.LiteralPrimitive);
  // Values are derived from AST node types only; a blank expression is not a literal empty string.
  // An interpolation always renders a string, so it can never be nullish.
  assert.deepEqual(info.bindings.map(({ value }) => value), [
    { kind: 'expression' }, { kind: 'literal', value: 'Hi' }, { kind: 'expression', nonNullish: true }, { kind: 'expression' },
    { kind: 'expression' }, { kind: 'expression' }, { kind: 'expression' },
  ]);
  const blank = parse('<img [alt]="" [title]="\'\'">');
  assert.deepEqual(blank.elementInfo.get(blank.elements[0]).bindings.map(({ value }) => value),
    [{ kind: 'empty' }, { kind: 'literal', value: '' }]);
  assert.equal(source.slice(label.span.start, label.span.end), "[attr.aria-label]=\"'Hi'\"");
  assert.equal(source.slice(label.keySpan.start, label.keySpan.end), 'attr.aria-label');
  assert.equal(source.slice(label.valueSpan.start, label.valueSpan.end), "'Hi'");
  assert.deepEqual(info.events.map(({ name, kind, target, handler }) => [name, kind, target, handler]), [
    ['ngModelChange', 'two-way', null, 'm'],
    ['click', 'regular', null, 'go($event)'],
    ['resize', 'regular', 'window', 'r()'],
  ]);
  const click = info.events[1];
  assert.equal(source.slice(click.handlerSpan.start, click.handlerSpan.end), 'go($event)');
});

test('HTML attribute names are lowercased in parse5 attrs as parse5 does; SVG names and Angular metadata keep their case', () => {
  const source = '<IMG ALT="x" Alt="y"><svg viewBox="0 0 1 1"></svg>';
  const parsed = parse(source);
  const [img, svg] = parsed.elements;
  assert.deepEqual(img.attrs, [{ name: 'alt', value: 'x' }]);
  assert.equal(slice(source, img.sourceCodeLocation.attrs.alt), 'ALT="x"');
  assert.deepEqual(parsed.elementInfo.get(img).attributes.map(({ name }) => name), ['ALT', 'Alt']);
  assert.deepEqual(svg.attrs, [{ name: 'viewBox', value: '0 0 1 1' }]);
});

test('text, interpolation and ICU content are text nodes; dynamic content is marked', () => {
  const source = '<p>Hello {{ name }}</p>\n<span>{count, plural, =0 {none} other {many}}</span><b>Static &amp; done</b>';
  const parsed = parse(source);
  const [p, span, b] = parsed.elements;
  const [greeting] = p.childNodes;
  assert.equal(greeting.nodeName, '#text');
  assert.equal(greeting.value, 'Hello {{ name }}');
  assert.deepEqual(parsed.textInfo.get(greeting), {
    dynamic: true, icu: false, expression: 'Hello {{ name }}', staticText: 'Hello ', value: { kind: 'expression', nonNullish: true },
    controlFlow: [],
  });
  assert.deepEqual(parsed.textInfo.get(span.childNodes[0]), { dynamic: true, icu: true, controlFlow: [] });
  assert.equal(b.childNodes[0].value, 'Static & done');
  assert.equal(parsed.textInfo.get(b.childNodes[0]).dynamic, false);
  // Whitespace text is preserved with its original extent.
  const whitespace = parsed.fragment.childNodes[1];
  assert.equal(whitespace.value, '\n');
  assert.equal(slice(source, whitespace.sourceCodeLocation), '\n');
});

test('structural directives are visited once and record their control flow', () => {
  const source = '<ul><li *ngFor="let item of items; let i = index" class="row" [id]="\'row-\' + i">{{ item }}</li></ul>' +
    '<img *ngIf="show; else empty" alt="x"><ng-template #empty let-reason="why"><p>None</p></ng-template>' +
    '<ng-container *ngIf="a"><b>x</b></ng-container><td *matHeaderCellDef>H</td>';
  const parsed = parse(source);
  assert.deepEqual(parsed.elements.map((element) => element.tagName), ['ul', 'li', 'img', 'p', 'b', 'td']);
  const li = find(parsed, 'li');
  const liInfo = parsed.elementInfo.get(li);
  assert.deepEqual(li.attrs, [{ name: 'class', value: 'row' }]);
  assert.deepEqual(liInfo.bindings.map(({ name }) => name), ['id']);
  assert.deepEqual(steps(liInfo), ['repeated:*ngFor']);
  assert.deepEqual(liInfo.controlFlow[0].markup.variables.map(({ name, value }) => [name, value]), [['item', '$implicit'], ['i', 'index']]);
  assert.equal(li.parentNode, find(parsed, 'ul'));

  const imgStep = parsed.elementInfo.get(find(parsed, 'img')).controlFlow[0];
  assert.deepEqual([imgStep.kind, imgStep.label, imgStep.expression], ['conditional', '*ngIf', 'show']);
  assert.deepEqual(imgStep.markup.bindings.map(({ name }) => name), ['ngIf', 'ngIfElse']);

  const fragment = parsed.elementInfo.get(find(parsed, 'p')).controlFlow;
  assert.deepEqual(steps({ controlFlow: fragment }), ['fragment:ng-template']);
  assert.deepEqual(fragment[0].markup.references.map(({ name }) => name), ['empty']);
  assert.deepEqual(fragment[0].markup.variables.map(({ name, value }) => [name, value]), [['reason', 'why']]);

  const b = find(parsed, 'b');
  assert.deepEqual(steps(parsed.elementInfo.get(b)), ['conditional:*ngIf', 'container:ng-container']);
  assert.equal(b.parentNode, parsed.fragment);
  assert.deepEqual(steps(parsed.elementInfo.get(find(parsed, 'td'))), ['fragment:*matHeaderCellDef']);
});

test('modern control flow distinguishes exclusive branches, repetition and independent blocks', () => {
  const source = '<ul>@if (a) {<li id="x">A</li>} @else if (b) {<li id="x">B</li>} @else {<li>C</li>}\n' +
    '@for (row of rows; track row.id) {<li>{{ row }}</li>} @empty {<li>None</li>}</ul>\n' +
    '@switch (k) { @case (1) {<b>1</b>} @default {<i>d</i>} }\n' +
    '@if (a) {<h2>One</h2>} @if (b) {<h3>Two</h3>}\n' +
    '@defer (on viewport) {<big>x</big>} @placeholder {<small>p</small>}\n@let total = a + b;';
  const parsed = parse(source);
  const ul = find(parsed, 'ul');
  const items = parsed.elements.filter((element) => element.tagName === 'li');
  assert.ok(items.every((item) => item.parentNode === ul));
  assert.deepEqual(items.map((item) => steps(parsed.elementInfo.get(item))), [
    ['exclusive:@if#0'], ['exclusive:@else if#1'], ['exclusive:@else#2'],
    ['exclusive:@for#0', 'repeated:@for'], ['exclusive:@empty#1'],
  ]);
  const [first, second] = items.map((item) => parsed.elementInfo.get(item).controlFlow[0]);
  assert.equal(first.id, second.id);
  assert.deepEqual([first.expression, second.expression], ['a', 'b']);
  assert.deepEqual(['b', 'i'].map((tag) => steps(parsed.elementInfo.get(find(parsed, tag)))), [['exclusive:@case#0'], ['exclusive:@default#1']]);
  // Separate @if blocks are separate groups and are never treated as exclusive.
  const [h2, h3] = ['h2', 'h3'].map((tag) => parsed.elementInfo.get(find(parsed, tag)).controlFlow[0]);
  assert.notEqual(h2.id, h3.id);
  assert.deepEqual(['big', 'small'].map((tag) => steps(parsed.elementInfo.get(find(parsed, tag)))), [['exclusive:@defer#0'], ['exclusive:@placeholder#1']]);
  assert.deepEqual(parsed.letDeclarations.map(({ name, expression }) => [name, expression]), [['total', 'a + b']]);
});

test('nested templates, projection slots and namespaces keep their context', () => {
  const source = '<ng-template #outer><div *ngIf="x">@if (y) {<span>s</span>}</div></ng-template>' +
    '<button><ng-content select="[icon]">Default</ng-content></button>' +
    '<svg><path d="M0"/><foreignObject><div>x</div></foreignObject></svg>';
  const parsed = parse(source);
  const span = find(parsed, 'span');
  assert.deepEqual(steps(parsed.elementInfo.get(span)), ['fragment:ng-template', 'conditional:*ngIf', 'exclusive:@if#0']);
  assert.equal(span.parentNode, parsed.elements[0]);

  const button = find(parsed, 'button');
  assert.deepEqual(parsed.projectionSlots.map(({ selector, parent }) => [selector, parent]), [['[icon]', button]]);
  assert.deepEqual(parsed.textInfo.get(button.childNodes[0]).controlFlow.map(({ kind, label }) => [kind, label]), [['conditional', 'ng-content']]);

  assert.deepEqual(parsed.elements.slice(-4).map(({ tagName, namespaceURI }) => [tagName, namespaceURI]),
    [['svg', SVG], ['path', SVG], ['foreignObject', SVG], ['div', HTML]]);
});

test('source locations map to the original text for CRLF, LF, UTF-16 and multiline tags', () => {
  const lf = '<section>\n  <p>😀 é<b id="u">x</b></p>\n  @if (a) {\n    <img\n      src="x.png"\n      [alt]="t">\n  }\n  <app-x/>\n</section>';
  for (const source of [lf, lf.replaceAll('\n', '\r\n')]) {
    const parsed = parse(source);
    const position = createLineMap(source);
    const located = (element) => {
      const { startTag } = element.sourceCodeLocation;
      return { start: position(startTag.startOffset), text: slice(source, startTag), line: startTag.startLine - 1, col: startTag.startCol - 1 };
    };
    const img = find(parsed, 'img');
    const imgTag = located(img);
    assert.equal(imgTag.text, source.slice(source.indexOf('<img'), source.indexOf('"t">') + 4));
    assert.deepEqual([imgTag.line, imgTag.col], [3, 4]);
    assert.equal(img.sourceCodeLocation.endTag, undefined);
    assert.equal(img.sourceCodeLocation.startTag.endLine - 1, 5);
    assert.equal(slice(source, img.sourceCodeLocation.attrs.src), 'src="x.png"');
    const alt = parsed.elementInfo.get(img).bindings[0];
    assert.equal(source.slice(alt.valueSpan.start, alt.valueSpan.end), 't');
    // The emoji is two UTF-16 code units, so `<b` starts at column 2 + 3 + 2 + 2.
    const b = located(find(parsed, 'b'));
    assert.deepEqual([b.line, b.col], [1, 9]);
    assert.equal(b.text, '<b id="u">');
    assert.equal(slice(source, find(parsed, 'b').sourceCodeLocation.endTag), '</b>');
    assert.equal(slice(source, find(parsed, 'p').childNodes[0].sourceCodeLocation), '😀 é');
    const section = find(parsed, 'section');
    assert.equal(slice(source, section.sourceCodeLocation.endTag), '</section>');
    assert.equal(section.sourceCodeLocation.endTag.startLine - 1, 8);
    assert.equal(slice(source, section.sourceCodeLocation), source);
    // A self-closing custom element has no separate closing tag.
    const custom = find(parsed, 'app-x');
    assert.equal(slice(source, custom.sourceCodeLocation.startTag), '<app-x/>');
    assert.equal(custom.sourceCodeLocation.endTag, undefined);
  }
  // A lone carriage return also ends a line, as in VS Code.
  assert.deepEqual(createLineMap('a\rb\r\nc\nd')(7), { line: 3, character: 0 });
});

test('an implicitly closed element spans its content', () => {
  const source = '<div><p>one\n<p>two</p></div>';
  const [, first, second] = parse(source).elements;
  assert.equal(slice(source, first.sourceCodeLocation), '<p>one\n');
  assert.equal(slice(source, first.sourceCodeLocation.startTag), '<p>');
  assert.equal(first.sourceCodeLocation.endTag, undefined);
  assert.equal(slice(source, second.sourceCodeLocation.endTag), '</p>');
});

test('malformed templates return explicit skipped outcomes with the first error location', () => {
  for (const [source, message] of [
    ['<div><span></div>', /line 1, column 12: Unexpected closing tag "div"/],
    ['<p>admin@example.com</p>', /Incomplete block "example"/],
    ['<div>\n  <img [alt]="a +">\n</div>', /line 2, column 15: Parser Error: Unexpected end of expression/],
    ['@foo {<p>x</p>}', /Unrecognized block @foo/],
    ['@else {<p>x</p>}', /@else block can only be used after an @if/],
    ['<p>a { b</p>', /\(1 more error\)/],
  ]) {
    assert.equal(parseAngularTemplate(ng, source, fileUri).status, 'invalid', source);
    const outcome = scanAccessibilityOutcome(source, fileUri, { template, angularCompiler: ready });
    assert.equal(outcome.status, 'skipped', source);
    assert.deepEqual(outcome.issues, []);
    assert.match(outcome.reason, /^Angular component template \(referenced by templateUrl in demo\.component\.ts\)\. Angular template parse error at /);
    assert.match(outcome.reason, message);
  }
});

test('a parsed template is analyzed by the Angular detectors and never falls back to HTML parsing', () => {
  const source = '<img src="x.png"><meta name="viewport" content="user-scalable=no">';
  assert.deepEqual(scanAccessibilityOutcome(source, fileUri).issues.map((issue) => issue.ruleId), ['image-text-alternative', 'meta-viewport-zoom']);
  const outcome = scanAccessibilityOutcome(source, fileUri, { template, angularCompiler: ready });
  // The document-level meta-viewport-zoom is not applicable to component templates (E9), so it neither runs
  // nor makes the outcome partial. Every applicable check is decided, so the template is analyzed.
  assert.deepEqual(outcome, { status: 'analyzed', issues: outcome.issues });
  assert.deepEqual(outcome.issues.map((issue) => issue.ruleId), ['image-text-alternative']);
});

test('compiler loading, unavailability and internal errors produce explicit outcomes', async () => {
  let importCalls = 0;
  const failing = createAngularCompilerLoader(async () => { importCalls++; throw new Error('Cannot find module'); });
  assert.deepEqual(failing.state(), { status: 'loading' });
  assert.match(scanAccessibilityOutcome('<p></p>', fileUri, { template, angularCompiler: failing.state() }).reason, /still loading, so no checks were run/);
  const [first, second] = await Promise.all([failing.load(), failing.load()]);
  assert.equal(first, second);
  assert.equal(importCalls, 1);
  assert.equal(first.reason, 'The Angular template parser (@angular/compiler) could not be loaded: Cannot find module');
  assert.deepEqual(scanAccessibilityOutcome('<p></p>', fileUri, { template, angularCompiler: first }), {
    status: 'skipped', issues: [],
    reason: `Angular component template (referenced by templateUrl in demo.component.ts). ${first.reason} No checks were run.`,
  });

  assert.match((await createAngularCompilerLoader(() => { throw new Error('init failed'); }).load()).reason, /init failed$/);
  assert.match((await createAngularCompilerLoader(async () => ({})).load()).reason, /does not provide parseTemplate\(\)\.$/);
  const loaded = await createAngularCompilerLoader().load();
  assert.deepEqual([loaded.status, loaded.version], ['ready', '18.2.14']);

  const broken = { ...ready, compiler: { ...ng, parseTemplate() { throw new Error('internal parser failure'); } } };
  assert.deepEqual(scanAccessibilityOutcome('<p></p>', fileUri, { template, angularCompiler: broken }),
    { status: 'failed', issues: [], reason: 'internal parser failure' });

  // HTML and Razor routes ignore the compiler state entirely.
  const html = '<img src="x.png">';
  const razor = '<img src="@Model.Url">';
  for (const angularCompiler of [first, { status: 'loading' }, broken]) {
    assert.deepEqual(scanAccessibilityOutcome(html, 'file:///a.html', { template: { kind: 'html' }, angularCompiler }),
      scanAccessibilityOutcome(html, 'file:///a.html'));
    assert.deepEqual(scanAccessibilityOutcome(razor, 'file:///a.cshtml', { angularCompiler }), scanAccessibilityOutcome(razor, 'file:///a.cshtml'));
  }
});

test('the repository command waits for the compiler so templates are not skipped as still loading', async () => {
  let release;
  const compiler = createAngularCompilerLoader(() => new Promise((resolve) => { release = resolve; }));
  const templates = { classify: () => template, ready: async () => {} };
  const document = makeDocument('<img src="x.png">', fileUri);
  const commands = new Map();
  const messages = { info: [], warning: [], error: [] };
  let discovered = false;
  const api = {
    workspace: {
      workspaceFolders: [{ uri: 'file:///repo' }],
      async findFiles() { discovered = true; return [document.uri]; },
      openTextDocument: async () => document,
    },
    window: {
      async showInformationMessage(message) { messages.info.push(message); },
      async showWarningMessage(message) { messages.warning.push(message); },
      async showErrorMessage(message) { messages.error.push(message); },
    },
    commands: { registerCommand(id, handler) { commands.set(id, handler); return { dispose() {} }; } },
  };
  registerRepositoryScanning(api, { subscriptions: [] }, undefined, templates, compiler);
  const running = commands.get(SCAN_REPOSITORY_COMMAND)();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(discovered, false);
  release(ng);
  const result = await running;
  // Fully decided: the finding is confirmed and no check is undecided.
  assert.equal(result.outcomes[0].status, 'analyzed');
  assert.equal(result.outcomes[0].reason, undefined);
  assert.deepEqual(result.outcomes[0].issues.map((issue) => issue.ruleId), ['image-text-alternative']);
  assert.deepEqual(messages.error, []);
});

test('current-page results recorded while the compiler loads are refreshed once it is ready', async () => {
  let release;
  const compiler = createAngularCompilerLoader(() => new Promise((resolve) => { release = resolve; }));
  const templates = {
    classify: () => template, takeReclassified: () => [], onDidChange: () => ({ dispose() {} }),
  };
  const active = makeDocument('<p>Active</p>', fileUri);
  const other = makeDocument('<p>Other</p>', 'file:///repo/workspace/src/app/other.component.html');
  const host = makeHost(active, true, templates, compiler);

  host.integration.refreshCurrentPage();
  host.integration.refreshDocument(other);
  assert.match(host.integration.getLatestScan().reason, /still loading/);
  assert.match(host.results.getSnapshot(other.uri.toString()).reason, /still loading/);
  release(ng);
  await compiler.load();
  await new Promise((resolve) => setImmediate(resolve));

  // Once parsed, the clean template is analyzed (no findings, no undecided checks), no longer skipped.
  assert.equal(host.integration.getLatestScan().status, 'analyzed');
  assert.deepEqual(host.integration.getLatestScan().issues, []);
  assert.equal(host.integration.getLatestScan().fileUri, fileUri);
  assert.equal(host.results.getSnapshot(other.uri.toString()), undefined);
  assert.deepEqual(host.messages.error, []);
  for (const subscription of host.context.subscriptions) subscription.dispose();
});

test('a page deleted while the compiler loads is not rescanned when loading finishes', async () => {
  let release;
  const compiler = createAngularCompilerLoader(() => new Promise((resolve) => { release = resolve; }));
  const templates = {
    classify: () => template, takeReclassified: () => [], onDidChange: () => ({ dispose() {} }), forget: () => {},
  };
  const active = makeDocument('<img src="x.png">', fileUri);
  const host = makeHost(active, true, templates, compiler);
  host.integration.refreshCurrentPage();
  assert.match(host.integration.getLatestScan().reason, /still loading/);
  // Deleted outside VS Code; the editor still holds the buffer and stays active.
  host.events.watcherDeleted.fire(host.api.Uri.parse(fileUri));
  assert.equal(host.integration.getLatestScan(), undefined);
  release(ng);
  await compiler.load();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(host.integration.getLatestScan(), undefined);
  assert.equal(host.results.getSnapshot(fileUri), undefined);
  assert.equal(host.collection.entries.size, 0);
  // A later explicit scan of the open buffer is a new request and still runs.
  assert.equal(host.integration.refreshCurrentPage().status, 'analyzed');
  for (const subscription of host.context.subscriptions) subscription.dispose();
});