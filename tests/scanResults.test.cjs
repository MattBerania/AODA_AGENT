const { test } = require('node:test');
const assert = require('node:assert/strict');
const { registerWorkspaceScanResults } = require('../dist/scanResults.js');
const { registerRepositoryScanning, SCAN_REPOSITORY_COMMAND } = require('../dist/repositoryScanning.js');
const { registerCurrentPageScanning, SCAN_CURRENT_PAGE_COMMAND } = require('../dist/currentPageScanning.js');

function makeUri(value) {
  const url = new URL(value);
  return { scheme: url.protocol.slice(0, -1), authority: url.host,
    path: decodeURIComponent(url.pathname), toString: () => value };
}

function makeDocument(uri, source) {
  return {
    uri: makeUri(uri), version: 1, source,
    getText(range) {
      if (!range) return this.source;
      const offsets = [0];
      for (const match of this.source.matchAll(/\r\n|\r|\n/g)) offsets.push(match.index + match[0].length);
      return this.source.slice(offsets[range.start.line] + range.start.character,
        offsets[range.end.line] + range.end.character);
    },
  };
}

function makeHost(platform = undefined) {
  class EventEmitter {
    listeners = new Set();
    event = (listener) => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
    fire(value) { for (const listener of this.listeners) listener(value); }
    dispose() { this.listeners.clear(); }
  }
  const events = Object.fromEntries(['edits', 'deleted', 'renamed', 'watcherDeleted', 'closed', 'editor']
    .map((key) => [key, new EventEmitter()]));
  const documents = new Map();
  const watchers = [];
  const commands = new Map();
  const diagnostics = new Map();
  const messages = { info: [], warning: [], error: [] };
  const collection = {
    disposed: false,
    set: (uri, entries) => diagnostics.set(uri.toString(), entries),
    delete: (uri) => diagnostics.delete(uri.toString()),
    clear: () => diagnostics.clear(),
    dispose() { this.disposed = true; diagnostics.clear(); },
  };
  const api = {
    EventEmitter, Uri: { parse: makeUri },
    Range: class {
      constructor(sl, sc, el, ec) { this.start = { line: sl, character: sc }; this.end = { line: el, character: ec }; }
    },
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    languages: { createDiagnosticCollection: () => collection },
    workspace: {
      workspaceFolders: [{ uri: makeUri('file:///demo') }],
      findFiles: async () => [...documents.values()].map((document) => document.uri),
      openTextDocument: async (uri) => {
        const document = documents.get(uri.toString());
        if (!document || document.fail) throw new Error('Cannot open file');
        return document;
      },
      onDidChangeTextDocument: events.edits.event,
      onDidDeleteFiles: events.deleted.event,
      onDidRenameFiles: events.renamed.event,
      createFileSystemWatcher(glob, ignoreCreate, ignoreChange, ignoreDelete) {
        const watcher = { glob, ignoreCreate, ignoreChange, ignoreDelete, onDidDelete: events.watcherDeleted.event,
          disposed: false, dispose() { this.disposed = true; } };
        watchers.push(watcher);
        return watcher;
      },
      onDidCloseTextDocument: events.closed.event,
    },
    window: {
      activeTextEditor: undefined,
      visibleTextEditors: [],
      onDidChangeActiveTextEditor: events.editor.event,
      showInformationMessage: async (message) => { messages.info.push(message); },
      showWarningMessage: async (message) => { messages.warning.push(message); },
      showErrorMessage: async (message) => { messages.error.push(message); },
    },
    commands: {
      executeCommand: async () => undefined,
      registerCommand(id, handler) { commands.set(id, handler); return { dispose: () => commands.delete(id) }; },
    },
  };
  const context = { subscriptions: [] };
  const results = registerWorkspaceScanResults(api, context, platform);
  const scanner = registerCurrentPageScanning(api, context, results);
  registerRepositoryScanning(api, context, results);
  return {
    api, documents, diagnostics, messages, results, scanner, events, collection, watchers,
    add(uri, source) { const document = makeDocument(uri, source); documents.set(uri, document); return document; },
    repository: () => commands.get(SCAN_REPOSITORY_COMMAND)(),
    current(document) { api.window.activeTextEditor = { document }; return commands.get(SCAN_CURRENT_PAGE_COMMAND)(); },
    dispose() { for (const entry of context.subscriptions) entry.dispose(); },
  };
}

