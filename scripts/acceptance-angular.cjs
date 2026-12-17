// Opt-in Extension Development Host acceptance run for Angular scanning. It is
// not part of `npm test`. Run with `npm run acceptance:angular` (builds first).
// It launches the installed VS Code with an isolated, temporary profile and
// extensions directory (other extensions disabled), loads this repository as
// the development extension, opens a fresh disposable copy of the fixtures, and
// runs scripts/acceptance/edh-runner.cjs inside the host. Every temporary
// resource is removed afterwards unless --keep is passed.
// See docs/angular/acceptance-testing.md.
const { spawn } = require("node:child_process");
const { existsSync, mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { createDisposableWorkspace } = require("./manual-workspace.cjs");

const repository = join(__dirname, "..");
const TIMEOUT_MS = 5 * 60 * 1000;
const keep = process.argv.includes("--keep");

/** VS Code's executable: OPS_AODA_VSCODE, or the default Windows installation paths. */
function findVsCode() {
  const candidates = [
    process.env.OPS_AODA_VSCODE,
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs", "Microsoft VS Code", "Code.exe"),
    process.env.ProgramFiles && join(process.env.ProgramFiles, "Microsoft VS Code", "Code.exe"),
  ].filter(Boolean);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error("VS Code was not found. Set OPS_AODA_VSCODE to the VS Code executable " +
      "(for example Code.exe on Windows or .../Visual Studio Code.app/Contents/MacOS/Electron on macOS).");
  }
  return found;
}

function runHost(executable, root, report) {
  const args = [
    join(root, "workspace-copy"),
    `--extensionDevelopmentPath=${repository}`,
    `--extensionTestsPath=${join(__dirname, "acceptance", "edh-runner.cjs")}`,
    `--user-data-dir=${join(root, "user-data")}`,
    `--extensions-dir=${join(root, "extensions")}`,
    "--disable-extensions", "--disable-workspace-trust", "--disable-telemetry",
    "--skip-welcome", "--skip-release-notes", "--new-window",
  ];
  const env = { ...process.env, OPS_AODA_ACCEPTANCE_REPORT: report };
  // Inherited from some terminals; it would make Code.exe run as plain Node.
  delete env.ELECTRON_RUN_AS_NODE;
  return new Promise((resolve, reject) => {
    const host = spawn(executable, args, { env, stdio: "ignore" });
    const timer = setTimeout(() => {
      host.kill();
      reject(new Error(`The Extension Development Host did not finish within ${TIMEOUT_MS / 60000} minutes.`));
    }, TIMEOUT_MS);
    host.on("error", (error) => { clearTimeout(timer); reject(error); });
    host.on("exit", (code) => { clearTimeout(timer); resolve(code); });
  });
}

async function main() {
  const executable = findVsCode();
  const root = mkdtempSync(join(tmpdir(), "ops-aoda-acceptance-"));
  const report = join(root, "report.json");
  try {
    createDisposableWorkspace(join(root, "workspace-copy"));
    console.log(`Running the Angular acceptance checks in an Extension Development Host (${executable}).`);
    const code = await runHost(executable, root, report);
    if (!existsSync(report)) {
      throw new Error(`The host exited with code ${code} without a report. If VS Code is updating, retry after the update.`);
    }
    const { host, rows } = JSON.parse(readFileSync(report, "utf8"));
    console.log(`VS Code ${host}`);
    for (const row of rows) {
      console.log(`${row.pass ? "PASS" : "FAIL"}  ${row.name}`);
      if (!row.pass) console.log(`      expected: ${row.expected}\n      actual:   ${row.actual}`);
    }
    const failed = rows.filter((row) => !row.pass).length;
    console.log(`${rows.length - failed} of ${rows.length} acceptance checks passed.`);
    return failed === 0 && code === 0 ? 0 : 1;
  } finally {
    if (keep) {
      console.log(`Kept temporary files at ${root}`);
    } else {
      // The host's processes can hold profile files briefly after exit.
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    }
  }
}

main().then((code) => { process.exitCode = code; }, (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
