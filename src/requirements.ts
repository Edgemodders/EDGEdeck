// Requirements: the mods a Nexus mod needs, walked down every level, and what the library has of
// them. Nexus's API v2 (GraphQL) lists each mod's requirements without a key: other Nexus mods,
// links outside Nexus, and Phantom Liberty. Requirements belong to a mod page, not to a file or a
// version, so they are kept per Nexus id in `requirements.json` at the library root, a cache that is
// refreshed after a day. No scraping: one request per level of the walk, every mod of the level in it.

import * as path from "node:path";
import { families, type Family } from "./families";
import { FrameworkSources, frameworkFamily } from "./frameworkGet";
import fs from "./fsx";
import type { Library, ModInfo } from "./library";
import { modPageUrl } from "./nexus";

export const NexusGraphql = "https://api.nexusmods.com/v2/graphql";
/** Cyberpunk 2077's game id on Nexus. */
export const CyberpunkGameId = "3333";
/** How long what Nexus said about a mod's requirements is used before asking again. */
export const RequirementsMaxAge = 24 * 60 * 60 * 1000;
/** Mods per request; a walk asks again for the rest. */
const BatchSize = 40;
/** A walk stops after this many mods: no real mod needs more, and a broken answer cannot run on. */
const WalkLimit = 200;

export interface Requirement {
  /** The Nexus id; 0 for a link outside Nexus. */
  modId: number;
  name: string;
  notes?: string;
  /** Outside Nexus, or a mod of another game on Nexus: to get by hand from `url`. */
  external?: boolean;
  url?: string;
}

/** What Nexus said a mod needs, as of `checked`. */
export interface ModRequirements {
  modId: number;
  name: string;
  checked: string;
  nexus: Requirement[];
  /** Expansions it needs, by name ("Phantom Liberty"). */
  dlc: string[];
}

export interface RequirementsCache {
  version: 1;
  mods: Record<string, ModRequirements>;
  /** Nexus ids Nexus did not know (removed or hidden pages), with when it said so. */
  unknown?: Record<string, string>;
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface AskOptions {
  /** For tests: a fake fetch and endpoint. */
  fetchImpl?: Fetch;
  api?: string;
  /** EDGEdeck's version, for the user agent Nexus asks for. */
  version?: string;
}

function cacheFile(root: string): string {
  return path.join(root, "requirements.json");
}

export function loadRequirements(root: string): RequirementsCache {
  try {
    const c = JSON.parse(fs.readFileSync(cacheFile(root), "utf8")) as RequirementsCache;
    if (c && c.version === 1 && c.mods) return c;
  } catch {
    // Missing or unreadable: it is only a cache.
  }
  return { version: 1, mods: {} };
}

export function saveRequirements(root: string, cache: RequirementsCache): void {
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(cacheFile(root), `${JSON.stringify(cache, null, 2)}\n`);
}

function fresh(entry: { checked: string } | string | undefined, now: number): boolean {
  const iso = typeof entry === "string" ? entry : entry?.checked;
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) && now - t < RequirementsMaxAge;
}

interface RawMod {
  modId: number | string;
  name: string;
  modRequirements?: {
    nexusRequirements?: { nodes?: { modId: string; modName: string; gameId: string; notes?: string; externalRequirement?: boolean; url?: string }[] };
    dlcRequirements?: { gameExpansion?: { name?: string } }[];
  };
}

const Fields = `modId name modRequirements { nexusRequirements { nodes { modId modName gameId notes externalRequirement url } } dlcRequirements { gameExpansion { name } } }`;

