// The verbs: what the command line and the MCP server do, over the same core as the extension.
// Each verb returns a JSON-able result and a one-line text for humans, so the two front ends
// stay identical and an assistant sees exactly what a script would.

import fs from "./fsx";
import * as os from "node:os";
import * as path from "node:path";
import { classify, rednodeManifest } from "./classifier";
import { droppedAppHalves, familyOf, renameFamily, settleNewVersion, versionFrom } from "./families";
import { activeFiles, defaultChoices, findFomodRoot, resolveFomod, type FomodConfig, type StepChoice, type Warning } from "./fomod";
import { finishFomodAdd, prepareFomodAdd } from "./fomodAdd";
import { deploy, detectChanges, modStatus, modsTouched, writeDeployReport, pendingChanges, plan, readManifest, setDeployer, undo, type Decision, type Lost } from "./deploy";
import { findSevenZip, removeTemp, unpackOrCopy } from "./extract";
import { checkFrameworks, frameworkSummary } from "./frameworks";
import { FolderListings, strays, unknownInGame } from "./handPlaced";
import { findGame, gameRunning, gameVersion, isGameFolder } from "./game";
import { addMod, defaultLibraryPath, keepDownload, loadLibrary, modFolder, moveMod, removeMod, saveLibrary, saveMod, type Library, type ModInfo } from "./library";
import { activeLoadout, importLoadout, listLoadouts, makeActive, saveLoadout } from "./loadouts";
import { findProjectFile, installProject, sameNameMod, type BesideHow } from "./project";
import { modPageUrl } from "./nexus";
import { vscodeSetting } from "./vscodeSettings";
import { deployedRedmodPackages, deployRedmod, enabledRedmodPackages } from "./redmod";
import { declaredNeeds, loadRequirements, saveRequirements, walkRequirements, walkSummary, walkText } from "./requirements";
import { filesText, formatBytes, librarySize, modSize } from "./sizes";
import { importFromVortex, listVortexMods } from "./vortex";

/** Projects whose files lost to another mod, in words: the game is not running the build just packed. */
function lostProjectsText(lib: Library, lost: Lost[]): string {
  const lines = lost.flatMap((l) => {
    const mod = lib.mods.find((m) => m.id === l.mod);
    return mod?.source.type === "project" ? [`the game still has ${l.winner} for ${l.files} file(s), not the project ${l.mod} (move ${l.mod} up to let it win)`] : [];
  });
  return lines.length ? `; ${lines.join("; ")}` : "";
}

export interface Session {
  lib: Library;
  libraryRoot: string;
  game: string;
  sevenZa?: string;
}

export interface Verb<T = unknown> {
  data: T;
  text: string;
}

const DefaultGame = "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Cyberpunk 2077";

/** Opens the library and settles the game folder the way the extension does: given, remembered, found, default. */
/** Without --library or --game, the extension's own settings in VS Code are used when set (#20), as the extension does. */
export function openSession(opts: { library?: string; game?: string; extensionRoot: string }): Session {
  setDeployer("EDGEdeck's command line or assistant server");
  const libraryRoot = opts.library ?? vscodeSetting("edgedeck.libraryPath") ?? defaultLibraryPath();
  const lib = loadLibrary(libraryRoot, opts.game ?? "");
  const remembered = lib.info.gamePath && isGameFolder(lib.info.gamePath) ? lib.info.gamePath : undefined;
  const game = opts.game ?? vscodeSetting("edgedeck.gamePath") ?? remembered ?? findGame() ?? DefaultGame;
  if (opts.game && lib.info.gamePath !== opts.game) {
    lib.info.gamePath = opts.game;
    saveLibrary(lib);
  }
  return { lib, libraryRoot, game, sevenZa: findSevenZip(opts.extensionRoot) };
}

function find(s: Session, id: string): ModInfo {
  const mod = s.lib.mods.find((m) => m.id === id);
  if (!mod) throw new Error(`no mod with id ${id}; see list`);
  return mod;
}

function gameReady(s: Session): void {
  if (!isGameFolder(s.game)) throw new Error(`${s.game} does not look like the Cyberpunk 2077 folder (no bin\\x64\\Cyberpunk2077.exe). Pass --game or set it in EDGEdeck.`);
}

function fomodWarning(w: Warning): string {
  const where = [w.step, w.group, w.plugin].filter(Boolean).join(" / ");
  return `${w.kind === "new" ? "new since the last install" : w.kind === "gone" ? "no longer in the installer" : "now needs a choice"}: ${where}`;
}

