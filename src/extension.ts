import * as vscode from "vscode";
import { createAngularCompilerLoader } from "./accessibility/angularCompiler";
import { createAngularTemplateIndex } from "./angularTemplates";
import { registerCurrentPageScanning } from "./currentPageScanning";
import { registerRepositoryScanning } from "./repositoryScanning";
import { registerWorkspaceScanResults } from "./scanResults";
import { registerIssuePresentation } from "./issuePresentation";
import { registerAgentUI } from "./agentUI";
import { registerAgentSidebar } from "./agentSidebar";
import type { ScannerIntegration } from "./types/scannerIntegration";

export function activate(context: vscode.ExtensionContext): ScannerIntegration {
  const results = registerWorkspaceScanResults(vscode, context);
  const templates = createAngularTemplateIndex(vscode);
  context.subscriptions.push(templates);
  // Loaded in the background; HTML and Razor scanning never wait for it.
  const compiler = createAngularCompilerLoader();
  void compiler.load().then((state) => {
    if (state.status === "unavailable") {
      void vscode.window.showWarningMessage(`OPS AODA: ${state.reason} Angular templates will be skipped; HTML and Razor scanning are unaffected.`);
    }
  });
  const scanner = registerCurrentPageScanning(vscode, context, results, templates, compiler);
  registerRepositoryScanning(vscode, context, results, templates, compiler);
  registerIssuePresentation(vscode, context, scanner);
  const agentProvider = registerAgentUI(vscode, context, scanner);
  registerAgentSidebar(vscode, context, agentProvider);
  return scanner;
}
