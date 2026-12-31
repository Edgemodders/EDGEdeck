// Deployment: links or copies the enabled mods into the game folder, records every file in a
// manifest, and undoes exactly that. Never touches a file it did not put there; a file that was
// already in the way is moved to the library's backup folder and comes back on undo.

import fs from "./fsx";
import * as path from "node:path";
import { sameBytes } from "./fileBytes";
import { familyKey } from "./families";
import { isGameFolder } from "./game";
import { inModFolder, moveFile, removeEmptied, takenOutFolder } from "./handPlaced";
import { backupFolder, libraryFolder, sourcePath, type Library, type ModInfo } from "./library";

export const ManifestName = "edgedeck.deployment.json";
export const VortexManifestName = "vortex.deployment.json";
export const ModListPath = "archive/pc/mod/modlist.txt";
const Generated = "edgedeck";

export interface ManifestEntry {
  /** Path under the game folder, forward slashes. */
  path: string;
  /** Mod id, or "edgedeck" for files EDGEdeck generates (modlist.txt). */
  mod: string;
  /** File identity of the deployed file: inode as a string for links, size and mtime for copies. */
  ino?: string;
  size: number;
  mtimeMs: number;
  /** True when a foreign file was moved to the backup folder to make room. */
  backup?: boolean;
}

export interface Manifest {
  version: 1;
  library: string;
  gamePath: string;
  method: "link" | "copy";
  time: string;
  /** The game's version at this deploy, when it was known. */
  gameVersion?: string;
  files: ManifestEntry[];
  /** Folders EDGEdeck created, deepest first, removed on undo when empty. */
  dirs: string[];
  /**
   * Paths whose backup stayed in the library when the mod that replaced them left the game (a hand copy
   * of a mod that is off now). Undo deploy puts them back; a later deploy of the path takes them over.
   */
  keptBackups?: string[];
}

export interface Conflict {
  path: string;
  winner: string;
  losers: string[];
}

export interface Desired {
  rel: string;
  mod: ModInfo | undefined;
  src: string;
  /** Content for generated files. */
  content?: string;
}

export interface Plan {
  method: "link" | "copy";
  desired: Desired[];
  conflicts: Conflict[];
  /** Entries in the current manifest that will be removed. */
  stale: ManifestEntry[];
  /** Files to add or replace. */
  add: Desired[];
  vortex: boolean;
}

/** "copied": another file with the same bytes took the deployed one's place (REDnode's swap copies an archive in); deploy puts EDGEdeck's back without asking. */
export type ChangeKind = "changed" | "missing" | "sourceMissing" | "copied";

export interface Change {
  entry: ManifestEntry;
  kind: ChangeKind;
}

export type Decision = "keep" | "restore";

function key(rel: string): string {
  return rel.toLowerCase();
}

function gameFile(gamePath: string, rel: string): string {
  return path.join(gamePath, ...rel.split("/"));
}

function identity(file: string): { ino: string; size: number; mtimeMs: number; nlink: number } | undefined {
  try {
    const st = fs.statSync(file, { bigint: true });
    return { ino: st.ino.toString(), size: Number(st.size), mtimeMs: Number(st.mtimeMs), nlink: Number(st.nlink) };
  } catch {
    return undefined;
  }
}

export function readManifest(gamePath: string): Manifest | undefined {
  const file = path.join(gamePath, ManifestName);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, "utf8")) as Manifest;
}

function writeManifest(gamePath: string, manifest: Manifest): void {
  fs.writeFileSync(path.join(gamePath, ManifestName), JSON.stringify(manifest, null, 2) + "\n");
}

/**
 * One deploy or undo at a time for a game folder, between every process that runs EDGEdeck (the extension, the
 * command line, the MCP server, another library's EDGEdeck). Each reads the manifest at its start and writes it at its
 * end, so two at once lost one's record (EDGEmobile's report through EDGEweb, 2026-12-28: a REDnode deploy that began
 * before another session's ended wrote a manifest without that session's 97 files). The lock is a small file in the
 * game folder, made with exclusive create; a lock whose process no longer runs, or older than an hour, is taken over.
 */
export const LockName = "edgedeck.deploying.json";

export interface DeployLock {
  pid: number;
  /** Who is deploying, in words: "EDGEdeck in VS Code", "EDGEdeck's command line or assistant server". */
  who: string;
  since: string;
}

/** Another deploy holds the game folder; `holder` says who and since when. */
export class DeployBusy extends Error {
  constructor(public readonly holder: DeployLock) {
    super(`Another deploy is under way in this game folder (${holder.who}, since ${new Date(holder.since).toLocaleTimeString()}). Try again when it has finished.`);
    this.name = "DeployBusy";
  }
}

let deployer = "EDGEdeck";
/** Names this process in the lock, so another one can say who is deploying. */
export function setDeployer(who: string): void {
  deployer = who;
}

const running = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

/**
 * Throws DeployBusy when another process deploys into this game folder now, without taking the lock: for a question
 * asked before a deploy or an undo, whose counts would otherwise be read halfway through the other's work.
 */