/** What the installer asks, one line per visible group, for the caller to answer with fomodChoices. */
function fomodQuestions(cfg: FomodConfig, root: string, ctx: { activeFiles: Set<string> }, why: string, warnings: Warning[]): string {
  const visible = resolveFomod(cfg, root, defaultChoices(cfg, ctx), ctx).visibleSteps;
  const lines = cfg.steps.filter((st) => visible.includes(st.name)).flatMap((st) => st.groups.map((g) => `${st.name} / ${g.name} (${g.type}): ${g.plugins.map((p) => p.name).join(", ")}`));
  const warn = warnings.length ? `\nChanges to look at:\n${warnings.map(fomodWarning).join("\n")}` : "";
  return `This mod has an installer (FOMOD) and ${why}. Its options:\n${lines.join("\n")}${warn}\nCall again with fomodChoices: one entry { step, group, plugins } per group above.`;
}

/** Adds a FOMOD: the given choices, or the family's saved ones when they still fit; otherwise it throws the questions. */
function addFomod(s: Session, source: string, isFile: boolean, name: string | undefined, folder: string, given?: StepChoice[]): Verb {
  const lib = s.lib;
  const p = prepareFomodAdd(lib, { source, folder, isFile, name });
  if (given) {
    // A step or group the installer lacks would be dropped without a word: refuse it instead.
    const unknown = given.filter((c) => !p.cfg.steps.some((st) => st.name === c.step && st.groups.some((g) => g.name === c.group)));
    if (unknown.length) {
      const ctx = { activeFiles: activeFiles(lib) };
      throw new Error(`fomodChoices names steps or groups this installer does not have: ${unknown.map((c) => `${c.step} / ${c.group}`).join(", ")}.\n${fomodQuestions(p.cfg, p.root, ctx, "the choices given do not match it", [])}`);
    }
  }
  let choices = given;
  let from: "edgedeck" | "vortex" | "inferred" = "edgedeck";
  if (!choices) {
    const ctx = { activeFiles: activeFiles(lib) };
    if (!p.record) throw new Error(fomodQuestions(p.cfg, p.root, ctx, "nothing is saved for it yet", []));
    if (!p.silent) {
      throw new Error(fomodQuestions(p.cfg, p.root, ctx, p.inferred ? "the earlier choices were only guessed" : "the saved choices no longer fit this version", p.applied.warnings));
    }
    choices = p.applied.choices;
    from = p.record.from;
  }
  const { mod, unplaced, replaced, older } = finishFomodAdd(lib, p, choices, { from });
  const note = p.target ? "; it replaces the files of the same version" : replaced ? `; a new version of ${replaced.name} ${replaced.version}, which is off now` : older ? `; older than ${older.version}, so it is off` : "";
  return { data: { added: { id: mod.id, name: mod.name, version: mod.version, kinds: mod.kinds, files: mod.files.length, enabled: mod.enabled }, replaced: replaced?.id, unplaced }, text: `added ${mod.id} from its installer (${filesText(mod.files.length)}, ${mod.kinds.join(", ")})${note}; ${mod.enabled ? "it is on, " : ""}deploy to put it in the game${unplaced.length ? `; not placed: ${unplaced.join(", ")}` : ""}` };
}

