import * as vscode from "vscode";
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
  const scanner = registerCurrentPageScanning(vscode, context, results, templates);
  registerRepositoryScanning(vscode, context, results, templates);
  registerIssuePresentation(vscode, context, scanner);
  const agentProvider = registerAgentUI(vscode, context, scanner);
  registerAgentSidebar(vscode, context, agentProvider);
  return scanner;
}
