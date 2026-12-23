// Recreates a disposable copy of the synthetic fixtures for manual Extension
// Development Host testing, so manual edits never change the tracked
// regression fixtures. Run with `npm run manual:workspace`.
const { cpSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");

const fixtures = join(__dirname, "..", "tests", "fixtures");

/** Recreate the disposable workspace at `target`: the Angular fixture workspace and the legacy Razor fixtures. */
function createDisposableWorkspace(target) {
  rmSync(target, { recursive: true, force: true });
  // The whole Angular workspace keeps angular.json and the templateUrl references that classification needs.
  cpSync(join(fixtures, "angular", "workspace"), join(target, "workspace"), { recursive: true });
  cpSync(join(fixtures, "legacy"), join(target, "legacy"), { recursive: true });
  return target;
}

module.exports = { createDisposableWorkspace };

if (require.main === module) {
  // The "Run OPS AODA Agent (manual Angular copy)" launch configuration opens ${env:TEMP}/ops-aoda-manual.
  const target = createDisposableWorkspace(join(process.env.TEMP || tmpdir(), "ops-aoda-manual"));
  console.log(`Manual testing workspace recreated at ${target}`);
}