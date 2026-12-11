const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync, statSync } = require('node:fs');
const { join, relative } = require('node:path');
const {
  createAngularTemplateIndex, extractTemplateUrls, parseAngularWorkspace, resolveTemplateUrl,
} = require('../dist/angularTemplates.js');
const { scanAccessibilityOutcome } = require('../dist/accessibility/scanner.js');
const { createAngularCompilerLoader } = require('../dist/accessibility/angularCompiler.js');
const { scanRepositoryFiles, registerRepositoryScanning, SCAN_REPOSITORY_COMMAND } = require('../dist/repositoryScanning.js');
const { makeDocument, makeHost } = require('./helpers/scanHost.cjs');

const fixtureRoot = join(__dirname, 'fixtures', 'angular');
const uri = (path) => ({ path, toString: () => 'file://' + path });

function loadFixtures() {
  const files = new Map();
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else files.set('/repo/' + relative(fixtureRoot, full).split('\\').join('/'), readFileSync(full, 'utf8'));
    }
  };
  walk(fixtureRoot);
  return files;
}

class EventEmitter {
  listeners = new Set();
  event = (listener) => {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  };
  fire(value) { for (const listener of [...this.listeners]) listener(value); }
  dispose() { this.listeners.clear(); }
}

/** Only the VS Code boundary is simulated; files come from an in-memory copy of the fixtures. */
function makeIndexApi(files = loadFixtures(), { gateSources } = {}) {
  const watchers = new Map();
  const searches = [];
  const folders = new EventEmitter();
  const excluded = /\/(node_modules|bin|obj|dist|\.git|\.vs|\.angular)\//;
  const api = {
    EventEmitter,
    workspace: {
      async findFiles(include, exclude) {
        searches.push([include, exclude]);
        const suffix = include === '**/angular.json' ? '/angular.json' : include === '**/*.ts' ? '.ts' : undefined;
        assert.ok(suffix, `unexpected search ${include}`);
        return [...files.keys()].filter((path) => path.endsWith(suffix) && !excluded.test(path)).sort().map(uri);
      },
      fs: {
        async readFile({ path }) {
          if (gateSources && path.endsWith('.ts')) await gateSources;
          if (!files.has(path)) throw new Error(`ENOENT ${path}`);
          return new TextEncoder().encode(files.get(path));
        },
      },
      createFileSystemWatcher(glob) {
        const watcher = { create: new EventEmitter(), change: new EventEmitter(), delete: new EventEmitter(), dispose() {} };
        watcher.onDidCreate = watcher.create.event;
        watcher.onDidChange = watcher.change.event;
        watcher.onDidDelete = watcher.delete.event;
        watchers.set(glob, watcher);
        return watcher;
      },
      onDidChangeWorkspaceFolders: folders.event,
    },
  };
  return { api, files, watchers, searches, folders };
}

const nextChange = (index) => new Promise((resolve) => {
  const subscription = index.onDidChange(() => { subscription.dispose(); resolve(); });
});
const summary = (result) => result.kind === 'angular' ? `angular:${result.evidence}:${result.source}` : result.kind;

const expected = {
  '/repo/workspace/src/app/app.component.html': 'angular:templateUrl:/repo/workspace/src/app/app.component.ts',
  '/repo/workspace/src/app/approvals/summary-view.html': 'angular:templateUrl:/repo/workspace/src/app/approvals/approval-summary.ts',
  '/repo/workspace/src/app/legacy/archive.component.html': 'angular:convention:/repo/workspace/angular.json',
  '/repo/workspace/src/app/gallery/gallery.component.html': 'angular:convention:/repo/workspace/angular.json',
  '/repo/workspace/src/app/interactions/interactions.component.html': 'angular:convention:/repo/workspace/angular.json',
  '/repo/workspace/src/app/naming/naming.component.html': 'angular:convention:/repo/workspace/angular.json',
  '/repo/workspace/src/app/forms/forms.component.html': 'angular:convention:/repo/workspace/angular.json',
  '/repo/workspace/src/app/reports/reports.component.html': 'angular:convention:/repo/workspace/angular.json',
  '/repo/workspace/src/app/outline/outline.component.html': 'angular:convention:/repo/workspace/angular.json',
  '/repo/workspace/src/app/status/status.component.html': 'angular:convention:/repo/workspace/angular.json',
  '/repo/workspace/projects/admin/src/app/panel.html': 'angular:templateUrl:/repo/workspace/projects/admin/src/app/admin-panel.ts',
  '/repo/workspace/nested/apps/widget/src/widget.component.html': 'angular:convention:/repo/workspace/nested/angular.json',
  '/repo/workspace/src/index.html': 'html',
  '/repo/workspace/projects/admin/src/index.html': 'html',
  '/repo/workspace/src/app/commented-view.html': 'html',
  '/repo/workspace/src/assets/help.html': 'html',
  '/repo/workspace/nested/tools/preview.component.html': 'html',
  '/repo/plain/page.component.html': 'html',
  '/repo/plain/page.html': 'html',
};

