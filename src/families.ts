// Families: the versions of one mod, grouped. The library keeps one entry per downloaded version
// so a user can go back; the UI shows one row per mod with a version to pick. A family's key is
// the one set by hand (`family`), else the Nexus mod id when there is one, else a REDnode package's
// id, else the project path, else the name without version tokens. Only one version of a family is
// on at a time. A Nexus page with several files that are mods of their own (two main files) has a
// family per file, with `family` set on all but the first (nexusLines.ts).

import * as path from "node:path";
import { singleRednodeApp } from "./classifier";
import { placeAbove, saveMod, type Library, type ModInfo } from "./library";
import { versionNewer } from "./nexus";
import { parseVortexFolder } from "./vortex";

export interface Family {
  key: string;
  name: string;
  nexusId?: number;
  /** Every version in the library, newest first. */
  mods: ModInfo[];
  /** The version the family's row stands for: the enabled one, else the newest. */
  active: ModInfo;
  /** Whether any version is on. */
  on: boolean;
  /** A version on Nexus newer than every version in the library. */
  update?: { version: string; fileId?: number };
}

/** The name without version-like tokens, for grouping entries that have no Nexus id. */
export function baseName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[_\-]+/g, " ")
    .replace(/\bv?\d+(?:\.\d+)+[a-z0-9]*\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * What a new version of a REDnode app leaves out that the one it replaces had: its REDnode package (apps/<id>/) or
 * its EDGEmobile phone page (mobile-apps/<id>/). A phone page without its package can't answer. Empty otherwise.
 */
export function droppedAppHalves(old: Pick<ModInfo, "files">, now: Pick<ModInfo, "files">): string[] {
  if (!rednodePackageId(old) || !rednodePackageId(now)) return [];
  const has = (m: Pick<ModInfo, "files">, dir: string) => m.files.some((f) => f.toLowerCase().startsWith(`red4ext/plugins/rednode/${dir}/`));
  return [
    ...(has(old, "apps") && !has(now, "apps") ? ["its REDnode package"] : []),
    ...(has(old, "mobile-apps") && !has(now, "mobile-apps") ? ["its phone page"] : []),
  ];
}

/** A REDnode package's id, from where its manifest deploys: red4ext/plugins/REDnode/apps/<id>/ (or mobile-apps/<id>/, a phone app's page). */
export function rednodePackageId(mod: Pick<ModInfo, "files">): string | undefined {
  const manifest = singleRednodeApp(mod.files);
  return manifest ? /^red4ext\/plugins\/REDnode\/(?:mobile-)?apps\/([^/]+)\//i.exec(manifest)![1].toLowerCase() : undefined;
}

/**
 * "Codeware-7780-1-20-3-1777845006", "Test Pack FOMOD 13535 1.9.1 2026-11-08T15-32Z OCk3C5Ak1" and
 * "CET 1.37.1 - Scripting fixes-107-1-37-1-1759193708" are Nexus names (read by parseVortexFolder,
 * since Vortex names its folders after the file); "REDnode-0.40.1" and "Codeware v1.20.3" end in
 * their version, which goes in the version field.
 */
export function cleanName(base: string): string {
  const n = parseVortexFolder(base);
  const name = (n ? n.name : base).replace(/[_]+/g, " ").trim();
  return name.replace(/[\s-]+v?\d+(?:\.\d+)+$/i, "").trim() || name;
}

/** The version a download's file name carries: a Nexus file name's, or a trailing "1.2.3" / "v1.2.3". "" when there is none. */
export function versionFrom(base: string): string {
  const n = parseVortexFolder(base.replace(/\.(7z|zip|rar)$/i, ""));
  if (n) return n.version;
  const m = /^(.*?)-(\d+)-([\d-]+)-(\d{10})/.exec(base);
  if (m) return m[3].replace(/-/g, ".");
  const v = /\b(v?\d+(?:\.\d+)+)\b/i.exec(base);
  return v ? v[1].replace(/^v/i, "") : "";
}

export function familyKey(mod: ModInfo): string {
  if (mod.family) return mod.family;
  if (mod.source.type === "edgemods" && mod.source.edgemodsId) return `edgemods:${mod.source.edgemodsId}`;
  if (mod.source.modId) return `nexus:${mod.source.modId}`;
  const pkg = rednodePackageId(mod);
  if (pkg) return `rednode:${pkg}`;
  if (mod.source.type === "project" && mod.source.path) return `project:${mod.source.path.toLowerCase()}`;
  return `name:${baseName(mod.name) || mod.id}`;
}

/**
 * The family keys a tool's own release can have (EDGEdeckApi.installRelease): its REDnode app's, which a
 * zip the player added by hand gets too, else `release:<key>`.
 */
export const toolReleaseKeys = (key: string): string[] => [`rednode:${key.toLowerCase()}`, `release:${key.toLowerCase()}`];

/** The family of a tool's release, by its key, if the library has one. */
export function toolReleaseFamily(lib: Library, key: string): Family | undefined {
  const keys = toolReleaseKeys(key);
  return families(lib).find((f) => keys.includes(f.key));
}

function newestFirst(a: ModInfo, b: ModInfo): number {
  if (a.version === b.version) return b.added.localeCompare(a.added);
  return versionNewer(a.version, b.version) ? -1 : versionNewer(b.version, a.version) ? 1 : b.added.localeCompare(a.added);
}

/** Families in library order: a family sits where its active version sits. */
export function families(lib: Library): Family[] {
  const byKey = new Map<string, ModInfo[]>();
  for (const m of lib.mods) byKey.set(familyKey(m), [...(byKey.get(familyKey(m)) ?? []), m]);
  const out: Family[] = [];
  for (const [key, mods] of byKey) {
    const sorted = [...mods].sort(newestFirst);
    const active = sorted.find((m) => m.enabled) ?? sorted[0];
    const newest = sorted[0];
    let update: Family["update"];
    for (const m of mods) {
      const latest = m.nexus?.latestVersion;
      if (latest && versionNewer(latest, newest.version) && (!update || versionNewer(latest, update.version))) update = { version: latest, fileId: m.nexus?.latestFileId };
    }
    out.push({ key, name: active.name, nexusId: active.source.modId ?? mods.find((m) => m.source.modId)?.source.modId, mods: sorted, active, on: mods.some((m) => m.enabled), update });
  }
  const pos = new Map(lib.mods.map((m, i) => [m.id, i]));
  return out.sort((a, b) => (pos.get(a.active.id) ?? 0) - (pos.get(b.active.id) ?? 0));
}

export function familyOf(lib: Library, mod: ModInfo): Family {
  return families(lib).find((f) => f.key === familyKey(mod)) ?? { key: familyKey(mod), name: mod.name, nexusId: mod.source.modId, mods: [mod], active: mod, on: mod.enabled };
}

/** Whether Nexus has a version newer than every version of this mod in the library. */
export function familyUpdate(lib: Library, mod: ModInfo): string | undefined {
  return familyOf(lib, mod).update?.version;
}

/**
 * Makes one version the family's active one: it takes the previous active version's place in
 * the order and its on/off state, and the other versions go off.
 */
export function activateVersion(lib: Library, chosen: ModInfo): { previous: ModInfo; on: boolean } {
  const fam = familyOf(lib, chosen);
  const previous = fam.active;
  const on = fam.on;
  if (previous.id !== chosen.id) placeAbove(lib, chosen, previous);
  for (const m of fam.mods) {
    const want = m.id === chosen.id ? on : false;
    if (m.enabled !== want) {
      m.enabled = want;
      saveMod(lib, m);
    }
  }
  return { previous, on };
}

/**
 * Settles a mod just added into its family, so two versions never fight over the same files. When
 * the family already has a version and the new one is not older, the new one takes the place in the
 * order and the on/off state of the version that was active, and the others go off. An older
 * version arrives off, for going back to. Returns what changed, for the message.
 */
export function settleNewVersion(lib: Library, mod: ModInfo): { replaced?: ModInfo; older?: ModInfo } {
  const fam = familyOf(lib, mod);
  const others = fam.mods.filter((m) => m.id !== mod.id);
  if (!others.length) return {};
  takeFamilyName(lib, mod, others);
  const previous = others.find((m) => m.enabled) ?? [...others].sort(newestFirst)[0];
  if (mod.version && previous.version && versionNewer(previous.version, mod.version)) {
    if (mod.enabled) {
      mod.enabled = false;
      saveMod(lib, mod);
    }
    return { older: previous };
  }
  const on = others.some((m) => m.enabled);
  placeAbove(lib, mod, previous);
  for (const m of others) {
    if (m.enabled) {
      m.enabled = false;
      saveMod(lib, m);
    }
  }
  if (mod.enabled !== on) {
    mod.enabled = on;
    saveMod(lib, mod);
  }
  return { replaced: previous };
}

/**
 * Gives a mod a new name in EDGEdeck: every version of its family gets it, files and the game stay
 * as they are. The family keeps its key (pinned in `family` when it came from the name), so its
 * versions, section and loadouts stay together, and each version remembers its first name in
 * `renamedFrom`. An empty name puts the first names back.
 */
export function renameFamily(lib: Library, mod: ModInfo, name: string): Family {
  const fam = familyOf(lib, mod);
  const to = name.trim();
  for (const m of fam.mods) {
    m.family = fam.key;
    if (!to) {
      if (m.renamedFrom !== undefined) m.name = m.renamedFrom;
      delete m.renamedFrom;
    } else if (m.name !== to) {
      m.renamedFrom ??= m.name;
      m.name = to;
      if (m.renamedFrom === to) delete m.renamedFrom;
    }
    saveMod(lib, m);
  }
  return familyOf(lib, mod);
}

/** A new version of a renamed mod takes the family's name, and remembers its own as the first one. */
export function takeFamilyName(lib: Library, mod: ModInfo, others: ModInfo[]): void {
  const renamed = others.find((m) => m.renamedFrom !== undefined);
  if (!renamed || mod.name === renamed.name) return;
  // Pinned first: a family keyed by name would lose the mod once its name changes.
  mod.family = familyKey(renamed);
  mod.renamedFrom = mod.name;
  mod.name = renamed.name;
  saveMod(lib, mod);
}

/** Families with more than one version on, from before versions were settled on adding. */
export function familiesWithTwoOn(lib: Library): Family[] {
  return families(lib).filter((f) => f.mods.filter((m) => m.enabled).length > 1);
}

/**
 * An entry for the same Nexus file, or the same version of the same mod, already in the library.
 * `line` is the family the file belongs in (nexusLines.ts): another file of the page with the same
 * version is a different mod.
 */
export function findSameVersion(lib: Library, modId: number, fileId: number, version?: string, line = `nexus:${modId}`): ModInfo | undefined {
  return lib.mods.find((m) => m.source.modId === modId && (m.source.fileId === fileId || (!!version && m.version === version && familyKey(m) === line)));
}

/** The mod whose source is this kept download file (path compare, any case, either slash). */
export function familyForDownload(lib: Library, file: string): ModInfo | undefined {
  const norm = (p: string): string => path.resolve(p).toLowerCase();
  const want = norm(file);
  return lib.mods.find((m) => !!m.source.path && norm(m.source.path) === want);
}
