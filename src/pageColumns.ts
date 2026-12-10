// The mods page's columns. The box, the mod's name and its action buttons always show; the others
// are listed here and each player turns them on or off with the page's Columns button. A column the
// player never chose starts as `on` says: the columns from before the button start on, a new one
// starts off, so adding a column never crowds the page (design doc, The UI, Columns). The choices
// live in globalState under PageColumnsKey, outside the library, like folded sections.

export const PageColumnsKey = "edgedeck.pageColumns";

/** The page's sorts, by the webview state's flag that turns each on. */
export type Sort = "bySize" | "byDate";

export interface PageColumn {
  /** Kept in the player's choices and used as the cell's class (`col-<id>`): never rename one. */
  id: string;
  /** The heading over the column. */
  heading: string;
  /** The name in the Columns list, in plain words. */
  label: string;
  /** The tooltip on its name in the Columns list and over the column: 2 to 5 words (the owner's rule). */
  tip: string;
  /** Shown for a player who never chose. */
  on: boolean;
  /** The page's sort that orders by this column: the column shows while that sort is on. */
  sort?: Sort;
}

/** The columns between the mod's name and its actions, in order. */
export const PageColumns: PageColumn[] = [
  { id: "ver", heading: "Ver", label: "Version", tip: "Version in use", on: true },
  { id: "kind", heading: "Kind", label: "Kind", tip: "What's inside the mod", on: true },
  { id: "size", heading: "Size", label: "Size", tip: "Space in the library", on: true, sort: "bySize" },
  { id: "added", heading: "Added", label: "Added", tip: "First added to the library", on: false },
  { id: "updated", heading: "Updated", label: "Updated", tip: "Last updated in the library", on: false, sort: "byDate" },
  { id: "status", heading: "Status", label: "Status", tip: "Deploy state and conflicts", on: true },
];

/** A heading's sort on the page: the column and its direction. None keeps the list in load order. */
export interface PageSort {
  col: string;
  desc: boolean;
}

/**
 * The headings a click sorts by, and whether the first click puts the largest or newest first
 * (true) or goes A to Z (false). The box and the buttons do not sort.
 */
export const SortFirstDesc: Record<string, boolean> = { name: false, ver: false, kind: false, size: true, added: true, updated: true, status: false };

/**
 * A click on a heading: sort by it, a second click the other way, a third back to load order.
 * Self-contained: the page runs this function's own source.
 */
export function nextSort(cur: PageSort | null, col: string, firstDesc: boolean): PageSort | null {
  if (!cur || cur.col !== col) return { col, desc: firstDesc };
  if (cur.desc === firstDesc) return { col, desc: !firstDesc };
  return null;
}

/** The player's choices, by column id; a column missing from them starts as its `on` says. */
export type ColumnChoices = Record<string, boolean>;

/** Whether a column shows: the player's choice, else its default; always while its sort is on. */
export function columnShown(col: PageColumn, choices: ColumnChoices, sorts: Partial<Record<Sort, boolean>> = {}): boolean {
  if (col.sort && sorts[col.sort]) return true;
  return choices[col.id] ?? col.on;
}

/** The ids of the columns that show, in order. */
export function shownColumns(choices: ColumnChoices, sorts: Partial<Record<Sort, boolean>> = {}): string[] {
  return PageColumns.filter((c) => columnShown(c, choices, sorts)).map((c) => c.id);
}

/** Only known column ids with true or false: what the page sends is kept as it is otherwise. */
export function cleanChoices(input: unknown): ColumnChoices {
  const out: ColumnChoices = {};
  if (!input || typeof input !== "object") return out;
  for (const c of PageColumns) {
    const v = (input as Record<string, unknown>)[c.id];
    if (typeof v === "boolean") out[c.id] = v;
  }
  return out;
}

/** Whether a mod came in through the FOMOD installer: it keeps a record of the options (or of a waiting update's). */
export function hasFomod(mod: { fomod?: unknown }): boolean {
  return !!mod.fomod;
}

/**
 * The tags of the Kind column, in order: framework first, the mod's kinds, then `fomod` for a mod
 * from the FOMOD installer. The search box reads the same words, so typing fomod lists those mods.
 * A new list: the mod's stored kinds are never changed.
 */
export function kindTags(kinds: string[], fomod: boolean): string[] {
  const tags = [...kinds].sort((a, b) => (a === "framework" ? -1 : b === "framework" ? 1 : 0));
  return fomod ? [...tags, "fomod"] : tags;
}