test('repository results preserve exact file locations, immutable contexts, and current-page compatibility', async () => {
  const host = makeHost();
  try {
    const first = host.add('vscode-remote://ssh-remote+server/demo/PAGE.HTML', '😀<img>');
    const second = host.add('file:///demo/Views/page.cshtml', '@model Demo\r\n<button></button>');
    await host.repository();
    assert.equal(host.results.getSnapshots().length, 2);
    assert.equal(host.diagnostics.size, 2);
    const snapshot = host.results.getSnapshot(first.uri.toString());
    const issue = snapshot.issues[0];
    const diagnostic = host.diagnostics.get(first.uri.toString())[0];
    assert.deepEqual(diagnostic.range.start, { line: 0, character: 2 });
    assert.deepEqual(diagnostic.range.end, { line: 0, character: 7 });
    assert.equal(diagnostic.code, 'image-text-alternative');
    assert.equal(diagnostic.source, 'OPS AODA');
    assert.equal(host.results.getIssueContext(issue.id).originalText, '<img>');
    assert.equal(host.results.getIssueContext(issue.id).documentVersion, 1);
    assert.ok(Object.isFrozen(snapshot.issues[0].range));
    assert.ok(Object.isFrozen(host.results.getIssueContext(issue.id).rule));
    host.current(first);
    assert.equal(host.scanner.getLatestScan().fileUri, first.uri.toString());
    assert.equal(host.scanner.getIssueContext(issue.id).originalText, '<img>');
    assert.equal(host.diagnostics.size, 2);
    assert.equal(host.diagnostics.get(first.uri.toString()).length, 1, 'no duplicate current/repository diagnostic');
    host.api.window.activeTextEditor = undefined;
    host.events.editor.fire(undefined);
    assert.equal(host.scanner.getLatestScan(), undefined);
    assert.equal(host.diagnostics.size, 2, 'switching focus preserves workspace findings');
    assert.equal(host.results.getSnapshot(second.uri.toString()).issues[0].range.startLine, 1);
  } finally { host.dispose(); }
});

test('rescans replace resolved findings, remove missing files, and isolate failed files', async () => {
  const host = makeHost();
  try {
    const first = host.add('file:///demo/first.html', '<img>');
    const second = host.add('file:///demo/second.html', '<button></button>');
    const third = host.add('file:///demo/third.html', '<iframe></iframe>');
    await host.repository();
    const oldId = host.results.getSnapshot(first.uri.toString()).issues[0].id;
    first.source = '<img alt="Logo">'; first.version++;
    second.fail = true;
    host.documents.delete(third.uri.toString());
    await host.repository();
    assert.deepEqual(host.diagnostics.get(first.uri.toString()), []);
    assert.equal(host.results.getIssueContext(oldId), undefined);
    assert.equal(host.results.getSnapshot(first.uri.toString()).documentVersion, 2);
    assert.equal(host.results.getSnapshot(second.uri.toString()), undefined);
    assert.equal(host.results.getSnapshot(third.uri.toString()), undefined);
    assert.match(host.messages.warning[0], /second.html: Cannot open file/);
  } finally { host.dispose(); }
});

test('source edits invalidate only that URI and folder deletion respects path boundaries', async () => {
  const host = makeHost();
  try {
    const first = host.add('file:///demo/Views/first.html', '<img>');
    const second = host.add('file:///demo/ViewsExtra/second.html', '<img>');
    await host.repository();
    host.events.edits.fire({ document: first, contentChanges: [] });
    assert.equal(host.diagnostics.size, 2);
    host.events.edits.fire({ document: first, contentChanges: [{ text: 'changed' }] });
    assert.equal(host.results.getSnapshot(first.uri.toString()), undefined);
    assert.ok(host.results.getSnapshot(second.uri.toString()));
    await host.repository();
    host.events.deleted.fire({ files: [makeUri('file:///demo/Views')] });
    assert.equal(host.results.getSnapshot(first.uri.toString()), undefined);
    assert.ok(host.results.getSnapshot(second.uri.toString()));
  } finally { host.dispose(); }
  assert.equal(host.collection.disposed, true);
  assert.equal(host.results.getSnapshots().length, 0);
});