test('templateUrl extraction reads literals only, ignoring comments, strings and computed values', () => {
  assert.deepEqual(extractTemplateUrls(readFileSync(join(fixtureRoot, 'workspace/src/app/notes.ts'), 'utf8')), []);
  assert.deepEqual(extractTemplateUrls([
    "@Component({ selector: 'a', templateUrl: './a.html' })",
    '@Component({ templateUrl: "./b.html",',
    '  styleUrl: "./b.css" })',
    '@Component({ templateUrl: `./c.html` })',
    "@Component({ templateUrl: './d' + '.html' })",
    "@Component({ templateUrl: someVariable })",
    "const s = 'templateUrl: \"./e.html\"', t = \"x\";",
    "/* @Component({ templateUrl: './f.html' }) */",
  ].join('\n')), ['./a.html', './b.html', './c.html']);
  assert.deepEqual(extractTemplateUrls('export class NoTemplate {}'), []);
});

test('templateUrl values resolve relative to the component; absolute and scheme URLs are ignored', () => {
  assert.equal(resolveTemplateUrl('/repo/src/app/a.ts', './views/../a.html'), '/repo/src/app/a.html');
  assert.equal(resolveTemplateUrl('/repo/src/app/a.ts', '../shared/b.html'), '/repo/src/shared/b.html');
  assert.equal(resolveTemplateUrl('/repo/src/app/a.ts', '/abs.html'), undefined);
  assert.equal(resolveTemplateUrl('/repo/src/app/a.ts', 'https://example.com/x.html'), undefined);
});

test('angular.json is read as data for project roots and entry documents', () => {
  const config = parseAngularWorkspace(readFileSync(join(fixtureRoot, 'workspace/angular.json'), 'utf8'), '/repo/workspace/angular.json');
  assert.deepEqual(config.projectRoots, ['/repo/workspace', '/repo/workspace/projects/admin']);
  assert.deepEqual(config.indexFiles, ['/repo/workspace/src/index.html', '/repo/workspace/projects/admin/src/index.html']);
  const commented = parseAngularWorkspace('{ // comment\n "projects": { "a": { "root": "apps/a", "architect": { "build": { "configurations": { "prod": { "index": "apps/a/prod.html" } } } } } } }', '/w/angular.json');
  assert.deepEqual(commented.projectRoots, ['/w/apps/a']);
  assert.deepEqual(commented.indexFiles, ['/w/apps/a/prod.html']);
  const invalid = parseAngularWorkspace('{ not json', '/w/angular.json');
  assert.equal(invalid.projectRoots, undefined);
  assert.equal(invalid.dir, '/w');
  assert.equal(parseAngularWorkspace(undefined, '/w/angular.json').projectRoots, undefined);
});

test('fixture templates classify by templateUrl, convention, entry document and workspace context', async () => {
  const { api } = makeIndexApi();
  const index = createAngularTemplateIndex(api);
  await index.ready();
  for (const [path, result] of Object.entries(expected)) {
    assert.equal(summary(index.classify(uri(path))), result, path);
  }
  assert.equal(index.classify(uri('/repo/workspace/src/app/view.cshtml')).kind, 'html');
  // Windows paths differ in case between templateUrl text and the file system.
  assert.equal(summary(index.classify(uri('/repo/WORKSPACE/src/app/Approvals/summary-view.HTML'))),
    expected['/repo/workspace/src/app/approvals/summary-view.html']);
  index.dispose();
});