export const verbs = {
  /** Every mod with its status and size, the library totals and the frameworks line. */
  async list(s: Session, largestFirst = false): Promise<Verb> {
    const { lib, game } = s;
    const p = fs.existsSync(game) && isGameFolder(game) ? plan(lib, game) : undefined;
    const manifest = p ? readManifest(game) : undefined;
    const changes = p ? detectChanges(game) : [];
    const rows = lib.mods.map((m) => ({ id: m.id, name: m.name, version: m.version, enabled: m.enabled, kinds: m.kinds, files: m.files.length, bytes: modSize(lib, m).total, status: p ? modStatus(lib, game, m, p, manifest, changes) : "" }));
    const sizes = librarySize(lib);
    const sorted = largestFirst ? [...rows].sort((a, b) => b.bytes - a.bytes) : rows;
    const frameworks = p ? checkFrameworks(lib, await gameVersion(game), manifest) : undefined;
    const fwLine = frameworks && frameworks.frameworks.length && frameworkSummary(frameworks) ? `\nframeworks: ${frameworkSummary(frameworks)}` : "";
    // Files in the game EDGEdeck did not put there: the game loads them whatever the list says.
    const stray = p ? strays(lib, manifest, new FolderListings(game)) : [];
    const unknown = p ? unknownInGame(lib, game, manifest) : [];
    const notFromEdgedeck = { mods: stray.map((x) => ({ family: x.key, name: x.name, on: x.on, files: x.files.length })), other: unknown.map((u) => ({ path: u.path, files: u.files.length })) };
    const strayLine = stray.length || unknown.length ? `\nin the game, not from EDGEdeck: ${[...stray.map((x) => `${x.name} (${filesText(x.files.length)}${x.on ? ", on" : ", off"})`), ...unknown.map((u) => `${u.path} (${filesText(u.files.length)})`)].join(", ")}` : "";
    const text =
      (sorted.map((r) => `${r.enabled ? "[x]" : "[ ]"} ${r.id.padEnd(28)} ${(r.version || "").padEnd(8)} ${formatBytes(r.bytes).padStart(8)}  ${r.kinds.join(",").padEnd(22)} ${r.status}`).join("\n") || "no mods") +
      `\n${formatBytes(sizes.mods)} in mods, ${formatBytes(sizes.downloads)} in kept downloads${sizes.backups ? `, ${formatBytes(sizes.backups)} in deploy backups` : ""}${fwLine}${strayLine}`;
    return { data: { library: s.libraryRoot, game, gameVersion: frameworks?.game, deployedGameVersion: frameworks?.deployed, sizes, mods: sorted, notFromEdgedeck }, text };
  },

  /** One mod in full: files with sizes, where it came from, Nexus data, status and conflicts. */
  mod(s: Session, id: string): Verb {
    const { lib, game } = s;
    const mod = find(s, id);
    const p = isGameFolder(game) ? plan(lib, game) : undefined;
    const status = p ? modStatus(lib, game, mod, p, readManifest(game), detectChanges(game)) : "";
    const sizes = modSize(lib, mod);
    const conflicts = p ? p.conflicts.filter((c) => c.winner === mod.id || c.losers.includes(mod.id)).map((c) => ({ path: c.path, winner: c.winner, losers: c.losers })) : [];
    const data = {
      id: mod.id,
      name: mod.name,
      version: mod.version,
      enabled: mod.enabled,
      kinds: mod.kinds,
      added: mod.added,
      folder: modFolder(lib, mod),
      source: mod.source,
      nexus: mod.nexus,
      status,
      bytes: sizes.total,
      files: mod.files.map((f) => ({ path: f, bytes: sizes.files.get(f) ?? 0 })),
      conflicts,
    };
    const text = `${mod.name} ${mod.version} [${mod.kinds.join(" ")}] ${mod.enabled ? "on" : "off"}${status ? `, ${status}` : ""}; ${filesText(mod.files.length)}, ${formatBytes(sizes.total)}${conflicts.length ? `; ${conflicts.length} conflicts` : ""}\n${mod.files.join("\n")}`;
    return { data, text };
  },

  /** Adds a zip, 7z, rar, a single mod file or a folder. An archive with options needs the option's label. */
  async add(s: Session, source: string, name?: string, option?: string, fomodChoices?: StepChoice[]): Promise<Verb> {
    if (!fs.existsSync(source)) throw new Error(`${source} does not exist`);
    const isFile = fs.statSync(source).isFile();
    // A project folder deploys its packed output, not its sources and test builds (#18).
    const projectFile = isFile ? undefined : findProjectFile(source);
    if (projectFile) {
      const r = this.installProject(s, projectFile);
      return { data: { ...(r.data as object), asProject: projectFile }, text: `${path.basename(source)} is a project (${path.basename(projectFile)}), so its packed output was installed: ${r.text}` };
    }
    const modName = name ?? path.basename(source, isFile ? path.extname(source) : "");
    let folder = source;
    let temp: string | undefined;
    try {
      if (isFile) {
        temp = fs.mkdtempSync(path.join(os.tmpdir(), "edgedeck-verb-"));
        await unpackOrCopy(source, temp, s.sevenZa);
        folder = temp;
      }
      const fomodRoot = findFomodRoot(folder);
      if (fomodRoot) return addFomod(s, source, isFile, name, folder, fomodChoices);
      let c = classify(folder, modName);
      if (c.options) {
        const pick = option ? c.options.find((o) => o.label === option) : undefined;
        if (!pick) throw new Error(`this mod has options: ${c.options.map((o) => o.label).join(", ")}. Say which one`);
        c = classify(pick.folder, modName);
      }
      if (!c.placements.length) throw new Error("nothing in there looks like a Cyberpunk mod file");
      const manifest = rednodeManifest(c.placements);
      // The version as the extension reads it: the package's manifest, else the file or folder name (REDnode-0.98.1).
      const mod = addMod(s.lib, c.placements, { name: name ?? manifest?.name ?? modName, version: manifest?.version ?? versionFrom(path.basename(source)), source: isFile ? { type: "file", path: keepDownload(s.lib, source) } : { type: "folder", path: source } });
      const settled = settleNewVersion(s.lib, mod);
      const dropped = settled.replaced ? droppedAppHalves(settled.replaced, mod) : [];
      const note = settled.replaced ? `; a new version of ${settled.replaced.name} ${settled.replaced.version}, which is off now${dropped.length ? `; it has no ${dropped.join(" and no ")}, which ${settled.replaced.version || "the earlier one"} had, so that part leaves the game at the next deploy` : ""}` : settled.older ? `; older than ${settled.older.version}, so it is off` : "";
      return { data: { added: { id: mod.id, name: mod.name, version: mod.version, kinds: mod.kinds, files: mod.files.length, enabled: mod.enabled }, replaced: settled.replaced?.id, unplaced: c.unplaced }, text: `added ${mod.id} (${filesText(mod.files.length)}, ${mod.kinds.join(", ")})${note}; ${mod.enabled ? "it is on, " : ""}deploy to put it in the game${c.unplaced.length ? `; not placed: ${c.unplaced.join(", ")}` : ""}` };
    } finally {
      if (temp) removeTemp(temp);
    }
  },

  /** Adds a REDcode or WolvenKit project's packed output, or refreshes the mod that follows it, and turns it on. */
  /**
   * `sameName` answers for a mod of the same name that does not follow this project: follow (it
   * follows this project from now on) or version (the project is another version of it, on in its
   * place). Without it, the project is a mod of its own and the text says what it sits beside.
   */
  installProject(s: Session, projectFile: string, sameName?: BesideHow): Verb {
    if (!fs.existsSync(projectFile)) throw new Error(`${projectFile} does not exist`);
    const other = sameNameMod(s.lib, projectFile);
    const before = other && `${other.id}${other.source.type === "project" && other.source.path ? ` (${path.dirname(other.source.path)})` : ""}`;
    const { mod, added, beside } = installProject(s.lib, projectFile, other && sameName ? { mod: other, how: sameName } : undefined);
    const note = beside?.how === "follow" ? `; ${before} follows this project now` : beside ? `; another version of ${before}, on in its place` : other ? `; note: the library also has ${before} under the same name, a separate mod; the one higher in the list wins the files they share (call again with sameName follow or version to settle it)` : "";
    return {
      data: { id: mod.id, name: mod.name, version: mod.version, kinds: mod.kinds, files: mod.files.length, added, sameName: other?.id, beside: beside?.how },
      text: `${added ? "added" : "refreshed"} ${mod.id} from its project (${filesText(mod.files.length)}, ${mod.kinds.join(", ")}); it is on, deploy to put it in the game${note}`,
    };
  },

  turn(s: Session, id: string, on: boolean): Verb {
    const mod = find(s, id);
    mod.enabled = on;
    saveMod(s.lib, mod);
    return { data: { id: mod.id, enabled: mod.enabled }, text: `${mod.id}: ${on ? "on" : "off"}; deploy to apply` };
  },

  move(s: Session, id: string, direction: "up" | "down"): Verb {
    const mod = find(s, id);
    moveMod(s.lib, mod, direction === "up" ? -1 : 1);
    return { data: { order: s.lib.info.order }, text: s.lib.info.order.join("\n") };
  },

  /** A new name in EDGEdeck for a mod and all its versions; an empty name puts the first name back. */
  rename(s: Session, id: string, name: string): Verb {
    const mod = find(s, id);
    const before = familyOf(s.lib, mod).name;
    const fam = renameFamily(s.lib, mod, name);
    return {
      data: { id: mod.id, name: fam.name, versions: fam.mods.map((m) => m.id) },
      text: `${before} is now ${fam.name}${fam.mods.length > 1 ? ` (${fam.mods.length} versions)` : ""}; its files and the game do not change`,
    };
  },

  remove(s: Session, id: string): Verb {
    const mod = find(s, id);
    removeMod(s.lib, mod);
    return { data: { removed: mod.id }, text: `removed ${mod.id} from the library; its deployed files leave on the next deploy` };
  },

  /**
   * Deploys. A file changed outside EDGEdeck is skipped unless named in keep (import it) or restore
   * (overwrite it). With `only` (a mod id), deploys that mod's changes and leaves the rest waiting.
   */
  async deploy(s: Session, keep: string[] = [], restore: string[] = [], only?: string): Promise<Verb> {
    gameReady(s);
    if (gameRunning()) throw new Error("Cyberpunk 2077 is running; it keeps mod files open. Quit the game, then deploy");
    if (only) find(s, only);
    const decisions = new Map<string, Decision>();
    for (const p of keep) decisions.set(p, "keep");
    for (const p of restore) decisions.set(p, "restore");
    const result = deploy(s.lib, s.game, decisions, undefined, await gameVersion(s.game), only);
    const packages = only ? (result.changes.some((c) => c.path.toLowerCase().startsWith("mods/")) ? deployedRedmodPackages(s.lib, s.game) : []) : enabledRedmodPackages(s.lib);
    const redmod = packages.length ? await deployRedmod(s.lib, s.game, undefined, packages) : undefined;
    const report = writeDeployReport(s.lib, s.game, result);
    const text = `deployed${only ? ` ${only} only` : ""} (${result.method}): ${result.linked} added for ${modsTouched(result).length} mod(s), ${result.removed} removed, ${result.kept} unchanged${result.copiesKept ? `, ${result.copiesKept} older hand copies kept in the library` : ""}; ${result.modsInGame} mod(s) in the game; report ${report}${result.skipped.length ? `; skipped (changed in game folder, answer with keep or restore): ${result.skipped.join(", ")}` : ""}${redmod ? `; REDmod: ${redmod.ran ? `${redmod.packages.length} prepared` : redmod.output}` : ""}${result.waiting ? `; ${result.waiting} file(s) of other mods' changes still waiting` : ""}${lostProjectsText(s.lib, result.lost)}`;
    return { data: { ...result, redmod, report }, text };
  },

  undo(s: Session): Verb {
    gameReady(s);
    if (gameRunning()) throw new Error("Cyberpunk 2077 is running; it keeps mod files open. Quit the game, then undo");
    const result = undo(s.lib, s.game);
    return { data: result, text: `undo: ${result.removed} removed${result.putBack ? `, ${result.putBack} put back` : ""}${result.skipped.length ? `; left alone: ${result.skipped.join(", ")}` : ""}` };
  },

  /** Files changed, missing or whose library copy is gone since the last deploy. */
  changes(s: Session): Verb {
    gameReady(s);
    const changes = detectChanges(s.game);
    return { data: { changes }, text: changes.map((c) => `${c.kind.padEnd(14)} ${c.entry.path} (${c.entry.mod})`).join("\n") || "no changes" };
  },

  /** What the next deploy adds, replaces, puts back, relinks or removes, and why. */
  pending(s: Session): Verb {
    gameReady(s);
    const rows = pendingChanges(s.lib, s.game, plan(s.lib, s.game));
    return { data: { pending: rows }, text: rows.map((r) => `${r.kind.padEnd(8)} ${r.path.padEnd(60)} ${r.mod.padEnd(26)} ${r.detail}${r.prevMod ? ` ${r.prevMod}` : ""}`).join("\n") || "nothing to deploy" };
  },

  /** Conflicts by file path. Conflicts inside archives need REDbridge, which the extension runs. */
  conflicts(s: Session): Verb {
    gameReady(s);
    const p = plan(s.lib, s.game);
    return { data: { conflicts: p.conflicts }, text: p.conflicts.map((c) => `${c.path}: ${c.winner} wins over ${c.losers.join(", ")}`).join("\n") || "no conflicts by file path" };
  },

  /** save: a new loadout from the mods' state now. load: make one active (a file is imported first). list: every loadout, the active one marked. */
  loadout(s: Session, action: "save" | "load" | "list", name?: string): Verb {
    if (action === "save") {
      const file = saveLoadout(s.lib, name ?? "loadout");
      return { data: { file }, text: `saved ${file}` };
    }
    if (action === "load") {
      if (!name) throw new Error("loadout load needs a name or file");
      const target = fs.existsSync(name) && name.toLowerCase().endsWith(".json") ? importLoadout(s.lib, name) : name;
      const r = makeActive(s.lib, target);
      return { data: { ...r, active: target }, text: `loadout ${target} active: ${r.on} on, ${r.off} off${r.missing.length ? `; not in the library: ${r.missing.join(", ")}` : ""}; deploy to apply` };
    }
    const active = activeLoadout(s.lib);
    const l = listLoadouts(s.libraryRoot);
    return { data: { loadouts: l, active }, text: l.map((x) => `${x.name === active ? "*" : " "} ${x.name.padEnd(24)} ${String(x.on).padStart(3)} on  ${x.file}`).join("\n") || "no loadouts" };
  },

  /**
   * What a mod needs, down every level, from Nexus (no key needed), and what the library has of
   * each. Changes nothing but the requirements cache. `id` is a mod id or a Nexus mod id.
   */
  async requirements(s: Session, id: string, version?: string): Promise<Verb> {
    const mod = s.lib.mods.find((m) => m.id === id);
    const modId = mod?.source.modId ?? (/^\d+$/.test(id) ? Number(id) : undefined);
    // What an EDGEmods release declares it needs from outside (#25), matched to the library.
    const declared = mod ? declaredNeeds(s.lib, mod) : [];
    const declaredData = declared.map((n) => ({ name: n.name, state: n.state, url: n.url, ...(n.id ? { id: n.id } : {}) }));
    const stateWords = { on: "on", off: "in the library, off", missing: "not in the library", outside: "not checked (not a Nexus page)" } as Record<string, string>;
    const declaredText = declared.length ? `declared needs of ${mod!.name}:\n${declared.map((n) => `  ${n.name}: ${stateWords[n.state] ?? n.state}${n.state === "missing" ? ` (${n.url})` : ""}`).join("\n")}` : "";
    if (!modId) {
      if (!declared.length) throw new Error(mod ? `${id} has no Nexus id, so Nexus cannot say what it needs` : `no mod with id ${id}; see list (a Nexus mod id works too)`);
      const unmet = declared.filter((n) => n.state === "off" || n.state === "missing");
      return { data: { id, name: mod!.name, declared: declaredData }, text: `${declaredText}\n${unmet.length ? `${mod!.name} lacks ${unmet.map((n) => n.name).join(", ")}: turn ${unmet.length === 1 ? "it" : "them"} on, or add ${unmet.length === 1 ? "it" : "them"}, then deploy.` : `${mod!.name} has everything it declares.`}` };
    }
    const cache = loadRequirements(s.libraryRoot);
    const walk = await walkRequirements(s.lib, cache, [modId], s.game, { force: true, version });
    saveRequirements(s.libraryRoot, cache);
    const name = mod?.name ?? walk.roots[0]?.name ?? `Nexus mod ${modId}`;
    const summary = walkSummary(name, walk);
    const data = {
      modId,
      name,
      missing: walk.items.filter((i) => i.state === "missing").map((i) => ({ modId: i.modId, name: i.name, neededBy: i.neededBy, page: modPageUrl(i.modId) })),
      off: walk.items.filter((i) => i.state === "off").map((i) => ({ modId: i.modId, name: i.name, neededBy: i.neededBy })),
      outside: walk.outside,
      dlc: walk.dlc,
      unknown: walk.unknown,
      tree: Object.fromEntries([...walk.tree].map(([k, v]) => [k, { name: v.name, needs: v.nexus.map((q) => (q.external ? { name: q.name, url: q.url } : { modId: q.modId, name: q.name })), dlc: v.dlc }])),
    };
    const tail = summary || (walk.unknown.includes(modId) ? "Nexus does not know this mod." : `${name} has everything it needs.`);
    const getHint = walk.items.some((i) => i.state === "missing") ? " Mods not in the library come from Nexus: in the EDGEdeck extension, Check requirements gets them (the frameworks from GitHub)." : "";
    return { data: declared.length ? { ...data, declared: declaredData } : data, text: `${walkText(s.lib, walk)}\n${tail}${getHint}${declaredText ? `\n${declaredText}` : ""}` };
  },

  vortex(s: Session, action: "list" | "import", staging?: string): Verb {
    const mods = listVortexMods(s.game, staging);
    if (action === "import") {
      const r = importFromVortex(s.lib, mods);
      return { data: r, text: `imported ${r.added.length}, skipped ${r.skipped.length}${r.skipped.length ? `: ${r.skipped.map((x) => `${x.name} (${x.reason})`).join(", ")}` : ""}` };
    }
    return { data: { mods }, text: mods.map((m) => `${m.deployed ? "[x]" : "[ ]"} ${m.name} ${m.version} (${filesText(m.files)})`).join("\n") || "no Vortex mods found" };
  },
};