test('overlapping commands do not interleave scans and failure permits a later retry', async () => {
  const host = makeHost();
  try {
    let rejectDiscovery;
    host.api.workspace.findFiles = () => new Promise((_, reject) => { rejectDiscovery = reject; });
    const pending = host.repository();
    await host.repository();
    assert.match(host.messages.info[0], /already running/);
    rejectDiscovery(new Error('Search unavailable'));
    await pending;
    assert.match(host.messages.error[0], /Search unavailable/);
    host.api.workspace.findFiles = async () => [];
    await host.repository();
    assert.match(host.messages.info.at(-1), /0 files discovered/);
  } finally { host.dispose(); }
});

test('active-file edits and failed current scans preserve other repository findings', async () => {
  const host = makeHost();
  try {
    const first = host.add('file:///demo/first.html', '<img>');
    const second = host.add('file:///demo/second.html', '<button></button>');
    await host.repository();
    host.current(first);
    first.source = '<img alt="Logo">'; first.version++;
    host.events.edits.fire({ document: first, contentChanges: [{ text: first.source }] });
    assert.equal(host.scanner.getLatestScan(), undefined);
    assert.equal(host.results.getSnapshot(first.uri.toString()), undefined);
    assert.ok(host.results.getSnapshot(second.uri.toString()));
    const refreshed = host.scanner.refreshCurrentPage();
    assert.deepEqual(refreshed.issues, []);
    assert.deepEqual(host.diagnostics.get(first.uri.toString()), []);
    assert.equal(host.diagnostics.get(second.uri.toString()).length, 1);
    first.getText = () => { throw new Error('Cannot read buffer'); };
    host.current(first);
    assert.equal(host.results.getSnapshot(first.uri.toString()).status, 'failed');
    assert.ok(host.results.getSnapshot(second.uri.toString()));
    assert.match(host.messages.error[0], /Cannot read buffer/);
  } finally { host.dispose(); }
});

test('real HTML fixtures publish all six rules while a named fixture remains empty', async () => {
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const host = makeHost();
  try {
    const missing = host.add('file:///demo/missing-names.html',
      readFileSync(join(__dirname, 'fixtures', 'missing-names.html'), 'utf8'));
    const named = host.add('file:///demo/recognized-names.html',
      readFileSync(join(__dirname, 'fixtures', 'recognized-names.html'), 'utf8'));
    await host.repository();
    const snapshot = host.results.getSnapshot(missing.uri.toString());
    assert.equal(new Set(snapshot.issues.map((issue) => issue.ruleId)).size, 6);
    assert.equal(host.diagnostics.get(missing.uri.toString()).length, 6);
    assert.deepEqual(host.diagnostics.get(named.uri.toString()), []);
    for (const issue of snapshot.issues) {
      const details = host.results.getIssueContext(issue.id);
      assert.equal(details.rule.id, issue.ruleId);
      assert.match(details.originalText, /^</);
    }
  } finally { host.dispose(); }
});

test('outcome transitions clear stale contexts and preserve unrelated files', async () => {
  const host = makeHost();
  try {
    const first = host.add('file:///demo/first.cshtml', '<img>');
    const second = host.add('file:///demo/second.html', '<button></button>');
    await host.repository();
    host.current(first);
    const oldId = host.scanner.getLatestScan().issues[0].id;
    const other = host.results.getSnapshot(second.uri.toString());
    first.source = '@if (true) { <img> }'; first.version++;
    await host.repository();
    assert.equal(host.results.getSnapshot(first.uri.toString()).status, 'skipped');
    assert.equal(host.scanner.getLatestScan().status, 'skipped');
    assert.equal(host.scanner.getIssueContext(oldId), undefined);
    assert.deepEqual(host.diagnostics.get(first.uri.toString()), []);
    first.source = '<img>'; first.version++;
    host.current(first);
    assert.equal(host.scanner.getLatestScan().status, 'analyzed');
    assert.equal(host.scanner.getLatestScan().issues.length, 1);
    const read = first.getText;
    first.getText = () => { throw new Error('buffer unavailable'); };
    host.current(first);
    assert.equal(host.scanner.getLatestScan().status, 'failed');
    first.getText = read; first.source = '<img alt="">'; first.version++;
    host.current(first);
    assert.equal(host.scanner.getLatestScan().status, 'analyzed');
    assert.deepEqual(host.scanner.getLatestScan().issues, []);
    assert.deepEqual(host.results.getSnapshot(second.uri.toString()), other);
  } finally { host.dispose(); }
});
test('a delayed repository failure preserves a newer current-file result', async () => {
  const host = makeHost();
  try {
    const document = host.add('file:///demo/first.html', '<img>');
    let rejectOpen;
    let opened;
    const started = new Promise(resolve => { opened = resolve; });
    host.api.workspace.openTextDocument = () => new Promise((resolve, reject) => { rejectOpen = reject; opened(); });
    const pending = host.repository();
    await started;
    host.current(document);
    const newer = host.results.getSnapshot(document.uri.toString());
    rejectOpen(new Error('old open failed'));
    await pending;
    assert.equal(host.results.getSnapshot(document.uri.toString()), newer);
    assert.equal(host.scanner.getLatestScan(), newer);
  } finally { host.dispose(); }
});

