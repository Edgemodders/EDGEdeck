// Reads a Vortex installation, never writes to it. Vortex keeps one folder per mod in its staging
// folder, already laid out like the game folder, and names folders from Nexus
// "<name>-<modId>-<version>-<timestamp>". Its deployment manifest says which ones are deployed.

import fs from "./fsx";
import * as path from "node:path";
import { classify } from "./classifier";
import { addMod, saveMod, type Library, type ModInfo } from "./library";
// families.ts imports parseVortexFolder from here; only functions cross, called after both load.
import { settleNewVersion } from "./families";
import { readLevelDb } from "./leveldbRead";
import type { StepChoice } from "./fomod";

export interface VortexMod {
  folder: string;
  name: string;
  version: string;
  modId?: number;
  deployed: boolean;
  files: number;
  /** Vortex's own names for it (`readVortexNames`), when its data was read. */
  vortexNames?: VortexNames;
}

/** Vortex's default staging folder for the game, in the user's AppData. */
export function vortexStagingPath(): string {
  return path.join(process.env.APPDATA ?? path.join(process.env.USERPROFILE ?? "", "AppData", "Roaming"), "Vortex", "cyberpunk2077", "mods");
}

/** The staging folder Vortex wrote into its deployment manifest, while the game is still deployed. */
function manifestStaging(gamePath: string | undefined): string | undefined {
  if (!gamePath) return undefined;
  try {
    const m = JSON.parse(fs.readFileSync(path.join(gamePath, "vortex.deployment.json"), "utf8")) as { stagingPath?: string };
    return m.stagingPath || undefined;
  } catch {
    return undefined;
  }
}

/** Drive roots that exist, the game's drive first. */
function driveRoots(gamePath: string | undefined): string[] {
  if (process.platform !== "win32") return [];
  const first = gamePath ? path.parse(path.resolve(gamePath)).root.toUpperCase() : "";
  const roots: string[] = first ? [first] : [];
  for (let c = 67; c <= 90; c++) {
    const r = `${String.fromCharCode(c)}:\\`;
    if (r !== first && fs.existsSync(r)) roots.push(r);
  }
  return roots;
}

/**
 * Every place Vortex's Cyberpunk mods may be, most likely first: the folder the user named, the one
 * Vortex's manifest names, Vortex's default in AppData, and the folders Vortex suggests on another
 * drive. Vortex must keep its mods on the game's drive to hardlink them, so a game outside C: often
 * means a staging folder like "E:\\Vortex Mods\\cyberpunk2077".
 */
export function vortexStagingCandidates(gamePath?: string, setting?: string): string[] {
  const list = [setting, manifestStaging(gamePath), vortexStagingPath()];
  for (const root of driveRoots(gamePath)) {
    list.push(path.join(root, "Vortex Mods", "cyberpunk2077"), path.join(root, "VortexMods", "cyberpunk2077"), path.join(root, "Vortex", "cyberpunk2077", "mods"), path.join(root, "Vortex", "mods", "cyberpunk2077"));
  }
  const seen = new Set<string>();
  return list.filter((p): p is string => !!p && !seen.has(p.toLowerCase()) && !!seen.add(p.toLowerCase()));
}

/** The first candidate that exists and holds at least one mod folder. */
export function findVortexStaging(gamePath?: string, setting?: string): string | undefined {
  // A folder the player named is theirs to name, even while it holds no mod yet; only a name that is
  // not a folder falls through to the others.
  if (setting) {
    try {
      if (fs.statSync(setting).isDirectory()) return setting;
    } catch {
      // Not there.
    }
  }
  for (const dir of vortexStagingCandidates(gamePath, setting)) {
    try {
      if (fs.readdirSync(dir, { withFileTypes: true }).some((e) => e.isDirectory() && !e.name.startsWith("__"))) return dir;
    } catch {
      // Not there.
    }
  }
  return undefined;
}

function countFiles(dir: string): number {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) n += countFiles(path.join(dir, e.name));
    else n++;
  }
  return n;
}

