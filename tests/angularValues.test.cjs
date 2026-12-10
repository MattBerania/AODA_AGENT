const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseAngularTemplate, createLineMap } = require('../dist/accessibility/angular.js');
const { resolveAngularAttribute, resolveAngularExclusion } = require('../dist/accessibility/angularValues.js');

const fileUri = 'file:///repo/workspace/src/app/demo.component.html';
let ng;

before(async () => {
  ng = await import('@angular/compiler');
});

function parse(source) {
  const result = parseAngularTemplate(ng, source, fileUri);
  assert.equal(result.status, 'parsed', JSON.stringify(result.errors));
  return result.template;
}
const text = (source, span) => source.slice(span.start, span.end);

/** Resolve `name` on the first `tag` element and describe the result with source text instead of offsets. */
function resolve(source, name, tag = 'img') {
  const template = parse(source);
  const element = template.elements.find((candidate) => candidate.tagName === tag);
  const result = resolveAngularAttribute(element, template.elementInfo.get(element), name);
  if (result.state === 'missing') return result.span ? ['missing', text(source, result.span)] : ['missing'];
  if (result.state === 'known') return ['known', result.value, text(source, result.span)];
  assert.equal(result.span, result.spans[0]);
  return ['unresolved', result.reason, result.spans.map((span) => text(source, span))];
}

function check(rows) {
  for (const [source, name, expected, tag] of rows) {
    assert.deepEqual(resolve(source, name, tag), expected, source);
  }
}

test('static attributes are known, including empty and valueless ones; absent ones are missing', () => {
  check([
    ['<img alt="Logo">', 'alt', ['known', 'Logo', 'alt="Logo"']],
    ['<img alt="">', 'alt', ['known', '', 'alt=""']],
    ['<img alt>', 'alt', ['known', '', 'alt']],
    ['<img src="a.png">', 'alt', ['missing']],
    ['<img ALT="Logo">', 'alt', ['known', 'Logo', 'ALT="Logo"']],
  ]);
});

test('property bindings: literals on reflected properties are known; an empty expression is not an empty string', () => {
  check([
    ['<img [alt]="\'Logo\'">', 'alt', ['known', 'Logo', '[alt]="\'Logo\'"']],
    ['<img [alt]="\'\'">', 'alt', ['known', '', '[alt]="\'\'"']],
    ['<img [alt]="">', 'alt', ['unresolved', 'empty-expression', ['[alt]=""']]],
    ['<img [title]="3">', 'title', ['known', '3', '[title]="3"']],
    ['<img [alt]="true">', 'alt', ['known', 'true', '[alt]="true"']],
    ['<img [alt]="null">', 'alt', ['unresolved', 'property-literal', ['[alt]="null"']]],
    ['<img [alt]="undefined">', 'alt', ['unresolved', 'property-literal', ['[alt]="undefined"']]],
    ['<img bind-alt="\'x\'">', 'alt', ['known', 'x', 'bind-alt="\'x\'"']],
    ['<img [alt]="description">', 'alt', ['unresolved', 'expression', ['[alt]="description"']]],
  ]);
});

test('attribute bindings: literals are known, null/undefined remove the attribute, expressions stay unresolved', () => {
  check([
    ['<img [attr.alt]="\'x\'">', 'alt', ['known', 'x', '[attr.alt]="\'x\'"']],
    ['<img [attr.alt]="\'\'">', 'alt', ['known', '', '[attr.alt]="\'\'"']],
    ['<img [attr.alt]="">', 'alt', ['unresolved', 'empty-expression', ['[attr.alt]=""']]],
    ['<img [attr.alt]="null">', 'alt', ['missing', '[attr.alt]="null"']],
    ['<img [attr.alt]="undefined">', 'alt', ['missing', '[attr.alt]="undefined"']],
    ['<img [attr.ALT]="\'x\'">', 'alt', ['known', 'x', '[attr.ALT]="\'x\'"']],
    ['<div [attr.tabindex]="-1"></div>', 'tabindex', ['known', '-1', '[attr.tabindex]="-1"'], 'div'],
  ]);
  for (const expression of ['1 + 2', "'a' | translate", 'fn()', "x ?? 'd'", "c ? 'a' : 'b'", 'a?.b', "'a'!"]) {
    const source = `<img [attr.alt]="${expression}">`;
    assert.deepEqual(resolve(source, 'alt'), ['unresolved', 'expression', [`[attr.alt]="${expression}"`]], source);
  }
});