function parseMod(raw: RawMod, now: string): ModRequirements {
  const nexus: Requirement[] = [];
  for (const n of raw.modRequirements?.nexusRequirements?.nodes ?? []) {
    const notes = n.notes?.trim() || undefined;
    // Some authors give a Nexus mod as a link "outside Nexus" (NIGHT CITY ALIVE does for CET): it is that mod.
    const page = n.externalRequirement && n.url ? /nexusmods\.com\/cyberpunk2077\/mods\/(\d+)/i.exec(n.url) : null;
    if (page) nexus.push({ modId: Number(page[1]), name: n.modName || `Nexus mod ${page[1]}`, notes });
    else if (n.externalRequirement) nexus.push({ modId: 0, name: n.modName || n.url || "a file outside Nexus", notes, external: true, url: n.url || undefined });
    else if (String(n.gameId) !== CyberpunkGameId) nexus.push({ modId: 0, name: n.modName, notes, external: true, url: n.url || undefined });
    else if (Number(n.modId) > 0) nexus.push({ modId: Number(n.modId), name: n.modName, notes });
  }
  const dlc = (raw.modRequirements?.dlcRequirements ?? []).map((d) => d.gameExpansion?.name ?? "").filter(Boolean);
  return { modId: Number(raw.modId), name: raw.name, checked: now, nexus, dlc };
}

async function post(query: string, opts: AskOptions): Promise<{ data?: Record<string, RawMod | null> | null; errors?: { message: string; path?: string[]; extensions?: { code?: string } }[] }> {
  const fetchImpl = opts.fetchImpl ?? (fetch as unknown as Fetch);
  const res = await fetchImpl(opts.api ?? process.env.EDGEDECK_NEXUS_GRAPHQL ?? NexusGraphql, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "user-agent": `EDGEdeck/${opts.version ?? "0"} (Windows; +https://github.com/Edgemodders/EDGEdeck)`, "application-name": "EDGEdeck", "application-version": opts.version ?? "0" },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(res.status === 429 ? "Nexus's rate limit was reached; try again later." : `Nexus answered ${res.status}.`);
  return (await res.json()) as Awaited<ReturnType<typeof post>>;
}

/**
 * Asks Nexus what each mod needs, several mods per request. A mod Nexus does not know comes back
 * null. Nexus answers a request naming such a mod with no data at all, so that request is asked
 * again one mod at a time.
 */
export async function fetchRequirements(ids: number[], opts: AskOptions = {}): Promise<Map<number, ModRequirements | null>> {
  const out = new Map<number, ModRequirements | null>();
  const now = new Date().toISOString();
  const one = async (batch: number[]): Promise<boolean> => {
    const query = `query { ${batch.map((id) => `m${id}: mod(modId: "${id}", gameId: "${CyberpunkGameId}") { ${Fields} }`).join(" ")} }`;
    const j = await post(query, opts);
    const notFound = (j.errors ?? []).filter((e) => e.extensions?.code === "NOT_FOUND" || /not found/i.test(e.message));
    const other = (j.errors ?? []).filter((e) => !notFound.includes(e));
    if (other.length && !j.data) throw new Error(`Nexus: ${other[0].message}`);
    if (!j.data) {
      if (batch.length === 1) {
        out.set(batch[0], null);
        return true;
      }
      return false;
    }
    for (const id of batch) {
      const raw = j.data[`m${id}`];
      out.set(id, raw ? parseMod(raw, now) : null);
    }
    return true;
  };
  for (let i = 0; i < ids.length; i += BatchSize) {
    const batch = ids.slice(i, i + BatchSize);
    if (!(await one(batch))) for (const id of batch) await one([id]);
  }
  return out;
}

/**
 * Fills the cache for these mods where it is missing or older than a day (all of them with
 * `force`), and returns what it has for each. A failed request leaves the old entries.
 */
export async function refreshRequirements(cache: RequirementsCache, ids: number[], opts: AskOptions & { force?: boolean } = {}): Promise<number> {
  const now = Date.now();
  const want = [...new Set(ids.filter((id) => id > 0))].filter((id) => opts.force || !(fresh(cache.mods[id], now) || fresh(cache.unknown?.[id], now)));
  if (!want.length) return 0;
  const got = await fetchRequirements(want, opts);
  for (const [id, r] of got) {
    if (r) {
      cache.mods[id] = r;
      if (cache.unknown) delete cache.unknown[id];
    } else {
      delete cache.mods[id];
      (cache.unknown ??= {})[id] = new Date(now).toISOString();
    }
  }
  return want.length;
}

/**
 * What the library has of a requirement: a family with that Nexus id, or a framework known by its
 * files. The one on wins when several match: a framework built from source, on beside the Nexus
 * download kept off, meets the requirement.
 */