/** A readable name for a mod Vortex stored under a GUID: the folder its scripts or CET mod use, or its archive. */
export function guessName(folder: string): string | undefined {
  const sub = (...parts: string[]) => {
    const d = path.join(folder, ...parts);
    if (!fs.existsSync(d)) return undefined;
    const names = fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    return names.length === 1 ? names[0] : undefined;
  };
  const named = sub("r6", "scripts") ?? sub("bin", "x64", "plugins", "cyber_engine_tweaks", "mods") ?? sub("red4ext", "plugins") ?? sub("r6", "tweaks") ?? sub("mods");
  if (named) return named;
  const archives = path.join(folder, "archive", "pc", "mod");
  if (fs.existsSync(archives)) {
    const a = fs.readdirSync(archives).find((f) => f.toLowerCase().endsWith(".archive"));
    if (a) return a.replace(/\.archive$/i, "").replace(/^[#!_0-9]+/, "") || a;
  }
  return undefined;
}

/**
 * The name, Nexus id and version in a Vortex staging folder's name, for both ways Vortex names them:
 * - older Vortex: `Name-<id>-<version with dashes>-<unix time>` (`Codeware-7780-1-20-5-1777845006`);
 * - newer Vortex: `Name <id> <version> <upload time> <hash>`
 *   (`Flushing Etiquette 27902 3.3.2 2026-11-07T18-59Z D2ZS2n36j`).
 * Versions may hold letters (`1-0-1a`, `r10`, `1.6-beta`). Undefined for any other name.
 * In the older form the id is the first number after the name whose rest reads as a version (no
 * spaces, starting with a digit, `v`/`r` and a digit, or alpha/beta/rc), so a `-2077-` or `-2-`
 * inside the name (`Cyberpunk-2077-HD Reworked-7652-2-0-...`, `V-2-Outfits-12345-1-0-...`) is not it.
 * Files downloaded from Nexus carry the same names, so adding a file reads them here too.
 */
export function parseVortexFolder(folder: string): { name: string; modId: number; version: string } | undefined {
  const spaced = /^(.+) (\d+) (\S+) \d{4}-\d{2}-\d{2}T\d{2}-\d{2}Z \S+$/.exec(folder);
  if (spaced) return { name: spaced[1], modId: Number(spaced[2]), version: spaced[3] };
  const dashed = /^(.*?)-(\d+)-((?:\d|[vVrR]\d|alpha|beta|rc)[0-9A-Za-z.-]*)-(\d{10})$/.exec(folder);
  if (dashed) return { name: dashed[1], modId: Number(dashed[2]), version: dashed[3].replace(/-/g, ".") };
  return undefined;
}

/**
 * Lists Vortex's mods for this game. `gamePath` is used to read which ones are deployed and to find
 * the staging folder; `staging` overrides the search (a folder the user named).
 */
/** True when a folder holds a file anywhere inside: stops at the first one. */
async function hasFile(dir: string): Promise<boolean> {
  for (const e of await fs.promises.readdir(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || (await hasFile(path.join(dir, e.name)))) return true;
  }
  return false;
}

/**
 * How many mods listVortexMods would list, without counting their files, and off the extension host's
 * thread (the reads run in Node's pool): run on every reload for the Set up step. Counting every file of
 * a large Vortex folder there blocked the whole extension host for 20 to 25 s (EDGEkit's session,
 * 2026-12-19: 19,320 files in 15,130 folders); the owner's 1,473 mods took 13 s that way.
 */
export async function countVortexMods(gamePath: string, staging?: string): Promise<number> {
  const dir = findVortexStaging(gamePath, staging);
  if (!dir) return 0;
  const folders = (await fs.promises.readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory() && !e.name.startsWith("__")).map((e) => path.join(dir, e.name));
  const isMod = async (folder: string): Promise<boolean> => {
    const inside = await fs.promises.readdir(folder, { withFileTypes: true });
    // A collection's folder holding only its collection.json is not a mod (as in listVortexMods).
    if (inside.length === 1 && inside[0].isFile() && inside[0].name === "collection.json") return false;
    for (const e of inside) if (!e.isDirectory() || (await hasFile(path.join(folder, e.name)))) return true;
    return false;
  };
  let n = 0;
  // A few folders at a time: enough to keep the disk busy, few enough to leave Node's pool to others.
  for (let i = 0; i < folders.length; i += 8) n += (await Promise.all(folders.slice(i, i + 8).map(isMod))).filter(Boolean).length;
  return n;
}

export function listVortexMods(gamePath: string, staging?: string): VortexMod[] {
  const dir = findVortexStaging(gamePath, staging);
  if (!dir) return [];
  staging = dir;
  const deployed = new Set<string>();
  const manifest = path.join(gamePath, "vortex.deployment.json");
  if (fs.existsSync(manifest)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifest, "utf8")) as { files?: { source: string }[] };
      for (const f of m.files ?? []) deployed.add(f.source);
    } catch {
      // Unreadable manifest: treat every mod as not deployed.
    }
  }
  const mods: VortexMod[] = [];
  for (const entry of fs.readdirSync(staging, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("__")) continue;
    const folder = path.join(staging, entry.name);
    const files = countFiles(folder);
    if (files === 0) continue;
    if (fs.existsSync(path.join(folder, "collection.json")) && files === 1) continue;
    const m = parseVortexFolder(entry.name);
    const guid = /^[0-9a-f]{2}_[0-9a-f]{2}_[0-9a-f]{2}_[0-9a-f-]{36}$/i.test(entry.name);
    mods.push({
      folder,
      name: (m ? m.name : guid ? guessName(folder) ?? entry.name : entry.name).replace(/\.(zip|7z|rar)$/i, ""),
      version: m?.version ?? "",
      modId: m?.modId,
      deployed: deployed.has(entry.name),
      files,
    });
  }
  return mods;
}