test('an older successful repository open cannot overwrite a newer scan', async () => {
  const host = makeHost();
  try {
    const document = host.add('file:///demo/first.html', '<img>');
    let resolveOpen;
    let opened;
    const started = new Promise(resolve => { opened = resolve; });
    host.api.workspace.openTextDocument = () => new Promise(resolve => { resolveOpen = resolve; opened(); });
    const pending = host.repository();
    await started;
    document.source = '<img alt="Logo">'; document.version++;
    host.current(document);
    const newer = host.results.getSnapshot(document.uri.toString());
    resolveOpen(makeDocument(document.uri.toString(), '<img>'));
    await pending;
    assert.equal(host.results.getSnapshot(document.uri.toString()), newer);
    assert.deepEqual(newer.issues, []);
    assert.match(host.messages.warning[0], /Superseded/);
  } finally { host.dispose(); }
});
test('deleting a file during an asynchronous open prevents publication', async () => {
  const host = makeHost();
  try {
    const document = host.add('file:///demo/first.html', '<img>');
    let resolveOpen;
    let opened;
    const started = new Promise(resolve => { opened = resolve; });
    host.api.workspace.openTextDocument = () => new Promise(resolve => { resolveOpen = resolve; opened(); });
    const pending = host.repository();
    await started;
    host.events.deleted.fire({ files: [document.uri] });
    resolveOpen(document);
    await pending;
    assert.equal(host.results.getSnapshot(document.uri.toString()), undefined);
    assert.equal(host.diagnostics.size, 0);
  } finally { host.dispose(); }
});

test('shared current-file publication emits one completed event', () => {
  const host = makeHost();
  try {
    const document = host.add('file:///demo/first.html', '<img>');
    const events = [];
    host.scanner.onDidChangeScan(snapshot => events.push(snapshot));
    host.current(document);
    assert.deepEqual(events, [host.scanner.getLatestScan()]);
  } finally { host.dispose(); }
});

test('renaming a file or folder removes results for the old path and a replaced target', async () => {
  const host = makeHost();
  try {
    const page = host.add('file:///demo/Views/page.html', '<img>');
    const sibling = host.add('file:///demo/ViewsExtra/page.html', '<img>');
    const target = host.add('file:///demo/target.html', '<button></button>');
    const kept = host.add('file:///demo/kept.html', '<iframe></iframe>');
    await host.repository();
    const pageIssue = host.results.getSnapshot(page.uri.toString()).issues[0].id;
    const announced = [];
    host.results.onDidRemoveFiles((removal) => announced.push(removal.locations.map(String)));

    // File rename onto an existing file: both paths' results are stale; only the old path is announced.
    host.events.renamed.fire({ files: [{ oldUri: makeUri('file:///demo/kept.html'), newUri: makeUri('file:///demo/target.html') }] });
    assert.equal(host.results.getSnapshot(kept.uri.toString()), undefined);
    assert.equal(host.diagnostics.has(kept.uri.toString()), false);
    assert.equal(host.results.getSnapshot(target.uri.toString()), undefined);
    assert.deepEqual(announced, [['file:///demo/kept.html']]);

    // Folder rename: files beneath the old folder go; a folder that only shares the prefix stays.
    host.events.renamed.fire({ files: [{ oldUri: makeUri('file:///demo/Views'), newUri: makeUri('file:///demo/Pages') }] });
    assert.equal(host.results.getSnapshot(page.uri.toString()), undefined);
    assert.equal(host.results.getIssueContext(pageIssue), undefined);
    assert.equal(host.diagnostics.has(page.uri.toString()), false);
    assert.equal(host.results.getSnapshot(sibling.uri.toString()).issues.length, 1);
    assert.equal(host.diagnostics.get(sibling.uri.toString()).length, 1);
  } finally { host.dispose(); }
});

