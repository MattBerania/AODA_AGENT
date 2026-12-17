import { posix } from "node:path";
import type * as VSCode from "vscode";
import type { TemplateClassification } from "./types/accessibility";

export const ANGULAR_INDEX_EXCLUDE = "**/{node_modules,bin,obj,dist,.git,.vs,.angular}/**";
const READ_BATCH_SIZE = 32;

export interface AngularWorkspaceConfig {
  readonly configPath: string;
  /** Directory containing angular.json. Nested workspaces resolve to the nearest one. */
  readonly dir: string;
  /** Project roots, or undefined when angular.json could not be read as data. */
  readonly projectRoots: readonly string[] | undefined;
  /** Application entry documents, which always keep the HTML route. */
  readonly indexFiles: readonly string[];
}

/** Paths are compared case-insensitively, matching the Windows file systems OPS uses. */
const key = (path: string) => path.toLowerCase();

/**
 * Blank out // and /* *\/ comments, keeping offsets. With maskStrings, string
 * contents are blanked too (quotes kept) so keys can be matched outside strings.
 */
export function stripComments(text: string, maskStrings = false): string {
  let result = "";
  let index = 0;
  while (index < text.length) {
    const char = text[index]!;
    const next = text[index + 1];
    if (char === "/" && (next === "/" || next === "*")) {
      const close = next === "/" ? text.indexOf("\n", index) : text.indexOf("*/", index + 2);
      const end = close === -1 ? text.length : next === "/" ? close : close + 2;
      result += text.slice(index, end).replace(/[^\r\n]/g, " ");
      index = end;
    } else if (char === '"' || char === "'" || char === "`") {
      let end = index + 1;
      while (end < text.length && text[end] !== char && (char === "`" || text[end] !== "\n")) {
        end += text[end] === "\\" ? 2 : 1;
      }
      const literal = text.slice(index, end + 1);
      result += maskStrings
        ? char + literal.slice(1, end - index).replace(/[^\r\n]/g, " ") + literal.slice(end - index)
        : literal;
      index = end + 1;
    } else {
      result += char;
      index++;
    }
  }
  return result;
}

/**
 * Read literal templateUrl values from TypeScript source text without executing it.
 * Concatenated, interpolated or computed values are not followed.
 */