/**
 * Names people know some mods by, keyed by Nexus mod id, for mods whose download file is named
 * otherwise (Cyber Engine Tweaks ships as "CET 1.37.1 - Scripting fixes"). Vortex keeps its display
 * names in its own database, which EDGEdeck does not read; the staging folder name carries the id.
 */
export const KnownModNames: Record<number, string> = {
  107: "Cyber Engine Tweaks",
  1511: "redscript",
  2380: "RED4ext",
  4197: "TweakXL",
  4198: "ArchiveXL",
  7780: "Codeware",
  3518: "Native Settings UI",
  4885: "Mod Settings",
  4575: "Input Loader",
  2987: "Virtual Atelier",
};

/** A Vortex mod's name for lists and search: the known name for its Nexus id, else its own. */
export function vortexDisplayName(m: VortexMod): string {
  return (m.modId && KnownModNames[m.modId]) || m.vortexNames?.page || m.name;
}

/** The names Vortex keeps for one of its mods: what its list shows, and the Nexus page's name. */
export interface VortexNames {
  /** What Vortex's mod list shows: the player's own name for it, else the Nexus file's name. */
  shown?: string;
  /** The Nexus page's name ("Lunxara's E3 Jackets Collection - FOMOD"). */
  page?: string;
}

/**
 * Vortex's own names for its Cyberpunk 2077 mods, by staging folder name, from its state database
 * (read only). The folder is named after the downloaded file, which can differ from the page's name
 * (owner's test 33, 2026-12-04: "ErebusEquity's Wraith Jackets" was the folder of Lunxara's E3 Jackets
 * Collection). Empty when Vortex's data cannot be read: names are only a help.
 */
