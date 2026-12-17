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
  '/repo/workspace/src/app/replies/replies.component.html': 'angular:convention:/repo/workspace/angular.json',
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
      // Phase 4.8: analyzed when every applicable check is decided; partial (with decision notices) otherwise.
      const undecided = ['app', 'gallery', 'interactions', 'naming', 'forms', 'reports', 'outline', 'status', 'replies', 'widget'].some((name) => path.endsWith(`/${name}.component.html`));
      assert.equal(current.status, undecided ? 'partial' : 'analyzed', path);
      if (undecided) assert.match(current.reason, /^Angular component template \(.+\)\. \d+ checks? could not be decided by static analysis\.$/);
      else assert.equal(current.notices, undefined, path);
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
  assert.deepEqual(gallery.notices.map(({ message, range }) => [message, range]), [[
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
  assert.deepEqual(interactions.notices.map(({ message, range }) => [message, range.startLine]), [
    ['iframe Accessible Name not checked: depends on the runtime value of [title]="mapTitle".', 2],
    ['Focusable Element Hidden from Assistive Tech not checked: depends on the runtime value of [attr.aria-hidden]="hideHelp".', 6],
  ]);
  // The naming fixture exercises the Phase 4.3 rules (zero-based lines).
  const naming = repository.outcomes[documents.findIndex((document) => document.uri.path.endsWith('/naming.component.html'))];
  assert.deepEqual(naming.issues.map(({ ruleId, range }) => [ruleId, range.startLine]), [
    ['empty-heading', 1], ['button-name', 3], ['link-name', 6], ['link-name', 8],
  ]);
  assert.deepEqual(naming.notices.map(({ message, range }) => [message, range.startLine]), [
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
  assert.deepEqual(forms.notices.map(({ message, range }) => [message, range.startLine]), [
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
  assert.deepEqual(reports.notices.map(({ message, range }) => [message, range.startLine]), [
    ['Data Table Missing Headers not checked: depends on a conditional header cell (*ngIf="showHeader").', 10],
    ['Data Table Missing Headers not checked: depends on a header cell in a template fragment (*matHeaderCellDef) and 1 more.', 14],
    ['Video Missing Captions Track not checked: depends on the runtime value of [kind]="demoKind" on <track>.', 24],
    ['Video Missing Captions Track not checked: depends on a conditional caption track (@if (hasCaptions)).', 25],
  ]);
  // The outline fixture exercises heading-order and duplicate-id (zero-based lines).
  const outline = repository.outcomes[documents.findIndex((document) => document.uri.path.endsWith('/outline.component.html'))];
  assert.deepEqual(outline.issues.map(({ ruleId, range }) => [ruleId, range.startLine]), [['heading-order', 2], ['duplicate-id', 12]]);
  assert.deepEqual(outline.notices.map(({ message, range }) => [message, range.startLine]), [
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
  assert.deepEqual(status.notices.map(({ message, range }) => [message, range.startLine]), [
    ['Inline Text Contrast Review not checked: depends on the runtime value of [style.color]="statusColour".', 4],
    ['Inline Text Contrast Review not checked: depends on the runtime value of {{ statusMessage }}.', 5],
    ['Inline Text Contrast Review not checked: depends on the runtime value of [hidden]="collapsed".', 6],
    ['Inline Text Contrast Review not checked: depends on the runtime value of [ngStyle]="{ \'background-color\': theme.background }".', 8],
    ['Inline Text Contrast Review not checked: depends on the runtime value of [style.opacity]="fade" on <div>.', 10],
  ]);
  // The replies fixture exercises native <template> content and the stylesheet notice (Phase 4.8, zero-based lines).
  const replies = repository.outcomes[documents.findIndex((document) => document.uri.path.endsWith('/replies.component.html'))];
  assert.deepEqual(replies.issues.map(({ ruleId, range }) => [ruleId, range]), [
    // The label inside <template> is inert, so the search input is unlabelled.
    ['form-control-name', { startLine: 10, startCharacter: 2, endLine: 10, endCharacter: 34 }],
  ]);
  assert.deepEqual(replies.notices.map(({ message, range }) => [message, range.startLine]), [
    ['Inline Text Contrast Review not checked: depends on a stylesheet in this template, so contrast was not evaluated for 2 paragraphs.', 8],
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

test('application entry pages stay on the HTML route, where the document-level rules run', async () => {
  const { api } = makeIndexApi();
  const index = createAngularTemplateIndex(api);
  await index.ready();
  const path = '/repo/workspace/src/index.html';
  const classification = index.classify(uri(path));
  assert.equal(classification.kind, 'html');
  // An in-memory variant of the entry page that the document-level rules flag.
  const source = '<!doctype html><html><head><meta name="viewport" content="user-scalable=no"></head><body><app-root></app-root></body></html>';
  const outcome = scanAccessibilityOutcome(source, 'file://' + path, { template: classification });
  assert.deepEqual(outcome, scanAccessibilityOutcome(source, 'file://' + path));
  const rules = outcome.issues.map(({ ruleId }) => ruleId);
  for (const ruleId of ['document-language', 'meta-viewport-zoom']) assert.ok(rules.includes(ruleId), ruleId);
  index.dispose();
});

const { SCAN_DEBOUNCE_MS } = require('../dist/currentPageScanning.js');
const { createFixProposals } = require('../dist/fixProposals.js');

/**
 * An Angular template in the real current-page scanner, scan store and fix proposal workflow
 * (`createFixProposals`). Only VS Code's document and edit APIs, classification and Copilot are simulated.
 * The test enables mock timers, so debounced rescans run only when it ticks them.
 */
async function angularFixHost(t, source) {
  const compiler = createAngularCompilerLoader();
  await compiler.load();
  const templates = {
    classify: () => ({ kind: 'angular', evidence: 'templateUrl', source: '/repo/src/app/demo.component.ts' }),
    onDidChange: () => ({ dispose() {} }),
    takeReclassified: () => [],
  };
  const document = makeDocument(source, 'file:///repo/src/app/demo.component.html');
  const host = makeHost(document, true, templates, compiler);
  host.api.workspace.openTextDocument = async () => document;
  host.api.WorkspaceEdit = class { replace(target, range, text) { Object.assign(this, { target, range, text }); } };
  host.api.workspace.applyEdit = async (edit) => {
    const before = document.getText();
    host.edit(before.slice(0, document.offsetAt(edit.range.start)) + edit.text + before.slice(document.offsetAt(edit.range.end)), document);
    return true;
  };
  host.run();
  t.after(() => { for (const subscription of host.context.subscriptions) subscription.dispose(); });
  return {
    host, document,
    /** Review and approve Copilot's `replacement` for the first finding of `ruleId`, as the Agent does. */
    async fix(ruleId, replacement) {
      const issue = host.integration.getLatestScan().issues.find((finding) => finding.ruleId === ruleId);
      assert.ok(issue, ruleId);
      const proposals = createFixProposals(host.api, host.integration, async () => replacement);
      const review = await proposals.generate(issue.id, document.version);
      if (review.status !== 'ready') return { review };
      return { review, result: await proposals.approve(review.proposalId), scan: host.integration.getLatestScan() };
    },
  };
}

test('automatic rescans move an Angular template between analyzed and partial', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const source = '<h1>Approvals</h1>\n<img src="logo.png">';
  const { host, document } = await angularFixHost(t, source);
  assert.equal(host.integration.getLatestScan().status, 'analyzed');
  assert.equal(host.collection.entries.get(document.uri).length, 1);
  host.edit(source + '\n<img [attr.alt]="caption">');
  t.mock.timers.tick(SCAN_DEBOUNCE_MS);
  const partial = host.integration.getLatestScan();
  assert.equal(partial.status, 'partial');
  assert.equal(partial.notices.length, 1);
  assert.equal(partial.notices[0].range.startLine, 2);
  // Notices never reach Problems; the confirmed finding stays.
  assert.equal(host.collection.entries.get(document.uri).length, 1);
  host.edit(source);
  t.mock.timers.tick(SCAN_DEBOUNCE_MS);
  assert.equal(host.integration.getLatestScan().status, 'analyzed');
  assert.equal(host.integration.getLatestScan().notices, undefined);
});

test('Angular remediation verification: the real fix workflow on analyzed and partial templates', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // A supported fix removes the finding from an analyzed rescan: verified.
  let session = await angularFixHost(t, '<img src="a.png">');
  let { result, scan } = await session.fix('image-text-alternative', '<img src="a.png" alt="Company logo">');
  assert.equal(result.status, 'verified');
  assert.equal(scan.status, 'analyzed');

  // A change that leaves the finding in place: applied, not verified.
  session = await angularFixHost(t, '<img src="a.png">');
  ({ result } = await session.fix('image-text-alternative', '<img src="b.png">'));
  assert.equal(result.status, 'applied');
  assert.match(result.message, /still reports this finding/);

  // A change that turns the finding into an undecided check: the rescan is partial, so it is not verified.
  session = await angularFixHost(t, '<img src="a.png">');
  ({ result, scan } = await session.fix('image-text-alternative', '<img src="a.png" [attr.alt]="caption">'));
  assert.equal(result.status, 'applied');
  assert.match(result.message, /Target scan partial\. Fix verification requires complete analysis/);
  assert.deepEqual(scan.issues, []);
  assert.equal(scan.notices.length, 1);

  // A static attribute that an Angular binding overrides does not take effect: the finding remains.
  session = await angularFixHost(t, '<img src="a.png" [attr.alt]="null">');
  ({ result } = await session.fix('image-text-alternative', '<img src="a.png" alt="Logo" [attr.alt]="null">'));
  assert.equal(result.status, 'applied');
  assert.match(result.message, /still reports this finding/);

  // A constant Angular style binding: the hex token inside the literal is replaced and verified.
  session = await angularFixHost(t, '<p [style.color]="\'#aaa\'" style="background-color:#fff">Text</p>');
  ({ result } = await session.fix('inline-text-contrast', '#595959'));
  assert.equal(result.status, 'verified');
  assert.equal(session.document.getText(), '<p [style.color]="\'#595959\'" style="background-color:#fff">Text</p>');
  // Contrast proposals are limited to hex colours, so a fix cannot move the colour outside the measured formats.
  session = await angularFixHost(t, '<p style="color:#aaa; background-color:#fff">Text</p>');
  assert.equal((await session.fix('inline-text-contrast', 'gray')).review.status, 'rejected');

  // A valid fix in a template that has an unrelated undecided check is applied but not verified.
  session = await angularFixHost(t, '<img src="a.png"><button>{{ label }}</button>');
  ({ result } = await session.fix('image-text-alternative', '<img src="a.png" alt="Logo">'));
  assert.equal(result.status, 'applied');
  assert.match(result.message, /Target scan partial/);

  // Known limitation (Phase 5 integration item): a change that moves the construct outside the detector's
  // supported scope also removes the finding, and the workflow reports it as verified. Any role makes a
  // button "possibly named", so this button is still unnamed but no longer checked.
  session = await angularFixHost(t, '<button type="button"></button>');
  ({ result, scan } = await session.fix('button-name', '<button type="button" role="presentation">'));
  assert.equal(result.status, 'verified');
  assert.equal(scan.status, 'analyzed');
});

test('a deleted template is forgotten by the index, so a later reclassification cannot rescan its old URI', async (t) => {
  const fixtures = loadFixtures();
  const { api, files, watchers } = makeIndexApi(fixtures);
  const index = createAngularTemplateIndex(api);
  await index.ready();
  const path = '/repo/workspace/src/app/approvals/summary-view.html';
  const active = makeDocument(fixtures.get(path), 'file://' + path);
  const host = makeHost(active, true, index);
  t.after(() => { for (const subscription of host.context.subscriptions) subscription.dispose(); index.dispose(); });
  host.integration.refreshCurrentPage();
  assert.match(host.integration.getLatestScan().reason, /referenced by templateUrl in approval-summary\.ts/);
  // Deleted outside VS Code; the editor still holds the buffer and stays active.
  host.events.watcherDeleted.fire(host.api.Uri.parse('file://' + path));
  // Its component stops referencing it, which changes the remembered classification of the old URI.
  files.set('/repo/workspace/src/app/approvals/approval-summary.ts', '@Component({ selector: "app-approval-summary" }) class ApprovalSummary {}');
  const changed = nextChange(index);
  watchers.get('**/*.ts').change.fire(uri('/repo/workspace/src/app/approvals/approval-summary.ts'));
  await changed;
  assert.equal(host.integration.getLatestScan(), undefined);
  assert.equal(host.results.getSnapshot(active.uri.toString()), undefined);
  assert.equal(host.collection.entries.size, 0);
});

test('removing the last templateUrl reference moves the active template to the HTML route', async (t) => {
  const fixtures = loadFixtures();
  const { api, files, watchers } = makeIndexApi(fixtures);
  const index = createAngularTemplateIndex(api);
  await index.ready();
  const compiler = createAngularCompilerLoader();
  await compiler.load();
  const path = '/repo/workspace/src/app/approvals/summary-view.html';
  const active = makeDocument(fixtures.get(path), 'file://' + path);
  const host = makeHost(active, true, index, compiler);
  t.after(() => { for (const subscription of host.context.subscriptions) subscription.dispose(); index.dispose(); });
  host.integration.refreshCurrentPage();
  // Angular route: [alt]="status" makes alt present, so there is no finding.
  assert.deepEqual([host.integration.getLatestScan().status, host.integration.getLatestScan().issues.length], ['analyzed', 0]);
  assert.equal(host.collection.entries.get(active.uri).length, 0);

  files.set('/repo/workspace/src/app/approvals/approval-summary.ts', '@Component({ selector: "app-approval-summary" }) class ApprovalSummary {}');
  const changed = nextChange(index);
  watchers.get('**/*.ts').change.fire(uri('/repo/workspace/src/app/approvals/approval-summary.ts'));
  await changed;
  // No reference and no *.component.html name: the HTML route, which reads [alt] literally (documented limitation).
  const html = host.integration.getLatestScan();
  assert.deepEqual(html, { ...scanAccessibilityOutcome(fixtures.get(path), active.uri.toString()), fileUri: active.uri.toString(), documentVersion: 1 });
  assert.deepEqual(html.issues.map(({ ruleId, range }) => [ruleId, range.startLine]), [['image-text-alternative', 2]]);
  assert.equal(host.collection.entries.get(active.uri).length, 1);
  assert.deepEqual(host.messages.error, []);
});

test('automatic rescans move an Angular template through a parse error and back', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const source = '<h1>Approvals</h1>\n<img src="logo.png">';
  const { host, document } = await angularFixHost(t, source);
  const before = host.integration.getLatestScan();
  assert.deepEqual([before.status, before.issues.length], ['analyzed', 1]);
  host.edit(source + '\n<div><span></div>');
  // The edit invalidates findings immediately, before the debounced rescan.
  assert.equal(host.collection.entries.has(document.uri), false);
  assert.equal(host.integration.getIssueContext(before.issues[0].id), undefined);
  t.mock.timers.tick(SCAN_DEBOUNCE_MS);
  const skipped = host.integration.getLatestScan();
  assert.equal(skipped.status, 'skipped');
  assert.match(skipped.reason, /Angular template parse error at line 3, column 12: Unexpected closing tag "div"/);
  assert.deepEqual(host.collection.entries.get(document.uri), [], 'a skipped template keeps no stale Problems entries');
  host.edit(source);
  t.mock.timers.tick(SCAN_DEBOUNCE_MS);
  const after = host.integration.getLatestScan();
  assert.deepEqual([after.status, after.issues.map(({ range }) => range)], ['analyzed', before.issues.map(({ range }) => range)]);
  assert.equal(host.collection.entries.get(document.uri).length, 1);
  assert.equal(host.integration.getIssueContext(after.issues[0].id).documentVersion, document.version);
});

test('Angular repository scans isolate parse errors and parser failures from other files', async (t) => {
  const ready = await createAngularCompilerLoader().load();
  const parse = ready.compiler.parseTemplate;
  // A parser defect on one template: the scanner reports it as failed for that file only.
  const compiler = { state: () => ({ ...ready, compiler: { ...ready.compiler,
    parseTemplate: (source, ...rest) => { if (source.includes('defect')) throw new Error('internal parser failure'); return parse(source, ...rest); } } }) };
  const angular = { kind: 'angular', evidence: 'convention', source: '/repo/angular.json' };
  const templates = { classify: (target) => (/\.component\.html$/.test(target.path) ? angular : { kind: 'html' }) };
  const documents = [
    makeDocument('<div><span></div>', 'file:///repo/src/app/broken.component.html'),
    makeDocument('<p>defect</p>', 'file:///repo/src/app/defect.component.html'),
    makeDocument('<img src="a.png">', 'file:///repo/src/app/valid.component.html'),
    makeDocument('<button></button>', 'file:///repo/src/help.html'),
  ];
  const host = makeHost(undefined, true);
  t.after(() => { for (const subscription of host.context.subscriptions) subscription.dispose(); });
  const result = await scanRepositoryFiles({ workspace: { openTextDocument: async (target) => documents.find((document) => document.uri === target) } },
    documents.map((document) => document.uri), host.results, templates, compiler);
  assert.deepEqual(result.outcomes.map(({ status }) => status), ['skipped', 'failed', 'analyzed', 'analyzed']);
  assert.match(result.outcomes[0].reason, /Angular template parse error at line 1, column 12/);
  assert.deepEqual(result.failures, [{ fileUri: 'file:///repo/src/app/defect.component.html', message: 'internal parser failure' }]);
  assert.equal(host.results.getSnapshot('file:///repo/src/app/defect.component.html').status, 'failed');
  assert.deepEqual(documents.map((document) => host.collection.entries.get(document.uri)?.length), [0, 0, 1, 1]);
  assert.deepEqual(result.snapshots.flatMap(({ issues }) => issues.map(({ ruleId }) => ruleId)), ['image-text-alternative', 'button-name']);
});

test('stored Angular findings keep their exact source text, including CRLF start tags and binding tokens', async (t) => {
  const source = '<p>😀</p>\r\n<img\r\n  [attr.alt]="null"\r\n  src="a.png">\r\n<p [style.color]="\'#aaa\'" style="background-color:#fff">Text</p>';
  const { host, document } = await angularFixHost(t, source);
  const scan = host.integration.getLatestScan();
  assert.equal(scan.status, 'analyzed');
  assert.deepEqual(scan.issues.map((issue) => [issue.ruleId, host.integration.getIssueContext(issue.id).originalText]), [
    ['image-text-alternative', '<img\r\n  [attr.alt]="null"\r\n  src="a.png">'],
    ['inline-text-contrast', '#aaa'],
  ]);
  const diagnostics = host.collection.entries.get(document.uri);
  assert.deepEqual(diagnostics.map(({ range }) => document.getText(range)), ['<img\r\n  [attr.alt]="null"\r\n  src="a.png">', '#aaa']);
  assert.deepEqual(diagnostics.map(({ code }) => code), ['image-text-alternative', 'inline-text-contrast']);
});