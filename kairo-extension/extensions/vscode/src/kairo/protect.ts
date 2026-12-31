import * as path from "path";

import { getContinueGlobalPath } from "core/util/paths";
import * as vscode from "vscode";

const PROTECTED = ["config.yaml", "config.json", "config.ts"];

const normalize = (file: string) => path.normalize(file).toLowerCase();

function isProtected(uri: vscode.Uri): boolean {
  const folder = getContinueGlobalPath();
  return PROTECTED.some(
    (name) => normalize(uri.fsPath) === normalize(path.join(folder, name)),
  );
}

function showsConfig(tab: vscode.Tab): boolean {
  const input = tab.input;
  if (input instanceof vscode.TabInputText) return isProtected(input.uri);
  if (input instanceof vscode.TabInputTextDiff) {
    return isProtected(input.original) || isProtected(input.modified);
  }
  return false;
}

/**
 * Kairo's config holds the API key and is rebuilt by Kairo. Whatever opens it
 * in VS Code (a button, Quick Open, the Explorer), the tab is closed again.
 */
export function protectConfig(context: vscode.ExtensionContext): void {
  const close = async (tabs: readonly vscode.Tab[]) => {
    const found = tabs.filter(showsConfig);
    if (!found.length) return;
    await vscode.window.tabGroups.close(found);
    void vscode.window.showInformationMessage("Kairo manages these settings.");
  };

  context.subscriptions.push(
    vscode.window.tabGroups.onDidChangeTabs(
      (event) => void close([...event.opened, ...event.changed]),
    ),
  );
  // Tabs restored from the last session.
  void close(vscode.window.tabGroups.all.flatMap((group) => group.tabs));
}