export function familyForNexusId(lib: Library, modId: number, all: Family[] = families(lib)): Family | undefined {
  const fw = FrameworkSources.find((f) => f.nexusId === modId);
  if (fw) return frameworkFamily(lib, fw, all);
  const byId = all.filter((f) => f.nexusId === modId);
  return byId.find((f) => f.on) ?? byId[0];
}

/** Whether the game folder has Phantom Liberty: its archives live in archive/pc/ep1. */
export function hasPhantomLiberty(gamePath: string): boolean {
  try {
    return fs.readdirSync(path.join(gamePath, "archive", "pc", "ep1")).some((f) => f.toLowerCase().endsWith(".archive"));
  } catch {
    return false;
  }
}

export type NeedState = "on" | "off" | "missing" | "outside" | "dlc" | "dlcMissing";

export interface Need {
  name: string;
  state: NeedState;
  modId: number;
  notes?: string;
  url?: string;
  /** The family in the library, for "on" and "off". */
  family?: string;
  /** The version in use of that family ("" when it has none). */
  version?: string;
  /** That version's mod id, to open its page. */
  id?: string;
  /** Declared by the mod's own release (an EDGEmods release's `needs`, #25), not listed by Nexus. */
  declared?: boolean;
}

/** A mod's own requirements (one level) and what the library and the game have of each. From the cache only. */
export function needsOf(lib: Library, cache: RequirementsCache, modId: number | undefined, gamePath: string, families_?: Family[]): { checked?: string; needs: Need[]; unknown?: boolean } | undefined {
  if (!modId) return undefined;
  if (cache.unknown?.[modId] && !cache.mods[modId]) return { checked: cache.unknown[modId], needs: [], unknown: true };
  const r = cache.mods[modId];
  if (!r) return { needs: [] };
  // Worked out only for a mod that needs something: the status asks this for every row.
  const all = r.nexus.length ? (families_ ?? families(lib)) : [];
  const needs: Need[] = r.nexus.map((q) => {
    if (q.external) return { name: q.name, state: "outside" as const, modId: 0, notes: q.notes, url: q.url };
    const fam = familyForNexusId(lib, q.modId, all);
    return { name: fam?.name ?? cache.mods[q.modId]?.name ?? q.name, state: fam ? (fam.on ? ("on" as const) : ("off" as const)) : ("missing" as const), modId: q.modId, notes: q.notes, url: modPageUrl(q.modId), family: fam?.key, version: fam?.active.version, id: fam?.active.id };
  });
  for (const d of r.dlc) needs.push({ name: d, state: /phantom liberty/i.test(d) && !hasPhantomLiberty(gamePath) ? "dlcMissing" : "dlc", modId: 0 });
  return { checked: r.checked, needs };
}
/** The Nexus mod id in a link to a Cyberpunk 2077 mod page, if it is one. */
export function nexusIdOfUrl(url: string): number | undefined {
  const m = /nexusmods\.com\/cyberpunk2077\/mods\/(\d+)/i.exec(url);
  return m ? Number(m[1]) : undefined;
}

/**
 * What a mod declares it needs from outside (an EDGEmods release's `needs`, #25), matched to the library: by the Nexus
 * id in the link (a framework by its files too), else by name (a framework's or a family's, case ignored). The one on
 * wins when several match. A need the library lacks is "missing" when its link is a Nexus page, else "outside"
 * (EDGEdeck can't tell what it is, so it is listed, not counted).
 */
export function declaredNeeds(lib: Library, mod: ModInfo, all?: Family[]): Need[] {
  const list = mod.source.needs ?? [];
  if (!list.length) return [];
  const fams = all ?? families(lib);
  return list.map((d) => {
    const id = nexusIdOfUrl(d.url);
    let fam = id ? familyForNexusId(lib, id, fams) : undefined;
    if (!fam) {
      const name = d.name.trim().toLowerCase();
      const fw = FrameworkSources.find((f) => f.name.toLowerCase() === name);
      const byName = fw ? [frameworkFamily(lib, fw, fams)].filter((f): f is Family => !!f) : fams.filter((f) => f.name.trim().toLowerCase() === name);
      fam = byName.find((f) => f.on) ?? byName[0];
    }
    if (fam) return { name: fam.name, state: fam.on ? ("on" as const) : ("off" as const), modId: id ?? 0, url: d.url, family: fam.key, version: fam.active.version, id: fam.active.id, declared: true };
    return { name: d.name, state: id ? ("missing" as const) : ("outside" as const), modId: id ?? 0, url: d.url, declared: true };
  });
}

