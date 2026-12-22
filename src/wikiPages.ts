// Which page of the EDGE wiki covers which part of EDGEdeck (no VS Code imports, so scripts/wiki-check.mjs can load
// it). Pages are relative to the wiki's root, https://edgemodders.ai/wiki/; anchors are the wiki's own heading ids,
// so `npm run check:wiki` must pass after the wiki's EDGEdeck pages change.

/**
 * Each view's wiki page, by the end of its view id (`edgedeck.<view>`); each has a command `edgedeck.wiki.<view>` in
 * package.json, shown on that view's title bar.
 */
export const WikiPages: Record<string, string> = {
  mods: "edgedeck/mods-view.html#the-mods-view",
};

/** EDGEdeck's front page, the book on the view's header ("EDGEdeck Wiki", the owner's choice of 2026-12-21). */
export const WikiHome = "edgedeck/";

/** Each editor tab's page, by its panel's view type. */
const ByViewType: Record<string, string> = {
  "edgedeck.page": "edgedeck/mods-view.html#the-edgedeck-page",
  "edgedeck.detail": "edgedeck/mods-view.html#the-detail-panel",
  "edgedeck.changes": "edgedeck/deploying.html#check-before-you-deploy",
  "edgedeck.conflicts": "edgedeck/conflicts.html#the-conflicts-page",
  "edgedeck.fomod": "edgedeck/adding-mods.html#mods-with-an-installer-fomod",
};

/** The wiki page for an editor tab, by its view type (VS Code may prefix a panel's, as `mainThreadWebview-<type>`). */
export function wikiPageForTab(viewType: string | undefined): string {
  const type = viewType?.replace(/^.*?(edgedeck\.)/, "$1") ?? "";
  return ByViewType[type] ?? WikiHome;
}
