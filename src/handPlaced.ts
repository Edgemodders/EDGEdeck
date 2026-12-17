// Files in the game folder that EDGEdeck did not put there (copied by hand, or by another tool) and
// that the player would not expect: a mod's files while every version of it is off, and folders in the
// mod folders that belong to no mod in the library. EDGEdeck never deletes such files; it says so, and
// on the player's word moves them out of the game into the library's `taken-out` folder.

import type { Dirent } from "node:fs";
import * as path from "node:path";
import fs from "./fsx";
import { families, type Family } from "./families";
import type { Library } from "./library";
import type { Manifest } from "./deploy";

/** Folders only mods put files in: the base game ships nothing there, so nothing of the game is counted. */
const ModRoots = ["archive/pc/mod/", "red4ext/", "r6/scripts/", "r6/tweaks/", "bin/x64/plugins/", "mods/"];
/** Mod loaders that sit beside the game's exe. */
const ModFiles = ["bin/x64/version.dll", "bin/x64/winmm.dll"];

/** True for a path in a folder only mods use. */
export function inModFolder(rel: string): boolean {
  const k = rel.toLowerCase();
  return ModRoots.some((r) => k.startsWith(r)) || ModFiles.includes(k);
}

/**
 * The folders whose entries each count as one thing in the game: a plugin, a script folder, an archive,
 * a REDnode app. REDnode's apps are mods of their own (REDnode can install one itself, REDagent), so
 * they are never taken for REDnode's files.
 */
const Containers = ["archive/pc/mod", "red4ext/plugins", "red4ext/plugins/REDnode/apps", "red4ext/plugins/REDnode/mobile-apps", "r6/scripts", "r6/tweaks", "bin/x64/plugins/cyber_engine_tweaks/mods", "mods"];

/** The innermost container a game path is in. */
function containerOf(rel: string): string | undefined {
  const k = rel.toLowerCase();
  let best: string | undefined;
  for (const c of Containers) if (k.startsWith(c.toLowerCase() + "/") && (!best || c.length > best.length)) best = c;
  return best;
}
/** EDGEdeck's own files there, and ones the game or a framework writes. */
const NotMods = new Set(["archive/pc/mod/modlist.txt"]);

/**
 * Folder listings, read once each: a scan asks for thousands of paths, and most share folders. Kept
 * by the extension between refreshes and cleared when the game folder changes (deploy, undo, reload).
 */
export class FolderListings {
  private listings = new Map<string, Set<string> | null>();
  private trees = new Map<string, string[]>();

  constructor(private gamePath: string) {}

  /** Every file under a game folder, as game paths, walked once. */
  under(rel: string): string[] {
    const k = rel.toLowerCase();
    let files = this.trees.get(k);
    if (!files) {
      files = walk(path.join(this.gamePath, ...rel.split("/")), rel);
      this.trees.set(k, files);
    }
    return files;
  }

  /** True when the file is in the game folder (names compared without case, as Windows does). */
  has(rel: string): boolean {
    const parts = rel.split("/");
    const name = parts.pop()!.toLowerCase();
    const dir = parts.join("/").toLowerCase();
    let names = this.listings.get(dir);
    if (names === undefined) {
      try {
        names = new Set(fs.readdirSync(path.join(this.gamePath, ...parts)).map((n) => n.toLowerCase()));
      } catch {
        names = null;
      }
      this.listings.set(dir, names);
    }
    return !!names?.has(name);
  }
}

export interface Stray {
  /** The family key. */
  key: string;
  name: string;
  /** Whether the family is on: then only files a loader would load count (older copies left behind). */
  on: boolean;
  /** The files in the game, as game paths (forward slashes). */
  files: string[];
}

/**
 * The versions whose folders are the mod's: the one in use while it is on, else every one. An app that
 * only an older REDnode shipped, copied into the game since, is a thing of its own, not REDnode's.
 */
function claiming(fam: Family): Family["mods"] {
  return fam.on ? fam.mods.filter((m) => m.enabled) : fam.mods;
}

/** Files a mod or framework writes while the game runs (logs, settings, databases): never strays. */
const RuntimeData = /\.(log|sqlite3?|db|bak|tmp)$|(^|\/)logs?\//i;
/** Files a loader loads: what an older copy left behind would still put in the game. */
const Loadable = /\.(dll|asi|exe|node|reds|lua|js|mjs|cjs|archive|xl|yaml|yml|tweak|toml)$/i;

/**
 * The folder of its own a mod path sits in, when it has one: the entry of the innermost container it
 * is under (`red4ext/plugins/REDnode`, `r6/scripts/MyMod`, CET's `mods/MyMod`). A loose archive or a
 * file straight in a container has none.
 */