export function checkGameFree(gamePath: string): void {
  let held: DeployLock;
  try {
    held = JSON.parse(fs.readFileSync(path.join(gamePath, LockName), "utf8")) as DeployLock;
  } catch {
    return;
  }
  if (typeof held.pid === "number" && running(held.pid) && Date.now() - Date.parse(held.since) < 60 * 60 * 1000) throw new DeployBusy(held);
}

/** Takes the game folder's lock, or throws DeployBusy. Returns the release, which is safe to call twice. */
export function takeGameLock(gamePath: string): () => void {
  const file = path.join(gamePath, LockName);
  for (let tries = 0; tries < 3; tries++) {
    try {
      const fd = fs.openSync(file, "wx");
      const mine: DeployLock = { pid: process.pid, who: deployer, since: new Date().toISOString() };
      try {
        fs.writeSync(fd, JSON.stringify(mine));
      } finally {
        fs.closeSync(fd);
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        try {
          const now = JSON.parse(fs.readFileSync(file, "utf8")) as DeployLock;
          if (now.pid === mine.pid && now.since === mine.since) fs.rmSync(file, { force: true });
        } catch {
          // Gone already, or unreadable: nothing of ours to remove.
        }
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      let held: DeployLock | undefined;
      try {
        held = JSON.parse(fs.readFileSync(file, "utf8")) as DeployLock;
      } catch {
        // Being written this moment, or left half written by a process that died: looked at again below.
      }
      const age = held ? Date.now() - Date.parse(held.since) : NaN;
      if (held && typeof held.pid === "number" && running(held.pid) && age < 60 * 60 * 1000) throw new DeployBusy(held);
      if (!held && tries === 0) continue; // A moment for a lock being written.
      fs.rmSync(file, { force: true });
    }
  }
  throw new Error(`EDGEdeck could not take ${file}. Another program may be holding it.`);
}

export function vortexManages(gamePath: string): boolean {
  return fs.existsSync(path.join(gamePath, VortexManifestName));
}


/** Hardlinks need the same volume and a filesystem that allows them; test with a canary file. */
export function canHardlink(libraryRoot: string, gamePath: string): boolean {
  try {
    if (fs.statSync(libraryRoot).dev !== fs.statSync(gamePath).dev) return false;
    const canary = path.join(gamePath, "__edgedeck_canary.tmp");
    const link = canary + ".link";
    fs.writeFileSync(canary, "x");
    try {
      fs.linkSync(canary, link);
      return true;
    } finally {
      fs.rmSync(link, { force: true });
      fs.rmSync(canary, { force: true });
    }
  } catch {
    return false;
  }
}

/** Hardlink tests by library and game folder: the canary costs a write, and plan() runs on every refresh. */
const hardlinkable = new Map<string, boolean>();

/**
 * How to deploy: hardlinks when the library and the game share a drive that allows them, else copies.
 * Decided again on every plan, so a library moved onto (or off) the game's drive switches method; the
 * files deployed the other way are then redone (see plan). A manifest that says "link" on the same
 * drive needs no new test.
 */
export function deployMethod(libraryRoot: string, gamePath: string, current?: Manifest["method"]): Manifest["method"] {
  try {
    if (fs.statSync(libraryRoot).dev !== fs.statSync(gamePath).dev) return "copy";
  } catch {
    return current ?? "copy";
  }
  if (current === "link") return "link";
  const k = `${path.resolve(libraryRoot).toLowerCase()}|${path.resolve(gamePath).toLowerCase()}`;
  if (!hardlinkable.has(k)) hardlinkable.set(k, canHardlink(libraryRoot, gamePath));
  return hardlinkable.get(k) ? "link" : "copy";
}

/** Whether a deployed file was put in the other way than the method now (a moved library). */
function otherMethod(entry: ManifestEntry, method: Manifest["method"]): boolean {
  return (method === "link") !== !!entry.ino;
}

/** Whether the library file behind a deployed entry was replaced since the deploy (a rebuilt mod). */
function sourceReplaced(entry: ManifestEntry, method: Manifest["method"], d: Desired): boolean {
  if (d.content !== undefined) return false;
  const src = identity(d.src);
  if (!src) return false;
  if (method === "link" && entry.ino) return src.ino !== entry.ino;
  return src.size !== entry.size || Math.abs(src.mtimeMs - entry.mtimeMs) >= 2000;
}

/**
 * Whether a deployed file is still the one EDGEdeck put there. Each entry is judged by how it was put
 * in (an inode means a hardlink), since a moved library leaves both kinds in one manifest for a while.
 * A file that is not the deployed one but has the library file's bytes is "copied", not "changed":
 * REDnode's swap (REDcode's Pack and Play) copies an archive over the deployed one (EDGEdeck #13).
 */
function stillOurs(entry: ManifestEntry, libraryRoot: string, gamePath: string): ChangeKind | "ok" {
  const file = gameFile(gamePath, entry.path);
  const id = identity(file);
  if (!id) return "missing";
  if (entry.ino) {
    if (id.ino !== entry.ino) return sameAsLibrary(entry, libraryRoot, file, id) ? "copied" : "changed";
    if (id.nlink < 2 && entry.mod !== Generated) return "sourceMissing";
    return "ok";
  }
  if (id.size === entry.size && Math.abs(id.mtimeMs - entry.mtimeMs) < 2000) return "ok";
  return sameAsLibrary(entry, libraryRoot, file, id) ? "copied" : "changed";
}

/** Byte comparisons by both files' identities: stillOurs runs on every refresh until the next deploy. */
const sameBytesSeen = new Map<string, boolean>();

/** Whether a game file has the same bytes as the library file its entry was deployed from: size, then content. */
function sameAsLibrary(entry: ManifestEntry, libraryRoot: string, file: string, id: { ino: string; size: number; mtimeMs: number }): boolean {
  if (entry.mod === Generated) return false;
  const src = path.join(libraryFolder(libraryRoot), entry.mod, ...entry.path.split("/"));
  const srcId = identity(src);
  if (!srcId || srcId.size !== id.size) return false;
  const k = [file, id.ino, id.size, id.mtimeMs, src, srcId.ino, srcId.mtimeMs].join("|");
  let same = sameBytesSeen.get(k);
  if (same === undefined) {
    same = sameBytes(file, src);
    if (sameBytesSeen.size > 1000) sameBytesSeen.clear();
    sameBytesSeen.set(k, same);
  }
  return same;
}


/** Whether a file EDGEdeck generates says something other than it should (or is missing). */
function generatedDiffers(file: string, content: string): boolean {
  try {
    return fs.readFileSync(file, "utf8") !== content;
  } catch {
    return true;
  }
}

/** What the enabled mods want in the game folder, with conflicts resolved by order. */
export function plan(lib: Library, gamePath: string): Plan {
  const manifest = readManifest(gamePath);
  const method = deployMethod(lib.root, gamePath, manifest?.method);
  const desired = new Map<string, Desired>();
  const conflicts = new Map<string, Conflict>();
  for (const mod of lib.mods) {
    if (!mod.enabled) continue;
    for (const rel of mod.files) {
      const k = key(rel);
      const existing = desired.get(k);
      if (existing) {
        const c = conflicts.get(k) ?? { path: rel, winner: existing.mod!.id, losers: [] };
        c.losers.push(mod.id);
        conflicts.set(k, c);
        continue;
      }
      desired.set(k, { rel, mod, src: sourcePath(lib, mod, rel) });
    }
  }
  // modlist.txt: every deployed archive, winners first, in library order.
  const archives = [...desired.values()].filter((d) => d.rel.toLowerCase().startsWith("archive/pc/mod/") && d.rel.toLowerCase().endsWith(".archive"));
  if (archives.length) {
    desired.set(key(ModListPath), { rel: ModListPath, mod: undefined, src: "", content: archives.map((d) => path.basename(d.rel)).join("\r\n") + "\r\n" });
  }
  const current = new Map((manifest?.files ?? []).map((e) => [key(e.path), e]));
  const stale = [...current.values()].filter((e) => {
    const d = desired.get(key(e.path));
    return !d || (d.mod?.id ?? Generated) !== e.mod;
  });
  const add = [...desired.values()].filter((d) => {
    const e = current.get(key(d.rel));
    if (!e || (d.mod?.id ?? Generated) !== e.mod) return true;
    // A file EDGEdeck writes itself (modlist.txt) is due when what it should say has changed.
    if (d.content !== undefined && generatedDiffers(gameFile(gamePath, d.rel), d.content)) return true;
    if (stillOurs(e, lib.root, gamePath) !== "ok") return true;
    // Deployed the other way: the library moved onto or off the game's drive.
    if (d.content === undefined && otherMethod(e, method)) return true;
    return sourceReplaced(e, method, d);
  });
  return { method, desired: [...desired.values()], conflicts: [...conflicts.values()], stale, add, vortex: vortexManages(gamePath) };
}

/** Files in the manifest that no longer match what EDGEdeck deployed. */
export function detectChanges(gamePath: string): Change[] {
  const manifest = readManifest(gamePath);
  if (!manifest) return [];
  const changes: Change[] = [];
  for (const entry of manifest.files) {
    const state = stillOurs(entry, manifest.library, gamePath);
    if (state !== "ok") changes.push({ entry, kind: state });
  }
  return changes;
}

export interface DeployResult {
  linked: number;
  removed: number;
  kept: number;
  backedUp: number;
  /** Hand copies that stayed in the library's backup folder as the mod that replaced them left the game. */
  copiesKept: number;
  method: "link" | "copy";
  skipped: string[];
  /** Every file this deploy put in, replaced or took out, for the report. */
  changes: DeployChange[];
  /** Mods with files in the game after this deploy. */
  modsInGame: number;
  /** Mods that are on but lost files to a mod above them: per loser and winner, how many files. */
  lost: Lost[];
  /** A deploy of one mod: other mods' changes left for the next deploy, as paths. */
  waiting?: number;
}

export interface Lost {
  /** The mod whose files are not in the game. */
  mod: string;
  files: number;
  /** The mod whose files are there instead. */
  winner: string;
}

/** Conflicts turned around: which mods lose how many files to which. */
export function lostFiles(p: Plan): Lost[] {
  const out = new Map<string, Lost>();
  for (const c of p.conflicts) {
    for (const loser of c.losers) {
      const k = `${loser}\0${c.winner}`;
      const l = out.get(k) ?? { mod: loser, files: 0, winner: c.winner };
      l.files++;
      out.set(k, l);
    }
  }
  return [...out.values()];
}

export interface DeployChange {
  /** Path under the game folder, forward slashes. */
  path: string;
  /** Mod id, or "edgedeck" for files EDGEdeck generates. */
  mod: string;
  kind: "added" | "replaced" | "removed";
  /** added: a file already in the game was moved to the backup folder first. removed: that backup went back. */
  backup?: boolean;
  /** removed: the file it had replaced, a hand copy in a mod folder, stayed in the library's backup folder. */
  copyKept?: boolean;
}

/** Mods (not EDGEdeck's own files) a deploy put in or replaced files for. */
export function modsTouched(result: DeployResult): string[] {
  return [...new Set(result.changes.filter((c) => c.kind !== "removed" && c.mod !== Generated).map((c) => c.mod))];
}

/** Mods a deploy took files out for. */
export function modsRemoved(result: DeployResult): string[] {
  return [...new Set(result.changes.filter((c) => c.kind === "removed" && c.mod !== Generated).map((c) => c.mod))];
}

export function deployReportsFolder(root: string): string {
  return path.join(root, "deploys");
}

/** Reports kept in the library's deploys folder; older ones are deleted. */
const KeptReports = 30;

/**
 * A deploy's report as Markdown: what changed, mod by mod, with every path under the game folder.
 * Written to <library>/deploys/<time>.md; returns its path.
 */
export function writeDeployReport(lib: Library, gamePath: string, result: DeployResult, when = new Date()): string {
  const name = (id: string) => (id === Generated ? "EDGEdeck (load order files)" : (() => {
    const m = lib.mods.find((x) => x.id === id);
    return m ? `${m.name}${m.version ? ` ${m.version}` : ""}` : `${id} (no longer in the library)`;
  })());
  const touched = modsTouched(result);
  const lines = [
    `# Deploy ${when.toLocaleString()}`,
    "",
    `Game: \`${gamePath}\``,
    `Method: ${result.method === "link" ? "hardlinks" : "copies"}`,
    `${result.linked} file${result.linked === 1 ? "" : "s"} put in or replaced for ${touched.length} mod${touched.length === 1 ? "" : "s"}, ${result.removed} removed, ${result.kept} already in place. ${result.modsInGame} mod${result.modsInGame === 1 ? "" : "s"} in the game now.`,
  ];
  if (result.backedUp) lines.push(`${result.backedUp} file${result.backedUp === 1 ? "" : "s"} already in the game moved to the library's backup folder to make room; Undo deploy puts ${result.backedUp === 1 ? "it" : "them"} back.`);
  if (result.copiesKept) lines.push(`${result.copiesKept} hand cop${result.copiesKept === 1 ? "y" : "ies"} the removed files had replaced stayed in the library's backup folder, out of the game; Undo deploy puts ${result.copiesKept === 1 ? "it" : "them"} back.`);
  if (!result.changes.length) lines.push("", "Nothing changed: everything was already in place.");
  const byMod = new Map<string, DeployChange[]>();
  for (const c of result.changes) byMod.set(c.mod, [...(byMod.get(c.mod) ?? []), c]);
  const label: Record<DeployChange["kind"], string> = { added: "added", replaced: "replaced", removed: "removed" };
  // Mods by name, EDGEdeck's own files last.
  for (const [id, cs] of [...byMod].sort(([a], [b]) => Number(a === Generated) - Number(b === Generated) || name(a).localeCompare(name(b)))) {
    lines.push("", `## ${name(id)}`, "");
    for (const c of [...cs].sort((a, b) => a.kind.localeCompare(b.kind) || a.path.localeCompare(b.path))) {
      const note = c.copyKept ? " (the hand copy it had replaced stays in the library)" : c.backup ? (c.kind === "removed" ? " (the file it had replaced put back)" : " (the file already there backed up first)") : "";
      lines.push(`- ${label[c.kind]}: \`${c.path}\`${note}`);
    }
  }
  if (result.skipped.length) {
    lines.push("", "## Skipped", "", "Changed in the game folder since the last deploy, so left alone:", "");
    for (const p of result.skipped) lines.push(`- \`${p}\``);
  }
  const folder = deployReportsFolder(lib.root);
  fs.mkdirSync(folder, { recursive: true });
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}_${pad(when.getHours())}-${pad(when.getMinutes())}-${pad(when.getSeconds())}`;
  const file = path.join(folder, `${stamp}.md`);
  fs.writeFileSync(file, lines.join("\n") + "\n");
  const old = fs.readdirSync(folder).filter((f) => f.endsWith(".md")).sort().reverse().slice(KeptReports);
  for (const f of old) fs.rmSync(path.join(folder, f), { force: true });
  return file;
}

function backupPath(lib: Library, rel: string): string {
  return path.join(backupFolder(lib.root), ...rel.split("/"));
}

/**
 * Whether the file an entry replaced stays in the library when the entry leaves the game in a deploy:
 * in the folders only mods use it is a hand copy of a mod, and putting it back would undo the off
 * switch (the owner's choice, 2026-12-16). A game file, or the player's own modlist.txt, goes back.
 */
function keepsCopy(lib: Library, entry: ManifestEntry): boolean {
  return !!entry.backup && entry.mod !== Generated && inModFolder(entry.path) && fs.existsSync(backupPath(lib, entry.path));
}

function removeDeployed(lib: Library, gamePath: string, entry: ManifestEntry, force: boolean, skipped: string[], putBack = true): boolean {
  const target = gameFile(gamePath, entry.path);
  const state = stillOurs(entry, lib.root, gamePath);
  if (state === "changed" && !force) {
    skipped.push(entry.path);
    return false;
  }
  fs.rmSync(target, { force: true });
  if (entry.backup && putBack) {
    const b = backupPath(lib, entry.path);
    if (fs.existsSync(b)) moveFile(b, target);
  }
  return true;
}

function ensureDir(gamePath: string, dir: string, manifest: Manifest): void {
  const rel = path.relative(gamePath, dir).split(path.sep).join("/");
  if (!rel || rel.startsWith("..")) return;
  const parts = rel.split("/");
  for (let i = 1; i <= parts.length; i++) {
    const sub = parts.slice(0, i).join("/");
    const abs = path.join(gamePath, ...parts.slice(0, i));
    if (!fs.existsSync(abs)) {
      fs.mkdirSync(abs);
      if (!manifest.dirs.includes(sub)) manifest.dirs.push(sub);
    }
  }
}

/** Removes the folders EDGEdeck created that are empty now, deepest first, and forgets them. */
function cleanDirs(gamePath: string, manifest: Manifest): void {
  for (const dir of [...manifest.dirs].sort((a, b) => b.length - a.length)) {
    const abs = path.join(gamePath, ...dir.split("/"));
    try {
      if (fs.existsSync(abs) && fs.readdirSync(abs).length === 0) fs.rmdirSync(abs);
    } catch {
      // A folder that will not go is not worth failing over.
    }
  }
  manifest.dirs = manifest.dirs.filter((d) => fs.existsSync(path.join(gamePath, ...d.split("/"))));
}

/**
 * The paths a deploy of one mod covers: the ones it has in the game now and the ones it wins in the
 * plan, and, given the library, the ones its other versions that are off still have in the game, so a
 * new version's deploy takes out what only the old one had (EDGEanim's installRelease). A path where
 * another mod wins over it is not among them; that mod's change waits.
 */
export function modDeployPaths(gamePath: string, p: Plan, id: string, lib?: Library): Set<string> {
  const ids = new Set([id]);
  const me = lib?.mods.find((m) => m.id === id);
  if (lib && me) for (const m of lib.mods) if (m.id !== id && !m.enabled && familyKey(m) === familyKey(me)) ids.add(m.id);
  const paths = new Set((readManifest(gamePath)?.files ?? []).filter((e) => ids.has(e.mod)).map((e) => key(e.path)));
  for (const d of p.desired) if (d.mod?.id === id) paths.add(key(d.rel));
  return paths;
}

/**
 * modlist.txt for the archives in the game: winners first in library order, as `plan` writes it
 * when everything is deployed. Empty when there are none.
 */
function modlistFor(lib: Library, files: ManifestEntry[]): string {
  const rank = new Map(lib.mods.map((m, i) => [m.id, i]));
  const archives = files
    .filter((e) => e.mod !== Generated && e.path.toLowerCase().startsWith("archive/pc/mod/") && e.path.toLowerCase().endsWith(".archive"))
    .sort((a, b) => (rank.get(a.mod) ?? 1e9) - (rank.get(b.mod) ?? 1e9) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return archives.length ? archives.map((e) => path.posix.basename(e.path)).join("\r\n") + "\r\n" : "";
}

/**
 * Deploys the enabled mods. `decisions` answers the "changed in the game folder" question per path:
 * keep (the changed file is copied into the library and becomes the mod's file) or restore.
 *
 * With `only`, deploys that one mod's changes (REDcode's Install): the paths `modDeployPaths` gives,
 * and modlist.txt rewritten for the archives then in the game. Other mods' changes stay waiting,
 * counted in `waiting`, and the manifest stays a true record of the game folder.
 */
export function deploy(lib: Library, gamePath: string, decisions: Map<string, Decision> = new Map(), progress?: (done: number, total: number) => void, gameVersion?: string, only?: string): DeployResult {
  const release = lockedGame(gamePath);
  try {
    const steps = deploySteps(lib, gamePath, decisions, progress, gameVersion, only);
    for (;;) {
      const r = steps.next();
      if (r.done) return r.value;
    }
  } finally {
    release();
  }
}

/** The lock, after the checks that say a folder is no game folder (so their words come first). */
function lockedGame(gamePath: string): () => void {
  if (vortexManages(gamePath) || !isGameFolder(gamePath)) return () => {};
  return takeGameLock(gamePath);
}

/**
 * `deploy`, giving the event loop a turn every 50 ms, so the editor can draw the progress while it runs
 * (the extension: a deploy of thousands of files is otherwise one block of seconds with nothing shown).
 */
export async function deployAsync(lib: Library, gamePath: string, decisions: Map<string, Decision> = new Map(), progress?: (done: number, total: number) => void, gameVersion?: string, only?: string): Promise<DeployResult> {
  const release = lockedGame(gamePath);
  try {
    const steps = deploySteps(lib, gamePath, decisions, progress, gameVersion, only);
    let turn = Date.now();
    for (;;) {
      const r = steps.next();
      if (r.done) return r.value;
      if (Date.now() - turn >= 50) {
        await new Promise((res) => setImmediate(res));
        turn = Date.now();
      }
    }
  } finally {
    release();
  }
}

/** The deploy, one file per step. */
function* deploySteps(lib: Library, gamePath: string, decisions: Map<string, Decision>, progress: ((done: number, total: number) => void) | undefined, gameVersion: string | undefined, only: string | undefined): Generator<void, DeployResult> {
  if (vortexManages(gamePath)) throw new Error("Vortex manages this game folder. Purge in Vortex first (Mods > Purge), then deploy with EDGEdeck.");
  if (!isGameFolder(gamePath)) throw new Error(`${gamePath} does not look like the Cyberpunk 2077 folder (no bin\\x64\\Cyberpunk2077.exe).`);
  const p = plan(lib, gamePath);
  const manifest: Manifest = readManifest(gamePath) ?? { version: 1, library: lib.root, gamePath, method: p.method, time: "", files: [], dirs: [] };
  manifest.library = lib.root;
  // The method can change when the library moved; entries keep how they were put in until redone.
  manifest.method = p.method;
  const result: DeployResult = { linked: 0, removed: 0, kept: 0, backedUp: 0, copiesKept: 0, method: manifest.method, skipped: [], changes: [], modsInGame: 0, lost: lostFiles(p) };
  const entries = new Map(manifest.files.map((e) => [key(e.path), e]));
  const scope = only ? modDeployPaths(gamePath, p, only, lib) : undefined;
  const inScope = (rel: string) => !scope || scope.has(key(rel));
  const stale = p.stale.filter((e) => inScope(e.path) && !(scope && e.mod === Generated));
  const add = p.add.filter((d) => inScope(d.rel) && !(scope && d.content !== undefined));
  if (scope) {
    const waiting = new Set([...p.stale.map((e) => e.path), ...p.add.map((d) => d.rel)].filter((r) => !scope.has(key(r)) && key(r) !== key(ModListPath)).map(key));
    result.waiting = waiting.size;
  }

  // Honour the user's answers: "keep" imports the changed game file into the library first.
  for (const [rel, decision] of decisions) {
    const d = p.desired.find((x) => key(x.rel) === key(rel));
    if (decision === "keep" && d?.mod) {
      fs.copyFileSync(gameFile(gamePath, rel), d.src);
    }
  }

  const total = stale.length + add.length;
  let done = 0;
  // Backups left in the library by an earlier deploy, by path.
  const kept = new Map((manifest.keptBackups ?? []).map((p) => [key(p), p]));
  // Where an older backup goes when the same path needs a new one: never overwritten.
  const displaced = takenOutFolder(lib.root);
  const save = () => {
    manifest.files = [...entries.values()];
    if (kept.size) manifest.keptBackups = [...kept.values()];
    else delete manifest.keptBackups;
    manifest.time = new Date().toISOString();
    if (gameVersion) manifest.gameVersion = gameVersion;
    writeManifest(gamePath, manifest);
  };

  const wanted = new Set(p.desired.map((d) => key(d.rel)));
  const takeOut = (entry: ManifestEntry) => {
    const decided = decisions.get(entry.path);
    // A changed file of a mod that is off or gone, and the player said keep: it stays in the game, no longer EDGEdeck's
    // (it shows as not from EDGEdeck, with Take out). "keep" deleted it before (EDGEweb's run, 2026-12-30). Where another
    // mod takes the path over, "keep" already copied the changed file into that mod's library file above.
    if (decided === "keep" && !wanted.has(key(entry.path)) && stillOurs(entry, lib.root, gamePath) === "changed") {
      entries.delete(key(entry.path));
      return;
    }
    const copyKept = keepsCopy(lib, entry);
    if (removeDeployed(lib, gamePath, entry, decided !== undefined, result.skipped, !copyKept)) {
      entries.delete(key(entry.path));
      result.removed++;
      if (copyKept) {
        kept.set(key(entry.path), entry.path);
        result.copiesKept++;
      }
      result.changes.push({ path: entry.path, mod: entry.mod, kind: "removed", ...(copyKept ? { copyKept: true } : entry.backup ? { backup: true } : {}) });
    }
  };

  const putIn = (d: Desired) => {
    const target = gameFile(gamePath, d.rel);
    const existing = entries.get(key(d.rel));
    let backup = existing?.backup ?? false;
    if (existing) {
      // Our own stale copy, or one the user changed and answered about.
      const state = stillOurs(existing, lib.root, gamePath);
      if (state === "changed" && !decisions.has(d.rel)) {
        result.skipped.push(d.rel);
        return;
      }
      // "ok" here means the library file was replaced (a rebuilt mod), "copied" that a copy with the
      // same bytes took the deployed file's place (a REDnode swap): relink without asking.
      fs.rmSync(target, { force: true });
    } else if (fs.existsSync(target)) {
      // A file we never deployed is in the way: keep it safe, bring it back on undo.
      const b = backupPath(lib, d.rel);
      if (fs.existsSync(b)) moveFile(b, path.join(displaced, ...d.rel.split("/")));
      moveFile(target, b);
      kept.delete(key(d.rel));
      backup = true;
      result.backedUp++;
    } else if (kept.delete(key(d.rel)) && fs.existsSync(backupPath(lib, d.rel))) {
      // The mod is back on: the copy it replaced the first time is this entry's backup again.
      backup = true;
    }
    ensureDir(gamePath, path.dirname(target), manifest);
    if (d.content !== undefined) {
      fs.writeFileSync(target, d.content);
    } else if (manifest.method === "link") {
      fs.linkSync(d.src, target);
    } else {
      fs.copyFileSync(d.src, target);
    }
    const id = identity(target)!;
    const entry: ManifestEntry = { path: d.rel, mod: d.mod?.id ?? Generated, size: id.size, mtimeMs: id.mtimeMs };
    if (manifest.method === "link") entry.ino = id.ino;
    if (backup) entry.backup = true;
    entries.set(key(d.rel), entry);
    result.linked++;
    result.changes.push({ path: d.rel, mod: entry.mod, kind: existing ? "replaced" : "added", ...(backup && !existing ? { backup: true } : {}) });
  };

  try {
    for (const entry of stale) {
      takeOut(entry);
      progress?.(++done, total);
      yield;
    }
    if (stale.length) cleanDirs(gamePath, manifest);
    // A folder a hand copy made is not among EDGEdeck's own: it goes too once its files are out.
    if (result.copiesKept) removeEmptied(gamePath, result.changes.filter((c) => c.copyKept).map((c) => c.path));

    // The record is saved along the way so a deploy killed partway can still be undone, but by the clock, not every
    // 200 files: each save writes the whole record, so saving by count grew with the square of the files (EDGEweb's
    // test 70: 12,000 files took 47 s from the command line).
    let saved = Date.now();
    for (const d of add) {
      putIn(d);
      progress?.(++done, total);
      if (Date.now() - saved >= 2000) {
        save();
        saved = Date.now();
      }
      yield;
    }
  } catch (err) {
    // A file Windows would not let go of: what went in or out so far is recorded, so it can be undone.
    save();
    throw err;
  }

  // One mod's deploy: modlist.txt lists the archives now in the game, not the ones still waiting.
  if (scope) {
    const content = modlistFor(lib, [...entries.values()]);
    const e = entries.get(key(ModListPath));
    if (!content && e) {
      takeOut(e);
      cleanDirs(gamePath, manifest);
    } else if (content && (!e || generatedDiffers(gameFile(gamePath, ModListPath), content))) {
      putIn({ rel: ModListPath, mod: undefined, src: "", content });
    }
  }
  result.kept = (scope ? p.desired.filter((d) => scope.has(key(d.rel))).length : p.desired.length) - result.linked - result.skipped.length;
  if (scope) result.kept = Math.max(0, result.kept);
  save();
  result.modsInGame = new Set(manifest.files.map((e) => e.mod).filter((m) => m !== Generated)).size;
  return result;
}

/**
 * Removes everything in the manifest, restores backups (also the ones kept in the library when their
 * mod went off), deletes the folders EDGEdeck created. `putBack` counts the files that went back.
 */
export function undo(lib: Library, gamePath: string, force = false): { removed: number; putBack: number; skipped: string[] } {
  if (!readManifest(gamePath)) return { removed: 0, putBack: 0, skipped: [] };
  const release = takeGameLock(gamePath);
  try {
    return undoLocked(lib, gamePath, force);
  } finally {
    release();
  }
}

function undoLocked(lib: Library, gamePath: string, force: boolean): { removed: number; putBack: number; skipped: string[] } {
  const manifest = readManifest(gamePath);
  if (!manifest) return { removed: 0, putBack: 0, skipped: [] };
  let putBack = 0;
  const skipped: string[] = [];
  let removed = 0;
  const remaining: ManifestEntry[] = [];
  for (const entry of manifest.files) {
    const had = !!entry.backup && fs.existsSync(backupPath(lib, entry.path));
    if (removeDeployed(lib, gamePath, entry, force, skipped)) {
      removed++;
      if (had) putBack++;
    } else remaining.push(entry);
  }
  for (const rel of manifest.keptBackups ?? []) {
    const b = backupPath(lib, rel);
    const target = gameFile(gamePath, rel);
    // A file put there since stays; the older copy then stays in the library.
    if (!fs.existsSync(b) || fs.existsSync(target)) continue;
    moveFile(b, target);
    putBack++;
  }
  delete manifest.keptBackups;
  cleanDirs(gamePath, manifest);
  if (remaining.length) {
    manifest.files = remaining;
    writeManifest(gamePath, manifest);
  } else {
    fs.rmSync(path.join(gamePath, ManifestName), { force: true });
  }
  return { removed, putBack, skipped };
}

/** Per-mod status text for the list, in plain words. */
export interface PendingChange {
  path: string;
  /** Mod id, or "edgedeck" for generated files. */
  mod: string;
  kind: "add" | "replace" | "restore" | "relink" | "remove";
  /** Plain words. */
  detail: string;
  /** For replace: the mod id whose file goes away. */
  prevMod?: string;
}

/** Every file the next deploy would touch, with the reason. A replaced path is one row. */
export function pendingChanges(lib: Library, gamePath: string, p: Plan): PendingChange[] {
  const manifest = readManifest(gamePath);
  const current = new Map((manifest?.files ?? []).map((e) => [key(e.path), e]));
  const desired = new Map(p.desired.map((d) => [key(d.rel), d]));
  const out: PendingChange[] = [];
  for (const d of p.add) {
    const id = d.mod?.id ?? Generated;
    const e = current.get(key(d.rel));
    if (!e) out.push({ path: d.rel, mod: id, kind: "add", detail: d.content !== undefined ? "generated by EDGEdeck" : "new in the game folder" });
    else if (e.mod !== id) out.push({ path: d.rel, mod: id, kind: "replace", detail: "takes over the path from", prevMod: e.mod });
    else {
      const st = stillOurs(e, lib.root, gamePath);
      if (st === "missing") out.push({ path: d.rel, mod: id, kind: "restore", detail: "missing from the game folder" });
      else if (st === "copied") out.push({ path: d.rel, mod: id, kind: "relink", detail: "copied over in the game folder with the same bytes (a REDnode swap); EDGEdeck's file goes back" });
      else if (st === "changed") out.push({ path: d.rel, mod: id, kind: "restore", detail: "changed in the game folder; deploy asks whether to keep it" });
      else if (d.content === undefined && otherMethod(e, p.method)) out.push({ path: d.rel, mod: id, kind: "relink", detail: p.method === "link" ? "the library is on the game's drive now: a hardlink instead of a copy" : "the library is on another drive now: a copy instead of a hardlink" });
      else out.push({ path: d.rel, mod: id, kind: "relink", detail: d.content !== undefined ? "the generated content changed (load order)" : "the library file was replaced (new version or rebuild)" });
    }
  }
  for (const e of p.stale) {
    if (desired.has(key(e.path))) continue; // Shown as the replace row above.
    const mod = lib.mods.find((m) => m.id === e.mod);
    const why = e.mod === Generated ? "no archives left to list" : !mod ? "the mod was removed from the library" : !mod.enabled ? "the mod is off" : "the mod no longer has this file";
    // The deploy skips a changed file until asked, so the list says so too (EDGEweb's run, 2026-12-30: "remove" here, skipped there).
    const changed = e.mod !== Generated && stillOurs(e, lib.root, gamePath) === "changed";
    out.push({ path: e.path, mod: e.mod, kind: "remove", detail: changed ? `${why}, but the file changed in the game folder since the deploy; deploy asks whether to keep it in the game or take it out` : why });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export function modStatus(lib: Library, gamePath: string, mod: ModInfo, p: Plan, manifest: Manifest | undefined, changes: Change[]): string {
  const deployedFiles = new Set((manifest?.files ?? []).filter((e) => e.mod === mod.id).map((e) => key(e.path)));
  const changed = changes.some((c) => c.entry.mod === mod.id && c.kind === "changed");
  const conflicts = p.conflicts.filter((c) => c.winner === mod.id || c.losers.includes(mod.id)).length;
  const parts: string[] = [];
  if (!mod.enabled) parts.push(deployedFiles.size ? "off, still deployed" : "off");
  else if (changed) parts.push("changed in game folder");
  else if (deployedFiles.size === 0) parts.push("not deployed yet");
  else if (p.add.some((d) => d.mod?.id === mod.id)) parts.push("changed, deploy again");
  else parts.push("deployed");
  if (conflicts) parts.push(`${conflicts} conflict${conflicts === 1 ? "" : "s"}`);
  return parts.join(", ");
}