export function readVortexNames(stateDir: string): Map<string, VortexNames> {
  const pre = "persistent###mods###cyberpunk2077###";
  const out = new Map<string, VortexNames>();
  let rows: Map<string, string>;
  try {
    rows = readLevelDb(stateDir, pre);
  } catch {
    return out;
  }
  const text = (key: string): string | undefined => {
    const v = parseStored(rows.get(key));
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  const suffix = "###attributes###modName";
  const ids = new Set<string>();
  for (const key of rows.keys()) {
    const at = key.indexOf("###attributes###", pre.length);
    if (at > pre.length) ids.add(key.slice(pre.length, at));
  }
  for (const id of ids) {
    if (id.includes("###")) continue;
    const a = (n: string) => text(`${pre}${id}###attributes###${n}`);
    const names: VortexNames = { shown: a("customFileName") ?? a("logicalFileName"), page: text(`${pre}${id}${suffix}`) };
    if (names.shown || names.page) out.set(id, names);
  }
  return out;
}

export interface ImportResult {
  added: ModInfo[];
  skipped: { name: string; reason: string }[];
}

/** Copies Vortex's mods into the library. Vortex is not touched. */
export function importFromVortex(lib: Library, mods: VortexMod[]): ImportResult {
  const result: ImportResult = { added: [], skipped: [] };
  for (const v of mods) {
    if (lib.mods.some((m) => m.source.type === "vortex" && m.source.path === v.folder)) {
      result.skipped.push({ name: v.name, reason: "already imported" });
      continue;
    }
    const c = classify(v.folder, v.name);
    if (c.options) {
      result.skipped.push({ name: v.name, reason: `has option folders (${c.options.map((o) => o.label).join(", ")}); add it by hand` });
      continue;
    }
    if (!c.placements.length) {
      result.skipped.push({ name: v.name, reason: "no files EDGEdeck knows where to put" });
      continue;
    }
    // On, whatever Vortex had deployed (owner's choice, 2026-12-04): what you import is what you want.
    // Another version of it in the library: the newest is on and the others off, so two never fight
    // over the same files; an older one arrives off.
    const mod = addMod(lib, c.placements, {
      name: vortexDisplayName(v),
      version: v.version,
      enabled: true,
      source: { type: "vortex", path: v.folder, modId: v.modId },
    });
    if (settleNewVersion(lib, mod).replaced && !mod.enabled) {
      mod.enabled = true;
      saveMod(lib, mod);
    }
    result.added.push(mod);
  }
  return result;
}

/** What Vortex remembers of one FOMOD mod's installer choices. */
export interface VortexChoices { vortexId: string; modId?: number; version?: string; choices: StepChoice[] }

/** Vortex's state database, in the user's AppData. */
export function vortexStateDir(): string {
  return path.join(process.env.APPDATA ?? path.join(process.env.USERPROFILE ?? "", "AppData", "Roaming"), "Vortex", "state.v2");
}

/** A stored value is JSON, and may be JSON text inside a JSON string. */
function parseStored(v: string | undefined): unknown {
  if (v === undefined) return undefined;
  let x: unknown;
  try { x = JSON.parse(v); } catch { return v; }
  if (typeof x === "string" && "[{".includes(x.trimStart().charAt(0)) && x.trim() !== "") {
    try { x = JSON.parse(x); } catch { /* keep the string */ }
  }
  return x;
}

/** The FOMOD choices Vortex kept per mod; reads a copy of its database, writes nothing. */
export function readVortexChoices(stateDir: string): VortexChoices[] {
  const pre = "persistent###mods###cyberpunk2077###";
  let rows: Map<string, string>;
  try {
    rows = readLevelDb(stateDir, pre);
  } catch (e) {
    throw new Error(`Could not read Vortex's data in ${stateDir}: ${(e as Error).message}`);
  }
  const optSuffix = "###attributes###installerChoices###options";
  const out: VortexChoices[] = [];
  for (const [key, raw] of rows) {
    if (!key.endsWith(optSuffix)) continue;
    const vortexId = key.slice(pre.length, key.length - optSuffix.length);
    if (!vortexId || vortexId.includes("###")) continue;
    const type = parseStored(rows.get(`${pre}${vortexId}###attributes###installerChoices###type`));
    if (type !== undefined && type !== "fomod") continue;
    const opts = parseStored(raw);
    if (!Array.isArray(opts)) continue;
    const choices: StepChoice[] = [];
    for (const step of opts as { name?: string; groups?: unknown }[]) {
      // A one-step installer is stored without the step's name; applySaved finds it by group name.
      if (!step || (step.name !== undefined && typeof step.name !== "string") || !Array.isArray(step.groups)) continue;
      for (const g of step.groups as { name?: unknown; choices?: unknown }[]) {
        if (!g || typeof g.name !== "string" || !Array.isArray(g.choices)) continue;
        const plugins = (g.choices as { name?: unknown }[]).map((c) => c?.name).filter((n): n is string => typeof n === "string");
        choices.push({ step: step.name ?? "", group: g.name, plugins });
      }
    }
    const id = Number(parseStored(rows.get(`${pre}${vortexId}###attributes###modId`)));
    const ver = parseStored(rows.get(`${pre}${vortexId}###attributes###version`));
    if (!choices.length) continue;
    // Vortex keeps the Nexus id for its downloads; else its folder name ("Name-12345-1-0-...") says it.
    const modId = Number.isFinite(id) && id > 0 ? id : parseVortexFolder(vortexId)?.modId;
    out.push({ vortexId, modId, version: typeof ver === "string" ? ver : undefined, choices });
  }
  return out;
}

/** The last folder name of a path, whichever slash it uses. */
function lastSegment(p: string): string {
  return p.split("\\").join("/").split("/").filter(Boolean).pop() ?? "";
}

/** Gives the library's Vortex mods the choices Vortex kept; a record made by EDGEdeck is never replaced. */
export function importVortexChoices(lib: Library, list: VortexChoices[]): { matched: { id: string; vortexId: string }[]; unmatched: string[]; skipped: string[] } {
  const matched: { id: string; vortexId: string }[] = [];
  const skipped: string[] = [];
  const used = new Set<string>();
  const byFolder = new Map(list.map((v) => [v.vortexId, v]));
  const apply = (mod: ModInfo, v: VortexChoices): void => {
    used.add(v.vortexId);
    if (mod.fomod?.from === "edgedeck") {
      skipped.push(mod.id);
      return;
    }
    // An update already waiting for review keeps waiting.
    const pending = mod.fomod?.pending;
    mod.fomod = { choices: v.choices, configHash: "", from: "vortex", ...(pending ? { pending } : {}) };
    saveMod(lib, mod);
    matched.push({ id: mod.id, vortexId: v.vortexId });
  };
  const later: ModInfo[] = [];
  // By folder name first, so the fallback only sees what no folder claimed.
  for (const mod of lib.mods.filter((m) => m.source.type === "vortex")) {
    const v = mod.source.path ? byFolder.get(lastSegment(mod.source.path)) : undefined;
    if (v && !used.has(v.vortexId)) apply(mod, v);
    else later.push(mod);
  }
  // By Nexus mod id and version, only when exactly one unclaimed entry fits: a page with several files at one version is ambiguous.
  for (const mod of later) {
    if (!mod.source.modId) continue;
    const fits = list.filter((x) => !used.has(x.vortexId) && x.modId === mod.source.modId && x.version !== undefined && x.version === mod.version);
    if (fits.length === 1) apply(mod, fits[0]);
  }
  // The same Nexus mod installed by EDGEdeck itself (not brought over from Vortex): it is in the library,
  // and its own choices stay. Counted with the kept ones, not as missing (owner's test 33, 2026-12-04).
  for (const v of list) {
    if (used.has(v.vortexId) || !v.modId) continue;
    const own = lib.mods.find((m) => m.source.modId === v.modId && m.fomod?.from === "edgedeck" && !skipped.includes(m.id));
    if (!own) continue;
    used.add(v.vortexId);
    skipped.push(own.id);
  }
  return { matched, unmatched: list.filter((v) => !used.has(v.vortexId)).map((v) => v.vortexId), skipped };
}