test('entry documents keep the HTML route even when a component references them', async () => {
  const { api, files } = makeIndexApi();
  files.set('/repo/workspace/src/odd.ts', "@Component({ templateUrl: './index.html' }) class Odd {}");
  const index = createAngularTemplateIndex(api);
  await index.ready();
  assert.equal(index.classify(uri('/repo/workspace/src/index.html')).kind, 'html');
  index.dispose();
});

test('an unreadable angular.json still provides Angular context without project roots', async () => {
  const { api, files } = makeIndexApi();
  files.set('/repo/plain/angular.json', '{ broken');
  const index = createAngularTemplateIndex(api);
  await index.ready();
  assert.equal(summary(index.classify(uri('/repo/plain/page.component.html'))), 'angular:convention:/repo/plain/angular.json');
  assert.equal(index.classify(uri('/repo/plain/page.html')).kind, 'html');
  index.dispose();
});

test('multi-root workspaces index each Angular root independently', async () => {
  const files = new Map([
    ['/one/angular.json', '{"projects":{"a":{"root":""}}}'],
    ['/one/src/a.ts', "@Component({ templateUrl: './a-view.html' }) class A {}"],
    ['/two/src/b.ts', "@Component({ templateUrl: './b-view.html' }) class B {}"],
  ]);
  const { api } = makeIndexApi(files);
  const index = createAngularTemplateIndex(api);
  await index.ready();
  assert.equal(index.classify(uri('/one/src/a-view.html')).kind, 'angular');
  // A templateUrl outside any angular.json directory is not indexed.
  assert.equal(index.classify(uri('/two/src/b-view.html')).kind, 'html');
  index.dispose();
});

test('two-stage readiness: non-Angular HTML classifies after workspace discovery while Angular workspaces wait', async () => {
  let release;
  const { api } = makeIndexApi(undefined, { gateSources: new Promise((resolve) => { release = resolve; }) });
  const index = createAngularTemplateIndex(api);
  assert.equal(index.classify(uri('/repo/plain/page.html')).kind, 'unclassified');
  await nextChange(index);
  assert.equal(index.classify(uri('/repo/plain/page.html')).kind, 'html');
  assert.equal(index.classify(uri('/repo/workspace/src/index.html')).kind, 'html');
  const waiting = index.classify(uri('/repo/workspace/src/app/approvals/summary-view.html'));
  assert.equal(waiting.kind, 'unclassified');
  assert.match(waiting.reason, /still initializing/);
  release();
  await index.ready();
  assert.equal(index.classify(uri('/repo/workspace/src/app/approvals/summary-view.html')).kind, 'angular');
  index.dispose();
});

test('discovery failure is explicit rather than silently routing Angular templates as HTML', async () => {
  const { api } = makeIndexApi();
  api.workspace.findFiles = async () => { throw new Error('Search unavailable'); };
  const index = createAngularTemplateIndex(api);
  await index.ready();
  const result = index.classify(uri('/repo/workspace/src/app/app.component.html'));
  assert.equal(result.kind, 'unclassified');
  assert.match(result.reason, /Search unavailable/);
  index.dispose();
});

test('component file changes update references incrementally without a workspace search', async () => {
  const { api, files, watchers, searches } = makeIndexApi();
  const index = createAngularTemplateIndex(api);
  await index.ready();
  const searchCount = searches.length;
  const sources = watchers.get('**/*.ts');
  const commented = uri('/repo/workspace/src/app/commented-view.html');
  const summaryView = uri('/repo/workspace/src/app/approvals/summary-view.html');
  assert.equal(index.classify(commented).kind, 'html');
  assert.equal(index.classify(summaryView).kind, 'angular');

  files.set('/repo/workspace/src/app/revived.ts', "@Component({ templateUrl: './commented-view.html' }) class Revived {}");
  let changed = nextChange(index);
  sources.create.fire(uri('/repo/workspace/src/app/revived.ts'));
  await changed;
  assert.deepEqual(index.takeReclassified(), [commented.toString()]);
  assert.equal(summary(index.classify(commented)), 'angular:templateUrl:/repo/workspace/src/app/revived.ts');

  files.set('/repo/workspace/src/app/revived.ts', 'export class Revived {}');
  changed = nextChange(index);
  sources.change.fire(uri('/repo/workspace/src/app/revived.ts'));
  await changed;
  assert.equal(index.classify(commented).kind, 'html');

  files.delete('/repo/workspace/src/app/approvals/approval-summary.ts');
  changed = nextChange(index);
  sources.delete.fire(uri('/repo/workspace/src/app/approvals/approval-summary.ts'));
  await changed;
  assert.deepEqual(index.takeReclassified(), [summaryView.toString()]);
  assert.equal(index.classify(summaryView).kind, 'html');

  // Files outside Angular workspaces are ignored.
  files.set('/repo/plain/x.ts', "@Component({ templateUrl: './page.html' }) class X {}");
  sources.create.fire(uri('/repo/plain/x.ts'));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(index.classify(uri('/repo/plain/page.html')).kind, 'html');
  assert.equal(searches.length, searchCount);
  index.dispose();
});