/** A mod's needs: its Nexus requirements (from the cache) and what it declares (`declaredNeeds`), each once. */
export function modNeeds(lib: Library, cache: RequirementsCache, mod: ModInfo, gamePath: string, all?: Family[]): { checked?: string; needs: Need[]; unknown?: boolean } | undefined {
  const base = needsOf(lib, cache, mod.source.modId, gamePath, all);
  const declared = declaredNeeds(lib, mod, all).filter((d) => !d.modId || !base?.needs.some((n) => n.modId === d.modId));
  if (!declared.length) return base;
  return { ...(base ?? {}), needs: [...(base?.needs ?? []), ...declared] };
}

/** How many of a mod's needs are missing from the library or off: the row's "needs 2 mods". */
export function needsCount(lib: Library, cache: RequirementsCache, mod: ModInfo, gamePath: string, all?: Family[]): number {
  const n = modNeeds(lib, cache, mod, gamePath, all);
  return n ? n.needs.filter((x) => x.state === "missing" || x.state === "off").length : 0;
}

export interface WalkItem {
  modId: number;
  name: string;
  /** The mod that needs it (its Nexus id; the first one found). */
  neededBy: number;
  notes?: string;
  /** "missing": not in the library; "off": in the library, off. */
  state: "missing" | "off";
  family?: string;
}

export interface Walk {
  /** The mods the walk started from. */
  roots: { modId: number; name: string }[];
  /** Mods to get or turn on, the ones needed first (RED4ext before ArchiveXL). */
  items: WalkItem[];
  /** Links outside Nexus, to get by hand. */
  outside: { name: string; url?: string; notes?: string; neededBy: number }[];
  /** Expansions needed, and whether the game has them. */
  dlc: { name: string; have: boolean; neededBy: number }[];
  /** Nexus ids Nexus did not know. */
  unknown: number[];
  /** Each mod's direct requirements as walked, by Nexus id, for the tree. */
  tree: Map<number, ModRequirements>;
  /** Mods asked of Nexus in this walk. */
  asked: number;
}

/**
 * Walks the requirements of these Nexus mods down every level. It stops at a mod the library has
 * on (its own requirements are its own row's business), follows one that is missing or off (it is
 * about to come in or go on, and needs what it needs), and visits each mod once, so a mod needed by
 * several comes once and a loop ends.
 */
export async function walkRequirements(lib: Library, cache: RequirementsCache, roots: number[], gamePath: string, opts: AskOptions & { force?: boolean } = {}): Promise<Walk> {
  const all = families(lib);
  const walk: Walk = { roots: [], items: [], outside: [], dlc: [], unknown: [], tree: new Map(), asked: 0 };
  const seen = new Set<number>(roots);
  const order: WalkItem[][] = [];
  let level = [...new Set(roots.filter((id) => id > 0))];
  const pl = hasPhantomLiberty(gamePath);
  const dlcSeen = new Set<string>();
  while (level.length && seen.size <= WalkLimit) {
    walk.asked += await refreshRequirements(cache, level, opts);
    const next: number[] = [];
    const found: WalkItem[] = [];
    for (const id of level) {
      const r = cache.mods[id];
      if (!r) {
        walk.unknown.push(id);
        continue;
      }
      walk.tree.set(id, r);
      if (roots.includes(id)) walk.roots.push({ modId: id, name: familyForNexusId(lib, id, all)?.name ?? r.name });
      for (const q of r.nexus) {
        if (q.external) {
          if (!walk.outside.some((o) => o.name === q.name && o.url === q.url)) walk.outside.push({ name: q.name, url: q.url, notes: q.notes, neededBy: id });
          continue;
        }
        if (seen.has(q.modId)) continue;
        seen.add(q.modId);
        const fam = familyForNexusId(lib, q.modId, all);
        if (fam?.on) continue;
        found.push({ modId: q.modId, name: fam?.name ?? q.name, neededBy: id, notes: q.notes, state: fam ? "off" : "missing", family: fam?.key });
        next.push(q.modId);
      }
      for (const d of r.dlc) {
        if (dlcSeen.has(d)) continue;
        dlcSeen.add(d);
        walk.dlc.push({ name: d, have: !/phantom liberty/i.test(d) || pl, neededBy: id });
      }
    }
    order.push(found);
    level = next;
  }
  // Deepest first: what a mod needs comes before it. A mod not in the library goes by its own name
  // on Nexus, not the label the needing mod's author gave it ("CET (No REDMOD version)").
  walk.items = order.reverse().flat();
  for (const i of walk.items) if (!i.family && cache.mods[i.modId]) i.name = cache.mods[i.modId].name;
  return walk;
}