export function ownFolder(rel: string): string | undefined {
  const c = containerOf(rel);
  if (!c) return undefined;
  const parts = rel.split("/");
  const depth = c.split("/").length;
  return parts.length > depth + 1 ? parts.slice(0, depth + 1).join("/") : undefined;
}

/**
 * Files in the game that EDGEdeck did not put there, by the mod they belong to:
 * - a mod with every version off: its own files, and anything else in its own folders, while any of
 *   it would still load;
 * - a mod that is on: files a loader would load in its own folders that EDGEdeck did not deploy,
 *   never its settings or logs; a folder of its own with nothing deployed in it counts whole, so
 *   taking it out never leaves half of it.
 * Only paths in the folders only mods use count, so a mod that replaces a game file is not called in
 * the game while off. A file of another mod in the library is that mod's, not a stray.
 */
export function strays(lib: Library, manifest: Manifest | undefined, listings: FolderListings, all: Family[] = families(lib)): Stray[] {
  const ours = new Set((manifest?.files ?? []).map((e) => e.path.toLowerCase()));
  // A path can be in several families (an older REDnode zip carried REDswap too).
  const owner = new Map<string, Set<Family>>();
  for (const fam of all) {
    for (const m of fam.mods) {
      for (const rel of m.files) {
        const k = rel.toLowerCase();
        const set = owner.get(k) ?? new Set<Family>();
        set.add(fam);
        owner.set(k, set);
      }
    }
  }
  // A folder of its own belongs to one family only: the one with the most distinct files there, so an
  // app never claims REDnode's folder; but one that is on with at least half as many takes it (a build
  // of the player's own beside the Nexus download kept off: the same framework).
  const folderFiles = new Map<string, Map<Family, Set<string>>>();
  const folderName = new Map<string, string>();
  for (const fam of all) {
    for (const m of claiming(fam)) {
      for (const rel of m.files) {
        const f = ownFolder(rel);
        if (!f) continue;
        const fk = f.toLowerCase();
        if (!folderName.has(fk)) folderName.set(fk, f);
        const byFamily = folderFiles.get(fk) ?? new Map<Family, Set<string>>();
        const set = byFamily.get(fam) ?? new Set<string>();
        set.add(rel.toLowerCase());
        byFamily.set(fam, set);
        folderFiles.set(fk, byFamily);
      }
    }
  }
  const folderOwner = new Map<string, { fam: Family; folder: string }>();
  for (const [fk, byFamily] of folderFiles) {
    const ranked = [...byFamily.entries()].map(([fam, set]) => ({ fam, n: set.size })).sort((a, b) => b.n - a.n);
    const top = ranked[0];
    const onRival = ranked.find((r) => r.fam.on && r.n * 2 >= top.n);
    folderOwner.set(fk, { fam: (top.fam.on ? top : onRival ?? top).fam, folder: folderName.get(fk)! });
  }
  const byFam = new Map<Family, Set<string>>();
  const add = (fam: Family, rel: string) => {
    const set = byFam.get(fam) ?? new Set<string>();
    set.add(rel);
    byFam.set(fam, set);
  };
  // An off family's own files.
  const stillIn = new Set<Family>();
  for (const fam of all) {
    if (fam.on) continue;
    for (const m of fam.mods) {
      for (const rel of m.files) {
        if (ours.has(rel.toLowerCase()) || !inModFolder(rel) || RuntimeData.test(rel) || !listings.has(rel)) continue;
        add(fam, rel);
        if (Loadable.test(rel)) stillIn.add(fam);
      }
    }
  }
  // Anything else in a family's own folders: for one that is on, what a loader would load; for one
  // that is off, everything, but only while something of it would still load (a file of its own, or
  // an older one left there), so the settings an undeployed mod left behind are not called a mod.
  for (const { fam, folder } of folderOwner.values()) {
    const there = listings.under(folder);
    if (!fam.on) {
      const left = (rel: string) => Loadable.test(rel) && !RuntimeData.test(rel) && !ours.has(rel.toLowerCase()) && ownFolder(rel)?.toLowerCase() === folder.toLowerCase() && (owner.get(rel.toLowerCase())?.has(fam) ?? true);
      if (there.some(left)) stillIn.add(fam);
      else if (!stillIn.has(fam)) continue;
    }
    const whole = !there.some((rel) => ours.has(rel.toLowerCase())) && there.some((rel) => Loadable.test(rel));
    for (const rel of there) {
      const k = rel.toLowerCase();
      if (ours.has(k) || RuntimeData.test(rel)) continue;
      // Inside a deeper folder of its own (CET's mods under CET's folder): that one's, not this one's.
      if (ownFolder(rel)?.toLowerCase() !== folder.toLowerCase()) continue;
      const o = owner.get(k);
      if (o && !o.has(fam)) continue;
      if (fam.on && !whole && !Loadable.test(rel)) continue;
      add(fam, rel);
    }
  }
  return [...byFam.entries()].filter(([fam]) => fam.on || stillIn.has(fam)).map(([fam, files]) => ({ key: fam.key, name: fam.name, on: fam.on, files: [...files].sort() })).sort((a, b) => a.name.localeCompare(b.name));
}