test('workspace configuration changes rebuild the index, including nested and new workspaces', async () => {
  const { api, files, watchers, folders } = makeIndexApi();
  const index = createAngularTemplateIndex(api);
  await index.ready();
  const configs = watchers.get('**/angular.json');
  const widget = uri('/repo/workspace/nested/apps/widget/src/widget.component.html');
  const preview = uri('/repo/workspace/nested/tools/preview.component.html');
  assert.equal(summary(index.classify(widget)), 'angular:convention:/repo/workspace/nested/angular.json');
  assert.equal(index.classify(preview).kind, 'html');

  // Without the nested config, the parent portal project (root "") owns these files.
  files.delete('/repo/workspace/nested/angular.json');
  configs.delete.fire(uri('/repo/workspace/nested/angular.json'));
  configs.change.fire(uri('/repo/workspace/angular.json'));
  await index.ready();
  assert.equal(summary(index.classify(widget)), 'angular:convention:/repo/workspace/angular.json');
  assert.equal(summary(index.classify(preview)), 'angular:convention:/repo/workspace/angular.json');

  const plain = uri('/repo/plain/page.component.html');
  assert.equal(index.classify(plain).kind, 'html');
  files.set('/repo/plain/angular.json', '{"projects":{"p":{"root":""}}}');
  folders.fire({ added: [], removed: [] });
  await index.ready();
  assert.deepEqual(index.takeReclassified(), [plain.toString()]);
  assert.equal(index.classify(plain).kind, 'angular');
  index.dispose();
});

test('scanner routing: Angular templates and unclassified files are skipped, never analyzed as HTML', () => {
  const source = readFileSync(join(fixtureRoot, 'workspace/src/app/app.component.html'), 'utf8');
  const fileUri = 'file:///repo/workspace/src/app/app.component.html';
  // Without routing, the HTML parser misreads [alt] and reports a missing alternative.
  assert.ok(scanAccessibilityOutcome(source, fileUri).issues.length > 0);
  for (const [template, reason] of [
    [{ kind: 'angular', evidence: 'templateUrl', source: '/repo/workspace/src/app/app.component.ts' },
      'Angular component template (referenced by templateUrl in app.component.ts). The Angular template parser is not initialized, so no checks were run.'],
    [{ kind: 'angular', evidence: 'convention', source: '/repo/workspace/angular.json' },
      'Angular component template (*.component.html in a project configured by angular.json). The Angular template parser is not initialized, so no checks were run.'],
    [{ kind: 'unclassified', reason: 'Angular template classification is still initializing, so no checks were run.' },
      'Angular template classification is still initializing, so no checks were run.'],
  ]) {
    assert.deepEqual(scanAccessibilityOutcome(source, fileUri, { template }), { status: 'skipped', issues: [], reason });
  }
  assert.deepEqual(scanAccessibilityOutcome(source, fileUri, { template: { kind: 'html' } }), scanAccessibilityOutcome(source, fileUri));
});

test('ambiguous Angular-like syntax in an unreferenced HTML file keeps ordinary HTML scanning', async () => {
  const { api } = makeIndexApi();
  const index = createAngularTemplateIndex(api);
  await index.ready();
  const path = '/repo/workspace/src/assets/help.html';
  const outcome = scanAccessibilityOutcome(loadFixtures().get(path), 'file://' + path, { template: index.classify(uri(path)) });
  // Documented limitation: the HTML route reads [alt] literally.
  assert.equal(outcome.status, 'analyzed');
  assert.deepEqual(outcome.issues.map((issue) => issue.ruleId), ['image-text-alternative']);
  index.dispose();
});