test('interpolation is known only when every part is a literal, rendered as Angular renders it', () => {
  check([
    ['<img alt="{{ \'Logo\' }}">', 'alt', ['known', 'Logo', 'alt="{{ \'Logo\' }}"']],
    ['<img alt="Photo {{ 1 }} of {{ null }}!">', 'alt', ['known', 'Photo 1 of !', 'alt="Photo {{ 1 }} of {{ null }}!"']],
    ['<img alt="  {{ \' \' }} ">', 'alt', ['known', '    ', 'alt="  {{ \' \' }} "']],
    ['<img alt="Photo {{ name }}">', 'alt', ['unresolved', 'expression', ['alt="Photo {{ name }}"']]],
    ['<img attr.alt="{{ \'x\' }}">', 'alt', ['known', 'x', 'attr.alt="{{ \'x\' }}"']],
    ['<img attr.alt="{{ null }}">', 'alt', ['known', '', 'attr.alt="{{ null }}"']],
    ['<img attr.alt="{{ x }}">', 'alt', ['unresolved', 'expression', ['attr.alt="{{ x }}"']]],
  ]);
});

test('multiple sources: bindings override static values, and disagreeing sources are unresolved', () => {
  check([
    ['<img alt="a" [alt]="\'b\'">', 'alt', ['known', 'b', '[alt]="\'b\'"']],
    ['<img alt="a" [attr.alt]="null">', 'alt', ['missing', '[attr.alt]="null"']],
    ['<img alt="a" [alt]="desc">', 'alt', ['unresolved', 'expression', ['[alt]="desc"']]],
    ['<img [alt]="\'a\'" [attr.alt]="\'a\'">', 'alt', ['known', 'a', '[alt]="\'a\'"']],
    ['<img [alt]="\'a\'" [attr.alt]="\'b\'">', 'alt', ['unresolved', 'conflict', ['[alt]="\'a\'"', '[attr.alt]="\'b\'"']]],
    ['<img [attr.alt]="null" [alt]="\'c\'">', 'alt', ['unresolved', 'conflict', ['[attr.alt]="null"', '[alt]="\'c\'"']]],
    ['<img [alt]="x" [attr.alt]="y">', 'alt', ['unresolved', 'expression', ['[alt]="x"', '[attr.alt]="y"']]],
    ['<img alt="a" alt="a">', 'alt', ['known', 'a', 'alt="a"']],
    ['<img alt="a" alt="b">', 'alt', ['unresolved', 'conflict', ['alt="a"', 'alt="b"']]],
  ]);
});

test('ARIA and role: attribute bindings resolve; property bindings and custom-element inputs stay unresolved', () => {
  check([
    ['<img [attr.aria-label]="\'Close\'">', 'aria-label', ['known', 'Close', '[attr.aria-label]="\'Close\'"']],
    ['<img [attr.role]="\'presentation\'">', 'role', ['known', 'presentation', '[attr.role]="\'presentation\'"']],
    ['<img [attr.aria-labelledby]="ids">', 'aria-labelledby', ['unresolved', 'expression', ['[attr.aria-labelledby]="ids"']]],
    ['<img [aria-label]="\'x\'">', 'aria-label', ['unresolved', 'property-binding', ['[aria-label]="\'x\'"']]],
    ['<img [ariaLabel]="\'x\'">', 'aria-label', ['unresolved', 'property-binding', ['[ariaLabel]="\'x\'"']]],
    ['<img [role]="\'none\'">', 'role', ['unresolved', 'property-binding', ['[role]="\'none\'"']]],
    ['<img aria-label="{{ x }}">', 'aria-label', ['unresolved', 'expression', ['aria-label="{{ x }}"']]],
    ['<app-image [alt]="\'x\'"></app-image>', 'alt', ['unresolved', 'component-input', ['[alt]="\'x\'"']], 'app-image'],
    ['<app-image [alt]="desc"></app-image>', 'alt', ['unresolved', 'component-input', ['[alt]="desc"']], 'app-image'],
    ['<app-image [attr.alt]="\'x\'"></app-image>', 'alt', ['known', 'x', '[attr.alt]="\'x\'"'], 'app-image'],
    ['<app-image alt="x"></app-image>', 'alt', ['known', 'x', 'alt="x"'], 'app-image'],
  ]);
});

test('hidden follows boolean property semantics; [attr.hidden]="false" still adds the attribute', () => {
  check([
    ['<img hidden>', 'hidden', ['known', '', 'hidden']],
    ['<img [hidden]="true">', 'hidden', ['known', '', '[hidden]="true"']],
    ['<img [hidden]="false">', 'hidden', ['missing', '[hidden]="false"']],
    ['<img hidden [hidden]="false">', 'hidden', ['missing', '[hidden]="false"']],
    ['<img [hidden]="open">', 'hidden', ['unresolved', 'expression', ['[hidden]="open"']]],
    ['<img [hidden]="\'yes\'">', 'hidden', ['unresolved', 'property-literal', ['[hidden]="\'yes\'"']]],
    ['<img [attr.hidden]="false">', 'hidden', ['known', 'false', '[attr.hidden]="false"']],
    ['<img [attr.hidden]="null">', 'hidden', ['missing', '[attr.hidden]="null"']],
  ]);
});