test('deletions outside VS Code remove results through a delete-only workspace watcher', async () => {
  // Windows rule: local file paths compare case-insensitively.
  const host = makeHost('win32');
  const [watcher] = host.watchers;
  assert.deepEqual([watcher.glob, watcher.ignoreCreate, watcher.ignoreChange, watcher.ignoreDelete], ['**/*', true, true, false]);
  try {
    const drive = host.add('file:///c%3A/demo/app/page.html', '<img>');
    const nested = host.add('file:///c%3A/demo/app/views/list.cshtml', '<button></button>');
    const remote = host.add('vscode-remote://ssh-remote+server/c%3A/demo/app/page.html', '<img>');
    const other = host.add('file:///c%3A/demo/application/page.html', '<img>');
    await host.repository();
    // The same Windows file reported with a different drive-letter and folder case.
    host.events.watcherDeleted.fire(makeUri('file:///C%3A/Demo/App/page.html'));
    assert.equal(host.results.getSnapshot(drive.uri.toString()), undefined);
    assert.equal(host.diagnostics.has(drive.uri.toString()), false);
    assert.ok(host.results.getSnapshot(nested.uri.toString()), 'a deleted file does not cover its siblings');
    // A deleted folder is reported once and covers every file beneath it, but not another scheme or a prefix-sharing folder.
    host.events.watcherDeleted.fire(makeUri('file:///c%3A/demo/app'));
    assert.equal(host.results.getSnapshot(nested.uri.toString()), undefined);
    assert.ok(host.results.getSnapshot(remote.uri.toString()));
    assert.ok(host.results.getSnapshot(other.uri.toString()));
    assert.equal(host.diagnostics.size, 2);
  } finally { host.dispose(); }
  assert.equal(watcher.disposed, true);
  // Late file-system events after deactivation are ignored.
  host.events.watcherDeleted.fire(makeUri('file:///c%3A/demo'));
  host.events.renamed.fire({ files: [{ oldUri: makeUri('file:///c%3A/demo'), newUri: makeUri('file:///c%3A/moved') }] });
  assert.equal(host.results.getSnapshots().length, 0);
});

test('case-sensitive file systems keep separate results for paths that differ only in case', async () => {
  for (const [platform, prefix] of [
    // Linux local files are case-sensitive.
    ['linux', 'file:///home/demo'],
    // Remote and virtual providers do not expose their case rules, so even a Windows extension host compares exactly.
    ['win32', 'vscode-remote://ssh-remote+server/home/demo'],
  ]) {
    const host = makeHost(platform);
    try {
      const upper = host.add(`${prefix}/Views/Page.html`, '<img>');
      const lower = host.add(`${prefix}/Views/page.html`, '<img>');
      const folder = host.add(`${prefix}/views/list.html`, '<button></button>');
      await host.repository();
      host.events.watcherDeleted.fire(makeUri(`${prefix}/Views/Page.html`));
      assert.equal(host.results.getSnapshot(upper.uri.toString()), undefined, platform);
      assert.equal(host.results.getSnapshot(lower.uri.toString()).issues.length, 1, platform);
      assert.equal(host.diagnostics.get(lower.uri.toString()).length, 1, platform);
      host.events.renamed.fire({ files: [{ oldUri: makeUri(`${prefix}/Views`), newUri: makeUri(`${prefix}/Pages`) }] });
      assert.equal(host.results.getSnapshot(lower.uri.toString()), undefined, platform);
      assert.ok(host.results.getSnapshot(folder.uri.toString()), `${platform}: views/ is a different folder from Views/`);
    } finally { host.dispose(); }
  }
});