export function extractTemplateUrls(source: string): string[] {
  if (!source.includes("templateUrl")) return [];
  const code = stripComments(source);
  const masked = stripComments(source, true);
  const urls: string[] = [];
  for (const match of masked.matchAll(/\btemplateUrl\s*:\s*/g)) {
    const start = match.index + match[0].length;
    const literal = /(['"])([^'"\\\r\n]+)\1|`([^`$\\]+)`/y;
    literal.lastIndex = start;
    const value = literal.exec(code);
    // A following operator (for example +) makes the value computed, not literal.
    if (!value || !/^\s*(?:,|\}|$)/.test(masked.slice(literal.lastIndex))) continue;
    urls.push((value[2] ?? value[3])!.trim());
  }
  return urls;
}

/** Resolve a templateUrl relative to its component file; scheme and absolute URLs are ignored. */
export function resolveTemplateUrl(componentPath: string, templateUrl: string): string | undefined {
  if (templateUrl === "" || templateUrl.startsWith("/") || /^[A-Za-z][\w+.-]*:/.test(templateUrl)) return undefined;
  return posix.normalize(posix.join(posix.dirname(componentPath), templateUrl));
}

/** Read angular.json as data. Unreadable configuration still marks an Angular workspace. */
export function parseAngularWorkspace(text: string | undefined, configPath: string): AngularWorkspaceConfig {
  const dir = posix.dirname(configPath);
  let projects: unknown;
  try {
    projects = (JSON.parse(stripComments(text ?? "")) as { projects?: unknown }).projects;
  } catch {
    return { configPath, dir, projectRoots: undefined, indexFiles: [] };
  }
  const projectRoots: string[] = [];
  const indexFiles: string[] = [];
  const record = (value: unknown) => value !== null && typeof value === "object" ? value as Record<string, unknown> : {};
  for (const project of Object.values(record(projects))) {
    const { root, architect, targets } = record(project);
    if (typeof root === "string") projectRoots.push(posix.join(dir, root));
    const build = record(record(architect ?? targets).build);
    for (const options of [build.options, ...Object.values(record(build.configurations))]) {
      const index = record(options).index;
      const input = typeof index === "string" ? index : record(index).input;
      if (typeof input === "string") indexFiles.push(posix.join(dir, input));
    }
  }
  return { configPath, dir, projectRoots, indexFiles };
}

/** Snapshot data used by classifyTemplatePath. */
export interface TemplateIndexState {
  readonly workspaces: ReadonlyMap<string, AngularWorkspaceConfig>;
  /** Referenced template path key to referencing component paths, keyed by component path key. */
  readonly referencedBy: ReadonlyMap<string, ReadonlyMap<string, string>>;
  readonly workspacesReady: boolean;
  readonly referencesReady: boolean;
  readonly error?: string;
}

export function nearestWorkspace(path: string, workspaces: ReadonlyMap<string, AngularWorkspaceConfig>) {
  for (let dir = posix.dirname(path); ; dir = posix.dirname(dir)) {
    const workspace = workspaces.get(key(dir));
    if (workspace) return workspace;
    if (dir === posix.dirname(dir)) return undefined;
  }
}

const within = (path: string, root: string) =>
  key(path).startsWith(key(root).replace(/\/$/, "") + "/");

/** Explicit references outrank naming conventions; anything else keeps the HTML route. */
export function classifyTemplatePath(path: string, state: TemplateIndexState): TemplateClassification {
  if (!/\.html$/i.test(path)) return { kind: "html" };
  if (state.error) return { kind: "unclassified", reason: `Angular template classification is unavailable: ${state.error}` };
  if (!state.workspacesReady) return { kind: "unclassified", reason: "Angular template classification is still initializing, so no checks were run." };
  const workspace = nearestWorkspace(path, state.workspaces);
  if (!workspace || workspace.indexFiles.some((file) => key(file) === key(path))) return { kind: "html" };
  if (!state.referencesReady) return { kind: "unclassified", reason: "Angular template classification is still initializing, so no checks were run." };
  const components = state.referencedBy.get(key(path));
  if (components && components.size > 0) {
    return { kind: "angular", evidence: "templateUrl", source: [...components.values()].sort()[0]! };
  }
  if (/\.component\.html$/i.test(path) && !key(path).includes("/node_modules/") &&
    (workspace.projectRoots === undefined || workspace.projectRoots.some((root) => within(path, root)))) {
    return { kind: "angular", evidence: "convention", source: workspace.configPath };
  }
  return { kind: "html" };
}

export interface AngularTemplateIndex {
  /** In-memory lookup, safe for debounced rescans. Records the result for reclassification checks. */
  classify(uri: { readonly path: string; toString(): string }): TemplateClassification;
  /** Return classified URIs whose result has changed since they were last classified. */
  takeReclassified(): string[];
  /** Stop tracking classified URIs that no longer exist, such as deleted or renamed files. */
  forget(isRemoved: (fileUri: string) => boolean): void;
  /** Resolves when the latest build, including queued rebuilds, has finished. */
  ready(): Promise<void>;
  readonly onDidChange: VSCode.Event<void>;
  dispose(): void;
}

/**
 * Cached template index. Stage 1 finds angular.json files; stage 2 reads .ts files
 * inside those workspaces for templateUrl. Watchers keep it current incrementally.
 */
export function createAngularTemplateIndex(api: typeof VSCode): AngularTemplateIndex {
  const changes = new api.EventEmitter<void>();
  let workspaces = new Map<string, AngularWorkspaceConfig>();
  const references = new Map<string, readonly string[]>();
  const referencedBy = new Map<string, Map<string, string>>();
  const remembered = new Map<string, { path: string; result: string }>();
  let workspacesReady = false;
  let referencesReady = false;
  let error: string | undefined;
  let generation = 0;
  let disposed = false;
  let building: Promise<void> = Promise.resolve();
  let rebuildQueued = false;

  const state = (): TemplateIndexState => ({ workspaces, referencedBy, workspacesReady, referencesReady, error });
  const fire = () => { if (!disposed) changes.fire(); };

  async function readText(uri: VSCode.Uri): Promise<string> {
    return new TextDecoder().decode(await api.workspace.fs.readFile(uri));
  }

  /** Replace one component's references; returns whether anything changed. */
  function setReferences(componentPath: string, targets: readonly string[]): boolean {
    const componentKey = key(componentPath);
    const previous = references.get(componentKey) ?? [];
    if (previous.length === targets.length && previous.every((target, index) => target === targets[index])) return false;
    for (const target of previous) {
      const components = referencedBy.get(target);
      components?.delete(componentKey);
      if (components?.size === 0) referencedBy.delete(target);
    }
    if (targets.length === 0) references.delete(componentKey);
    else references.set(componentKey, targets);
    for (const target of targets) {
      const components = referencedBy.get(target) ?? new Map<string, string>();
      components.set(componentKey, componentPath);
      referencedBy.set(target, components);
    }
    return true;
  }

  const isIndexedSource = (path: string) => /\.ts$/i.test(path) && !/\.d\.ts$/i.test(path) &&
    nearestWorkspace(path, workspaces) !== undefined;

  async function readReferences(uri: VSCode.Uri): Promise<string[]> {
    const urls = extractTemplateUrls(await readText(uri));
    return [...new Set(urls.map((url) => resolveTemplateUrl(uri.path, url)).filter((path) => path !== undefined).map(key))].sort();
  }

  async function build(): Promise<void> {
    const current = ++generation;
    workspacesReady = referencesReady = false;
    error = undefined;
    try {
      const configs = await api.workspace.findFiles("**/angular.json", ANGULAR_INDEX_EXCLUDE);
      const next = new Map<string, AngularWorkspaceConfig>();
      for (const uri of configs) {
        const text = await readText(uri).catch(() => undefined);
        const config = parseAngularWorkspace(text, uri.path);
        next.set(key(config.dir), config);
      }
      if (current !== generation || disposed) return;
      workspaces = next;
      references.clear();
      referencedBy.clear();
      workspacesReady = true;
      fire();
      if (next.size > 0) {
        const sources = (await api.workspace.findFiles("**/*.ts", ANGULAR_INDEX_EXCLUDE)).filter((uri) => isIndexedSource(uri.path));
        for (let start = 0; start < sources.length; start += READ_BATCH_SIZE) {
          const batch = sources.slice(start, start + READ_BATCH_SIZE);
          // An unreadable component file contributes no references; it does not stop the index.
          const results = await Promise.all(batch.map((uri) => readReferences(uri).catch(() => [])));
          if (current !== generation || disposed) return;
          batch.forEach((uri, index) => setReferences(uri.path, results[index]!));
        }
      }
      if (current !== generation || disposed) return;
      referencesReady = true;
    } catch (cause) {
      if (current !== generation || disposed) return;
      error = cause instanceof Error ? cause.message : "Unexpected index error.";
    }
    fire();
  }

  /** Serialize builds; events arriving before a queued build starts share it. */
  function rebuild(): void {
    if (rebuildQueued) return;
    rebuildQueued = true;
    const run = () => {
      rebuildQueued = false;
      return build();
    };
    building = building.then(run, run);
  }

  async function updateSource(uri: VSCode.Uri, deleted: boolean): Promise<void> {
    if (!referencesReady || error) return rebuild();
    const current = generation;
    let targets: string[] = [];
    if (!deleted && isIndexedSource(uri.path)) targets = await readReferences(uri).catch(() => []);
    if (current !== generation || disposed) return;
    if (setReferences(uri.path, targets)) fire();
  }

  const configWatcher = api.workspace.createFileSystemWatcher("**/angular.json");
  const sourceWatcher = api.workspace.createFileSystemWatcher("**/*.ts");
  const subscriptions = [
    changes, configWatcher, sourceWatcher,
    configWatcher.onDidCreate(rebuild), configWatcher.onDidChange(rebuild), configWatcher.onDidDelete(rebuild),
    sourceWatcher.onDidCreate((uri) => void updateSource(uri, false)),
    sourceWatcher.onDidChange((uri) => void updateSource(uri, false)),
    sourceWatcher.onDidDelete((uri) => void updateSource(uri, true)),
    api.workspace.onDidChangeWorkspaceFolders(rebuild),
  ];
  rebuild();

  return {
    classify(uri) {
      const result = classifyTemplatePath(uri.path, state());
      if (/\.html$/i.test(uri.path)) remembered.set(uri.toString(), { path: uri.path, result: JSON.stringify(result) });
      return result;
    },
    takeReclassified() {
      const changed: string[] = [];
      for (const [fileUri, entry] of remembered) {
        if (JSON.stringify(classifyTemplatePath(entry.path, state())) === entry.result) continue;
        changed.push(fileUri);
        remembered.delete(fileUri);
      }
      return changed;
    },
    forget(isRemoved) {
      for (const fileUri of remembered.keys()) {
        if (isRemoved(fileUri)) remembered.delete(fileUri);
      }
    },
    async ready() {
      let pending: Promise<void>;
      do {
        pending = building;
        await pending;
      } while (pending !== building);
    },
    onDidChange: changes.event,
    dispose() {
      disposed = true;
      remembered.clear();
      for (const subscription of subscriptions) subscription.dispose();
    },
  };
}