export interface Unknown {
  /** The folder or file, as a game path (forward slashes), e.g. `red4ext/plugins/REDswap`. */
  path: string;
  /** Its files, as game paths. */
  files: string[];
}

/**
 * Plugins, script folders and archives in the mod folders that no mod in the library has and that
 * EDGEdeck did not put there. An entry with any file EDGEdeck deployed, or any file of a library mod,
 * is left out: it belongs to a mod EDGEdeck knows (`strays` covers those). A file counts in its
 * innermost container only: a REDnode app is not among REDnode's files.
 */
export function unknownInGame(lib: Library, gamePath: string, manifest: Manifest | undefined): Unknown[] {
  const known = new Set<string>();
  const mark = (rel: string) => {
    const c = containerOf(rel);
    if (c) known.add(`${c}/${rel.slice(c.length + 1).split("/")[0]}`.toLowerCase());
  };
  for (const e of manifest?.files ?? []) mark(e.path);
  for (const fam of families(lib)) for (const m of claiming(fam)) for (const rel of m.files) mark(rel);
  const out: Unknown[] = [];
  for (const c of Containers) {
    const abs = path.join(gamePath, ...c.split("/"));
    let entries: Dirent[];
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const d of entries) {
      // Dot files (REDmod's mods/.stub) are tools' own markers, not mods.
      if (d.name.startsWith(".")) continue;
      const rel = `${c}/${d.name}`;
      const k = rel.toLowerCase();
      if (known.has(k) || NotMods.has(k)) continue;
      const files = (d.isDirectory() ? walk(path.join(abs, d.name), rel) : d.isFile() ? [rel] : []).filter((f) => containerOf(f) === c);
      if (files.length) out.push({ path: rel, files });
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

function walk(abs: string, rel: string): string[] {
  const out: string[] = [];
  let entries: Dirent[];
  try {
    entries = fs.readdirSync(abs, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const d of entries) {
    if (d.isDirectory()) out.push(...walk(path.join(abs, d.name), `${rel}/${d.name}`));
    else if (d.isFile()) out.push(`${rel}/${d.name}`);
  }
  return out;
}

/** Moves a file, also to another drive: there it is copied, then the original removed. */
export function moveFile(from: string, to: string): void {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.renameSync(from, to);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
    fs.copyFileSync(from, to);
    fs.rmSync(from);
  }
}

/** Where taken-out files go: one folder per time, so a second take-out never overwrites the first. */
export function takenOutFolder(libraryRoot: string, now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}-${p(now.getMinutes())}-${p(now.getSeconds())}`;
  return path.join(libraryRoot, "taken-out", stamp);
}

/**
 * Moves files out of the game folder into `dest`, keeping their game paths, and removes the folders
 * they leave empty (never one that still holds something). Nothing is deleted. Returns how many moved
 * and the ones that would not (in use).
 */
export function moveOutOfGame(gamePath: string, files: string[], dest: string): { moved: number; failed: string[] } {
  const gone: string[] = [];
  const failed: string[] = [];
  for (const rel of files) {
    const from = path.join(gamePath, ...rel.split("/"));
    const to = path.join(dest, ...rel.split("/"));
    try {
      moveFile(from, to);
      gone.push(rel);
    } catch {
      failed.push(rel);
    }
  }
  removeEmptied(gamePath, gone);
  return { moved: gone.length, failed };
}

/**
 * Removes the folders that files taken out of the game left empty: a mod's own folders, never one that
 * still holds something, nor the shared ones (`red4ext/plugins`, `archive/pc/mod`) themselves.
 */
export function removeEmptied(gamePath: string, files: string[]): void {
  const dirs = new Set<string>();
  for (const rel of files) {
    const own = ownFolder(rel);
    if (own) for (let d = path.posix.dirname(rel); d.length >= own.length; d = path.posix.dirname(d)) dirs.add(d);
  }
  for (const d of [...dirs].sort((a, b) => b.length - a.length)) {
    const abs = path.join(gamePath, ...d.split("/"));
    try {
      if (fs.readdirSync(abs).length === 0) fs.rmdirSync(abs);
    } catch {
      // A folder that will not go is not worth failing over.
    }
  }
}