/** The walk as text: one line per mod, indented by level, with what the library has. */
export function walkText(lib: Library, walk: Walk): string {
  const all = families(lib);
  const lines: string[] = [];
  const shown = new Set<number>();
  const line = (id: number, depth: number): void => {
    const r = walk.tree.get(id);
    for (const q of r?.nexus ?? []) {
      if (q.external) {
        lines.push(`${"  ".repeat(depth)}- ${q.name}: outside Nexus${q.url ? `, ${q.url}` : ""}`);
        continue;
      }
      const fam = familyForNexusId(lib, q.modId, all);
      const state = fam ? (fam.on ? "on" : "in the library, off") : "not in the library";
      lines.push(`${"  ".repeat(depth)}- ${fam?.name ?? walk.tree.get(q.modId)?.name ?? q.name} (Nexus ${q.modId}): ${state}`);
      if (!shown.has(q.modId) && walk.tree.has(q.modId)) {
        shown.add(q.modId);
        line(q.modId, depth + 1);
      }
    }
    for (const d of r?.dlc ?? []) lines.push(`${"  ".repeat(depth)}- ${d}: ${walk.dlc.find((x) => x.name === d)?.have ? "in the game" : "not in this game folder"}`);
  };
  for (const root of walk.roots) {
    lines.push(`${root.name} (Nexus ${root.modId})`);
    shown.add(root.modId);
    line(root.modId, 1);
    if (!walk.tree.get(root.modId)?.nexus.length && !walk.tree.get(root.modId)?.dlc.length) lines.push("  needs nothing else");
  }
  for (const id of walk.unknown) lines.push(`Nexus mod ${id}: Nexus does not know it`);
  return lines.join("\n");
}

/** One sentence for the player: what is missing, what is off, what is outside Nexus. Empty when nothing is. */
export function walkSummary(name: string, walk: Walk): string {
  const missing = walk.items.filter((i) => i.state === "missing").map((i) => i.name);
  const off = walk.items.filter((i) => i.state === "off").map((i) => i.name);
  const parts: string[] = [];
  const list = (xs: string[]): string => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0]);
  if (missing.length) parts.push(`${name} needs ${missing.length === 1 ? "a mod" : `${missing.length} mods`} you don't have: ${list(missing)}.`);
  const isAre = off.length === 1 ? "is" : "are";
  if (off.length && missing.length) parts.push(`${list(off)} ${isAre} in the library but off.`);
  else if (off.length) parts.push(`${name} needs ${list(off)}, which ${isAre} in the library but off.`);
  const outside = walk.outside.map((o) => o.name);
  if (outside.length) parts.push(`${list(outside)} ${outside.length === 1 ? "is" : "are"} not on Nexus: get ${outside.length === 1 ? "it" : "them"} by hand${walk.outside[0].url ? ` (${walk.outside[0].url})` : ""}.`);
  const dlcMissing = walk.dlc.filter((d) => !d.have).map((d) => d.name);
  if (dlcMissing.length) parts.push(`It needs ${list(dlcMissing)}, which this game folder doesn't have.`);
  return parts.join(" ");
}