test('current-file and repository scanning classify every fixture consistently; CSHTML is unchanged', async () => {
  const fixtures = loadFixtures();
  const { api } = makeIndexApi(fixtures);
  const index = createAngularTemplateIndex(api);
  await index.ready();
  const compiler = createAngularCompilerLoader();
  await compiler.load();
  const documents = Object.keys(expected).map((path) => makeDocument(fixtures.get(path), 'file://' + path));
  const razor = readFileSync(join(__dirname, 'fixtures', 'legacy', 'contact.cshtml'), 'utf8');
  documents.push(makeDocument(razor, 'file:///repo/workspace/Views/contact.cshtml'));

  const host = makeHost(documents[0], true, index, compiler);
  const repository = await scanRepositoryFiles({
    workspace: { openTextDocument: async (target) => documents.find((document) => document.uri === target) },
  }, documents.map((document) => document.uri), undefined, index, compiler);

  for (const [position, document] of documents.entries()) {
    const current = host.integration.refreshDocument(document);
    const fromRepository = repository.outcomes[position];
    assert.equal(current.status, fromRepository.status, document.uri.toString());
    assert.equal(current.reason, fromRepository.reason, document.uri.toString());
    // Identical findings (IDs, ranges, messages) and notices from both scanning paths.
    assert.deepEqual(current.issues, fromRepository.issues, document.uri.toString());
    assert.deepEqual(current.notices, fromRepository.notices, document.uri.toString());
    const path = document.uri.path;
    if (expected[path]?.startsWith('angular')) {
      assert.equal(current.status, 'partial', path);
      assert.match(current.reason, /Static analysis completed for aria-hidden-focusable, tabindex-positive, clickable-non-interactive, empty-heading, table-headers, media-captions, inline-text-contrast, image-text-alternative, button-name, link-name, iframe-name, form-control-name, heading-order, duplicate-id\. Other checks are not yet available for Angular templates, so coverage is incomplete\./);
      assert.equal(host.collection.entries.get(document.uri).length, current.issues.length, path);
    } else {
      assert.notEqual(current.status, 'skipped', path);
    }
  }
  // The gallery fixture has one definite finding and one undecided check.
  const galleryPosition = documents.findIndex((document) => document.uri.path.endsWith('/gallery.component.html'));
  const gallery = repository.outcomes[galleryPosition];
  assert.deepEqual(gallery.issues.map(({ ruleId, range }) => [ruleId, range]),
    [['image-text-alternative', { startLine: 2, startCharacter: 2, endLine: 2, endCharacter: 23 }]]);
  assert.deepEqual(gallery.notices.slice(1).map(({ message, range }) => [message, range]), [[
    'Image Text Alternative not checked: depends on the runtime value of [attr.alt]="emptyText".',
    { startLine: 6, startCharacter: 4, endLine: 6, endCharacter: 56 },
  ]]);
  for (const path of ['/app.component.html', '/archive.component.html', '/summary-view.html', '/panel.html', '/widget.component.html']) {
    assert.deepEqual(repository.outcomes[documents.findIndex((document) => document.uri.path.endsWith(path))].issues, [], path);
  }
  // The interactions fixture exercises the Phase 4.2 rules (zero-based lines).
  const interactions = repository.outcomes[documents.findIndex((document) => document.uri.path.endsWith('/interactions.component.html'))];
  assert.deepEqual(interactions.issues.map(({ ruleId, range }) => [ruleId, range.startLine]), [
    ['iframe-name', 1], ['tabindex-positive', 3], ['clickable-non-interactive', 3], ['aria-hidden-focusable', 5],
  ]);
  assert.deepEqual(interactions.notices.slice(1).map(({ message, range }) => [message, range.startLine]), [
    ['iframe Accessible Name not checked: depends on the runtime value of [title]="mapTitle".', 2],
    ['Focusable Element Hidden from Assistive Tech not checked: depends on the runtime value of [attr.aria-hidden]="hideHelp".', 6],
  ]);
  // The naming fixture exercises the Phase 4.3 rules (zero-based lines).
  const naming = repository.outcomes[documents.findIndex((document) => document.uri.path.endsWith('/naming.component.html'))];
  assert.deepEqual(naming.issues.map(({ ruleId, range }) => [ruleId, range.startLine]), [
    ['empty-heading', 1], ['button-name', 3], ['link-name', 6], ['link-name', 8],
  ]);
  assert.deepEqual(naming.notices.slice(1).map(({ message, range }) => [message, range.startLine]), [
    ['Empty Heading not checked: depends on the runtime value of {{ title }}.', 2],
    ['Button Accessible Name not checked: depends on the content of <mat-icon>.', 4],
    ['Link Accessible Name not checked: depends on the runtime value of [alt]="userName" on <img>.', 9],
    ['Button Accessible Name not checked: depends on conditional content (@if (saving)) and 1 more.', 10],
    ['Empty Heading not checked: depends on the runtime value of [hidden]="collapsed".', 11],
  ]);
  // The forms fixture exercises form-control-name (zero-based lines).
  const forms = repository.outcomes[documents.findIndex((document) => document.uri.path.endsWith('/forms.component.html'))];
  assert.deepEqual(forms.issues.map(({ ruleId, range }) => [ruleId, range.startLine]), [
    ['form-control-name', 1], ['form-control-name', 6], ['form-control-name', 9],
  ]);
  assert.deepEqual(forms.notices.slice(1).map(({ message, range }) => [message, range.startLine]), [
    // The unresolved id could also match the conditional `alias` label, so both sources are cited.
    ['Form Control Accessible Name not checked: depends on the runtime value of [id]="countryId" and 1 more.', 7],
    // Phase 4.6: the only dynamic id may collide with the template's static ids (one consolidated notice).
    ['Duplicate Element ID not checked: depends on the runtime value of [id]="countryId".', 7],
    ['Form Control Accessible Name not checked: depends on a label that <mat-form-field> may provide.', 8],
    ['Form Control Accessible Name not checked: depends on the runtime value of [attr.aria-label]="notesLabel".', 10],
    ['Form Control Accessible Name not checked: depends on a conditional label (@if (showAlias)).', 13],
  ]);
  // The reports fixture exercises table-headers and media-captions (zero-based lines).
  const reports = repository.outcomes[documents.findIndex((document) => document.uri.path.endsWith('/reports.component.html'))];
  assert.deepEqual(reports.issues.map(({ ruleId, range }) => [ruleId, range.startLine]), [
    ['table-headers', 1], ['media-captions', 22],
  ]);
  assert.deepEqual(reports.notices.slice(1).map(({ message, range }) => [message, range.startLine]), [
    ['Data Table Missing Headers not checked: depends on a conditional header cell (*ngIf="showHeader").', 10],
    ['Data Table Missing Headers not checked: depends on a header cell in a template fragment (*matHeaderCellDef) and 1 more.', 14],
    ['Video Missing Captions Track not checked: depends on the runtime value of [kind]="demoKind" on <track>.', 24],
    ['Video Missing Captions Track not checked: depends on a conditional caption track (@if (hasCaptions)).', 25],
  ]);
  // The outline fixture exercises heading-order and duplicate-id (zero-based lines).
  const outline = repository.outcomes[documents.findIndex((document) => document.uri.path.endsWith('/outline.component.html'))];
  assert.deepEqual(outline.issues.map(({ ruleId, range }) => [ruleId, range.startLine]), [['heading-order', 2], ['duplicate-id', 12]]);
  assert.deepEqual(outline.notices.slice(1).map(({ message, range }) => [message, range.startLine]), [
    ['Heading Hierarchy Order not checked: depends on a conditional <h2> (@if (showSummary)).', 6],
    ['Heading Hierarchy Order not checked: depends on the content of <app-filters>.', 10],
    ['Duplicate Element ID not checked: depends on an id repeated by @for (approvers).', 14],
    ['Duplicate Element ID not checked: depends on the runtime value of [id]="sectionId".', 15],
  ]);
  // The status fixture exercises inline-text-contrast (zero-based lines); findings sit on the foreground token.
  const status = repository.outcomes[documents.findIndex((document) => document.uri.path.endsWith('/status.component.html'))];
  assert.deepEqual(status.issues.map(({ ruleId, range }) => [ruleId, range]), [
    ['inline-text-contrast', { startLine: 1, startCharacter: 19, endLine: 1, endCharacter: 26 }],
    ['inline-text-contrast', { startLine: 3, startCharacter: 21, endLine: 3, endCharacter: 28 }],
    ['inline-text-contrast', { startLine: 7, startCharacter: 19, endLine: 7, endCharacter: 26 }],
  ]);
  assert.match(status.issues[1].message, /^Declared foreground #aaaaaa on background #ffffff measures 2\.32:1\. /);
  assert.deepEqual(status.notices.slice(1).map(({ message, range }) => [message, range.startLine]), [
    ['Inline Text Contrast Review not checked: depends on the runtime value of [style.color]="statusColour".', 4],
    ['Inline Text Contrast Review not checked: depends on the runtime value of {{ statusMessage }}.', 5],
    ['Inline Text Contrast Review not checked: depends on the runtime value of [hidden]="collapsed".', 6],
    ['Inline Text Contrast Review not checked: depends on the runtime value of [ngStyle]="{ \'background-color\': theme.background }".', 8],
    ['Inline Text Contrast Review not checked: depends on the runtime value of [style.opacity]="fade" on <div>.', 10],
  ]);
  const razorOutcome = repository.outcomes.at(-1);
  assert.deepEqual(razorOutcome.issues, scanAccessibilityOutcome(razor, 'file:///repo/workspace/Views/contact.cshtml').issues);
  assert.equal(razorOutcome.issues.length, 4);
  index.dispose();
});

test('automatic rescanning: the active page rescans when its classification changes; other stale results are removed', async () => {
  let release;
  const fixtures = loadFixtures();
  const { api, files, watchers } = makeIndexApi(fixtures, { gateSources: new Promise((resolve) => { release = resolve; }) });
  const index = createAngularTemplateIndex(api);
  const path = '/repo/workspace/src/app/approvals/summary-view.html';
  const active = makeDocument(fixtures.get(path), 'file://' + path);
  const host = makeHost(active, true, index);
  const other = makeDocument(fixtures.get('/repo/workspace/src/app/commented-view.html'), 'file:///repo/workspace/src/app/commented-view.html');

  host.integration.refreshCurrentPage();
  assert.equal(host.integration.getLatestScan().status, 'skipped');
  assert.match(host.integration.getLatestScan().reason, /still initializing/);
  release();
  await index.ready();
  assert.equal(host.integration.getLatestScan().status, 'skipped');
  assert.match(host.integration.getLatestScan().reason, /referenced by templateUrl in approval-summary\.ts/);

  host.integration.refreshDocument(other);
  assert.equal(host.results.getSnapshot(other.uri.toString()).status, 'analyzed');
  files.set('/repo/workspace/src/app/revived.ts', "@Component({ templateUrl: './commented-view.html' }) class Revived {}");
  const changed = nextChange(index);
  watchers.get('**/*.ts').create.fire(uri('/repo/workspace/src/app/revived.ts'));
  await changed;
  assert.equal(host.results.getSnapshot(other.uri.toString()), undefined);
  assert.equal(host.integration.getLatestScan().fileUri, active.uri.toString());
  assert.deepEqual(host.messages.error, []);
  index.dispose();
});

test('the repository command waits for the template index before discovery', async () => {
  let release;
  const fixtures = loadFixtures();
  const { api: indexApi } = makeIndexApi(fixtures, { gateSources: new Promise((resolve) => { release = resolve; }) });
  const index = createAngularTemplateIndex(indexApi);
  const path = '/repo/workspace/src/app/approvals/summary-view.html';
  const document = makeDocument(fixtures.get(path), 'file://' + path);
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
  registerRepositoryScanning(api, { subscriptions: [] }, undefined, index);
  const running = commands.get(SCAN_REPOSITORY_COMMAND)();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(discovered, false);
  release();
  const result = await running;
  assert.equal(result.outcomes[0].status, 'skipped');
  assert.match(result.outcomes[0].reason, /referenced by templateUrl/);
  assert.match(messages.warning[0], /summary-view\.html: Angular component template/);
  index.dispose();
});