test('path-case rules follow the provider: local files by platform, other schemes exactly', () => {
  const { ignoresPathCase, isSameOrWithin } = require('../dist/scanResults.js');
  assert.deepEqual(['win32', 'darwin', 'linux'].map((platform) => ignoresPathCase('file', platform)), [true, true, false]);
  assert.deepEqual(['vscode-remote', 'vscode-vfs', 'untitled'].map((scheme) => ignoresPathCase(scheme, 'win32')), [false, false, false]);
  const file = makeUri('file:///C%3A/Repo/Src/page.html');
  assert.equal(isSameOrWithin(file, makeUri('file:///c%3A/repo/src'), 'win32'), true);
  assert.equal(isSameOrWithin(file, makeUri('file:///c%3A/repo/src'), 'linux'), false);
  assert.equal(isSameOrWithin(file, makeUri('file:///C%3A/Repo/S'), 'win32'), false, 'directory boundary');
  assert.equal(isSameOrWithin(file, makeUri('file:///C%3A/Repo/Src/'), 'linux'), true, 'trailing slash');
  assert.equal(isSameOrWithin(file, makeUri('vscode-remote://wsl+ubuntu/C%3A/Repo/Src'), 'win32'), false, 'scheme');
  assert.equal(isSameOrWithin(makeUri('vscode-remote://wsl+ubuntu/home/a.html'), makeUri('vscode-remote://wsl+debian/home'), 'win32'), false, 'authority');
});

test('a repository scan never publishes a file deleted or renamed after discovery', async () => {
  const host = makeHost();
  try {
    const first = host.add('file:///demo/first.html', '<img>');
    const second = host.add('file:///demo/second.html', '<img>');
    const third = host.add('file:///demo/third.html', '<img>');
    const unrelated = host.add('file:///demo/unrelated.html', '<button></button>');
    let releaseDiscovery;
    const discovery = new Promise((resolve) => { releaseDiscovery = resolve; });
    const find = host.api.workspace.findFiles;
    host.api.workspace.findFiles = async (...args) => { await discovery; return find(...args); };
    let releaseOpen;
    let opened;
    const started = new Promise((resolve) => { opened = resolve; });
    const open = host.api.workspace.openTextDocument;
    host.api.workspace.openTextDocument = async (uri) => {
      if (uri.toString() === first.uri.toString()) { opened(); await new Promise((resolve) => { releaseOpen = resolve; }); }
      return open(uri);
    };
    const pending = host.repository();
    // Renamed while discovery is running: still in the discovered list, and an open editor would still return it.
    await new Promise((resolve) => setImmediate(resolve));
    host.events.renamed.fire({ files: [{ oldUri: makeUri('file:///demo/third.html'), newUri: makeUri('file:///demo/moved.html') }] });
    releaseDiscovery();
    await started;
    // Deleted outside VS Code while the first file is opening: in flight (first) and not yet reached (second).
    host.events.watcherDeleted.fire(makeUri('file:///demo/first.html'));
    host.events.watcherDeleted.fire(makeUri('file:///demo/second.html'));
    releaseOpen();
    const result = await pending;
    for (const document of [first, second, third]) {
      assert.equal(host.results.getSnapshot(document.uri.toString()), undefined, document.uri.toString());
      assert.equal(host.diagnostics.has(document.uri.toString()), false, document.uri.toString());
    }
    const reasons = Object.fromEntries(result.outcomes.map((outcome) => [outcome.fileUri, [outcome.status, outcome.reason]]));
    assert.deepEqual(reasons['file:///demo/first.html'], ['skipped', 'Superseded by a newer scan or source change.']);
    assert.deepEqual(reasons['file:///demo/second.html'], ['skipped', 'Deleted or renamed during the repository scan.']);
    assert.deepEqual(reasons['file:///demo/third.html'], ['skipped', 'Deleted or renamed during the repository scan.']);
    assert.equal(host.results.getSnapshot(unrelated.uri.toString()).issues.length, 1);
    assert.deepEqual(result.failures, []);
    // Tracking ends with the scan: a later deletion does not affect the next scan of a recreated file.
    host.events.watcherDeleted.fire(makeUri('file:///demo/fourth.html'));
    host.api.workspace.findFiles = find;
    host.api.workspace.openTextDocument = open;
    const next = await host.repository();
    assert.equal(next.outcomes.find((outcome) => outcome.fileUri === 'file:///demo/second.html').status, 'analyzed');
  } finally { host.dispose(); }
});
