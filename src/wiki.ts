// The EDGE wiki's pages on EDGEdeck, in an editor tab: the book button on the Mods view opens its section, the one on
// EDGEdeck's editor tabs opens the page on what the tab shows, and EDGEdeck: Open the Wiki opens the front page. The
// pages show in VS Code's own Simple Browser (the wiki allows being framed); without it, in the browser. The same
// button as REDcode's (Edgemodders/EDGEdeck#19).

import * as vscode from "vscode";
import { WikiHome, WikiPages, wikiPageForTab } from "./wikiPages";

export const WikiBase = "https://edgemodders.ai/wiki/";

/** Opens a wiki page (relative to the wiki's root) in an editor tab, or in the browser when that cannot be done. */
export async function openWiki(page: string): Promise<void> {
  const url = WikiBase + page;
  try {
    await vscode.commands.executeCommand("simpleBrowser.show", url);
  } catch {
    await vscode.env.openExternal(vscode.Uri.parse(url));
  }
}

/** The active tab's view type, for its wiki page. */
export function activeViewType(): string | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (input instanceof vscode.TabInputWebview) return input.viewType;
  if (input instanceof vscode.TabInputCustom) return input.viewType;
  return undefined;
}

export function registerWiki(context: vscode.ExtensionContext): void {
  context.subscriptions.push(vscode.commands.registerCommand("edgedeck.wiki", () => openWiki(WikiHome)));
  for (const [view, page] of Object.entries(WikiPages)) context.subscriptions.push(vscode.commands.registerCommand(`edgedeck.wiki.${view}`, () => openWiki(page)));
  context.subscriptions.push(vscode.commands.registerCommand("edgedeck.wiki.editor", () => openWiki(wikiPageForTab(activeViewType()))));
}
