// Recreates a disposable copy of the synthetic fixtures for manual Extension
// Development Host testing, so manual edits never change the tracked
// regression fixtures. Run with `npm run manual:workspace`.
const { cpSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");

const fixtures = join(__dirname, "..", "tests", "fixtures");
// The "Run OPS AODA Agent (manual Angular copy)" launch configuration opens ${env:TEMP}/ops-aoda-manual.
const target = join(process.env.TEMP || tmpdir(), "ops-aoda-manual");

rmSync(target, { recursive: true, force: true });
// The whole Angular workspace keeps angular.json and the templateUrl references that classification needs.
cpSync(join(fixtures, "angular", "workspace"), join(target, "workspace"), { recursive: true });
cpSync(join(fixtures, "legacy"), join(target, "legacy"), { recursive: true });
console.log(`Manual testing workspace recreated at ${target}`);