function exclusion(source, includePresentationRole) {
  const template = parse(source);
  const img = template.elements.find((element) => element.tagName === 'img');
  const result = resolveAngularExclusion(img, template.elementInfo, includePresentationRole);
  if (result.state !== 'unresolved') return result.state;
  assert.deepEqual(result.spans, result.causes.map(({ resolution }) => resolution.span));
  return result.causes.map(({ element, attribute, resolution }) => [element.tagName, attribute, text(source, resolution.span)]);
}

test('exclusion: definite exclusions win, unresolved ones are reported with spans, unrelated bindings are ignored', () => {
  assert.equal(exclusion('<div hidden><img></div>'), 'excluded');
  assert.equal(exclusion('<img [attr.aria-hidden]="\'true\'">'), 'excluded');
  assert.equal(exclusion('<img [attr.aria-hidden]="true">'), 'excluded');
  assert.equal(exclusion('<img role="none">'), 'excluded');
  assert.equal(exclusion('<img role="none">', false), 'included');
  assert.equal(exclusion('<div role="presentation"><img></div>'), 'included');
  assert.equal(exclusion('<img aria-hidden="false">'), 'included');
  assert.equal(exclusion('<form [formGroup]="form" [class.x]="y" (submit)="s()"><img [src]="url"></form>'), 'included');
  assert.equal(exclusion('<ng-container [hidden]="x"><img></ng-container>'), 'included');
  assert.equal(exclusion('<div [hidden]="open"><img hidden></div>'), 'excluded');
  assert.deepEqual(exclusion('<div [hidden]="open"><img></div>'), [['div', 'hidden', '[hidden]="open"']]);
  assert.deepEqual(exclusion('<img [attr.aria-hidden]="h" [attr.role]="r">'), [
    ['img', 'aria-hidden', '[attr.aria-hidden]="h"'],
    ['img', 'role', '[attr.role]="r"'],
  ]);
  assert.equal(exclusion('<img [attr.role]="r">', false), 'included');
});

test('control flow never changes an element\'s resolved values', () => {
  for (const source of [
    '@if (a) { <img [alt]="\'x\'"> } @else { <p>none</p> }',
    '@for (item of items; track item) { <img [alt]="\'x\'"> } @empty { <p>none</p> }',
    '<img *ngIf="show" [alt]="\'x\'">',
    '<ng-template #t><img [alt]="\'x\'"></ng-template>',
  ]) {
    assert.deepEqual(resolve(source, 'alt'), ['known', 'x', '[alt]="\'x\'"'], source);
  }
  assert.equal(exclusion('<div *ngIf="show" hidden><img></div>'), 'excluded');
});

test('spans index the original text with CRLF; ngNonBindable and SVG are handled', () => {
  const source = '<div>\r\n  <img\r\n    [attr.alt]="desc"\r\n    title="T">\r\n</div>';
  const template = parse(source);
  const img = template.elements[1];
  const alt = resolveAngularAttribute(img, template.elementInfo.get(img), 'alt');
  assert.equal(text(source, alt.span), '[attr.alt]="desc"');
  assert.equal(alt.expression, 'desc');
  assert.deepEqual(createLineMap(source)(alt.span.start), { line: 2, character: 4 });
  assert.deepEqual(resolve(source, 'title'), ['known', 'T', 'title="T"']);

  // Angular renders ngNonBindable content as literal text.
  assert.deepEqual(resolve('<div ngNonBindable><img alt="{{ y }}"></div>', 'alt'), ['known', '{{ y }}', 'alt="{{ y }}"']);
  // SVG attribute names are case-sensitive.
  assert.deepEqual(resolve('<svg viewBox="0 0 1 1"></svg>', 'viewBox', 'svg'), ['known', '0 0 1 1', 'viewBox="0 0 1 1"']);
  assert.deepEqual(resolve('<svg viewBox="0 0 1 1"></svg>', 'viewbox', 'svg'), ['missing']);
});

test('resolution never evaluates expressions and does not load the compiler', () => {
  // If anything were evaluated, process.exit would end the test run.
  assert.deepEqual(resolve('<img [attr.alt]="process.exit(1)">', 'alt'), ['unresolved', 'expression', ['[attr.alt]="process.exit(1)"']]);
  const built = readFileSync(join(__dirname, '..', 'dist', 'accessibility', 'angularValues.js'), 'utf8');
  assert.doesNotMatch(built, /@angular\/compiler|import\(|require\(/);
});
