// The compiler is ESM-only and this extension compiles to CommonJS, so the type
// import needs an explicit resolution mode and the runtime load uses import().
import type * as AngularCompilerModule from "@angular/compiler" with { "resolution-mode": "import" };

export type AngularCompiler = typeof AngularCompilerModule;

/** Synchronous snapshot of the compiler load, read by the scanner on every Angular scan. */
export type AngularCompilerState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly compiler: AngularCompiler; readonly version: string }
  | { readonly status: "unavailable"; readonly reason: string };

export interface AngularCompilerLoader {
  state(): AngularCompilerState;
  /** Starts the import on first call; later calls share it. Never rejects. */
  load(): Promise<AngularCompilerState>;
}

export function createAngularCompilerLoader(
  importer: () => Promise<unknown> = () => import("@angular/compiler"),
): AngularCompilerLoader {
  let current: AngularCompilerState = { status: "loading" };
  let loading: Promise<AngularCompilerState> | undefined;

  async function run(): Promise<AngularCompilerState> {
    try {
      const module = await importer() as Partial<AngularCompiler> | undefined;
      if (typeof module?.parseTemplate !== "function") throw new Error("the module does not provide parseTemplate().");
      current = { status: "ready", compiler: module as AngularCompiler, version: module.VERSION?.full ?? "unknown" };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      current = { status: "unavailable", reason: `The Angular template parser (@angular/compiler) could not be loaded: ${detail}` };
    }
    return current;
  }

  return {
    state: () => current,
    load: () => loading ??= run(),
  };
}
