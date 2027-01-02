// Exercises the core end to end against a fake game folder in a temp directory: classify sample
// mod layouts, add them to a library, deploy (hardlinks), detect a change made outside EDGEdeck,
// undo, and import from a Vortex staging folder if one exists on this machine (read-only).
//   node scripts/smoke.mjs            after npm run build
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../dist/core.js");
const root = path.resolve(import.meta.dirname, "..");
const sevenZa = core.findSevenZip(root);
assert.ok(sevenZa, "7za.exe not found; run npm run build");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "edgedeck-smoke-"));
const game = path.join(tmp, "game");
const libRoot = path.join(tmp, "lib");
const src = path.join(tmp, "src");
fs.mkdirSync(path.join(game, "bin", "x64"), { recursive: true });
fs.writeFileSync(path.join(game, "bin", "x64", "Cyberpunk2077.exe"), "not really");
fs.mkdirSync(path.join(game, "archive", "pc", "mod"), { recursive: true });
fs.mkdirSync(path.join(game, "r6", "scripts"), { recursive: true });
fs.writeFileSync(path.join(game, "r6", "scripts", "UserOwn.reds"), "// the user's own file");

const write = (p, content = p) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
};
const zip = (name, folder) => {
  const file = path.join(tmp, name);
  execFileSync(sevenZa, ["a", "-tzip", file, path.join(folder, "*")], { stdio: "ignore" });
  return file;
};

// Sample mods in the layouts Nexus actually ships.
write(path.join(src, "bare", "CoolMod.archive"));
write(path.join(src, "bare", "readme.txt"));
write(path.join(src, "rooted", "archive", "pc", "mod", "Rooted.archive"));
write(path.join(src, "rooted", "archive", "pc", "mod", "Rooted.archive.xl"));
write(path.join(src, "rooted", "r6", "scripts", "Rooted", "Rooted.reds"));
write(path.join(src, "rooted", "r6", "tweaks", "Rooted", "rooted.yaml"));
write(path.join(src, "cet", "MyCetMod", "init.lua"));
write(path.join(src, "cet", "MyCetMod", "data", "x.json"));
write(path.join(src, "options", "Option A", "Thing.archive"));
write(path.join(src, "options", "Option B", "Thing.archive"));
write(path.join(src, "conflict", "archive", "pc", "mod", "CoolMod.archive"), "other content");
write(path.join(src, "loose", "Loose.reds"));
write(path.join(src, "red4ext", "red4ext", "plugins", "Plug", "Plug.dll"));
write(path.join(src, "redmod", "MyRedmod", "info.json"), '{"name":"MyRedmod"}');
write(path.join(src, "redmod", "MyRedmod", "archives", "x.archive"));
write(path.join(src, "framework", "bin", "x64", "winmm.dll"));
write(path.join(src, "framework", "red4ext", "RED4ext.dll"));
write(path.join(src, "rednode", "edgebuilder", "rednode-app.json"), '{"id":"edgebuilder","name":"EDGEbuilder","entry":"index.html","main":"mod.mjs"}');
write(path.join(src, "rednode", "edgebuilder", "index.html"));
write(path.join(src, "rednode", "edgebuilder", "mod.mjs"));
write(path.join(src, "rednode", "edgebuilder", "node_modules", "dep", "index.js"));
write(path.join(src, "rednode-rooted", "red4ext", "plugins", "REDnode", "apps", "coords", "rednode-app.json"), '{"id":"coords"}');
write(path.join(src, "rednode-rooted", "red4ext", "plugins", "REDnode", "apps", "coords", "index.html"));
// An EDGEmobile phone app, both halves (the EDGEphone tutorial's StreetLog-0.1.0.zip), and the phone page alone, loose.
for (const [rel, text] of [["apps/street-log/rednode-app.json", '{"id":"street-log","name":"Street Log","version":"0.1.0"}'], ["apps/street-log/mod.mjs"], ["mobile-apps/street-log/mobile-app.json", '{"id":"street-log","name":"Street Log","version":"0.1.0","package":"street-log"}'], ["mobile-apps/street-log/index.html"], ["mobile-apps/street-log/app.js"]]) {
  write(path.join(src, "phone-app", "red4ext", "plugins", "REDnode", ...rel.split("/")), text);
}
write(path.join(src, "phone-page", "StreetLog", "mobile-app.json"), '{"id":"street-log","name":"Street Log","version":"0.1.1"}');
write(path.join(src, "phone-page", "StreetLog", "index.html"));
write(path.join(src, "rednode-itself", "red4ext", "plugins", "REDnode", "REDnode.dll"));
write(path.join(src, "rednode-itself", "red4ext", "plugins", "REDnode", "host", "REDnode-overlay.exe"));
// HUD Painter's layout (Nexus 14935): Codeware storage JSON beside the usual folders; plus an r6 folder
// EDGEdeck has no rule for, the game's own r6/cache, and a CET mod with a folder named r6 inside.
write(path.join(src, "storages", "r6", "scripts", "HUDPainter", "HUDPainter.reds"));
write(path.join(src, "storages", "r6", "storages", "HUDPainter", "DEFAULT.json"), "{}");
write(path.join(src, "storages", "r6", "storages", "RedscriptConfigFramework", "RedFunctions.card.json"), "{}");
write(path.join(src, "storages", "r6", "somethingnew", "Thing", "data.json"), "{}");
write(path.join(src, "storages", "r6", "somethingnew", "Thing", "readme.txt"));
write(path.join(src, "storages", "r6", "cache", "modded", "x.redscripts"));
write(path.join(src, "cet-r6", "CetR6", "init.lua"));
write(path.join(src, "cet-r6", "CetR6", "r6", "data", "x.json"), "{}");

const cls = (folder, name) => core.classify(path.join(src, folder), name);
let c = cls("bare", "Bare");
assert.deepEqual(c.placements.map((p) => p.to), ["archive/pc/mod/CoolMod.archive"]);
assert.deepEqual(c.ignored, ["readme.txt"]);
c = cls("rooted", "Rooted");
assert.equal(c.placements.length, 4);
assert.deepEqual([...c.kinds].sort(), ["archive", "reds", "tweak", "xl"]);
c = cls("cet", "Cet");
assert.deepEqual(c.placements.map((p) => p.to).sort(), ["bin/x64/plugins/cyber_engine_tweaks/mods/MyCetMod/data/x.json", "bin/x64/plugins/cyber_engine_tweaks/mods/MyCetMod/init.lua"]);
c = cls("options", "Options");
assert.deepEqual(c.options.map((o) => o.label), ["Option A", "Option B"]);
c = core.classify(c.options[1].folder, "Options");
assert.deepEqual(c.placements.map((p) => p.to), ["archive/pc/mod/Thing.archive"]);
c = cls("rednode", "EDGEbuilder 0.1");
assert.deepEqual(c.kinds, ["rednode"]);
assert.deepEqual(c.placements.map((p) => p.to).sort(), [
  "red4ext/plugins/REDnode/apps/edgebuilder/index.html",
  "red4ext/plugins/REDnode/apps/edgebuilder/mod.mjs",
  "red4ext/plugins/REDnode/apps/edgebuilder/node_modules/dep/index.js",
  "red4ext/plugins/REDnode/apps/edgebuilder/rednode-app.json",
], "a loose REDnode package goes into REDnode's apps folder under its manifest id");
c = cls("rednode-rooted", "Coords");
assert.deepEqual(c.kinds, ["rednode"]);
assert.ok(c.placements.every((p) => p.to.startsWith("red4ext/plugins/REDnode/apps/coords/")));
c = cls("phone-app", "StreetLog-0.1.0");
assert.deepEqual(c.kinds, ["rednode"], "a phone app's two halves are a REDnode app, not a framework");
assert.equal(c.placements.length, 5);
assert.deepEqual(core.rednodeManifest(c.placements), { id: "street-log", name: "Street Log", version: "0.1.0" });
assert.equal(core.rednodePackageId({ files: c.placements.map((p) => p.to) }), "street-log");
c = cls("phone-page", "StreetLog page");
assert.deepEqual(c.kinds, ["rednode"]);
assert.deepEqual(c.placements.map((p) => p.to).sort(), ["red4ext/plugins/REDnode/mobile-apps/street-log/index.html", "red4ext/plugins/REDnode/mobile-apps/street-log/mobile-app.json"], "a loose phone page goes into mobile-apps under its id");
assert.deepEqual(core.rednodeManifest(c.placements), { id: "street-log", name: "Street Log", version: "0.1.1" });
assert.equal(core.rednodePackageId({ files: c.placements.map((p) => p.to) }), "street-log", "the page alone is the same family");
{
  const both = { files: cls("phone-app", "StreetLog").placements.map((p) => p.to) };
  const page = { files: c.placements.map((p) => p.to) };
  assert.deepEqual(core.droppedAppHalves(both, page), ["REDnode package"], "a page-only version drops the package");
  assert.deepEqual(core.droppedAppHalves(page, both), []);
  assert.deepEqual(core.droppedAppHalves({ files: ["r6/scripts/a.reds"] }, page), [], "not an app: nothing said");
}
assert.equal(core.singleRednodeApp(["red4ext/plugins/REDnode/apps/a/rednode-app.json", "red4ext/plugins/REDnode/mobile-apps/b/mobile-app.json"]), undefined, "two ids are not one app");
c = cls("rednode-itself", "REDnode");
assert.deepEqual(c.kinds, ["framework"], "REDnode itself is a framework, not a package");
c = cls("loose", "Loose");
assert.deepEqual(c.placements.map((p) => p.to), ["r6/scripts/Loose/Loose.reds"]);
c = cls("red4ext", "Plug");
assert.deepEqual(c.placements.map((p) => p.to), ["red4ext/plugins/Plug/Plug.dll"]);
c = cls("redmod", "MyRedmod");
assert.deepEqual(c.placements.map((p) => p.to).sort(), ["mods/MyRedmod/archives/x.archive", "mods/MyRedmod/info.json"]);
c = cls("framework", "RED4ext");
assert.deepEqual(c.kinds, ["framework"]);
c = cls("storages", "HUD Painter");
assert.deepEqual(c.placements.map((p) => p.to).sort(), [
  "r6/scripts/HUDPainter/HUDPainter.reds",
  "r6/somethingnew/Thing/data.json",
  "r6/storages/HUDPainter/DEFAULT.json",
  "r6/storages/RedscriptConfigFramework/RedFunctions.card.json",
], "files under r6 go where their path says, Codeware's storages included");
assert.equal(c.placements.find((p) => p.to.endsWith("DEFAULT.json")).kind, "config");
assert.deepEqual(c.unplaced.map((u) => u.split(path.sep).join("/")), ["r6/cache/modded/x.redscripts"], "never into the game's r6/cache");
assert.deepEqual(c.ignored.map((u) => u.split(path.sep).join("/")), ["r6/somethingnew/Thing/readme.txt"]);
c = cls("cet-r6", "CetR6");
assert.deepEqual(c.placements.map((p) => p.to).sort(), ["bin/x64/plugins/cyber_engine_tweaks/mods/CetR6/init.lua", "bin/x64/plugins/cyber_engine_tweaks/mods/CetR6/r6/data/x.json"], "a folder named r6 inside a CET mod stays with it");
console.log("classifier: ok");

// Extract a zip and add from it.
const lib = core.loadLibrary(libRoot, game);
const zipped = zip("rooted.zip", path.join(src, "rooted"));
const extracted = path.join(tmp, "extracted");
await core.extractArchive(zipped, extracted, sevenZa);
// The bundled 7za gone after the extension started (an update removed the old version's folder):
// an installed 7-Zip does it, else the error asks for a reload.
{
  const gone = path.join(tmp, "old-version", "bin", "7za.exe");
  const out = path.join(tmp, "extracted-again");
  const installed = ["ProgramFiles", "ProgramFiles(x86)"].some((v) => process.env[v] && fs.existsSync(path.join(process.env[v], "7-Zip", "7z.exe")));
  if (installed) {
    await core.extractArchive(zipped, out, gone);
    assert.ok(fs.readdirSync(out).length, "an installed 7-Zip unpacks it");
  } else {
    await assert.rejects(core.extractArchive(zipped, out, gone), (e) => e instanceof core.ExtensionReplacedError && /Reload the window/.test(e.message));
  }
  fs.rmSync(out, { recursive: true, force: true });
  console.log(`7za gone: ok (${installed ? "installed 7-Zip used" : "asks for a reload"})`);
}
c = core.classify(extracted, "Rooted");
const rooted = core.addMod(lib, c.placements, { name: "Rooted", version: "1.0", source: { type: "file", path: zipped } });
assert.equal(rooted.files.length, 4);
const bare = core.addMod(lib, cls("bare", "Bare").placements, { name: "Bare", source: { type: "folder" } });
const conflict = core.addMod(lib, cls("conflict", "Conflict").placements, { name: "Conflict", source: { type: "folder" } });
const loose = core.addMod(lib, cls("loose", "Loose").placements, { name: "Loose", source: { type: "folder" } });
assert.ok(fs.existsSync(path.join(libRoot, "library", "rooted", "archive", "pc", "mod", "Rooted.archive")));
console.log("library: ok");

// A folder holding a file another process has open cannot be renamed on Windows (EPERM, the FOMOD
// reinstall's swap, owner's test 32 on 2026-12-04): renameRetrying waits until it is let go.
{
  const held = path.join(tmp, "held-folder");
  fs.mkdirSync(held, { recursive: true });
  const file = path.join(held, "new.archive");
  fs.writeFileSync(file, "x");
  const holder = spawn(process.execPath, ["-e", `const fs=require("fs");const fd=fs.openSync(${JSON.stringify(file)},"r");process.stdout.write("open\\n");setTimeout(()=>fs.closeSync(fd),1000);`]);
  await new Promise((r) => holder.stdout.once("data", r));
  assert.throws(() => fs.renameSync(held, `${held}-plain`), (e) => e.code === "EPERM" || e.code === "EACCES");
  core.renameRetrying(held, `${held}-moved`);
  assert.ok(fs.existsSync(path.join(`${held}-moved`, "new.archive")));
  await new Promise((r) => (holder.exitCode !== null ? r() : holder.once("exit", r)));
  assert.throws(() => core.renameRetrying(path.join(tmp, "no-such-folder"), path.join(tmp, "x"), []), (e) => e.code === "ENOENT");
  console.log("rename while held: ok");
}

// Plan: Bare and Conflict both ship CoolMod.archive; Bare is earlier in the order so it wins.
let p = core.plan(lib, game);
assert.equal(p.conflicts.length, 1);
assert.equal(p.conflicts[0].winner, "bare");
assert.deepEqual(p.conflicts[0].losers, ["conflict"]);
assert.equal(p.method, "link");
const r = core.deploy(lib, game, new Map());
assert.equal(r.linked, 7, `linked ${r.linked}: 4 rooted + 1 bare + 1 loose + modlist`);
assert.equal(r.skipped.length, 0);
// The deploy report: every change listed, mods counted without EDGEdeck's own modlist.txt.
assert.equal(r.changes.length, 7);
assert.ok(r.changes.every((c) => c.kind === "added"));
assert.equal(core.modsTouched(r).length, 3, "rooted, bare, loose");
assert.equal(r.modsInGame, 3);
{
  const report = core.writeDeployReport(lib, game, r);
  const text = fs.readFileSync(report, "utf8");
  assert.ok(text.includes("7 files put in or replaced for 3 mods"), text.split("\n").slice(0, 6).join("\n"));
  assert.ok(text.includes("`archive/pc/mod/modlist.txt`"), "paths listed");
  assert.ok(text.includes("## EDGEdeck (load order files)"));
  console.log("deploy report: ok");
}

// A single .archive file, added on its own, and modlist.txt following on the next deploy.
{
  const loose = path.join(tmp, "loose-add");
  fs.mkdirSync(loose, { recursive: true });
  const file = path.join(loose, "SoloMod.archive");
  fs.writeFileSync(file, "RDAR solo");
  const unpacked = path.join(tmp, "loose-unpacked");
  await core.unpackOrCopy(file, unpacked, sevenZa);
  const c = core.classify(unpacked, "SoloMod");
  assert.deepEqual(c.placements.map((p) => p.to), ["archive/pc/mod/SoloMod.archive"], "a bare .archive goes to archive/pc/mod");
  const before = core.deploy(lib, game);
  const listed = () => fs.readFileSync(path.join(game, ...core.ModListPath.split("/")), "utf8").split("\r\n").filter(Boolean);
  const was = listed();
  const solo = core.addMod(lib, c.placements, { name: "SoloMod", source: { type: "file", path: file } });
  assert.ok(core.plan(lib, game).add.some((d) => d.rel === core.ModListPath), "modlist.txt is due when an archive arrives");
  // The extension's deploy: the same steps, giving the event loop a turn now and then.
  const seen = [];
  const ra = await core.deployAsync(lib, game, new Map(), (done, total) => seen.push(`${done}/${total}`));
  assert.equal(ra.linked, 2, "SoloMod.archive and modlist.txt");
  assert.deepEqual(seen, ["1/2", "2/2"]);
  assert.deepEqual(listed(), [...was, "SoloMod.archive"], "the new archive is in modlist.txt");
  core.removeMod(lib, solo);
  core.deploy(lib, game);
  assert.deepEqual(listed(), was, "and out again when it goes");
  assert.equal(core.plan(lib, game).add.length, 0, "nothing left to do");
  assert.ok(before);
  console.log("single file and modlist: ok");
}

// A deploy that fails partway records what it already put in, so Undo and the next deploy know it.
{
  const half = path.join(tmp, "half-src");
  fs.mkdirSync(half, { recursive: true });
  fs.writeFileSync(path.join(half, "A.reds"), "// a");
  fs.writeFileSync(path.join(half, "B.reds"), "// b");
  const hm = core.addMod(lib, [{ from: path.join(half, "A.reds"), to: "r6/scripts/Half/A.reds", kind: "reds" }, { from: path.join(half, "B.reds"), to: "r6/scripts/Half/B.reds", kind: "reds" }], { name: "Half", source: { type: "file", path: half } });
  const due = core.plan(lib, game).add.filter((d) => d.mod?.id === hm.id);
  assert.equal(due.length, 2);
  const lastSrc = due[1].src;
  const keep = fs.readFileSync(lastSrc);
  fs.rmSync(lastSrc);
  await assert.rejects(core.deployAsync(lib, game), (e) => e.code === "ENOENT");
  const recorded = core.readManifest(game).files.filter((e) => e.mod === hm.id).map((e) => e.path);
  assert.deepEqual(recorded, [due[0].rel], "the file that went in is in the manifest");
  fs.writeFileSync(lastSrc, keep);
  assert.equal(core.deploy(lib, game).backedUp, 0, "no backup of our own file");
  core.removeMod(lib, hm);
  core.deploy(lib, game);
  assert.ok(!fs.existsSync(path.join(game, "r6", "scripts", "Half")), "both out again");
  console.log("deploy failing partway: ok");
}

// Files in the game EDGEdeck did not put there: an off mod's copy, an on mod's older leftovers, and
// folders of no mod; never logs or settings; taken out into the library, nothing deleted.
{
  const src = path.join(tmp, "stray-src");
  const placed = (to) => {
    const from = path.join(src, to);
    write(from, "x");
    return { from, to, kind: "framework" };
  };
  const plug = core.addMod(lib, [placed("red4ext/plugins/Plug/Plug.dll"), placed("red4ext/plugins/Plug/data.txt")], { name: "Plug", source: { type: "folder" }, enabled: false });
  const live = core.addMod(lib, [placed("red4ext/plugins/Live/Live.dll")], { name: "Live", source: { type: "folder" } });
  core.deploy(lib, game);
  const g = (rel) => path.join(game, ...rel.split("/"));
  // Copied by hand: Plug while off, with an older script and its log; Live's older dll and its settings.
  for (const rel of ["red4ext/plugins/Plug/Plug.dll", "red4ext/plugins/Plug/old.reds", "red4ext/plugins/Plug/logs/plug.log", "red4ext/plugins/Live/old.dll", "red4ext/plugins/Live/settings.json", "red4ext/plugins/Stranger/S.dll", "red4ext/plugins/Stranger/readme.txt", "archive/pc/mod/Loose.archive", "mods/.stub"]) write(g(rel), "by hand");
  const s = core.strays(lib, core.readManifest(game), new core.FolderListings(game));
  const by = Object.fromEntries(s.map((x) => [x.name, x]));
  assert.deepEqual(by.Plug?.files, ["red4ext/plugins/Plug/Plug.dll", "red4ext/plugins/Plug/old.reds"], "the off mod's copy and what else is in its folder, not its log");
  assert.equal(by.Plug.on, false);
  assert.deepEqual(by.Live?.files, ["red4ext/plugins/Live/old.dll"], "an on mod's older loadable file, not its settings");
  const u = core.unknownInGame(lib, game, core.readManifest(game)).filter((x) => /Stranger|Loose|stub/.test(x.path));
  assert.deepEqual(u.map((x) => [x.path, x.files.length]), [["archive/pc/mod/Loose.archive", 1], ["red4ext/plugins/Stranger", 2]], "folders of no mod, not dot files");
  // Taken out: moved with their game paths, emptied folders removed, the deployed ones untouched.
  const dest = core.takenOutFolder(lib.root, new Date(2026, 11, 15, 9, 5, 0));
  assert.ok(dest.endsWith(path.join("taken-out", "2026-12-15 09-05-00")));
  const moved = core.moveOutOfGame(game, [...by.Plug.files, ...by.Live.files, ...u.flatMap((x) => x.files)], dest);
  assert.deepEqual([moved.moved, moved.failed], [6, []]);
  assert.ok(fs.existsSync(path.join(dest, "red4ext", "plugins", "Stranger", "S.dll")), "kept in the library");
  assert.ok(!fs.existsSync(g("red4ext/plugins/Stranger")), "its emptied folder gone");
  assert.ok(fs.existsSync(g("red4ext/plugins/Plug/logs/plug.log")), "the log stays");
  assert.ok(fs.existsSync(g("red4ext/plugins/Live/Live.dll")) && fs.existsSync(g("red4ext/plugins/Live/settings.json")), "the deployed file and the settings stay");
  assert.deepEqual(core.strays(lib, core.readManifest(game), new core.FolderListings(game)).map((x) => x.name), [], "nothing left");
  fs.rmSync(g("red4ext/plugins/Plug"), { recursive: true });
  fs.rmSync(g("red4ext/plugins/Live/settings.json"));
  fs.rmSync(g("mods"), { recursive: true });
  core.removeMod(lib, plug);
  core.removeMod(lib, live);
  core.deploy(lib, game);
  assert.ok(!fs.existsSync(g("red4ext/plugins/Live")), "Live out again");

  // REDnode's apps are mods of their own: one copied in by hand, or that REDnode installed, is an
  // entry of its own, whole, and never among REDnode's files, on or off.
  const rn = core.addMod(lib, [placed("red4ext/plugins/REDnode/REDnode.dll"), placed("red4ext/plugins/REDnode/host/main.js")], { name: "REDnode test", source: { type: "folder" } });
  // The hand copy of REDnode itself, in the way of the deploy: backed up, as any file in the way.
  for (const rel of ["REDnode.dll", "host/main.js", "host/old.js", "apps/agent/rednode-app.json", "apps/agent/page.html", "apps/agent/mod.mjs"]) write(g(`red4ext/plugins/REDnode/${rel}`), "by hand");
  assert.equal(core.deploy(lib, game).backedUp, 2);
  const scan = () => {
    const m = core.readManifest(game);
    return { mod: core.strays(lib, m, new core.FolderListings(game)).find((x) => x.name === "REDnode test"), apps: core.unknownInGame(lib, game, m).filter((x) => /rednode/i.test(x.path)).map((x) => [x.path, x.files.length]) };
  };
  const agent = [["red4ext/plugins/REDnode/apps/agent", 3]];
  assert.deepEqual([scan().mod?.files, scan().apps], [["red4ext/plugins/REDnode/host/old.js"], agent], "on: REDnode's old file; the app whole, by itself");
  // An app only an older REDnode in the library has is still a thing of its own.
  const rnOld = core.addMod(lib, [placed("red4ext/plugins/REDnode/REDnode.dll"), placed("red4ext/plugins/REDnode/apps/agent/mod.mjs")], { name: "REDnode test", source: { type: "folder" }, enabled: false });
  assert.deepEqual([scan().mod?.files, scan().apps], [["red4ext/plugins/REDnode/host/old.js"], agent], "an older version's app");
  core.removeMod(lib, rnOld);
  // Off and deployed: the hand copies it had replaced stay in the library, so off is off. What is left
  // in its folder and would still load is said. A file of the game's own goes back.
  const turn = (m, on) => {
    m.enabled = on;
    core.saveMod(lib, m);
    return core.deploy(lib, game);
  };
  const dll = "red4ext/plugins/REDnode/REDnode.dll";
  const copy = (rel) => path.join(lib.root, "backup", ...rel.split("/"));
  const gameOwn = "r6/config/inputUserMappings.xml";
  write(g(gameOwn), "the game's");
  const cfgMod = core.addMod(lib, [{ ...placed(gameOwn), kind: "config" }], { name: "Own keys", source: { type: "folder" } });
  assert.equal(core.deploy(lib, game).backedUp, 1);
  let off = turn(cfgMod, false);
  assert.deepEqual([off.copiesKept, fs.readFileSync(g(gameOwn), "utf8")], [0, "the game's"], "a game file goes back");
  off = turn(rn, false);
  assert.deepEqual([off.removed, off.copiesKept, fs.existsSync(g(dll)), fs.readFileSync(copy(dll), "utf8")], [2, 2, false, "by hand"], "off: the hand copies stay in the library");
  assert.deepEqual(core.readManifest(game).keptBackups?.length, 2);
  assert.ok(fs.readFileSync(core.writeDeployReport(lib, game, off), "utf8").includes("the hand copy it had replaced stays in the library"));
  assert.deepEqual([scan().mod?.on, scan().mod?.files, scan().apps], [false, ["red4ext/plugins/REDnode/host/old.js"], agent], "off: only the older file left there; the app by itself");
  // On again: the same copies are its backups again. Off, a newer hand copy, on: neither copy is lost.
  assert.equal(turn(rn, true).backedUp, 0);
  assert.deepEqual([core.readManifest(game).keptBackups, core.readManifest(game).files.filter((e) => e.mod === rn.id && e.backup).length], [undefined, 2]);
  turn(rn, false);
  write(g(dll), "newer by hand");
  assert.equal(turn(rn, true).backedUp, 1);
  const older = fs.readdirSync(path.join(lib.root, "taken-out")).map((d) => path.join(lib.root, "taken-out", d, ...dll.split("/"))).filter((f) => fs.existsSync(f));
  assert.deepEqual(older.map((f) => fs.readFileSync(f, "utf8")), ["by hand"], "the older copy moved aside, not overwritten");
  // Undo deploy puts the game folder back as it was, with the mod off or on.
  turn(rn, false);
  const undone = core.undo(lib, game);
  assert.equal(undone.putBack, 2);
  assert.deepEqual([fs.readFileSync(g(dll), "utf8"), fs.readFileSync(g("red4ext/plugins/REDnode/host/main.js"), "utf8")], ["newer by hand", "by hand"]);
  // A hand copy with nothing else in its folder: the folder goes with it, and comes back on undo.
  const tidy = core.addMod(lib, [placed("red4ext/plugins/Tidy/sub/Tidy.dll")], { name: "Tidy", source: { type: "folder" }, enabled: false });
  write(g("red4ext/plugins/Tidy/sub/Tidy.dll"), "by hand");
  turn(tidy, true);
  turn(tidy, false);
  assert.deepEqual([fs.existsSync(g("red4ext/plugins/Tidy")), fs.existsSync(g("red4ext/plugins"))], [false, true], "no empty folder left");
  core.undo(lib, game);
  assert.equal(fs.readFileSync(g("red4ext/plugins/Tidy/sub/Tidy.dll"), "utf8"), "by hand");
  fs.rmSync(g("red4ext/plugins/Tidy"), { recursive: true });
  core.removeMod(lib, tidy);
  fs.rmSync(g(gameOwn));
  core.removeMod(lib, cfgMod);
  core.removeMod(lib, rn);
  // No REDnode in the library: its folder and the app are two entries, no file in both.
  const both = core.unknownInGame(lib, game, core.readManifest(game)).filter((x) => /rednode/i.test(x.path));
  assert.deepEqual(both.map((x) => [x.path, x.files.length]), [["red4ext/plugins/REDnode", 3], ...agent]);
  fs.rmSync(g("red4ext/plugins/REDnode"), { recursive: true });
  core.deploy(lib, game);
  console.log("files not from EDGEdeck: ok");
}
const modlist = fs.readFileSync(path.join(game, "archive", "pc", "mod", "modlist.txt"), "utf8");
assert.equal(modlist, "Rooted.archive\r\nCoolMod.archive\r\n");
assert.equal(fs.readFileSync(path.join(game, "archive", "pc", "mod", "CoolMod.archive"), "utf8").endsWith("CoolMod.archive"), true, "Bare's copy, not Conflict's");
assert.ok(fs.existsSync(path.join(game, core.ManifestName)));
assert.equal(fs.statSync(path.join(game, "archive", "pc", "mod", "Rooted.archive")).nlink, 2, "hardlinked");
console.log("deploy: ok", r);

// Nothing to do on a second deploy.
p = core.plan(lib, game);
assert.equal(p.add.length, 0);
assert.equal(p.stale.length, 0);

// Reorder: Conflict wins now, so CoolMod.archive is replaced.
core.moveMod(lib, conflict, -1);
core.moveMod(lib, conflict, -1);
assert.equal(lib.info.order[0], "conflict");
p = core.plan(lib, game);
assert.equal(p.conflicts[0].winner, "conflict");
core.deploy(lib, game);
assert.equal(fs.readFileSync(path.join(game, "archive", "pc", "mod", "CoolMod.archive"), "utf8"), "other content");
console.log("reorder: ok");

// A change made outside EDGEdeck: replace a deployed file with a different one.
const changedFile = path.join(game, "r6", "scripts", "Loose", "Loose.reds");
fs.rmSync(changedFile);
fs.writeFileSync(changedFile, "edited by hand");
let changes = core.detectChanges(game);
assert.deepEqual(changes.map((x) => [x.entry.path, x.kind]), [["r6/scripts/Loose/Loose.reds", "changed"]]);
// Deploy without an answer leaves it alone.
let r2 = core.deploy(lib, game);
assert.deepEqual(r2.skipped, ["r6/scripts/Loose/Loose.reds"]);
assert.equal(fs.readFileSync(changedFile, "utf8"), "edited by hand");
// "keep" imports the edit into the library and relinks.
r2 = core.deploy(lib, game, new Map([["r6/scripts/Loose/Loose.reds", "keep"]]));
assert.equal(fs.readFileSync(path.join(libRoot, "library", "loose", "r6", "scripts", "Loose", "Loose.reds"), "utf8"), "edited by hand");
assert.equal(fs.statSync(changedFile).nlink, 2);
assert.equal(core.detectChanges(game).length, 0);
// A missing file comes back silently.
fs.rmSync(changedFile);
assert.equal(core.detectChanges(game)[0].kind, "missing");
core.deploy(lib, game);
assert.ok(fs.existsSync(changedFile));
console.log("changes: ok");

// A rebuilt mod: the library file is replaced (new inode), and deploy relinks it without asking.
{
  const libFile = path.join(libRoot, "library", "loose", "r6", "scripts", "Loose", "Loose.reds");
  fs.rmSync(libFile);
  fs.writeFileSync(libFile, "rebuilt");
  const p2 = core.plan(lib, game);
  assert.deepEqual(p2.add.map((d) => d.rel), ["r6/scripts/Loose/Loose.reds"]);
  assert.ok(core.detectChanges(game).every((c) => c.kind !== "changed"), "the game file itself did not change (its old source is just gone)");
  const r3 = core.deploy(lib, game);
  assert.equal(r3.linked, 1);
  assert.equal(fs.readFileSync(changedFile, "utf8"), "rebuilt");
  assert.equal(fs.statSync(changedFile).nlink, 2);
  console.log("rebuilt: ok");
}

// A copy with the same bytes over a hardlinked file (REDnode's swap, EDGEdeck #13): no question, relinked.
{
  const gameCopy = path.join(game, "r6", "scripts", "Loose", "Loose.reds");
  const bytes = fs.readFileSync(gameCopy);
  fs.rmSync(gameCopy);
  fs.writeFileSync(gameCopy, bytes);
  assert.equal(fs.statSync(gameCopy).nlink, 1, "a copy now, not the link");
  assert.deepEqual(core.detectChanges(game).map((x) => [x.entry.path, x.kind]), [["r6/scripts/Loose/Loose.reds", "copied"]]);
  const p2 = core.plan(lib, game);
  assert.deepEqual(p2.add.map((d) => d.rel), ["r6/scripts/Loose/Loose.reds"]);
  assert.match(core.pendingChanges(lib, game, p2)[0].detail, /same bytes/);
  const r3 = core.deploy(lib, game);
  assert.deepEqual(r3.skipped, [], "deploy did not ask");
  assert.equal(fs.statSync(gameCopy).nlink, 2, "linked again");
  assert.equal(core.detectChanges(game).length, 0);
  // Same size, other bytes: still a change, and deploy still asks.
  const other = Buffer.from(bytes);
  other[0] ^= 1;
  fs.rmSync(gameCopy);
  fs.writeFileSync(gameCopy, other);
  assert.equal(core.detectChanges(game)[0].kind, "changed");
  assert.deepEqual(core.deploy(lib, game).skipped, ["r6/scripts/Loose/Loose.reds"]);
  core.deploy(lib, game, new Map([["r6/scripts/Loose/Loose.reds", "restore"]]));
  assert.deepEqual(fs.readFileSync(gameCopy), bytes, "the mod's file is back");
  assert.equal(core.detectChanges(game).length, 0);
  console.log("same bytes copied over: ok");
}

// One mod's deploy (REDcode's Install, EDGEdeck #2): its files go in, other mods' changes wait,
// modlist.txt lists only what is in the game, and the manifest stays true.
{
  const listed = () => fs.readFileSync(path.join(game, ...core.ModListPath.split("/")), "utf8").split("\r\n").filter(Boolean);
  const was = listed();
  write(path.join(src, "one-a", "archive", "pc", "mod", "OneA.archive"), "a");
  write(path.join(src, "one-a", "r6", "scripts", "OneA", "OneA.reds"), "a");
  write(path.join(src, "one-b", "archive", "pc", "mod", "OneB.archive"), "b");
  write(path.join(src, "one-c", "archive", "pc", "mod", "OneA.archive"), "c");
  const a = core.addMod(lib, cls("one-a", "OneA").placements, { name: "OneA", source: { type: "folder" } });
  const b = core.addMod(lib, cls("one-b", "OneB").placements, { name: "OneB", source: { type: "folder" } });
  const r1 = core.deploy(lib, game, new Map(), undefined, undefined, a.id);
  assert.ok(fs.existsSync(path.join(game, "archive", "pc", "mod", "OneA.archive")));
  assert.ok(!fs.existsSync(path.join(game, "archive", "pc", "mod", "OneB.archive")), "the other mod waits");
  assert.equal(r1.waiting, 1);
  assert.deepEqual(listed(), [...was, "OneA.archive"], "modlist.txt lists what is in the game");
  assert.deepEqual(core.pendingChanges(lib, game, core.plan(lib, game)).filter((c) => c.mod !== "edgedeck").map((c) => c.mod), [b.id], "only the other mod is pending");
  assert.ok(core.readManifest(game).files.some((e) => e.mod === a.id && e.path === "r6/scripts/OneA/OneA.reds"));
  // Another mod now wins a path this mod has in the game: the path goes to the winner, and lost says so.
  const cMod = core.addMod(lib, cls("one-c", "OneC").placements, { name: "OneC", source: { type: "folder" } });
  core.placeAbove(lib, cMod, a);
  const r2 = core.deploy(lib, game, new Map(), undefined, undefined, a.id);
  assert.equal(fs.readFileSync(path.join(game, "archive", "pc", "mod", "OneA.archive"), "utf8"), "c");
  assert.deepEqual(r2.lost.filter((l) => l.mod === a.id), [{ mod: a.id, files: 1, winner: cMod.id }]);
  // Turned off, one mod's deploy takes its files out and leaves the rest.
  a.enabled = false;
  core.saveMod(lib, a);
  core.deploy(lib, game, new Map(), undefined, undefined, a.id);
  assert.ok(!fs.existsSync(path.join(game, "r6", "scripts", "OneA", "OneA.reds")));
  assert.ok(!fs.existsSync(path.join(game, "archive", "pc", "mod", "OneB.archive")), "still waiting");
  for (const m of [a, b, cMod]) core.removeMod(lib, m);
  core.deploy(lib, game);
  assert.deepEqual(listed(), was);
  assert.equal(core.plan(lib, game).add.length + core.plan(lib, game).stale.length, 0, "a full deploy settles everything");
  console.log("deploy one mod: ok");
}

// A changed file of a mod that is off (EDGEweb's run, 2026-12-30): Pending says it changed, the deploy skips it until
// asked, keep leaves the changed file in the game (no longer EDGEdeck's), restore takes it out.
{
  const mk = (dir, name) => {
    write(path.join(src, dir, "r6", "scripts", name, `${name}.reds`), `// ${name}`);
    return core.addMod(lib, cls(dir, name).placements, { name, source: { type: "folder" } });
  };
  const keepMod = mk("chg-keep", "ChgKeep");
  const outMod = mk("chg-out", "ChgOut");
  core.deploy(lib, game);
  const gameKeep = path.join(game, "r6", "scripts", "ChgKeep", "ChgKeep.reds");
  const gameOut = path.join(game, "r6", "scripts", "ChgOut", "ChgOut.reds");
  for (const f of [gameKeep, gameOut]) { fs.rmSync(f); fs.writeFileSync(f, "// changed in the game"); }
  for (const m of [keepMod, outMod]) { m.enabled = false; core.saveMod(lib, m); }
  const pend = core.pendingChanges(lib, game, core.plan(lib, game)).filter((c) => c.path.startsWith("r6/scripts/Chg"));
  assert.ok(pend.length === 2 && pend.every((c) => c.kind === "remove" && /changed in the game folder/.test(c.detail)), "Pending says they changed");
  const skippedRun = core.deploy(lib, game);
  assert.deepEqual(skippedRun.skipped.filter((p) => p.startsWith("r6/scripts/Chg")).sort(), ["r6/scripts/ChgKeep/ChgKeep.reds", "r6/scripts/ChgOut/ChgOut.reds"]);
  core.deploy(lib, game, new Map([["r6/scripts/ChgKeep/ChgKeep.reds", "keep"], ["r6/scripts/ChgOut/ChgOut.reds", "restore"]]));
  assert.equal(fs.readFileSync(gameKeep, "utf8"), "// changed in the game", "keep leaves the changed file in the game");
  assert.ok(!core.readManifest(game).files.some((e) => e.path.startsWith("r6/scripts/Chg")), "neither is EDGEdeck's any more");
  assert.ok(!fs.existsSync(gameOut), "restore takes the file of a mod that is off out");
  for (const m of [keepMod, outMod]) core.removeMod(lib, m);
  fs.rmSync(path.join(game, "r6", "scripts", "ChgKeep"), { recursive: true, force: true }); // the scratch game's own leftover
  core.deploy(lib, game);
  console.log("changed file of a mod that is off: ok");
}

// One deploy at a time for a game folder (EDGEmobile's report, 2026-12-28): a lock another running process holds makes
// a deploy or an undo refuse and say who; a lock left by a process that is gone, or an hour old, is taken over.
{
  const lockFile = path.join(game, core.LockName);
  const held = (pid, since = new Date().toISOString()) => fs.writeFileSync(lockFile, JSON.stringify({ pid, who: "another EDGEdeck", since }));
  held(process.pid); // a process that runs: this one, as if another deploy of it were under way
  assert.throws(() => core.deploy(lib, game), (e) => e instanceof core.DeployBusy && /another EDGEdeck/.test(e.message));
  assert.throws(() => core.undo(lib, game), (e) => e instanceof core.DeployBusy, "undo waits too");
  assert.ok(fs.existsSync(lockFile), "the holder's lock is left alone");
  assert.throws(() => core.checkGameFree(game), (e) => e instanceof core.DeployBusy, "said before any question");
  held(2147483646); // a process that does not run
  core.checkGameFree(game);
  core.deploy(lib, game);
  assert.ok(!fs.existsSync(lockFile), "taken over, and gone after the deploy");
  held(process.pid, new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());
  core.deploy(lib, game);
  assert.ok(!fs.existsSync(lockFile), "a lock two hours old is taken over");
  const release = core.takeGameLock(game);
  assert.throws(() => core.takeGameLock(game), (e) => e instanceof core.DeployBusy);
  release();
  release();
  assert.ok(!fs.existsSync(lockFile), "released, and safe to release twice");
  console.log("one deploy at a time: ok");
}

// A tool's release (EDGEdeckApi.installRelease, EDGEanim's app): versions of one REDnode app are one family, found by
// its key whatever their source; a new version's one-mod deploy also takes out what only the old version had.
{
  const app = (dir, version, extra) => {
    write(path.join(src, dir, "red4ext", "plugins", "REDnode", "apps", "edgeanim", "rednode-app.json"), JSON.stringify({ id: "edgeanim", name: "EDGEanim", version }));
    write(path.join(src, dir, "red4ext", "plugins", "REDnode", "apps", "edgeanim", "main.js"), `// ${version}`);
    write(path.join(src, dir, "red4ext", "plugins", "REDnode", "apps", "edgeanim", extra), extra);
  };
  app("rel-1", "0.1.0", "old.js");
  app("rel-2", "0.2.0", "new.js");
  // The first version as a player would have added it by hand: a file, under another name.
  const v1 = core.addMod(lib, cls("rel-1", "edgeanim-0.1.0").placements, { name: "edgeanim-0.1.0", version: "0.1.0", source: { type: "file" } });
  assert.equal(core.familyKey(v1), "rednode:edgeanim");
  assert.equal(core.toolReleaseFamily(lib, "EDGEanim")?.active.id, v1.id, "found by its key, any case, any source");
  assert.equal(core.toolReleaseFamily(lib, "other"), undefined);
  core.deploy(lib, game, new Map(), undefined, undefined, v1.id);
  const appDir = path.join(game, "red4ext", "plugins", "REDnode", "apps", "edgeanim");
  assert.ok(fs.existsSync(path.join(appDir, "old.js")));
  // The release comes in as GitHub's, takes the old one's place, and its own deploy settles the game.
  const v2 = core.addMod(lib, cls("rel-2", "EDGEanim").placements, { name: "EDGEanim", version: "0.2.0", source: { type: "github", path: "https://github.com/Edgemodders/REDcode/releases/tag/edgeanim-v0.2.0" } });
  assert.equal(core.settleNewVersion(lib, v2).replaced?.id, v1.id);
  assert.ok(v2.enabled && !lib.mods.find((m) => m.id === v1.id).enabled);
  const r = core.deploy(lib, game, new Map(), undefined, undefined, v2.id);
  assert.ok(fs.existsSync(path.join(appDir, "new.js")), "the new version's own file is in");
  assert.equal(fs.readFileSync(path.join(appDir, "main.js"), "utf8"), "// 0.2.0", "a shared file is the new version's");
  assert.ok(!fs.existsSync(path.join(appDir, "old.js")), "a file only the old version had is out");
  assert.ok(!core.readManifest(game).files.some((e) => e.mod === v1.id), "the manifest has nothing of the old version");
  assert.equal(r.waiting ?? 0, core.plan(lib, game).add.length + core.plan(lib, game).stale.filter((e) => e.mod !== "edgedeck").length, "nothing else was deployed");
  for (const m of [v1, v2]) core.removeMod(lib, lib.mods.find((x) => x.id === m.id));
  core.deploy(lib, game);
  assert.ok(!fs.existsSync(appDir));
  console.log("a tool's release: ok");
}

// A project: its packed folder is the mod; packing again refreshes the library copy.
{
  const proj = path.join(tmp, "proj");
  write(path.join(proj, "TestMod.cpmodproj"), "<CP77Mod><Name>TestMod</Name><ModName>Test Mod</ModName></CP77Mod>");
  write(path.join(proj, "packed", "archive", "pc", "mod", "TestMod.archive"), "v1");
  assert.equal(core.findProjectFile(proj), path.join(proj, "TestMod.cpmodproj"));
  assert.equal(core.projectName(path.join(proj, "TestMod.cpmodproj")), "Test Mod");
  const c2 = core.classifyProject(path.join(proj, "TestMod.cpmodproj"));
  const pm = core.addMod(lib, c2.placements, { name: "Test Mod", version: "dev", source: { type: "project", path: path.join(proj, "TestMod.cpmodproj") } });
  assert.deepEqual(pm.files, ["archive/pc/mod/TestMod.archive"]);
  assert.deepEqual(core.syncProjects(lib), [], "nothing changed yet");
  // Deployed with hardlinks, so the game's file and the library's are one file until a re-sync.
  core.deploy(lib, game, new Map(), undefined, undefined, pm.id);
  const gameArchive = path.join(game, "archive", "pc", "mod", "TestMod.archive");
  assert.equal(fs.readFileSync(gameArchive, "utf8"), "v1");
  await new Promise((r) => setTimeout(r, 1100));
  write(path.join(proj, "packed", "archive", "pc", "mod", "TestMod.archive"), "v2");
  write(path.join(proj, "packed", "r6", "tweaks", "TestMod", "x.yaml"), "y");
  const synced = core.syncProjects(lib);
  assert.ok(synced.length && synced.every((m) => m.updated && Date.parse(m.updated) > Date.parse(m.added) - 1000), "a re-synced project's mod records when it was updated");
  assert.deepEqual(synced.map((m) => m.id), ["test-mod"]);
  assert.deepEqual(pm.files, ["archive/pc/mod/TestMod.archive", "r6/tweaks/TestMod/x.yaml"]);
  assert.equal(fs.readFileSync(path.join(libRoot, "library", "test-mod", "archive", "pc", "mod", "TestMod.archive"), "utf8"), "v2");
  // A re-sync writes a new library file: the game keeps the deployed one until the next deploy.
  assert.equal(fs.readFileSync(gameArchive, "utf8"), "v1", "a re-sync does not reach the game folder");
  assert.ok(core.plan(lib, game).add.some((d) => d.rel === "archive/pc/mod/TestMod.archive"), "the re-synced file waits for a deploy");
  assert.match(core.modStatus(lib, game, pm, core.plan(lib, game), core.readManifest(game), []), /deploy again/);
  core.deploy(lib, game, new Map(), undefined, undefined, pm.id);
  assert.equal(fs.readFileSync(gameArchive, "utf8"), "v2", "the deploy puts it in");
  // A pack that only removes a file re-syncs too: no file is newer, but the list changed.
  assert.deepEqual(core.syncProjects(lib), [], "nothing changed since");
  fs.rmSync(path.join(proj, "packed", "r6"), { recursive: true });
  assert.deepEqual(core.syncProjects(lib).map((m) => m.id), ["test-mod"], "a removal re-syncs");
  assert.deepEqual(pm.files, ["archive/pc/mod/TestMod.archive"]);
  assert.ok(!fs.existsSync(path.join(libRoot, "library", "test-mod", "r6", "tweaks", "TestMod", "x.yaml")), "the removed file leaves the library copy");
  assert.deepEqual(core.syncProjects(lib), [], "and once is enough");
  // A mod from before lists were kept gets one quietly, without a re-sync.
  delete pm.packedList;
  assert.deepEqual(core.syncProjects(lib), [], "no list yet: no re-sync");
  assert.ok(pm.packedList, "the list is recorded");
  pm.enabled = false;
  core.saveMod(lib, pm);
  core.deploy(lib, game, new Map(), undefined, undefined, pm.id);
  assert.ok(!fs.existsSync(gameArchive));
  core.removeMod(lib, pm);
  console.log("project: ok");

  // installProject, REDcode's Install: adds once, then refreshes the same mod in place, whatever the file times.
  const projectFile = path.join(proj, "TestMod.cpmodproj");
  const first = core.installProject(lib, projectFile);
  assert.equal(first.added, true);
  assert.equal(first.mod.version, "dev");
  assert.equal(first.mod.enabled, true);
  const order = lib.info.order.indexOf(first.mod.id);
  core.deploy(lib, game, new Map(), undefined, undefined, first.mod.id);
  const deployedBefore = fs.readFileSync(gameArchive, "utf8");
  first.mod.enabled = false;
  fs.rmSync(path.join(proj, "packed", "r6"), { recursive: true, force: true });
  write(path.join(proj, "packed", "archive", "pc", "mod", "TestMod.archive"), "v3");
  const again = core.installProject(lib, projectFile);
  assert.equal(again.added, false);
  assert.equal(again.mod.id, first.mod.id, "the same mod, not a new version");
  assert.equal(again.mod.enabled, true, "turned back on");
  assert.equal(lib.info.order.indexOf(again.mod.id), order, "keeps its place in the order");
  assert.deepEqual(again.mod.files, ["archive/pc/mod/TestMod.archive"], "files the project no longer makes are gone");
  assert.equal(fs.readFileSync(path.join(libRoot, "library", again.mod.id, "archive", "pc", "mod", "TestMod.archive"), "utf8"), "v3");
  assert.equal(fs.readFileSync(gameArchive, "utf8"), deployedBefore, "Install refreshes the library only; the game changes at the deploy");
  core.deploy(lib, game, new Map(), undefined, undefined, again.mod.id);
  assert.equal(fs.readFileSync(gameArchive, "utf8"), "v3");
  // Out of the game again, so the rest of the smoke test starts from the same game folder.
  again.mod.enabled = false;
  core.deploy(lib, game, new Map(), undefined, undefined, again.mod.id);
  assert.ok(!fs.existsSync(gameArchive));
  again.mod.enabled = true;
  core.saveMod(lib, again.mod);
  assert.equal(lib.mods.filter((m) => m.source.type === "project").length, 1);
  const verb = core.verbs.installProject({ lib, libraryRoot: libRoot, game: "" }, projectFile);
  assert.equal(verb.data.added, false);
  console.log("install project: ok");

  // A second project folder with the same mod name (EDGEdeck #3): without an answer it is a mod of
  // its own and loses the shared file; Keep both makes it another version, on in the first one's
  // place; Use this project moves the first mod over to it.
  const proj2 = path.join(tmp, "proj2");
  const projectFile2 = path.join(proj2, "TestMod.cpmodproj");
  write(projectFile2, "<CP77Mod><Name>TestMod</Name><ModName>Test Mod</ModName></CP77Mod>");
  write(path.join(proj2, "packed", "archive", "pc", "mod", "TestMod.archive"), "w2");
  const a = again.mod;
  assert.equal(core.sameNameMod(lib, projectFile2)?.id, a.id);
  assert.equal(core.sameNameMod(lib, projectFile), undefined, "the project's own mod is not a same-name mod");
  const separate = core.installProject(lib, projectFile2).mod;
  assert.notEqual(separate.id, a.id);
  const noGame = path.join(tmp, "no-game");
  const lost = core.lostFiles(core.plan(lib, noGame)).filter((l) => l.mod === separate.id);
  assert.deepEqual(lost, [{ mod: separate.id, files: 1, winner: a.id }], "the newer folder loses to the one above it");
  assert.match(core.verbs.installProject({ lib, libraryRoot: libRoot, game: "" }, projectFile).text, /refreshed/);
  // #18: the project's folder added as a folder installs the packed output, never tests/ or a story file.
  write(path.join(proj, "tests", "old_test.archive"), "old");
  write(path.join(proj, "eq_test.quest.yaml"), "quest: {}");
  const asFolder = await core.verbs.add({ lib, libraryRoot: libRoot, game: "" }, proj);
  assert.match(asFolder.text, /is a project .*refreshed/);
  assert.ok(!lib.mods.some((m) => m.source.type === "folder" && m.source.path === proj), "no folder mod for a project");
  assert.ok(!lib.mods.some((m) => m.files.some((f) => /old_test|quest\.yaml/.test(f))), "tests/ and the story file stay out");
  const story = core.classify(proj, "Story");
  assert.ok(story.unplaced.some((u) => u.endsWith("eq_test.quest.yaml")) && !story.placements.some((p) => p.to.startsWith("r6/tweaks/")), "a .quest.yaml is not a tweak");
  core.removeMod(lib, separate);
  assert.match(core.verbs.installProject({ lib, libraryRoot: libRoot, game: "" }, projectFile2).text, /also has test-mod/);
  core.removeMod(lib, lib.mods.find((m) => m.source.path === projectFile2));

  const both = core.installProject(lib, projectFile2, { mod: a, how: "version" });
  assert.equal(both.mod.version, "dev 2");
  assert.equal(both.mod.enabled, true);
  assert.equal(a.enabled, false, "the other version goes off");
  assert.ok(lib.info.order.indexOf(both.mod.id) < lib.info.order.indexOf(a.id), "in the first one's place");
  assert.deepEqual(core.familyOf(lib, a).mods.map((m) => m.id).sort(), [a.id, both.mod.id].sort(), "one family");
  assert.equal(core.lostFiles(core.plan(lib, noGame)).filter((l) => l.mod === both.mod.id || l.mod === a.id).length, 0);
  // Installing the first folder again turns it on in the family's place, the other version off.
  core.installProject(lib, projectFile);
  assert.equal(a.enabled, true);
  assert.equal(both.mod.enabled, false);
  core.removeMod(lib, both.mod);

  const follow = core.installProject(lib, projectFile2, { mod: a, how: "follow" });
  assert.equal(follow.mod.id, a.id, "no second mod");
  assert.equal(follow.added, false);
  assert.equal(a.source.path, projectFile2);
  assert.equal(fs.readFileSync(path.join(libRoot, "library", a.id, "archive", "pc", "mod", "TestMod.archive"), "utf8"), "w2");
  assert.equal(core.familyKey(a), `project:${projectFile.toLowerCase()}`, "its family and section stay");
  assert.equal(core.sameNameMod(lib, projectFile2), undefined);
  core.removeMod(lib, a);
  console.log("install project beside a mod of the same name: ok");
}

// Sizes: per file, per mod, and the library's totals.
{
  const m = lib.mods.find((x) => x.files.length);
  const sz = core.modSize(lib, m);
  assert.equal(sz.files.size, m.files.length);
  assert.equal(sz.total, [...sz.files.values()].reduce((a, b) => a + b, 0));
  assert.ok(sz.total > 0);
  const tot = core.librarySize(lib);
  assert.ok(tot.mods >= sz.total);
  assert.equal(core.formatBytes(1536), "2 KB");
  assert.equal(core.formatBytes(1.5 * (1 << 20)), "1.5 MB");
  assert.equal(core.formatBytes(12 * (1 << 30)), "12 GB");
  assert.deepEqual([0, 1, 2, 1234].map(core.filesText), ["0 files", "1 file", "2 files", "1,234 files"]);
  console.log(`sizes: ok (${core.formatBytes(tot.mods)} in mods, ${core.formatBytes(tot.downloads)} in downloads)`);
}

// Pending changes with reasons: a replaced path is one row, an off mod's files are removes.
{
  const p0 = core.plan(lib, game);
  const before = core.pendingChanges(lib, game, p0);
  const deployedIds = new Set(core.readManifest(game).files.map((e) => e.mod));
  const off = lib.mods.find((m) => m.enabled && deployedIds.has(m.id) && m.files.every((f) => !p0.conflicts.some((c) => c.path.toLowerCase() === f.toLowerCase())));
  off.enabled = false;
  core.saveMod(lib, off);
  const rows = core.pendingChanges(lib, game, core.plan(lib, game));
  const removes = rows.filter((r) => r.kind === "remove" && r.mod === off.id);
  assert.ok(removes.length > 0, "off mod's deployed files are removes");
  assert.ok(removes.every((r) => r.detail === "the mod is off"));
  assert.ok(rows.every((r, i) => rows.filter((x) => x.path === r.path).length === 1), "one row per path");
  off.enabled = true;
  core.saveMod(lib, off);
  assert.equal(core.pendingChanges(lib, game, core.plan(lib, game)).length, before.length);
  console.log(`pending changes: ok (${removes.length} removes when ${off.id} is off)`);
}

// Families: versions of one mod grouped, one active, the rest off; ids carry the version.
{
  const a = core.addMod(lib, cls("bare", "Fam").placements, { name: "Codeware", version: "1.20.3", source: { type: "nexus", modId: 7780, fileId: 1 } });
  a.nexus = { name: "Codeware", version: "1.20.5", latestVersion: "1.20.5", latestFileId: 3, checked: "2026-10-12T00:00:00Z" };
  core.saveMod(lib, a);
  const b = core.addMod(lib, cls("bare", "Fam").placements, { name: "Codeware", version: "1.20.4", source: { type: "nexus", modId: 7780, fileId: 2 }, enabled: false });
  assert.equal(b.id, "codeware-1-20-4", "second version gets the version in its id");
  let fam = core.familyOf(lib, a);
  assert.equal(fam.mods.length, 2);
  assert.equal(fam.mods[0].id, b.id, "newest first");
  assert.equal(fam.active.id, a.id, "the enabled one is active");
  assert.equal(fam.update.version, "1.20.5");
  assert.equal(core.familyUpdate(lib, b), "1.20.5");
  assert.equal(core.findSameVersion(lib, 7780, 2).id, b.id);
  assert.equal(core.findSameVersion(lib, 7780, 99, "1.20.3").id, a.id);
  assert.equal(core.findSameVersion(lib, 7780, 99, "9.9.9"), undefined);
  const r = core.activateVersion(lib, b);
  assert.equal(r.previous.id, a.id);
  assert.ok(r.on);
  assert.ok(b.enabled && !a.enabled, "chosen on, previous off");
  assert.ok(lib.info.order.indexOf(b.id) < lib.info.order.indexOf(a.id), "chosen takes the previous one's place");
  fam = core.familyOf(lib, a);
  assert.equal(fam.active.id, b.id);
  assert.equal(core.families(lib).filter((f) => f.key === "nexus:7780").length, 1, "one row per mod");
  assert.equal(core.baseName("Codeware 1.20.5"), "codeware");
  assert.equal(core.baseName("input_loader_v0.2.3"), "input loader");
  core.removeMod(lib, a);
  core.removeMod(lib, b);
  // A new version of a REDnode package joins its family by the package id, whatever it is called,
  // takes the old one's place and on-state, and the old one goes off; an older one arrives off.
  {
    const pkg = (id, ver) => [{ from: path.join(tmp, `pkg-${ver}.json`), to: `red4ext/plugins/REDnode/apps/${id}/rednode-app.json`, kind: "rednode" }];
    for (const v of ["0.1.1", "0.2.0", "0.0.9"]) fs.writeFileSync(path.join(tmp, `pkg-${v}.json`), JSON.stringify({ id: "edgebuilder", name: "EDGEbuilder", version: v }));
    assert.deepEqual(core.rednodeManifest(pkg("edgebuilder", "0.2.0")), { id: "edgebuilder", name: "EDGEbuilder", version: "0.2.0" });
    // REDnode itself ships with apps: neither its name nor its family comes from the first of them.
    const bundle = [
      { from: path.join(tmp, "pkg-0.2.0.json"), to: "red4ext/plugins/REDnode/REDnode.dll", kind: "framework" },
      ...pkg("ask-mod", "0.2.0"),
      { from: path.join(tmp, "pkg-0.2.0.json"), to: "red4ext/plugins/REDnode/apps/timer/rednode-app.json", kind: "rednode" },
    ];
    assert.equal(core.rednodeManifest(bundle), undefined, "REDnode's own zip is not one app");
    assert.equal(core.rednodeManifest(bundle.filter((p) => !p.to.endsWith(".dll"))), undefined, "two apps are not one app");
    assert.equal(core.singleRednodeApp(bundle.slice(1, 2).map((p) => p.to)), "red4ext/plugins/REDnode/apps/ask-mod/rednode-app.json");
    assert.equal(core.rednodePackageId({ files: bundle.map((p) => p.to) }), undefined, "REDnode's family is not rednode:ask-mod");
    // A project that carries a copy of an app beside its own files is not that app.
    const carrier = ["mods/TestMod/info.json", "red4ext/plugins/REDnode/apps/edgebuilder/app.js", "red4ext/plugins/REDnode/apps/edgebuilder/rednode-app.json"];
    assert.equal(core.rednodePackageId({ files: carrier }), undefined, "TestMod is not grouped with EDGEbuilder");
    assert.equal(core.rednodePackageId({ files: carrier.slice(1) }), "edgebuilder", "the app alone is");
    const leftover = fs.mkdtempSync(path.join(tmp, "temp-"));
    fs.writeFileSync(path.join(leftover, "a.txt"), "a");
    assert.equal(core.removeTemp(leftover), undefined);
    assert.ok(!fs.existsSync(leftover), "removeTemp removes the folder");
    const first = core.addMod(lib, pkg("edgebuilder", "0.1.1"), { name: "EDGEbuilder", version: "0.1.1", source: { type: "folder", path: tmp } });
    assert.deepEqual(core.settleNewVersion(lib, first), {}, "the first version settles nothing");
    const second = core.addMod(lib, pkg("edgebuilder", "0.2.0"), { name: "edgebuilder-0.2.0", version: "0.2.0", source: { type: "folder", path: tmp } });
    assert.equal(core.familyKey(second), "rednode:edgebuilder");
    assert.equal(core.familyKey(second), core.familyKey(first), "one family, though the names differ");
    const r = core.settleNewVersion(lib, second);
    assert.equal(r.replaced?.id, first.id);
    assert.equal(second.enabled, true);
    assert.equal(lib.mods.find((m) => m.id === first.id).enabled, false, "the old version is off");
    assert.ok(lib.info.order.indexOf(second.id) < lib.info.order.indexOf(first.id), "the new version takes the old one's place");
    assert.equal(core.familiesWithTwoOn(lib).length, 0);
    const older = core.addMod(lib, pkg("edgebuilder", "0.0.9"), { name: "EDGEbuilder", version: "0.0.9", source: { type: "folder", path: tmp } });
    assert.equal(core.settleNewVersion(lib, older).older?.id, second.id);
    assert.equal(older.enabled, false, "an older version arrives off");
    // Two on from before: found, so deploy can ask.
    first.enabled = true;
    assert.equal(core.familiesWithTwoOn(lib).length, 1);
    first.enabled = false;
    for (const m of [first, second, older]) core.removeMod(lib, m);
  }
  console.log("families: ok");

  // File lines: a Nexus page with two main files and an optional one is three mods, each with its
  // own versions. Versions are linked by Nexus's update chain, else by the name without the version,
  // else a main file continues the one line the page no longer offers.
  {
    const f = (file_id, name, version, category_name, t) => ({ file_id, name, version, category_name, is_primary: false, uploaded_timestamp: t, file_name: `${file_id}.zip`, size_kb: 1 });
    const page = { files: [
      f(10, "Main File - Male", "1.0", "OLD_VERSION", 1),
      f(11, "Main File - Male", "1.1", "MAIN", 3),
      f(20, "Main File - Female", "1.1", "MAIN", 4),
      f(30, "Patch for Other Mod", "1.0", "OPTIONAL", 5),
    ], file_updates: [{ old_file_id: 10, new_file_id: 11, new_file_name: "11.zip", uploaded_timestamp: 3 }] };
    assert.ok(core.sameLine(page, { fileId: 10 }, { fileId: 11 }), "the update chain");
    assert.ok(!core.sameLine(page, { fileId: 11 }, { fileId: 20 }), "two main files");
    assert.ok(core.sameLine(page, { fileId: 999, title: "Main File - Male 1.0" }, { fileId: 11 }), "the name without the version");
    assert.equal(core.lineFor(page, { fileId: 11 }, [[{ fileId: 10 }]]), 0);
    assert.equal(core.lineFor(page, { fileId: 20 }, [[{ fileId: 11 }]]), undefined, "the other main file is a mod of its own");
    assert.equal(core.lineFor(page, { fileId: 30 }, [[{ fileId: 11 }]]), undefined, "so is the optional file");
    const renamed = { files: [f(1, "Old name", "1.0", "OLD_VERSION", 1), f(2, "New name", "2.0", "MAIN", 2)], file_updates: [] };
    assert.equal(core.lineFor(renamed, { fileId: 2 }, [[{ fileId: 1 }]]), 0, "a main file continues the retired line");
    assert.equal(core.lineFor(renamed, { fileId: 2 }, [[{ fileId: 1 }], [{ fileId: 7 }]]), undefined, "unless two lines are retired");
    assert.equal(core.newestInLine(page, { fileId: 10 }).file_id, 11);
    assert.equal(core.newestInLine(page, { fileId: 20 }).file_id, 20, "not the other main file");
    assert.equal(core.newestInLine(page, { fileId: 30 }).file_id, 30, "an optional file is not updated to a main one");
    assert.equal(core.newestInLine(page, { fileId: 777 }, [{ fileId: 20 }]).file_id, 11, "an unknown file: the one main file no other line has");
    assert.equal(core.newestInLine(page, { fileId: 777 }), undefined, "two candidates: no guess");
    assert.deepEqual(core.splitLines(page, [{ fileId: 10 }, { fileId: 11 }]), [0, 0]);
    assert.deepEqual(core.splitLines(page, [{ fileId: 11 }, { fileId: 20 }, { fileId: 10 }, { fileId: 30 }]), [0, 1, 0, 2]);
    assert.deepEqual(core.splitLines(renamed, [{ fileId: 1 }, { fileId: 2 }]), [0, 0], "a retired line's successor stays");
    assert.equal(core.lineName("Cool Mod", "Main File - Female 1.1"), "Cool Mod: Main File - Female");
    assert.equal(core.lineName("Cool Mod", "Cool Mod - Female v2.0"), "Cool Mod - Female");
    assert.equal(core.lineName("Cool Mod", "Cool Mod 1.1"), "Cool Mod");

    const male = core.addMod(lib, cls("bare", "Fam").placements, { name: "Cool Mod", version: "1.1", source: { type: "nexus", modId: 500, fileId: 11 } });
    assert.deepEqual(core.lineOfFile(lib, 500, 20, page), { key: "nexus:500:20", entries: [], newLine: true });
    const next = core.lineOfFile(lib, 500, 10, page);
    assert.equal(next.key, "nexus:500");
    assert.deepEqual(next.entries.map((m) => m.id), [male.id]);
    assert.equal(core.findSameVersion(lib, 500, 20, "1.1", "nexus:500:20"), undefined, "same version, other file: not in the library");
    assert.equal(core.findSameVersion(lib, 500, 99, "1.1").id, male.id);
    const female = core.addMod(lib, cls("bare", "Fam").placements, { name: "Cool Mod: Main File - Female", version: "1.1", source: { type: "nexus", modId: 500, fileId: 20 } });
    female.family = "nexus:500:20";
    core.saveMod(lib, female);
    assert.deepEqual(core.settleNewVersion(lib, female), {}, "a file of its own settles nothing");
    assert.ok(male.enabled && female.enabled, "both stay on");
    assert.equal(core.families(lib).filter((x) => x.nexusId === 500).length, 2, "two rows");
    assert.deepEqual(core.otherLineFiles(lib, male), [{ fileId: 20, title: undefined }]);
    core.removeMod(lib, female);

    // What an older EDGEdeck did: the female file became a version of the male one, under its name.
    const merged = core.addMod(lib, cls("bare", "Fam").placements, { name: "Cool Mod", version: "1.1", source: { type: "nexus", modId: 500, fileId: 20 } });
    assert.equal(core.familyOf(lib, merged).mods.length, 2, "merged, as before");
    lib.info.sectionOf = { ...(lib.info.sectionOf ?? {}), "nexus:500": "Visual" };
    assert.deepEqual(core.splitPage(lib, 500, page, "Cool Mod"), ["Cool Mod: Main File - Female"]);
    assert.equal(merged.family, "nexus:500:20");
    assert.equal(merged.name, "Cool Mod: Main File - Female");
    assert.equal(male.name, "Cool Mod", "the first file keeps its name");
    assert.equal(male.source.fileTitle, "Main File - Male", "the file's name filled in");
    assert.equal(lib.info.sectionOf["nexus:500:20"], "Visual", "in the same section");
    assert.deepEqual(core.splitPage(lib, 500, page, "Cool Mod"), [], "once");
    delete lib.info.sectionOf["nexus:500"];
    delete lib.info.sectionOf["nexus:500:20"];
    for (const m of [male, merged]) core.removeMod(lib, m);

    // Imported from Vortex: the page is known, the file is not (issue #4). A main file and an optional
    // one of the same page, as Vortex names their folders.
    const truck = { files: [
      { ...f(40, "Truck Simulator (Full version)", "4.1", "MAIN", 1700000010), file_name: "Truck Simulator (Full version)-600-4-1-1700000010.zip" },
      { ...f(41, "Job Invitation (Robot) - Optional", "2.1", "OPTIONAL", 1700000000), file_name: "Job Invitation (Robot) - Optional-600-2-1-1700000000.zip" },
    ], file_updates: [] };
    assert.equal(core.vortexFile(truck, "Job Invitation (Robot) - Optional-600-2-1-1700000000").file_id, 41, "older Vortex: the file's name");
    assert.equal(core.vortexFile(truck, "Robot Optional-600-2-1-1700000000").file_id, 41, "older Vortex: the upload time");
    assert.equal(core.vortexFile(truck, "Job Invitation (Robot) - Optional 600 2.1 2023-11-14T22-13Z aBc123XyZ").file_id, 41, "newer Vortex: the minute, then the version");
    assert.equal(core.vortexFile(truck, "Something 600 9.9 2023-11-14T22-13Z aBc123XyZ"), undefined, "two files that minute, neither version: no guess");
    assert.equal(core.vortexFile(truck, "Hand named"), undefined);
    assert.equal(core.onlyLine(truck, core.newestFile(truck)), undefined, "a page with an optional file: an unknown file gets no update");
    assert.equal(core.onlyLine(renamed, core.newestFile(renamed)).file_id, 2, "a page with one mod: its newest main file");
    const vMain = core.addMod(lib, cls("bare", "Fam").placements, { name: "Truck Simulator (Full version)", version: "4.1", source: { type: "vortex", modId: 600, path: path.join(tmp, "vortex", "Truck Simulator (Full version)-600-4-1-1700000010") } });
    const vOpt = core.addMod(lib, cls("bare", "Fam").placements, { name: "Job Invitation (Robot) - Optional", version: "2.1", source: { type: "vortex", modId: 600, path: path.join(tmp, "vortex", "Job Invitation (Robot) - Optional-600-2-1-1700000000") } });
    assert.equal(core.familyOf(lib, vOpt).mods.length, 2, "one family before the check, as in the issue");
    core.splitPage(lib, 600, truck, "Truck Simulator");
    assert.equal(vOpt.source.fileId, 41, "the optional file is found from its folder");
    assert.equal(vOpt.source.fileTitle, "Job Invitation (Robot) - Optional");
    assert.equal(vMain.source.fileId, 40, "and the main file");
    assert.equal(core.families(lib).filter((x) => x.nexusId === 600).length, 2, "two mods now, each with its own versions");
    assert.equal(core.newestInLine(truck, core.lineFile(vOpt), core.otherLineFiles(lib, vOpt)).file_id, 41, "the optional file's update is itself, not the main file");
    for (const m of [vMain, vOpt]) core.removeMod(lib, m);
    console.log("nexus file lines: ok");
  }

  // Rename: every version gets the name, the family stays one (its key pinned, so a name-keyed
  // family, its section and loadouts hold), a new version takes the name, and empty puts it back.
  {
    write(path.join(tmp, "ren", "archive", "pc", "mod", "Ren.archive"), "r");
    const placements = [{ from: path.join(tmp, "ren", "archive", "pc", "mod", "Ren.archive"), to: "archive/pc/mod/Ren.archive", kind: "archive" }];
    const v1 = core.addMod(lib, placements, { name: "Neon Signs 1.0", version: "1.0", source: { type: "folder" } });
    const v2 = core.addMod(lib, placements, { name: "Neon Signs 1.1", version: "1.1", source: { type: "folder" } });
    core.settleNewVersion(lib, v2);
    const key = core.familyKey(v1);
    assert.equal(key, "name:neon signs");
    lib.info.sectionOf = { ...(lib.info.sectionOf ?? {}), [key]: "Visual" };
    const fam = core.renameFamily(lib, v2, "Glowing Signs");
    assert.equal(fam.name, "Glowing Signs");
    assert.deepEqual([v1.name, v2.name], ["Glowing Signs", "Glowing Signs"], "every version");
    assert.deepEqual([v1.renamedFrom, v2.renamedFrom], ["Neon Signs 1.0", "Neon Signs 1.1"], "first names kept");
    assert.equal(core.familyKey(v1), key, "the family keeps its key");
    assert.equal(core.families(lib).filter((f) => f.key === key).length, 1, "still one family");
    assert.equal(lib.info.sectionOf[key], "Visual", "its section holds");
    const again = JSON.parse(fs.readFileSync(path.join(libRoot, "library", v1.id, "mod.json"), "utf8"));
    assert.equal(again.name, "Glowing Signs", "saved");
    // A new download under the old name joins the family and takes the new name.
    const v3 = core.addMod(lib, placements, { name: "Neon Signs 1.2", version: "1.2", source: { type: "folder" } });
    core.settleNewVersion(lib, v3);
    assert.equal(v3.name, "Glowing Signs");
    assert.equal(v3.renamedFrom, "Neon Signs 1.2");
    assert.equal(core.familyOf(lib, v3).mods.length, 3);
    assert.match(core.verbs.rename({ lib, libraryRoot: libRoot, game: "" }, v3.id, "").text, /Glowing Signs is now Neon Signs 1\.2/);
    assert.deepEqual([v1.name, v2.name, v3.name], ["Neon Signs 1.0", "Neon Signs 1.1", "Neon Signs 1.2"], "empty puts the first names back");
    assert.equal(v1.renamedFrom, undefined);
    delete lib.info.sectionOf[key];
    for (const m of [v1, v2, v3]) core.removeMod(lib, m);
    console.log("rename: ok");
  }
}

// placeAbove: the loser moves to directly above the winner; already-above is a no-op.
{
  const before = [...lib.info.order];
  const [first, , third] = lib.mods;
  core.placeAbove(lib, third, first);
  assert.equal(lib.info.order.indexOf(third.id), lib.info.order.indexOf(first.id) - 1);
  assert.equal(lib.mods[0].id, third.id);
  core.placeAbove(lib, third, first);
  assert.equal(lib.mods[0].id, third.id, "no-op when already above");
  lib.info.order = before;
  const rank = new Map(before.map((id, k) => [id, k]));
  lib.mods.sort((a, b) => rank.get(a.id) - rank.get(b.id));
  core.saveLibrary(lib);
  console.log("placeAbove: ok");
}

// Sections: a user section between Frameworks and Mods; moving, placing and turning a section on or off.
{
  const before = [...lib.info.order];
  const enabled = new Map(lib.mods.map((m) => [m.id, m.enabled]));
  const names = () => core.sectionsOf(lib).map((s) => s.name);
  const where = (m) => core.sectionsOf(lib).find((s) => s.families.some((f) => f.active.id === m.id))?.name;
  assert.equal(names().at(-1), "Mods", "Mods comes last");
  core.addSection(lib, "Visual");
  core.addSection(lib, "Gameplay");
  assert.throws(() => core.addSection(lib, "mods"), /already a section/);
  assert.throws(() => core.addSection(lib, "visual"), /already a section/);
  assert.deepEqual(names().slice(-3), ["Visual", "Gameplay", "Mods"]);
  const plain = lib.mods.filter((m) => !m.kinds.includes("framework"));
  assert.ok(plain.length >= 2, "the fake library has two plain mods");
  const [a, b] = plain;
  core.putInSection(lib, a, "Gameplay");
  core.putInSection(lib, b, "Gameplay");
  assert.equal(where(a), "Gameplay");
  const reread = core.loadLibrary(libRoot, game);
  assert.equal(reread.info.sectionOf[core.familyKey(a)], "Gameplay", "kept in library.json");
  // Moving within the section: the two swap, whatever sits between them elsewhere.
  const fam = () => core.sectionsOf(lib).find((s) => s.name === "Gameplay").families.map((f) => f.active.id);
  const top = fam()[0];
  assert.equal(core.moveInSection(lib, lib.mods.find((m) => m.id === top), -1), false, "the first cannot go up");
  assert.ok(core.moveInSection(lib, lib.mods.find((m) => m.id === top), 1));
  assert.equal(fam()[1], top, "moved down past its neighbour");
  // Placing next to a mod in another section moves it there too.
  const other = lib.mods.find((m) => m.id !== a.id && m.id !== b.id && !m.kinds.includes("framework"));
  if (other) {
    core.placeNextTo(lib, other, a, true);
    assert.equal(where(other), "Gameplay");
    assert.equal(lib.info.order.indexOf(other.id), lib.info.order.indexOf(a.id) + 1, "directly below");
    core.putInSection(lib, other, "Mods");
    assert.equal(lib.info.sectionOf[core.familyKey(other)], undefined, "back where its kinds put it: no entry");
  }
  // A section's box.
  core.setSectionOn(lib, "Gameplay", false);
  assert.ok(!a.enabled && !b.enabled);
  core.setSectionOn(lib, "Gameplay", true);
  assert.ok(a.enabled && b.enabled);
  core.moveSection(lib, "Gameplay", -1);
  assert.deepEqual(names().slice(-3), ["Gameplay", "Visual", "Mods"]);
  core.renameSection(lib, "Gameplay", "Play");
  assert.equal(where(a), "Play");
  core.deleteSection(lib, "Play");
  core.deleteSection(lib, "Visual");
  assert.equal(where(a), "Mods", "back in Mods");
  assert.deepEqual(lib.info.sections, []);
  for (const m of lib.mods) if (m.enabled !== enabled.get(m.id)) { m.enabled = enabled.get(m.id); core.saveMod(lib, m); }
  lib.info.order = before;
  const rank = new Map(before.map((id, k) => [id, k]));
  lib.mods.sort((x, y) => rank.get(x.id) - rank.get(y.id));
  core.saveLibrary(lib);
  console.log("sections: ok");
}

// Page groups: two files of one Nexus page (here -KS- UV Texture Framework, mod 3783, as its page
// had them on 2026-11-02) under one parent row. The group keeps together in the order, sits in one
// section, moves as one; its files move only among themselves; the box remembers what was on.
{
  const before = [...lib.info.order];
  const f = (file_id, name, version, category_name, t) => ({ file_id, name, version, category_name, is_primary: false, uploaded_timestamp: t, file_name: `${file_id}.zip`, size_kb: 1 });
  const uv = { files: [
    f(79361, "2. UV Framework 3.2.1 Classic install", "3.2.1", "OLD_VERSION", 1),
    f(81119, "UV4 Prelim Release (Supports ALL female bodies)", "4.0", "OLD_VERSION", 2),
    f(116256, "1. UV Framework 4.1", "4.1", "OLD_VERSION", 3),
    f(116258, "2. (OPTIONAL) UV HQ Arms", "1.0", "ARCHIVED", 4),
    f(116264, "2. (OPTIONAL) UV HQ Arms", "1.1", "MAIN", 5),
    f(116788, "1. UV Framework 4.1", "4.1", "MAIN", 6),
    f(27051, "Nanarc's Arm Tattoo Overlays", "1.0", "OPTIONAL", 0),
  ], file_updates: [[79361, 116256], [116256, 116263], [116263, 116268], [116268, 116788], [116258, 116264]].map(([o, n]) => ({ old_file_id: o, new_file_id: n, new_file_name: "", uploaded_timestamp: 0 })) };
  assert.equal(core.lineFor(uv, { fileId: 116264 }, [[{ fileId: 116788 }]]), undefined, "HQ Arms is a mod of its own");
  assert.equal(core.lineFor(uv, { fileId: 116788 }, [[{ fileId: 81119 }]]), 0, "4.1 follows the retired 4.0 prelim");
  assert.equal(core.newestInLine(uv, { fileId: 79361 }).file_id, 116788, "Classic install 3.2.1 became UV Framework 4.1");
  assert.equal(core.newestInLine(uv, { fileId: 116258 }).file_id, 116264);
  assert.equal(core.newestInLine(uv, { fileId: 27051 }).file_id, 27051);
  assert.equal(core.fileLabel("2. (OPTIONAL) UV HQ Arms"), "(OPTIONAL) UV HQ Arms");
  assert.equal(core.lineName("-KS- UV Texture Framework", "2. (OPTIONAL) UV HQ Arms"), "-KS- UV Texture Framework: (OPTIONAL) UV HQ Arms");

  const page = "-KS- UV Texture Framework";
  const nexus = { name: page, version: "4.1", latestVersion: "", latestFileId: 0, latestFileName: "", checked: "2026-11-02T00:00:00Z" };
  const add = (name, version, fileId, fileTitle, family) => {
    const m = core.addMod(lib, cls("bare", "Fam").placements, { name, version, source: { type: "nexus", modId: 3783, fileId, fileTitle } });
    m.nexus = nexus;
    if (family) m.family = family;
    core.saveMod(lib, m);
    return m;
  };
  const fw = add(page, "4.1", 116788, "1. UV Framework 4.1");
  const between = core.addMod(lib, cls("bare", "Fam").placements, { name: "Between", version: "1.0", source: { type: "folder" } });
  const arms = add(`${page}: (OPTIONAL) UV HQ Arms`, "1.1", 116264, "2. (OPTIONAL) UV HQ Arms", "nexus:3783:116258");
  const groups = () => core.pageGroups(core.families(lib));
  assert.equal(groups().length, 1);
  const g = groups()[0];
  assert.equal(g.key, "page:3783");
  assert.equal(g.name, page);
  assert.deepEqual(g.families.map((x) => core.childName(g, x)), ["UV Framework", "(OPTIONAL) UV HQ Arms"]);
  assert.ok(core.gatherGroups(lib), "the order changes");
  const at = (m) => lib.info.order.indexOf(m.id);
  assert.deepEqual([at(arms) - at(fw), at(between) - at(arms)], [1, 1], "the page's files together, the other mod below them");
  assert.equal(core.gatherGroups(lib), false, "once");
  const mods = () => core.sectionsOf(lib).find((s) => s.name === "Mods");
  assert.deepEqual(mods().groups.map((x) => x.key), ["page:3783"]);

  // The box: off and remember, then back on with what was on.
  const fam = (m) => core.families(lib).find((x) => x.key === core.familyKey(m));
  let choice = core.groupToggle(lib, groups()[0]);
  assert.deepEqual([choice.on, choice.families.length], [false, 2]);
  core.setFamiliesOn(lib, choice.families, false);
  assert.ok(!fw.enabled && !arms.enabled);
  assert.equal(core.groupState(groups()[0]), "none");
  choice = core.groupToggle(lib, groups()[0]);
  assert.deepEqual([choice.on, choice.families.map((x) => x.key).sort()], [true, [core.familyKey(fw), core.familyKey(arms)].sort()], "both were on");
  core.setFamiliesOn(lib, [fam(arms)], true);
  assert.equal(core.groupState(groups()[0]), "some");
  core.setFamiliesOn(lib, core.groupToggle(lib, groups()[0]).families, false);
  choice = core.groupToggle(lib, groups()[0]);
  assert.deepEqual(choice.families.map((x) => x.key), [core.familyKey(arms)], "only the one that was on");
  core.setFamiliesOn(lib, choice.families, true);
  assert.ok(arms.enabled && !fw.enabled);

  // One section for the group; its files move among themselves; other mods move past the whole group.
  core.addSection(lib, "Bodies");
  core.putInSection(lib, arms, "Bodies");
  assert.deepEqual([lib.info.sectionOf[core.familyKey(fw)], lib.info.sectionOf[core.familyKey(arms)]], ["Bodies", "Bodies"], "the whole group");
  const bodies = () => core.sectionsOf(lib).find((s) => s.name === "Bodies");
  assert.ok(core.moveInSection(lib, arms, -1), "a file moves up past the other");
  assert.ok(at(arms) < at(fw));
  assert.equal(core.moveInSection(lib, arms, -1), false, "not out of its group");
  core.putInSection(lib, between, "Bodies");
  assert.deepEqual(bodies().families.map((x) => x.active.id), [arms.id, fw.id, between.id]);
  assert.ok(core.moveInSection(lib, between, -1), "the other mod moves up past the whole group");
  assert.deepEqual(bodies().families.map((x) => x.active.id), [between.id, arms.id, fw.id]);
  assert.ok(core.moveGroupInSection(lib, "page:3783", -1), "the group moves up as one");
  assert.deepEqual(bodies().families.map((x) => x.active.id), [arms.id, fw.id, between.id]);
  core.placeNextTo(lib, between, arms, true);
  assert.deepEqual(bodies().families.map((x) => x.active.id), [arms.id, fw.id, between.id], "dropped on a file: below the whole group");
  core.placeNextTo(lib, fw, between, true);
  assert.equal(at(fw), at(arms) + 1, "a file does not leave its group");
  core.placeNextTo(lib, fw, arms, false);
  assert.ok(at(fw) < at(arms), "but trades places within it");
  core.placeGroupNextTo(lib, "page:3783", between, true);
  assert.deepEqual(bodies().families.map((x) => x.active.id), [between.id, fw.id, arms.id], "the group below the other mod");

  core.deleteSection(lib, "Bodies");
  delete lib.info.groupOn;
  for (const m of [fw, arms, between]) core.removeMod(lib, m);
  lib.info.order = before;
  core.saveLibrary(lib);
  console.log("page groups: ok");
}

// The page's columns: the player's choice, else the column's default; a sort shows its column.
{
  const ids = core.PageColumns.map((c) => c.id);
  assert.deepEqual(ids, ["ver", "kind", "size", "added", "updated", "status"], "in order");
  assert.deepEqual(core.PageColumns.filter((c) => c.on).map((c) => c.id), ["ver", "kind", "size", "status"], "the columns from before the Columns button start on, Added and Updated off");
  assert.equal(new Set(ids).size, ids.length, "ids are unique: they are kept in the player's choices");
  for (const c of core.PageColumns) {
    const words = c.tip.split(/\s+/).length;
    assert.ok(c.label && words >= 2 && words <= 5, `${c.id}: a name, and a tooltip of 2 to 5 words ("${c.tip}")`);
  }
  assert.deepEqual(core.shownColumns({}), ["ver", "kind", "size", "status"], "a player who never chose sees what they saw before");
  assert.deepEqual(core.shownColumns({}, { byDate: true }), ["ver", "kind", "size", "updated", "status"], "Newest update first shows Updated while it is on");
  assert.deepEqual(core.shownColumns({ size: false, status: false }), ["ver", "kind"]);
  assert.deepEqual(core.shownColumns({ size: false }, { bySize: true }), ["ver", "kind", "size", "status"], "Largest first shows Size while it is on");
  assert.deepEqual(core.shownColumns({ added: true, updated: true, kind: false }), ["ver", "size", "added", "updated", "status"]);
  const later = { id: "later", heading: "Later", label: "Later", on: false };
  assert.equal(core.columnShown(later, {}), false, "a new column starts off");
  assert.equal(core.columnShown(later, { later: true }), true, "until the player turns it on");
  assert.deepEqual(core.cleanChoices({ size: false, status: "no", bogus: true }), { size: false }, "only known columns, only true or false");
  assert.deepEqual(core.cleanChoices(undefined), {});
  // A click on a heading: sort by it, then the other way, then back to load order.
  assert.deepEqual(Object.keys(core.SortFirstDesc).sort(), ["name", ...ids].sort(), "every heading but the box and the buttons sorts");
  assert.deepEqual(core.nextSort(null, "size", true), { col: "size", desc: true }, "Size: largest first on the first click");
  assert.deepEqual(core.nextSort({ col: "size", desc: true }, "size", true), { col: "size", desc: false }, "the second click turns it round");
  assert.equal(core.nextSort({ col: "size", desc: false }, "size", true), null, "the third goes back to load order");
  assert.deepEqual(core.nextSort(null, "name", false), { col: "name", desc: false }, "Mod: A to Z first");
  assert.deepEqual(core.nextSort({ col: "name", desc: false }, "name", false), { col: "name", desc: true });
  assert.deepEqual(core.nextSort({ col: "name", desc: true }, "size", true), { col: "size", desc: true }, "another heading starts its own first direction");
  // The page runs nextSort's own source: it must stand alone.
  const pageNextSort = new Function(`return (${core.nextSort.toString()})`)();
  assert.deepEqual(pageNextSort({ col: "kind", desc: false }, "kind", false), { col: "kind", desc: true }, "nextSort's source runs alone");
  console.log("page columns: ok");
}

// The Mods view's Filter: exactly what was typed, every word, any order, in a name or a path; never adds.
{
  const files = ["red4ext/plugins/Codeware/Codeware.dll", "red4ext/plugins/Codeware/Scripts/Codeware.reds", "r6/scripts/Other/x.reds"];
  assert.deepEqual(core.filterWords("  Code  DLL "), ["code", "dll"]);
  assert.deepEqual(core.filterMod(["Codeware"], files, []), { all: true }, "no words: everything");
  assert.deepEqual(core.filterMod(["Codeware"], files, core.filterWords("ware code")), { all: true }, "any order, in the name: the whole mod");
  assert.deepEqual(core.filterMod(["Codeware"], files, core.filterWords("codeware dll")), { files: ["red4ext/plugins/Codeware/Codeware.dll"] }, "words across the name and a path: those files");
  assert.deepEqual(core.filterMod(["Codeware"], files, core.filterWords("other")), { files: ["r6/scripts/Other/x.reds"] }, "a path alone");
  assert.equal(core.filterMod(["Codeware"], files, core.filterWords("codeware lua")), undefined, "every word required");
  assert.equal(core.filterMod(["Codeware"], files, core.filterWords("codewear")), undefined, "words are matched as typed, not loosely");
  assert.deepEqual(core.filterMod(["Main File", "Big Pack"], [], core.filterWords("big")), { all: true }, "a page group's name counts for its files");
  console.log("view filter: ok");
}

// Connect an Assistant (src/connect.ts, EDGEfx's pattern): which assistants are found, how each reaches EDGEdeck now,
// and what connecting runs. A scratch home folder and stand-in commands: never the owner's real settings or the real
// claude and codex.
await (async () => {
  const home = fs.mkdtempSync(path.join(tmp, "connect-"));
  const write = (file, body) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof body === "string" ? body : JSON.stringify(body)); };
  const commands = (answer, fail = []) => {
    const ran = [];
    const run = async (line, cwd) => {
      ran.push({ line, cwd });
      const failed = fail.some((f) => f.test(line));
      return { ok: answer.some((c) => line.startsWith(`${c} `)) && !failed, out: failed ? "refused\nmore" : "ok" };
    };
    return { run, ran };
  };
  const NODE = { command: "node", env: {} };
  const FILE = "C:\\Users\\x\\AppData\\Local\\EDGEdeck\\server\\edgedeck-mcp.cjs";
  const ARGS = core.serverArgs("E:\\Mods\\Library\\", "E:\\Steam\\Cyberpunk 2077");

  // Found by the command, or by the settings folder.
  assert.deepEqual(await core.findAssistants(home, commands([]).run), [], "nothing on a clean PC");
  fs.mkdirSync(path.join(home, ".codex"));
  const one = await core.findAssistants(home, commands([]).run);
  assert.deepEqual(one.map((a) => [a.id, a.cli]), [["codex", false]]);
  assert.match(core.stateOf(one[0]), /codex command is not on the PATH/);
  assert.deepEqual((await core.findAssistants(home, commands(["claude", "codex"]).run)).map((a) => [a.id, a.cli]), [["claude", true], ["codex", true]]);

  // How each reaches EDGEdeck: for every session, in this folder only, or through a plugin.
  write(path.join(home, ".claude.json"), { mcpServers: { edgedeck: {} }, projects: { "E:/Mods/Proj": { mcpServers: { edgedeck: {} } } } });
  write(path.join(home, ".codex", "config.toml"), "[mcp_servers.pencil]\ncommand = \"x\"\n\n[mcp_servers.edgedeck]\ncommand = \"node\"\n");
  const [claude, codex] = await core.findAssistants(home, commands(["claude", "codex"]).run, "e:\\mods\\proj\\");
  assert.deepEqual(claude.connected, { user: true, here: true, plugin: undefined });
  assert.equal(core.stateOf(claude), "connected");
  assert.deepEqual(codex.connected, { user: true, here: false });
  const dir = path.join(home, ".claude", "plugins", "cache", "edgemodders", "edge", "0.3.0");
  write(path.join(home, ".claude", "plugins", "installed_plugins.json"), { version: 2, plugins: { "edge@edgemodders": [{ scope: "user", installPath: dir }] } });
  write(path.join(dir, ".claude-plugin", "plugin.json"), { name: "edge", mcpServers: { rednode: {} } });
  write(path.join(home, ".claude", "settings.json"), { enabledPlugins: { "edge@edgemodders": true } });
  assert.equal(core.pluginWith(home, "edgedeck"), undefined, "installed and enabled, but without edgedeck");
  write(path.join(dir, ".claude-plugin", "plugin.json"), { name: "edge", mcpServers: { rednode: {}, edgedeck: {} } });
  assert.equal(core.pluginWith(home, "edgedeck"), "plugin:edge:edgedeck");
  write(path.join(home, ".claude", "settings.json"), { enabledPlugins: { "edge@edgemodders": false } });
  assert.equal(core.pluginWith(home, "edgedeck"), undefined, "not enabled");
  write(path.join(home, ".claude", "settings.json"), { enabledPlugins: { "edge@edgemodders": true } });
  const [withPlugin] = await core.findAssistants(home, commands(["claude"]).run);
  assert.match(core.stateOf(withPlugin), /^connected twice: by the EDGE plugin \(plugin:edge:edgedeck\) and by an entry of its own$/);
  write(path.join(home, ".claude.json"), {});
  assert.equal(core.stateOf((await core.findAssistants(home, commands(["claude"]).run))[0]), "connected by the EDGE plugin (plugin:edge:edgedeck)");

  // The lines: the server's file, then the library and game folders, each quoted, no backslash before a closing quote.
  assert.deepEqual(ARGS, ["--library", "E:\\Mods\\Library", "--game", "E:\\Steam\\Cyberpunk 2077"]);
  assert.deepEqual(core.serverArgs("E:\\"), ["--library", "E:/"], "a drive root");
  assert.equal(core.addLine("claude", { command: "C:\\Code\\Code.exe", env: { ELECTRON_RUN_AS_NODE: "1" } }, FILE, ARGS), `claude mcp add --scope user edgedeck -e ELECTRON_RUN_AS_NODE=1 -- "C:\\Code\\Code.exe" "${FILE}" --library "E:\\Mods\\Library" --game "E:\\Steam\\Cyberpunk 2077"`);
  assert.equal(core.addLine("codex", NODE, FILE, ARGS), `codex mcp add edgedeck -- "node" "${FILE}" --library "E:\\Mods\\Library" --game "E:\\Steam\\Cyberpunk 2077"`);

  // Connecting takes the earlier registrations away first, each through its assistant's own command.
  const c = commands(["claude"]);
  const done = await core.connect({ id: "claude", name: "Claude Code", cli: true, connected: { user: true, here: true } }, c.run, NODE, FILE, "E:\\Mods\\Proj", ARGS);
  assert.ok(done.ok && /list your mods/.test(done.said));
  assert.deepEqual(c.ran, [
    { line: "claude mcp remove --scope user edgedeck", cwd: undefined },
    { line: "claude mcp remove --scope local edgedeck", cwd: "E:\\Mods\\Proj" },
    { line: core.addLine("claude", NODE, FILE, ARGS), cwd: undefined },
  ]);
  const x = commands(["codex"]);
  assert.ok((await core.connect({ id: "codex", name: "Codex", cli: true, connected: { user: false, here: false } }, x.run, NODE, FILE, undefined, ARGS)).ok);
  assert.deepEqual(x.ran.map((r) => r.line), [core.addLine("codex", NODE, FILE, ARGS)], "nothing to remove first");

  // Refusals, with nothing run: a plugin has it, connected twice, a %VARIABLE% path (the library's too), no command.
  const r = commands(["claude"]);
  const plugin = await core.connect({ id: "claude", name: "Claude Code", cli: true, connected: { user: false, here: false, plugin: "plugin:edge:edgedeck" } }, r.run, NODE, FILE);
  assert.ok(!plugin.ok && /already connects EDGEdeck to Claude Code/.test(plugin.said) && /run every tool twice/.test(plugin.said));
  const twice = await core.connect({ id: "claude", name: "Claude Code", cli: true, connected: { user: true, here: true, plugin: "plugin:edge:edgedeck" } }, r.run, NODE, FILE, "E:\\Mods\\Proj");
  assert.ok(!twice.ok && /Nothing was changed/.test(twice.said));
  assert.equal(twice.copy, "claude mcp remove --scope user edgedeck\nclaude mcp remove --scope local edgedeck", "two lines, no &&: PowerShell 5.1 refuses it");
  const percent = await core.connect({ id: "codex", name: "Codex", cli: true, connected: { user: false, here: false } }, r.run, NODE, FILE, undefined, core.serverArgs("E:\\%MODS%\\Library"));
  assert.ok(!percent.ok && /%VARIABLE%/.test(percent.said) && /%MODS%/.test(percent.said));
  const none = await core.connect({ id: "claude", name: "Claude Code", cli: false, connected: { user: false, here: false } }, r.run, NODE, FILE);
  assert.ok(!none.ok && /isn't on the PATH/.test(none.said));
  assert.deepEqual(r.ran, [], "nothing was run for any of these");

  // An add that fails after a remove says the assistant has none now.
  const f = commands(["codex"], [/^codex mcp add/]);
  const failed = await core.connect({ id: "codex", name: "Codex", cli: true, connected: { user: true, here: false } }, f.run, NODE, FILE);
  assert.match(failed.said, /Codex didn't take the server: refused\. EDGEdeck's earlier registration \(for every session\) was removed before, so Codex has none now/);

  // claude found where its installer put it when the PATH lacks it, and run by its full path; codex left alone.
  const spot = core.spotsOf(home).claude[1];
  write(spot, "@echo off");
  const p = commands([`"${spot}"`]);
  const shell = await core.withCommands(home, p.run);
  assert.ok((await shell("claude --version")).ok, "found off the PATH");
  await shell("codex mcp add edgedeck");
  assert.deepEqual(p.ran.slice(-2).map((r) => r.line), [`"${spot}" --version`, "codex mcp add edgedeck"]);
  assert.equal(await core.withCommands(home, commands(["claude", "codex"]).run).then((r) => typeof r), "function");

  // The name once.
  assert.equal(core.titled("EDGEdeck is connected to Codex."), "EDGEdeck is connected to Codex.");
  assert.equal(core.titled("Codex didn't take the server."), "EDGEdeck: Codex didn't take the server.");

  // The five apps, found by their settings folder alone, each written into its own file after a backup.
  const apps = fs.mkdtempSync(path.join(tmp, "connect-apps-"));
  const none2 = commands([]);
  assert.deepEqual(await core.findAssistants(apps, none2.run), [], "no folders, no apps");
  const desktopFile = path.join(apps, "AppData", "Roaming", "Claude", "claude_desktop_config.json");
  write(desktopFile, { mcpServers: { other: { command: "x" } }, theme: "dark" });
  fs.mkdirSync(path.join(apps, ".gemini"));
  write(path.join(apps, ".cursor", "mcp.json"), "{ // a comment\n \"mcpServers\": {} }");
  write(path.join(apps, ".codeium", "windsurf", "mcp_config.json"), { mcpServers: [] });
  write(path.join(apps, ".config", "opencode", "opencode.jsonc"), { mcp: {} });
  const found = await core.findAssistants(apps, none2.run);
  assert.deepEqual(found.map((a) => a.id), ["desktop", "gemini", "cursor", "windsurf", "opencode"]);
  assert.ok(found.every((a) => a.cli && core.stateOf(a) === ""), "found, not connected");
  assert.ok(found.find((a) => a.id === "opencode").config.endsWith("opencode.jsonc"), "OpenCode's .jsonc when there is no .json");
  assert.ok(none2.ran.every((r) => /^(claude|codex) --version$/.test(r.line)), "no app's command is run");
  const byId = Object.fromEntries(found.map((a) => [a.id, a]));
  const STAMP = "20261227120000";

  // Claude Desktop: its entry with the library after the file, every other entry kept, the file as it was beside it.
  const before = fs.readFileSync(desktopFile, "utf8");
  const d = await core.connect(byId.desktop, none2.run, NODE, FILE, undefined, ARGS, STAMP);
  assert.ok(d.ok && /list your mods/.test(d.said));
  assert.match(d.said, /^EDGEdeck is connected to Claude Desktop\. Quit Claude Desktop/, "the next step first: a folded notification shows one line");
  assert.match(d.said, /kept beside it as claude_desktop_config\.json\.20261227120000\.edgedeck-backup\.$/);
  const written = JSON.parse(fs.readFileSync(desktopFile, "utf8"));
  assert.deepEqual(written.mcpServers.edgedeck, { command: "node", args: [FILE, ...ARGS] });
  assert.deepEqual(written.mcpServers.other, { command: "x" });
  assert.equal(written.theme, "dark");
  assert.equal(fs.readFileSync(`${desktopFile}.${STAMP}.edgedeck-backup`, "utf8"), before, "the backup is the file as it was");
  assert.equal(core.stateOf((await core.findAssistants(apps, none2.run)).find((a) => a.id === "desktop")), "connected");
  // Gemini CLI: no file yet, made without a backup; the editor's binary carries its env.
  const g = await core.connect(byId.gemini, none2.run, { command: "C:\\Code\\Code.exe", env: { ELECTRON_RUN_AS_NODE: "1" } }, FILE, undefined, ARGS, STAMP);
  assert.ok(g.ok && !/kept beside it/.test(g.said));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(apps, ".gemini", "settings.json"), "utf8")).mcpServers.edgedeck, { command: "C:\\Code\\Code.exe", args: [FILE, ...ARGS], env: { ELECTRON_RUN_AS_NODE: "1" } });
  // Cursor (comments) and Windsurf (a list where servers go) are left untouched, with the entry to copy.
  const cursorText = fs.readFileSync(byId.cursor.config, "utf8");
  const cu = await core.connect(byId.cursor, none2.run, NODE, FILE, undefined, ARGS, STAMP);
  assert.ok(!cu.ok && /not plain JSON/.test(cu.said) && cu.copy.includes('"edgedeck"'));
  assert.equal(fs.readFileSync(byId.cursor.config, "utf8"), cursorText);
  const ws = await core.connect(byId.windsurf, none2.run, NODE, FILE, undefined, ARGS, STAMP);
  assert.ok(!ws.ok && /in a shape EDGEdeck does not know/.test(ws.said));
  assert.ok(!fs.readdirSync(path.dirname(byId.windsurf.config)).some((f) => /backup|\.tmp$/.test(f)), "no backup or temp file left for an untouched file");
  // OpenCode: the command as a list, the library in it too.
  assert.ok((await core.connect(byId.opencode, none2.run, NODE, FILE, undefined, ARGS, STAMP)).ok);
  assert.deepEqual(JSON.parse(fs.readFileSync(byId.opencode.config, "utf8")).mcp.edgedeck, { type: "local", command: ["node", FILE, ...ARGS], enabled: true });
  assert.match(core.addLine("opencode", NODE, FILE, ARGS), /"mcp": \{\s+"edgedeck": \{\s+"type": "local"/);
  // A %VARIABLE% in a path is refused before anything is written.
  const pct = await core.connect(byId.gemini, none2.run, NODE, FILE, undefined, core.serverArgs("%MODS%\\Library"), STAMP);
  assert.ok(!pct.ok && /%MODS%/.test(pct.said) && pct.copy);
  // A file that cannot be written (a folder in its place) stays as it was, with no temp file or backup left.
  const blocked = { ...byId.gemini, config: path.join(apps, ".gemini", "blocked.json") };
  fs.mkdirSync(blocked.config);
  write(path.join(blocked.config, "x"), "x");
  const bl = await core.connect(blocked, none2.run, NODE, FILE, undefined, ARGS, STAMP);
  assert.ok(!bl.ok && /was not changed/.test(bl.said) && bl.copy);
  assert.ok(!fs.readdirSync(path.join(apps, ".gemini")).some((f) => /blocked\.json\.(.*backup|.*\.tmp)$/.test(f)), "no temp file or backup left");
  console.log("connect an assistant: ok");
})();

// Loadouts: save the current set, change things, load it back.
{
  const file = core.saveLoadout(lib, "smoke", "2.31");
  assert.ok(fs.existsSync(file));
  const was = lib.mods.map((m) => [m.id, m.enabled]);
  lib.mods[0].enabled = !lib.mods[0].enabled;
  core.saveMod(lib, lib.mods[0]);
  const extra = core.addMod(lib, cls("bare", "Extra").placements, { name: "Extra", source: { type: "folder" } });
  const r = core.applyLoadout(lib, file);
  assert.deepEqual(lib.mods.filter((m) => m.id !== "extra").map((m) => [m.id, m.enabled]), was);
  assert.deepEqual(r.extra, ["Extra"]);
  assert.equal(lib.mods.find((m) => m.id === "extra").enabled, false);
  assert.equal(core.listLoadouts(libRoot).length, 1);
  core.removeMod(lib, extra);
  console.log("loadouts: ok");
}

// Active loadouts: Default made from the state now, changes saved into it, another one edited
// without touching the mods, switching, and export and import.
{
  const on = () => lib.mods.filter((m) => m.enabled).map((m) => m.id).sort();
  const before = on();
  delete lib.info.activeLoadout;
  assert.equal(core.activeLoadout(lib), "Default");
  assert.ok(core.findLoadout(libRoot, "Default"));
  // A change to the mods goes into the active loadout.
  const first = lib.mods.find((m) => m.enabled);
  first.enabled = false;
  core.saveMod(lib, first);
  assert.ok(core.syncActiveLoadout(lib), "wrote");
  assert.equal(core.syncActiveLoadout(lib), false, "nothing new to write");
  const def = core.readLoadout(core.findLoadout(libRoot, "Default").file);
  assert.equal(def.mods.find((e) => e.id === first.id).enabled, false);
  // A second loadout, every mod off, edited while Default stays active.
  assert.throws(() => core.newLoadout(lib, "default"), /already a loadout/);
  core.newLoadout(lib, "Testing");
  core.setInLoadout(lib, "Testing", first, { enabled: true });
  assert.equal(first.enabled, false, "the mods are not touched");
  const testing = core.readLoadout(core.findLoadout(libRoot, "Testing").file);
  assert.deepEqual(testing.mods.filter((e) => e.enabled).map((e) => e.id), [first.id]);
  // Switching: Testing's choices go on, everything else off; Default keeps its own.
  const r = core.makeActive(lib, "Testing");
  assert.equal(lib.info.activeLoadout, "Testing");
  assert.deepEqual(on(), [first.id]);
  assert.equal(r.on, 1);
  assert.throws(() => core.deleteLoadout(lib, "Testing"), /active loadout/);
  core.makeActive(lib, "Default");
  assert.deepEqual(on(), before.filter((id) => id !== first.id));
  // Rename, export, import under a free name, delete.
  core.renameLoadout(lib, "Testing", "Night city");
  assert.ok(core.findLoadout(libRoot, "Night city") && !core.findLoadout(libRoot, "Testing"));
  const out = path.join(tmp, "shared-loadout.json");
  core.exportLoadout(lib, "Night city", out);
  assert.equal(core.importLoadout(lib, out), "Night city (2)");
  core.deleteLoadout(lib, "Night city (2)");
  core.deleteLoadout(lib, "Night city");
  first.enabled = true;
  core.saveMod(lib, first);
  core.syncActiveLoadout(lib);
  assert.deepEqual(on(), before);
  console.log("active loadouts: ok");
}

// The command line over the same library.
{
  const cli = (...a) => execFileSync(process.execPath, [path.join(root, "bin", "edgedeck.mjs"), "--library", libRoot, "--game", game, ...a], { encoding: "utf8" }).trim();
  const listed = JSON.parse(cli("list", "--json"));
  assert.equal(listed.mods.length, lib.mods.length);
  assert.ok(cli("off", "bare").includes("bare: off"));
  assert.ok(cli("on", "bare").includes("bare: on"));
  assert.ok(cli("conflicts").includes("wins over"));
  assert.ok(cli("loadout", "list").includes("smoke"));
  const dep = JSON.parse(cli("deploy", "--json"));
  assert.equal(typeof dep.linked, "number");
  assert.match(cli("changes"), /no changes|missing|changed/);
  assert.ok(cli("mod", "bare").includes("CoolMod.archive"));
  const modJson = JSON.parse(cli("mod", "bare", "--json"));
  assert.equal(modJson.id, "bare");
  assert.ok(modJson.files.every((f) => typeof f.bytes === "number"));
  console.log("cli: ok");
}

// No --library or --game: the extension's settings in VS Code's settings.json (JSONC) are used (#20).
{
  const settings = path.join(tmp, "vscode-settings.json");
  const esc = (p) => JSON.stringify(p);
  fs.writeFileSync(settings, `\uFEFF{\n  // "edgedeck.libraryPath": "C:\\\\nowhere",\n  /* a block comment, with "edgedeck.gamePath": "x" */\n  "edgedeck.libraryPath": ${esc(libRoot)},\n  "edgedeck.gamePath": ${esc(game)},\n  "other": "a,}",\n}\n`);
  assert.equal(core.vscodeSetting("edgedeck.libraryPath", settings), libRoot);
  assert.equal(core.vscodeSetting("other", settings), "a,}");
  assert.equal(core.vscodeSetting("edgedeck.nothing", settings), undefined);
  assert.equal(core.vscodeSetting("edgedeck.libraryPath", path.join(tmp, "no-such.json")), undefined);
  const empty = path.join(tmp, "vscode-settings-empty.json");
  fs.writeFileSync(empty, `{ "edgedeck.libraryPath": "  " }`);
  assert.equal(core.vscodeSetting("edgedeck.libraryPath", empty), undefined);
  const bare = (file, ...a) => execFileSync(process.execPath, [path.join(root, "bin", "edgedeck.mjs"), ...a], { encoding: "utf8", env: { ...process.env, EDGEDECK_VSCODE_SETTINGS: file } }).trim();
  const listed = JSON.parse(bare(settings, "list", "--json"));
  assert.equal(listed.library, libRoot);
  assert.equal(listed.game, game);
  assert.equal(listed.mods.length, lib.mods.length);
  const other = path.join(tmp, "flag-library");
  assert.equal(JSON.parse(bare(settings, "--library", other, "--game", game, "list", "--json")).mods.length, 0);
  console.log("settings from VS Code: ok");
}

// The MCP server over stdio: the same verbs as tools, through the SDK's client.
{
  const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
  const client = new Client({ name: "smoke", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, "dist", "mcp.js"), "--library", libRoot, "--game", game], stderr: "pipe" }));
  const tools = (await client.listTools()).tools;
  const names = tools.map((t) => t.name).sort();
  for (const n of ["edgedeck_add", "edgedeck_changes", "edgedeck_conflicts", "edgedeck_deploy", "edgedeck_list", "edgedeck_loadout", "edgedeck_mod", "edgedeck_move", "edgedeck_pending", "edgedeck_remove", "edgedeck_requirements", "edgedeck_turn", "edgedeck_undo", "edgedeck_vortex"]) assert.ok(names.includes(n), `tool ${n} missing from ${names.join(", ")}`);
  // Claude Code asks the player before these, in every permission mode; no other tool asks.
  const asking = tools.filter((t) => t._meta?.["anthropic/requiresUserInteraction"] === true).map((t) => t.name).sort();
  assert.deepEqual(asking, ["edgedeck_deploy", "edgedeck_remove", "edgedeck_undo"]);
  const text = (r) => r.content.map((c) => c.text).join("");
  const listed = await client.callTool({ name: "edgedeck_list", arguments: {} });
  assert.ok(!listed.isError && text(listed).includes("bare"), text(listed));
  const off = await client.callTool({ name: "edgedeck_turn", arguments: { id: "bare", on: false } });
  assert.ok(text(off).includes("bare: off"));
  assert.equal(core.loadLibrary(libRoot, game).mods.find((m) => m.id === "bare").enabled, false, "the change reached the library files");
  await client.callTool({ name: "edgedeck_turn", arguments: { id: "bare", on: true } });
  const pending = await client.callTool({ name: "edgedeck_pending", arguments: {} });
  assert.ok(!pending.isError);
  const bad = await client.callTool({ name: "edgedeck_mod", arguments: { id: "no-such-mod" } });
  assert.ok(bad.isError && text(bad).includes("no mod with id"));
  await client.close();
  console.log(`mcp: ok (${names.length} tools)`);
}

// Turn a mod off: its files leave on the next deploy.
rooted.enabled = false;
core.saveMod(lib, rooted);
r2 = core.deploy(lib, game);
assert.equal(r2.removed, 4);
assert.ok(!fs.existsSync(path.join(game, "archive", "pc", "mod", "Rooted.archive")));
assert.ok(!fs.existsSync(path.join(game, "r6", "tweaks", "Rooted")), "folder EDGEdeck created is gone");
console.log("off: ok");

// A foreign file in the way is backed up and restored on undo.
rooted.enabled = true;
core.saveMod(lib, rooted);
fs.writeFileSync(path.join(game, "archive", "pc", "mod", "Rooted.archive"), "user's own archive");
r2 = core.deploy(lib, game);
assert.equal(r2.backedUp, 1);
const u = core.undo(lib, game);
assert.equal(u.skipped.length, 0);
assert.equal(fs.readFileSync(path.join(game, "archive", "pc", "mod", "Rooted.archive"), "utf8"), "user's own archive", "backup restored");
assert.ok(!fs.existsSync(path.join(game, core.ManifestName)));
assert.ok(!fs.existsSync(path.join(game, "archive", "pc", "mod", "modlist.txt")));
assert.ok(fs.existsSync(path.join(game, "r6", "scripts", "UserOwn.reds")), "never touched the user's file");
assert.ok(fs.existsSync(path.join(game, "r6", "scripts")), "pre-existing folder kept");
console.log("undo: ok");

// Archive conflicts: pure intersection of listings, winners first.
{
  const L = (mod, archive, entries) => ({ mod, archive, resources: new Map(entries) });
  const summary = core.findArchiveConflicts([
    L("a", "archive/pc/mod/A.archive", [["1", "base/x.mesh"], ["2", "base/y.mesh"]]),
    L("b", "archive/pc/mod/B.archive", [["2", "base/y.mesh"], ["3", "base/z.mesh"]]),
    L("c", "archive/pc/mod/C.archive", [["2", "base/y.mesh"]]),
  ]);
  assert.equal(summary.conflicts.length, 1);
  assert.deepEqual(summary.conflicts[0].mods, ["a", "b", "c"]);
  assert.equal(summary.won.get("a"), 2);
  assert.equal(summary.lost.get("b"), 1);
  assert.equal(summary.lost.get("c"), 1);
  assert.equal(summary.pairs.get("a|b"), 1);
  console.log("conflicts: ok");
}

// REDmod packages: the mod list in order, no tool run here.
{
  const redmod = core.addMod(lib, cls("redmod", "MyRedmod").placements, { name: "MyRedmod", source: { type: "folder" } });
  assert.deepEqual(core.enabledRedmodPackages(lib), ["MyRedmod"]);
  core.removeMod(lib, redmod);
  // #18: redMod.exe reads a value with a space only quoted after its "=" (-root="C:\...\Cyberpunk 2077").
  const args = core.redmodArgs("D:\\Steam Library\\Cyberpunk 2077", "E:\\My Mods\\redmod-modlist.txt");
  assert.deepEqual(args.slice(0, 3), ["deploy", '-root="D:\\Steam Library\\Cyberpunk 2077"', '-modlist="E:\\My Mods\\redmod-modlist.txt"']);
  assert.ok(args[3].startsWith('-rttiSchemaPath="D:\\Steam Library\\Cyberpunk 2077') && args[3].endsWith('metadata.json"'));
  console.log("redmod: ok");
}

// Finding the game: through Steam's library list, GOG or Epic.
{
  const libs = core.steamLibraries();
  const found = core.findGame();
  assert.ok(Array.isArray(libs));
  if (found) assert.ok(core.isGameFolder(found));
  console.log(`find game: ok (${libs.length} Steam librar${libs.length === 1 ? "y" : "ies"}, game ${found ?? "not found"})`);
  const steamGame = "D:\\SteamLibrary\\steamapps\\common\\Cyberpunk 2077";
  const gogGame = "D:\\GOG Games\\Cyberpunk 2077";
  assert.deepEqual(core.launchTarget(steamGame, "auto"), { kind: "steam", url: "steam://run/1091500//-modded/" });
  assert.deepEqual(core.launchTarget(gogGame, "auto"), { kind: "exe", exe: path.join(gogGame, "bin", "x64", "Cyberpunk2077.exe"), args: ["-modded"] });
  assert.equal(core.launchTarget(steamGame, "exe").kind, "exe");
  assert.equal(core.launchTarget(gogGame, "steam").kind, "steam");
  const env = core.playerEnv({ ELECTRON_RUN_AS_NODE: "1", Path: "C:\Windows" });
  assert.deepEqual(env, { Path: "C:\Windows" }, "the game does not inherit ELECTRON_RUN_AS_NODE (EDGEdeck #12)");
  console.log("run game target: ok");
}

// Game version from the real install, if it is here, read in JavaScript from the exe's version resource (#21, L4).
{
  assert.equal(core.peProductVersion(path.join(root, "bin", "7za.exe")), "21.07", "the bundled 7za's ProductVersion");
  const notPe = path.join(tmp, "not-an-exe.exe");
  fs.writeFileSync(notPe, "MZ but nothing else");
  assert.equal(core.peProductVersion(notPe), undefined);
  assert.equal(core.peProductVersion(path.join(tmp, "missing.exe")), undefined);
  // A version block with only VS_FIXEDFILEINFO (no strings): its product version, 2.51.0.0.
  const key = Buffer.from("VS_VERSION_INFO\0", "utf16le");
  const fixed = Buffer.alloc(52);
  fixed.writeUInt32LE(0xfeef04bd, 0);
  fixed.writeUInt32LE((2 << 16) | 51, 16);
  const head = Buffer.alloc(6);
  const pad = Buffer.alloc((4 - ((6 + key.length) % 4)) % 4);
  const block = Buffer.concat([head, key, pad, fixed]);
  block.writeUInt16LE(block.length, 0);
  block.writeUInt16LE(52, 2);
  assert.equal(core.versionFromBlock(block), "2.51.0.0");
  const real = core.findGame();
  const v = real ? await core.gameVersion(real) : undefined;
  console.log(`game version: ok (${v ?? "no game here"})`);
}

// EDGEdeck's own folders on each system (#21, L2).
{
  const win = { LOCALAPPDATA: "C:\\Users\\p\\AppData\\Local", APPDATA: "C:\\Users\\p\\AppData\\Roaming" };
  assert.equal(core.edgedeckDataDir(win, "win32"), "C:\\Users\\p\\AppData\\Local\\EDGEdeck");
  assert.equal(core.vscodeUserSettingsFile(win, "win32"), "C:\\Users\\p\\AppData\\Roaming\\Code\\User\\settings.json");
  assert.equal(core.edgedeckDataDir({ USERPROFILE: "C:\\Users\\q" }, "win32"), "C:\\Users\\q\\AppData\\Local\\EDGEdeck");
  assert.equal(core.edgedeckDataDir({ HOME: "/home/p" }, "linux"), "/home/p/.local/share/EDGEdeck");
  assert.equal(core.vscodeUserSettingsFile({ HOME: "/home/p" }, "linux"), "/home/p/.config/Code/User/settings.json");
  assert.equal(core.edgedeckDataDir({ HOME: "/home/p", XDG_DATA_HOME: "/data" }, "linux"), "/data/EDGEdeck");
  assert.equal(core.vscodeUserSettingsFile({ HOME: "/home/p", XDG_CONFIG_HOME: "/cfg" }, "linux"), "/cfg/Code/User/settings.json");
  console.log("platform folders: ok");
}

// Steam on Linux (#21, L3): the native and Flatpak folders, and libraryfolders.vdf's paths on each system.
{
  assert.deepEqual(core.linuxSteamRoots("/home/p"), ["/home/p/.local/share/Steam", "/home/p/.steam/steam", "/home/p/.steam/root", "/home/p/.var/app/com.valvesoftware.Steam/.local/share/Steam"]);
  const vdf = `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"D:\\\\SteamLibrary"\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"/mnt/games/SteamLibrary"\n\t}\n}\n`;
  assert.deepEqual(core.libraryPaths(vdf, true), ["D:\\SteamLibrary", "/mnt/games/SteamLibrary"]);
  assert.deepEqual(core.libraryPaths(`"path"\t\t"/home/p/.local/share/Steam"`, false), ["/home/p/.local/share/Steam"]);
  console.log("steam on linux: ok");
}

// REDbridge, if a build is next to this checkout: open a mod archive and list what is inside.
{
  const exe = core.findBridge("", root);
  if (exe) {
    const b = new core.BridgeClient(exe);
    console.log(`bridge dotnet root: ${b.dotnetRoot ?? "(machine-wide)"}`);
    b.start();
    const info = await b.info();
    console.log(`bridge ${info.version} (WolvenKit ${info.wolvenKit}), game loaded: ${info.gameLoaded}`);
    assert.ok(core.compareVersions(info.version, core.MinBridgeVersion) >= 0, `bridge ${info.version} < ${core.MinBridgeVersion}`);
    const staging = core.vortexStagingPath();
    let sample;
    const findArchive = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { const r = findArchive(p); if (r) return r; }
        else if (e.name.toLowerCase().endsWith(".archive")) return p;
      }
    };
    if (fs.existsSync(staging)) sample = findArchive(staging);
    // Else the smallest mod archive in the game folder (only copied, never changed).
    const gameMods = core.findGame() ? path.join(core.findGame(), "archive", "pc", "mod") : "";
    if (!sample && gameMods && fs.existsSync(gameMods)) {
      sample = fs.readdirSync(gameMods).filter((f) => f.toLowerCase().endsWith(".archive")).map((f) => path.join(gameMods, f)).sort((x, y) => fs.statSync(x).size - fs.statSync(y).size)[0];
    }
    if (sample) {
      // A copy, so the staging folder is only read: deploy replaces such files once the bridge has let go (EDGEdeck #10).
      const copy = path.join(fs.mkdtempSync(path.join(tmp, "bridge-")), path.basename(sample));
      fs.copyFileSync(sample, copy);
      const r = await b.openMod(copy);
      assert.ok(r.files > 0);
      console.log(`bridge openMod ${path.basename(sample)}: ${r.files} resources, first ${r.items[0].name}`);
      let held = false;
      try {
        fs.renameSync(copy, copy + ".moved");
        fs.renameSync(copy + ".moved", copy);
      } catch {
        held = true;
      }
      await b.stop();
      assert.ok(!b.running);
      fs.renameSync(copy, copy + ".moved");
      fs.rmSync(copy + ".moved");
      console.log(`bridge stop: ok (the bridge ${held ? "held the archive until it stopped" : "did not hold the archive"})`);
    } else {
      console.log("bridge openMod: no sample archive found, skipped");
      await b.stop();
    }
    // Idle: ended after idleMs without a call (onEnd told), a call under way keeps it, and stop() clears the timer.
    const idle = new core.BridgeClient(exe, undefined, 1500);
    let told = 0;
    idle.onEnd = (why) => why === "idle" && told++;
    idle.start();
    await idle.info();
    await new Promise((r) => setTimeout(r, 800));
    await idle.info();
    await new Promise((r) => setTimeout(r, 1000));
    assert.ok(idle.running, "a call restarts the idle time");
    await new Promise((r) => setTimeout(r, 1500));
    assert.ok(!idle.running && told === 1, "ended after the idle time");
    await assert.rejects(idle.info(), /not running/);
    const kept = new core.BridgeClient(exe, undefined, 1000);
    kept.onEnd = () => told++;
    kept.start();
    await kept.info();
    await kept.stop();
    await new Promise((r) => setTimeout(r, 1300));
    assert.equal(told, 1, "stop() clears the idle timer");
    console.log("bridge idle stop: ok");

    // REDcode's Stop REDbridge (#24): a recent request ends a REDbridge not in use and answers in free\<id>\<pid>.json;
    // one used in the last 5 s answers busy and keeps running; an old, seen or odd request is left alone.
    const state = fs.mkdtempSync(path.join(tmp, "redcode-state-"));
    const ask = (id, at = new Date()) => {
      fs.mkdirSync(path.join(state, "free", id), { recursive: true });
      fs.writeFileSync(path.join(state, "free-request.json"), JSON.stringify({ id, at: at.toISOString(), pid: 1 }));
    };
    const seen = new Set();
    const asked = new core.BridgeClient(exe);
    let why = "";
    asked.onEnd = (w) => (why = w);
    asked.start();
    await asked.info();
    const pid = asked.pid;
    ask("a-1");
    assert.equal(core.answerRequest(state, asked, "MyMod", seen, Date.now()).result, "busy", "used just now: kept");
    assert.ok(asked.running);
    await new Promise((r) => setTimeout(r, 5200));
    ask("a-2");
    assert.deepEqual(core.answerRequest(state, asked, "MyMod", seen), { pid, tool: "EDGEdeck", where: "MyMod", result: "freed" });
    assert.ok(!asked.running && why === "asked", "ended, and the owner told");
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(state, "free", "a-2", `${pid}.json`), "utf8")).result, "freed");
    assert.equal(core.answerRequest(state, asked, "MyMod", seen), undefined, "an answered request is not answered again");
    ask("a-3", new Date(Date.now() - 60_000));
    assert.equal(core.answerRequest(state, asked, "MyMod", seen), undefined, "an old request is left alone");
    ask("a-4");
    assert.equal(core.answerRequest(state, undefined, "MyMod", seen), undefined, "no REDbridge: nothing to answer");
    fs.writeFileSync(path.join(state, "free-request.json"), JSON.stringify({ id: "../x", at: new Date().toISOString(), pid: 1 }));
    assert.equal(core.answerRequest(state, asked, "MyMod", seen), undefined, "an odd id is left alone");
    console.log("bridge Stop REDbridge answer: ok");
  } else {
    console.log("bridge: not found, skipped");
  }
}

// REDbridge releases: the latest on GitHub has a Windows zip; a .NET 10 runtime is found or not.
{
  assert.equal(typeof core.dotnet10Root(), core.dotnet10Root() ? "string" : "undefined");
  assert.equal(core.installedBridge(path.join(libRoot, "nowhere")), undefined);
  try {
    const rel = await core.latestBridgeRelease();
    assert.match(rel.assetName, /win-x64\.zip$/);
    assert.ok(rel.size > 1000000);
    console.log(`bridge release: ok (${rel.tag}, ${Math.round(rel.size / 1048576)} MB, .NET 10 at ${core.dotnet10Root() ?? "none"})`);
  } catch (err) {
    console.log(`bridge release: skipped (${err.message})`);
  }
}

// Nexus sign-in against a fake Nexus socket: token, authorise page, a dropped connection, the key.
{
  const sockets = [];
  const fakeSocket = () => {
    const listeners = {};
    const s = {
      sent: [],
      closed: false,
      addEventListener: (t, f) => (listeners[t] ??= []).push(f),
      emit: (t, ev) => (listeners[t] ?? []).forEach((f) => f(ev)),
      send: (d) => s.sent.push(JSON.parse(d)),
      close: () => (s.closed = true),
    };
    sockets.push(s);
    return s;
  };
  const opened = [];
  const pending = core.signIn({ application: "edgedeck-test", open: (u) => opened.push(u), connect: fakeSocket, timeoutMs: 5000 });
  const tick = () => new Promise((r) => setTimeout(r, 5));
  sockets[0].emit("open");
  assert.deepEqual(sockets[0].sent[0], { id: sockets[0].sent[0].id, token: null, protocol: 2 });
  assert.match(sockets[0].sent[0].id, /^[0-9a-f-]{36}$/);
  sockets[0].emit("message", { data: JSON.stringify({ success: true, data: { connection_token: "tok" }, error: null }) });
  await tick();
  assert.equal(opened.length, 1);
  assert.ok(opened[0].includes(`sso?id=${sockets[0].sent[0].id}&application=edgedeck-test`));
  sockets[0].emit("close");
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal(sockets.length, 2, "reconnects after a drop");
  sockets[1].emit("open");
  assert.deepEqual(sockets[1].sent[0], { id: sockets[0].sent[0].id, token: "tok", protocol: 2 });
  sockets[1].emit("message", { data: JSON.stringify({ success: true, data: { api_key: "KEY123" }, error: null }) });
  assert.equal(await pending, "KEY123");
  assert.equal(opened.length, 1, "authorise page opened once");
  assert.ok(sockets[1].closed);
  // Refused.
  const s2 = [];
  const refused = core.signIn({ application: "x", open: () => undefined, connect: () => { const s = fakeSocket(); s2.push(s); return s; }, timeoutMs: 5000 });
  s2[0].emit("open");
  s2[0].emit("message", { data: JSON.stringify({ success: false, data: null, error: "Invalid application" }) });
  await assert.rejects(refused, /Invalid application/);
  // Cancelled.
  const ac = new AbortController();
  const cancelled = core.signIn({ application: "x", open: () => undefined, connect: fakeSocket, signal: ac.signal, timeoutMs: 5000 });
  ac.abort();
  await assert.rejects(cancelled, /cancelled/);
  assert.equal(typeof core.hasWebSocket(), "boolean");
  console.log("nexus sign-in: ok");
}

// Nexus OAuth sign-in against a fake Nexus: PKCE, the loopback redirect, the code exchange, a
// refresh, the user out of the token, and a Bearer call to the REST API renewed once on 401.
{
  const http = await import("node:http");
  const crypto = await import("node:crypto");
  const jwt = (name, roles) => ["eyJhbGciOiJub25lIn0", Buffer.from(JSON.stringify({ user: { id: 42, username: name, membership_roles: roles } })).toString("base64url"), "sig"].join(".");
  const tokenCalls = [];
  const apiCalls = [];
  let spentR1 = false;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const u = new URL(req.url, "http://x");
      const json = (status, obj) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(obj));
      if (req.method === "POST" && u.pathname === "/oauth/token") {
        const form = Object.fromEntries(new URLSearchParams(body));
        tokenCalls.push(form);
        if (form.grant_type === "authorization_code") {
          if (form.code !== "CODE1" || !form.code_verifier || form.client_id !== "edgedeck_test") return json(400, { error: "invalid_grant", error_description: "bad code" });
          return json(200, { access_token: jwt("alice", ["premium"]), token_type: "Bearer", expires_in: 3600, refresh_token: "R1", scope: "openid" });
        }
        if (form.grant_type === "refresh_token") {
          if (form.refresh_token !== "R1" || spentR1) return json(400, { error: "invalid_grant" });
          spentR1 = true;
          return json(200, { access_token: jwt("alice", ["premium"]), token_type: "Bearer", expires_in: 3600, refresh_token: "R2", scope: "openid" });
        }
        return json(400, { error: "unsupported_grant_type" });
      }
      if (u.pathname === "/v1/users/validate.json") {
        apiCalls.push(req.headers.authorization);
        if (req.headers.authorization !== "Bearer T-new") return json(401, { message: "Please provide a valid token" });
        return json(200, { user_id: 42, name: "alice", is_premium: true, is_supporter: false });
      }
      res.writeHead(404).end();
    });
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${fake.address().port}`;
  const opened = [];
  const pending = core.signInWithOAuth({ clientId: "edgedeck_test", base: `${base}/oauth`, open: (u) => opened.push(u), timeoutMs: 5000 });
  while (!opened.length) await new Promise((r) => setTimeout(r, 5));
  const auth = new URL(opened[0]);
  const q = auth.searchParams;
  assert.equal(auth.origin + auth.pathname, `${base}/oauth/authorize`);
  assert.equal(q.get("response_type"), "code");
  assert.equal(q.get("client_id"), "edgedeck_test");
  assert.equal(q.get("code_challenge_method"), "S256");
  assert.equal(q.get("scope"), "openid profile email");
  assert.match(q.get("redirect_uri"), /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.match(q.get("state"), /^[0-9a-f-]{36}$/);
  // A redirect with the wrong state is ignored; the sign-in keeps waiting.
  const bad = await fetch(`${q.get("redirect_uri")}/?code=CODE1&state=nope`);
  assert.equal(bad.status, 400);
  // The browser comes back with the code.
  const ok = await fetch(`${q.get("redirect_uri")}/?code=CODE1&state=${q.get("state")}`);
  assert.equal(ok.status, 200);
  assert.match(await ok.text(), /Signed in/);
  const tokens = await pending;
  assert.equal(tokens.refreshToken, "R1");
  assert.ok(tokens.expiresAt > Date.now() + 3500_000);
  const ex = tokenCalls[0];
  assert.equal(ex.redirect_uri, q.get("redirect_uri"));
  assert.equal(crypto.createHash("sha256").update(ex.code_verifier).digest("base64url"), q.get("code_challenge"), "the verifier matches the challenge");
  assert.deepEqual(core.tokenUser(tokens.accessToken), { id: 42, name: "alice", premium: true, supporter: false });
  assert.equal(core.tokenUser("not-a-jwt"), undefined);
  // Nexus refuses.
  const opened2 = [];
  const refused = core.signInWithOAuth({ clientId: "edgedeck_test", base: `${base}/oauth`, open: (u) => opened2.push(u), timeoutMs: 5000 });
  while (!opened2.length) await new Promise((r) => setTimeout(r, 5));
  const q2 = new URL(opened2[0]).searchParams;
  const refusedCheck = assert.rejects(refused, /The user said no/);
  await fetch(`${q2.get("redirect_uri")}/?error=access_denied&error_description=The+user+said+no&state=${q2.get("state")}`);
  await refusedCheck;
  // Cancelled: the port is released.
  const ac = new AbortController();
  const opened3 = [];
  const cancelled = core.signInWithOAuth({ clientId: "edgedeck_test", base: `${base}/oauth`, open: (u) => opened3.push(u), signal: ac.signal, timeoutMs: 5000 });
  while (!opened3.length) await new Promise((r) => setTimeout(r, 5));
  const cancelledCheck = assert.rejects(cancelled, /cancelled/);
  ac.abort();
  await cancelledCheck;
  await assert.rejects(fetch(new URL(opened3[0]).searchParams.get("redirect_uri")), "the listener is gone");
  // Refresh, and when a refresh is due.
  const t2 = await core.refreshTokens({ clientId: "edgedeck_test", refreshToken: "R1", base: `${base}/oauth` });
  assert.equal(t2.refreshToken, "R2");
  await assert.rejects(core.refreshTokens({ clientId: "edgedeck_test", refreshToken: "R1", base: `${base}/oauth` }), /invalid_grant/);
  assert.equal(core.needsRefresh({ ...t2, expiresAt: Date.now() + 30_000 }), true);
  assert.equal(core.needsRefresh(t2), false);
  // The REST client with a token: Bearer header, one renewal on 401.
  let renewed = 0;
  const client = new core.NexusClient({ bearer: "T-old" }, "0.0.0", { api: `${base}/v1`, refresh: async () => (renewed++, "T-new") });
  assert.equal(client.usesToken, true);
  const user = await client.validate();
  assert.equal(user.name, "alice");
  assert.equal(renewed, 1);
  assert.deepEqual(apiCalls, ["Bearer T-old", "Bearer T-new"]);
  const dead = new core.NexusClient({ bearer: "T-dead" }, "0.0.0", { api: `${base}/v1`, refresh: async () => undefined });
  await assert.rejects(dead.validate(), /sign in again/);
  assert.equal(new core.NexusClient("KEY", "0.0.0").usesToken, false);
  fake.close();
  console.log("nexus oauth: ok");
}

// Nexus: pure parts only; no network.
{
  const nxm = core.parseNxm("nxm://cyberpunk2077/mods/7780/files/144164?key=abc123&expires=1760000000&user_id=42");
  assert.deepEqual(nxm, { game: "cyberpunk2077", modId: 7780, fileId: 144164, key: "abc123", expires: 1760000000, userId: 42 });
  // The link back out of the vscode:// query, decoded (as VS Code hands it over) or not: all its parameters.
  {
    const link = "nxm://cyberpunk2077/mods/35393/files/166705?key=a-b_c&expires=1760000000&user_id=42";
    assert.equal(core.nxmFromQuery(`url=${link}`), link);
    assert.equal(core.nxmFromQuery(`url=${encodeURIComponent(link)}`), link);
    assert.equal(core.nxmFromQuery("other=1"), undefined);
  }
  // edgemods links (EDGEdeck#16): the editor's exe straight from the registry, no shell code.
  {
    const link = "edgemods://install/street-cred/1.0.0";
    assert.equal(core.linkFromQuery(`url=${link}`, "edgemods"), link);
    assert.equal(core.linkFromQuery(`url=${encodeURIComponent(link)}`, "edgemods"), link);
    const exe = "C:\\Users\\V\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe";
    const line = core.edgemodsCommand({ exe, scheme: "vscode-insiders" });
    assert.equal(line, `"${exe}" --open-url -- "vscode-insiders://edgemodders.edgedeck/edgemods?url=%1"`);
    assert.doesNotMatch(line, /powershell/i);
    assert.deepEqual(core.readForwarder(line), { exe, scheme: "vscode-insiders", old: false });
    assert.equal(core.readForwarder(`"C:\\Other\\Manager.exe" --open-url -- "%1"`), undefined);
    assert.equal(core.describeHandler(line), "EDGEdeck");
  }
  assert.throws(() => core.parseNxm("https://www.nexusmods.com/cyberpunk2077/mods/7780"), /Not an nxm link/);
  assert.throws(() => core.parseNxm("nxm://cyberpunk2077/collections/abc/revisions/1"), /collections/);
  assert.equal(core.versionNewer("1.20.4", "1.20.3"), true);
  assert.equal(core.versionNewer("1.20.3", "1.20.3"), false);
  assert.equal(core.versionNewer("1.9", "1.10"), false);
  assert.equal(core.versionNewer("2.0", ""), false);
  {
    // Downloads: the speed over the last seconds, the notification's line, one file at a time.
    let t = 0;
    const meter = new core.SpeedMeter(5000, () => t);
    meter.add(0);
    assert.equal(meter.bytesPerSecond, 0);
    for (t = 1000; t <= 10000; t += 1000) meter.add(t * 2048);
    assert.equal(Math.round(meter.bytesPerSecond), 2048 * 1000);
    assert.equal(core.progressText(12 * 1048576, 70 * 1048576, 1.4 * 1048576), "12 of 70 MB · 1.4 MB/s · 42 s left");
    assert.equal(core.progressText(512 * 1024, 4 * 1048576, 0), "0.5 of 4.0 MB");
    assert.equal(core.progressText(1048576, 600 * 1048576, 300 * 1024), "1.0 of 600 MB · 300 KB/s · 34 min 05 s left");
    let limit = 1;
    const q = new core.DownloadQueue(() => limit);
    const order = [];
    const waits = [];
    let release;
    const first = q.run(() => new Promise((r) => { order.push("a"); release = r; }));
    const second = q.run(async () => { order.push("b"); }, (ahead) => waits.push(`b${ahead}`));
    const third = q.run(async () => { order.push("c"); }, (ahead) => waits.push(`c${ahead}`));
    await Promise.resolve();
    assert.deepEqual(order, ["a"]);
    assert.equal(q.queued, 2);
    release();
    await Promise.all([first, second, third]);
    assert.deepEqual(order, ["a", "b", "c"]);
    assert.deepEqual(waits.slice(0, 2), ["b1", "c2"]);
    assert.ok(waits.includes("c1"));
    limit = 0;
    const many = [];
    const all = [1, 2, 3].map((n) => q.run(() => new Promise((r) => { many.push(n); setTimeout(r, 5); })));
    await Promise.resolve();
    assert.deepEqual(many, [1, 2, 3]);
    await Promise.all(all);
    await assert.rejects(q.run(async () => { throw new Error("boom"); }), /boom/);
    limit = 1;
    assert.equal(await q.run(async () => 7), 7);
    assert.equal(core.downloadsAtOnce(false), 1, "a free account: one at a time");
    assert.equal(core.downloadsAtOnce(undefined), 1, "not known yet counts as free");
    assert.equal(core.downloadsAtOnce(true), 0, "Premium: no limit");
    // Cancel while waiting: the file leaves the queue, the ones behind it move up.
    {
      const q2 = new core.DownloadQueue(() => 1);
      let let1;
      const ran = [];
      const first = q2.run(() => new Promise((r) => { ran.push("a"); let1 = r; }));
      const stop = new AbortController();
      const told = [];
      const cancelled = q2.run(async () => { ran.push("b"); }, undefined, stop.signal);
      const third = q2.run(async () => { ran.push("c"); }, (ahead) => told.push(ahead));
      await Promise.resolve();
      assert.equal(q2.queued, 2);
      stop.abort();
      await assert.rejects(cancelled, (e) => e instanceof core.DownloadCancelled, "a waiting download that is cancelled rejects with DownloadCancelled");
      assert.equal(q2.queued, 1, "and leaves the queue");
      assert.equal(told.at(-1), 1, "the one behind it moves up");
      let1();
      await Promise.all([first, third]);
      assert.deepEqual(ran, ["a", "c"], "the cancelled one never runs");
      await assert.rejects(q2.run(async () => 1, undefined, AbortSignal.abort()), (e) => e instanceof core.DownloadCancelled, "cancelled before it starts");
    }
    // Cancel while downloading: the transfer stops and the part written so far is deleted.
    {
      const http = await import("node:http");
      const whole = Buffer.from(Array.from({ length: 300 * 1024 }, (_, i) => i % 251));
      const server = http.createServer((req, res) => {
        if (req.url === "/whole.zip") {
          res.writeHead(200, { "content-length": String(whole.length) });
          res.end(whole);
          return;
        }
        res.writeHead(200, { "content-length": String(1 << 20) });
        res.write(Buffer.alloc(64 * 1024));
        const t = setInterval(() => res.write(Buffer.alloc(1024)), 50);
        res.on("close", () => clearInterval(t));
      });
      await new Promise((r) => server.listen(0, "127.0.0.1", r));
      const url = `http://127.0.0.1:${server.address().port}/file.zip`;
      const dest = path.join(tmp, "cancel-me.zip");
      const stop = new AbortController();
      let seen = 0;
      await assert.rejects(
        core.download(url, dest, (received) => { seen = received; if (received >= 64 * 1024) stop.abort(); }, stop.signal),
        (e) => e instanceof core.DownloadCancelled,
        "a running download that is cancelled rejects with DownloadCancelled",
      );
      assert.ok(seen >= 64 * 1024, "it had started");
      assert.equal(fs.existsSync(dest), false, "the part written so far is gone");
      // A finished download returns its MD5, worked out as it arrived (a file over 2 GiB cannot be read back whole).
      const { createHash } = await import("node:crypto");
      const got = path.join(tmp, "whole.zip");
      const md5 = await core.download(`http://127.0.0.1:${server.address().port}/whole.zip`, got);
      assert.equal(md5, createHash("md5").update(whole).digest("hex"), "the MD5 of what was downloaded");
      assert.equal(await core.md5OfFile(got), md5, "and the MD5 read back a megabyte at a time agrees");
      const twin = path.join(tmp, "whole-twin.zip");
      fs.writeFileSync(twin, whole);
      assert.equal(core.sameBytes(got, twin), true, "same bytes, compared a megabyte at a time");
      const other = Buffer.from(whole);
      other[other.length - 1] ^= 1;
      fs.writeFileSync(twin, other);
      assert.equal(core.sameBytes(got, twin), false, "one byte different at the end");
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    console.log("download cancel: ok");
    // One at a time: the same work started again while it runs is turned away with a notice.
    {
      const release = {};
      const ran = [];
      const lines = [];
      const fetchFile = core.single((modId, fileId) => `nexus:${modId}:${fileId}`, "That file is already downloading.", (modId, fileId) => new Promise((r) => { ran.push(`${modId}:${fileId}`); release[`${modId}:${fileId}`] = r; }), { log: (l) => lines.push(l) });
      const first = fetchFile(1, 2);
      await assert.rejects(fetchFile(1, 2), (e) => e instanceof core.AlreadyUnderWay && e.message === "That file is already downloading.", "the same file twice: the second is turned away");
      assert.match(lines[0], /Not starting it again/);
      const other = fetchFile(1, 3);
      assert.deepEqual(ran, ["1:2", "1:3"], "another file of the same page still runs");
      release["1:2"]();
      release["1:3"]();
      await first;
      await other;
      const again = fetchFile(1, 2);
      assert.deepEqual(ran, ["1:2", "1:3", "1:2"], "once it is done, the same file can run again");
      release["1:2"]();
      await again;
      const check = core.single("check", "Already checking.", async () => { await new Promise((r) => setTimeout(r, 20)); return "done"; }, { silent: (quiet) => quiet });
      const running = check(false);
      assert.equal(await check(true), undefined, "a quiet background call returns without a notice");
      await assert.rejects(check(false), (e) => e instanceof core.AlreadyUnderWay);
      assert.equal(await running, "done");
      const failing = core.single("fails", "Busy.", async () => { throw new Error("boom"); });
      await assert.rejects(failing(), /boom/);
      await assert.rejects(failing(), /boom/, "a failure frees the key too");
    }
    console.log("one at a time: ok");
  }
  const newest = core.newestFile({ files: [
    { file_id: 1, name: "old", version: "1.0", category_name: "OLD_VERSION", is_primary: false, uploaded_timestamp: 1 },
    { file_id: 2, name: "main", version: "1.1", category_name: "MAIN", is_primary: true, uploaded_timestamp: 2 },
    { file_id: 3, name: "opt", version: "1.2", category_name: "OPTIONAL", is_primary: false, uploaded_timestamp: 3 },
  ], file_updates: [] });
  assert.equal(newest.file_id, 2);
  assert.equal(core.modPageUrl(7780), "https://www.nexusmods.com/cyberpunk2077/mods/7780");
  // The registry entry for nxm links: the editor's exe straight, the link one quoted argument and
  // never shell code. Up to 0.32.0 it was a PowerShell forwarder, and a link with a ' in it ran its
  // own code there; any web page can open an nxm link.
  {
    const exe = "C:\\Users\\V\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe";
    const line = core.forwarderCommand({ exe, scheme: "vscode-insiders" });
    assert.equal(line, `"${exe}" --open-url -- "vscode-insiders://edgemodders.edgedeck/nxm?url=%1"`);
    assert.doesNotMatch(line, /powershell/i);
    assert.throws(() => core.forwarderCommand({}), /could not find this editor's program/);
    // As Windows runs it, %1 replaced, with a stand-in editor that writes down its arguments: a real
    // link with & between its parameters, and a crafted one, arrive whole as the last argument.
    const dir = path.join(tmp, "V's editor");
    fs.mkdirSync(dir, { recursive: true });
    const stand = path.join(dir, "Code.cmd");
    const got = path.join(dir, "got.txt");
    fs.writeFileSync(stand, `@echo %*>"${got}"\r\n`);
    for (const link of [
      "nxm://cyberpunk2077/mods/107/files/1234?key=a-b_c&expires=1760000000&user_id=42",
      "nxm://cyberpunk2077/mods/1/files/2?x='+(iex('calc'))+'",
    ]) {
      const res = spawnSync(core.forwarderCommand({ exe: stand }).replace("%1", link), { shell: true, encoding: "utf8" });
      assert.equal(res.status, 0, res.stderr);
      assert.equal(fs.readFileSync(got, "utf8").trim(), `--open-url -- "vscode://edgemodders.edgedeck/nxm?url=${link}"`);
      // And back out of the query as VS Code hands it over.
      assert.equal(core.nxmFromQuery(`url=${link}`), link);
    }
  }
  assert.equal(core.describeHandler(core.forwarderCommand({ exe: "C:\\Code\\Code.exe", scheme: "vscode" })), "EDGEdeck");
  // EDGEdeck's own entries read back, so it replaces the old forwarder and leaves another editor's
  // links with that editor.
  assert.deepEqual(core.readForwarder(core.forwarderCommand({ exe: "C:\\V's Code\\Code.exe", scheme: "cursor" })), { exe: "C:\\V's Code\\Code.exe", scheme: "cursor", old: false });
  const oldForwarder = `powershell.exe -NoProfile -WindowStyle Hidden -Command "$u = 'vscode-insiders://edgemodders.edgedeck/nxm?url=' + [uri]::EscapeDataString('%1'); Start-Process -FilePath 'C:\\V''s Code\\Code.exe' -ArgumentList '--open-url','--',$u"`;
  assert.deepEqual(core.readForwarder(oldForwarder), { exe: "C:\\V's Code\\Code.exe", scheme: "vscode-insiders", old: true });
  assert.deepEqual(core.readForwarder(`powershell.exe -NoProfile -WindowStyle Hidden -Command "$u = 'vscode://edgemodders.edgedeck/nxm?url=' + [uri]::EscapeDataString('%1'); Start-Process $u"`), { exe: undefined, scheme: "vscode", old: true });
  assert.equal(core.readForwarder('"C:\\Vortex\\Vortex.exe" -d "%1"'), undefined);
  assert.equal(core.describeHandler('"C:\\Vortex\\Vortex.exe" -d "%1"'), "Vortex");
  const handler = await core.currentNxmHandler();
  console.log(`nexus: ok (nxm links on this machine: ${core.describeHandler(handler)})`);
}

// Add to project: loose files land under source/resources at their deploy paths; archives are reported.
{
  const proj = path.join(tmp, "proj");
  fs.mkdirSync(proj, { recursive: true });
  const projectFile = path.join(proj, "MyMod.cpmodproj");
  fs.writeFileSync(projectFile, "<CP77Mod><ModName>MyMod</ModName></CP77Mod>");
  const r = core.addToProject(lib, rooted, rooted.files, projectFile);
  assert.ok(r.archives.some((f) => f.endsWith("Rooted.archive")), "the archive is reported, not copied");
  assert.ok(r.copied.length >= 1, "loose files copied");
  for (const rel of r.copied) assert.ok(fs.existsSync(path.join(proj, rel)), rel);
  assert.ok(r.copied.every((rel) => rel.startsWith(path.join("source", "resources"))));
  const again = core.addToProject(lib, rooted, rooted.files, projectFile);
  assert.equal(again.copied.length, 0);
  assert.equal(again.same.length, r.copied.length);
  const changed = path.join(proj, r.copied[0]);
  fs.writeFileSync(changed, "edited in the project");
  const kept = core.addToProject(lib, rooted, rooted.files, projectFile);
  assert.deepEqual(kept.kept, [r.copied[0]]);
  assert.equal(fs.readFileSync(changed, "utf8"), "edited in the project");
  const deployPath = r.copied[0].split(path.sep).slice(2).join("/");
  const replaced = core.addToProject(lib, rooted, [deployPath], projectFile, new Set([deployPath]));
  assert.deepEqual(replaced.copied, [r.copied[0]]);
  console.log(`add to project: ok (${r.copied.length} files, ${r.archives.length} archives skipped)`);
}

// Frameworks: the game version against the one at the last deploy, and updates from Nexus.
{
  const fwLib = { root: path.join(tmp, "fw"), info: { version: 1, gamePath: game }, mods: [
    { id: "red4ext", name: "RED4ext", version: "1.26.0", enabled: true, kinds: ["framework"], files: ["bin/x64/winmm.dll"], added: "2026-10-01T00:00:00Z", source: { type: "nexus", modId: 2380 }, nexus: { name: "RED4ext", version: "1.27.0", latestVersion: "1.27.0", latestFileId: 1, latestFileName: "x", checked: "2026-10-12T00:00:00Z" } },
    { id: "cet", name: "Cyber Engine Tweaks", version: "1.35.0", enabled: true, kinds: ["framework"], files: ["bin/x64/plugins/cyber_engine_tweaks.asi"], added: "2026-10-01T00:00:00Z", source: { type: "file" } },
    { id: "coolmod", name: "CoolMod", version: "1.0", enabled: true, kinds: ["archive"], files: ["archive/pc/mod/CoolMod.archive"], added: "2026-10-01T00:00:00Z", source: { type: "file" } },
  ] };
  const same = core.checkFrameworks(fwLib, "2.3", { gameVersion: "2.3" });
  assert.equal(same.changed, false);
  assert.equal(same.frameworks.length, 2);
  assert.equal(same.updates.length, 1);
  assert.deepEqual(same.unchecked.map((m) => m.id), ["cet"]);
  assert.equal(core.frameworkSummary(same), "game 2.3 · 1 update");
  const changed = core.checkFrameworks(fwLib, "2.31", { gameVersion: "2.3" });
  assert.equal(changed.changed, true);
  assert.equal(core.frameworkSummary(changed), "game updated to 2.31 · 1 update");
  assert.match(core.frameworkDetail(changed)[0], /was 2.3 at the last deploy/);
  assert.match(core.frameworkDetail(changed).at(-1), /Cyber Engine Tweaks/);
  const first = core.checkFrameworks(fwLib, "2.31", undefined);
  assert.equal(first.changed, false);
  // A framework that is off (a Nexus download kept off beside a build of the player's own) has nothing
  // to update in the game: not counted.
  fwLib.mods[0].enabled = false;
  assert.deepEqual([core.checkFrameworks(fwLib, "2.3", { gameVersion: "2.3" }).updates.length, core.frameworkSummary(core.checkFrameworks(fwLib, "2.3", { gameVersion: "2.3" }))], [0, "game 2.3"], "an off framework's update is not offered");
  fwLib.mods[0].enabled = true;
  assert.equal(core.frameworkSummary(core.checkFrameworks(fwLib, undefined, undefined)), "");
  core.deploy(lib, game, new Map(), undefined, "2.3");
  assert.equal(core.readManifest(game).gameVersion, "2.3");
  core.undo(lib, game);
  console.log("frameworks: ok");
}

// Get the frameworks: which of the six the library has (by Nexus id, or by a file only that framework
// has), and which GitHub release asset is taken, against a fake GitHub with the real asset names.
{
  const fl = core.loadLibrary(path.join(tmp, "fw-lib"), game);
  const placed = (to) => {
    const from = path.join(tmp, "fw-src", to);
    write(from, "x");
    return [{ from, to }];
  };
  // Codeware from Vortex (Nexus id, older), ArchiveXL added by hand (no id, current), the rest missing.
  core.addMod(fl, placed("red4ext/plugins/Codeware/Codeware.dll"), { name: "Codeware", version: "1.20.5", source: { type: "vortex", modId: 7780 } });
  core.addMod(fl, placed("red4ext/plugins/ArchiveXL/ArchiveXL.dll"), { name: "ArchiveXL", version: "1.27.5", source: { type: "folder" } });
  assert.deepEqual(core.missingFrameworks(fl).map((f) => f.name), ["RED4ext", "Cyber Engine Tweaks", "redscript", "TweakXL"]);
  const releases = {
    "WopsS/RED4ext": ["v1.30.0", ["red4ext-1.30.0.zip", "red4ext-symbols-1.30.0.zip"]],
    "maximegmd/CyberEngineTweaks": ["v1.38.0", ["cet_1_38_0.zip"]],
    "jac3km4/redscript": ["v0.5.32", ["redscript-cli-aarch64-darwin", "redscript-cli.exe", "redscript-v0.5.32-macos.zip", "redscript-v0.5.32-windows.zip"]],
    "psiberx/cp2077-archive-xl": ["v1.27.5", ["ArchiveXL-1.27.5-pdb.zip", "ArchiveXL-1.27.5.zip"]],
    "psiberx/cp2077-tweak-xl": ["v1.11.5", ["TweakXL-1.11.5-pdb.zip", "TweakXL-1.11.5.zip"]],
    "psiberx/cp2077-codeware": ["v1.20.6", ["Codeware-1.20.6-pdb.zip", "Codeware-1.20.6.zip"]],
  };
  let asked = 0;
  const fakeGitHub = async (url) => {
    asked++;
    const repo = /\/repos\/(.+)\/releases\/latest$/.exec(url)[1];
    if (repo === "jac3km4/redscript" && asked > 6) return { ok: false, status: 403, json: async () => ({}) };
    const [tag, assets] = releases[repo];
    return { ok: true, status: 200, json: async () => ({ tag_name: tag, html_url: `https://github.com/${repo}/releases/tag/${tag}`, assets: assets.map((name) => ({ name, browser_download_url: `https://github.com/${repo}/releases/download/${tag}/${name}`, size: 1 })) }) };
  };
  const states = await core.frameworkStates(fl, fakeGitHub, "https://api.example");
  const by = Object.fromEntries(states.map((s) => [s.source.name, s]));
  assert.deepEqual(states.map((s) => s.release?.assetName), ["red4ext-1.30.0.zip", "cet_1_38_0.zip", "redscript-v0.5.32-windows.zip", "ArchiveXL-1.27.5.zip", "TweakXL-1.11.5.zip", "Codeware-1.20.6.zip"], "the zip to install, not symbols or other platforms");
  assert.equal(by["Cyber Engine Tweaks"].release.version, "1.38.0");
  assert.equal(by["RED4ext"].wanted, true, "missing");
  assert.equal(by["Codeware"].wanted, true, "1.20.6 is newer than the library's 1.20.5");
  assert.equal(by["Codeware"].family.nexusId, 7780);
  assert.equal(by["ArchiveXL"].wanted, false, "current, and known by its file without a Nexus id");
  assert.ok(by["ArchiveXL"].family.key.startsWith("name:"), "the hand-added ArchiveXL keeps its own family key; Get passes it on");
  // GitHub's limit without an account: said in words, and a missing framework is still wanted.
  const limited = await core.frameworkStates(fl, fakeGitHub, "https://api.example");
  const rs = limited.find((s) => s.source.name === "redscript");
  assert.ok(!rs.release && /limit/.test(rs.error) && rs.wanted);
  // A build of the player's own on (no version, not from Nexus) beside the Nexus download kept off:
  // the release is offered, goes into the Nexus family, and takes the build's place.
  const nx = core.addMod(fl, placed("red4ext/plugins/TweakXL/TweakXL.dll"), { name: "TweakXL", version: "1.11.4", source: { type: "nexus", modId: 4197 }, enabled: false });
  const own = core.addMod(fl, placed("red4ext/plugins/TweakXL/TweakXL.dll"), { name: "TweakXL 2.51 fork build 71187ec", source: { type: "folder" } });
  const tw = (await core.frameworkStates(fl, fakeGitHub, "https://api.example")).find((s) => s.source.name === "TweakXL");
  assert.equal(tw.build?.active.id, own.id, "the build is the family on");
  assert.equal(tw.into?.active.id, nx.id, "the release goes into the Nexus family");
  assert.equal(tw.wanted, true, "a build is offered the release");
  assert.equal(by["ArchiveXL"].build, undefined, "a hand-added framework with a version is no build");
  const rel = core.addMod(fl, placed("red4ext/plugins/TweakXL/TweakXL.dll"), { name: tw.into.name, version: "1.11.5", source: { type: "github", path: "https://github.com/psiberx/cp2077-tweak-xl/releases/tag/v1.11.5", modId: 4197 } });
  core.settleNewVersion(fl, rel);
  core.takeOverFromBuild(fl, rel, tw.build);
  const st = (m) => fl.mods.find((x) => x.id === m.id).enabled;
  assert.deepEqual([st(rel), st(nx), st(own)], [true, false, false], "the release on, the old download and the build off");
  assert.ok(fl.info.order.indexOf(rel.id) < fl.info.order.indexOf(own.id), "the release where the build was");
  const again = (await core.frameworkStates(fl, fakeGitHub, "https://api.example")).find((s) => s.source.name === "TweakXL");
  assert.ok(!again.build && !again.wanted, "after the switch: current, no build");
  console.log("get the frameworks: ok");
}

// Requirements: walked down every level against a fake Nexus API v2, stopping at what the library has
// on, following what is off or missing, each mod once; the cache; and the command line over HTTP.
{
  const rl = core.loadLibrary(path.join(tmp, "req-lib"), game);
  const placed = (to) => {
    const from = path.join(tmp, "req-src", to);
    write(from, "x");
    return [{ from, to }];
  };
  // RED4ext added by hand (known by its file), Codeware imported and off, AMM itself from Nexus.
  core.addMod(rl, placed("red4ext/RED4ext.dll"), { name: "RED4ext", version: "1.30.0", source: { type: "folder" } });
  const cw = core.addMod(rl, placed("red4ext/plugins/Codeware/Codeware.dll"), { name: "Codeware", version: "1.20.5", source: { type: "vortex", modId: 7780 }, enabled: false });
  const amm = core.addMod(rl, placed("bin/x64/plugins/cyber_engine_tweaks/mods/AppearanceMenuMod/init.lua"), { name: "AMM", version: "2.12", source: { type: "nexus", modId: 790 } });
  const node = (modId, modName, extra = {}) => ({ modId: String(modId), modName, gameId: "3333", notes: "", externalRequirement: false, url: "", ...extra });
  const nexusMods = {
    790: { name: "AMM - Appearance Menu Mod", needs: [node(4198, "ArchiveXL"), node(7780, "Codeware"), node(107, "Cyber Engine Tweaks"), node(35126, "Appearance Runtime Plugin"), node(0, "A guide", { externalRequirement: true, url: "https://example.com/guide" })], dlc: [] },
    4198: { name: "ArchiveXL", needs: [node(2380, "RED4ext")], dlc: [] },
    7780: { name: "Codeware", needs: [node(2380, "RED4ext")], dlc: [] },
    107: { name: "Cyber Engine Tweaks", needs: [], dlc: [] },
    35126: { name: "Appearance Runtime Plugin", needs: [node(2380, "RED4ext"), node(0, "CET (old)", { externalRequirement: true, url: "https://www.nexusmods.com/cyberpunk2077/mods/107?tab=files" })], dlc: [] },
    2380: { name: "RED4ext", needs: [], dlc: [] },
    // A loop: each needs the other.
    501: { name: "Loop A", needs: [node(502, "Loop B")], dlc: [{ gameExpansion: { name: "Phantom Liberty" } }] },
    502: { name: "Loop B", needs: [node(501, "Loop A")], dlc: [] },
  };
  const requests = [];
  const answer = (query) => {
    const ids = [...query.matchAll(/mod\(modId: "(\d+)"/g)].map((m) => Number(m[1]));
    requests.push(ids);
    // As Nexus does: one unknown mod in a request, and the whole answer is errors with no data.
    if (ids.some((id) => !nexusMods[id])) return { errors: ids.filter((id) => !nexusMods[id]).map((id) => ({ message: "Mod not found", path: [`m${id}`], extensions: { code: "NOT_FOUND" } })), data: null };
    return { data: Object.fromEntries(ids.map((id) => [`m${id}`, { modId: id, name: nexusMods[id].name, modRequirements: { nexusRequirements: { nodes: nexusMods[id].needs }, dlcRequirements: nexusMods[id].dlc } }])) };
  };
  const fakeNexus = async (_url, init) => ({ ok: true, status: 200, json: async () => answer(JSON.parse(init.body).query) });
  const cache = core.loadRequirements(rl.root);
  const walk = await core.walkRequirements(rl, cache, [790], game, { fetchImpl: fakeNexus });
  assert.deepEqual(requests, [[790], [4198, 7780, 107, 35126]], "one request per level; RED4ext is on, so not asked; CET's link is CET, already seen");
  assert.deepEqual(walk.items.map((i) => [i.name, i.state]), [["ArchiveXL", "missing"], ["Codeware", "off"], ["Cyber Engine Tweaks", "missing"], ["Appearance Runtime Plugin", "missing"]]);
  assert.equal(walk.items.find((i) => i.name === "Codeware").family, core.familyKey(cw));
  assert.deepEqual(walk.outside.map((o) => o.name), ["A guide"], "a link to a Nexus page is that Nexus mod, not a link outside");
  assert.equal(
    core.walkSummary("AMM", walk),
    "AMM needs 3 mods you don't have: ArchiveXL, Cyber Engine Tweaks and Appearance Runtime Plugin. Codeware is in the library but off. A guide is not on Nexus: get it by hand (https://example.com/guide).",
  );
  assert.ok(core.walkText(rl, walk).includes("    - RED4ext (Nexus 2380): on"), core.walkText(rl, walk));
  // The row: AMM's own requirements missing or off, from the cache alone.
  assert.equal(core.needsCount(rl, cache, amm, game), 4);
  assert.deepEqual(core.needsOf(rl, cache, 790, game).needs.map((n) => n.state), ["missing", "off", "missing", "missing", "outside"]);
  // Kept for a day: the same walk asks nothing; Check requirements (force) asks again.
  core.saveRequirements(rl.root, cache);
  const again = await core.walkRequirements(rl, core.loadRequirements(rl.root), [790], game, { fetchImpl: fakeNexus });
  assert.equal(again.asked, 0);
  assert.equal((await core.walkRequirements(rl, cache, [790], game, { fetchImpl: fakeNexus, force: true })).asked, 5);
  // Codeware turned on and CET present: Codeware is followed no more, only what is still missing stays.
  cw.enabled = true;
  core.saveMod(rl, cw);
  core.addMod(rl, placed("bin/x64/plugins/cyber_engine_tweaks.asi"), { name: "CET", version: "1.38.0", source: { type: "github", modId: 107 } });
  assert.deepEqual((await core.walkRequirements(rl, cache, [790], game, { fetchImpl: fakeNexus })).items.map((i) => i.name), ["ArchiveXL", "Appearance Runtime Plugin"]);
  assert.equal(core.needsCount(rl, cache, amm, game), 2);
  // ArchiveXL from Nexus kept off, and a build of the player's own on (known by its file): the one on meets it.
  core.addMod(rl, placed("red4ext/plugins/ArchiveXL/ArchiveXL.dll"), { name: "ArchiveXL", version: "1.28.13", source: { type: "nexus", modId: 4198 }, enabled: false });
  core.addMod(rl, placed("red4ext/plugins/ArchiveXL/ArchiveXL.dll"), { name: "ArchiveXL fork build", version: "", source: { type: "file" } });
  assert.equal(core.needsCount(rl, cache, amm, game), 1, "the build that is on counts, not the Nexus download that is off");
  assert.equal(core.needsOf(rl, cache, 790, game).needs.find((n) => n.modId === 4198).name, "ArchiveXL fork build");
  // A loop ends; an unknown mod in a request is asked again alone; Phantom Liberty by the game folder.
  requests.length = 0;
  const loop = await core.walkRequirements(rl, cache, [501, 999], game, { fetchImpl: fakeNexus });
  assert.deepEqual(loop.items.map((i) => i.name), ["Loop B"]);
  assert.deepEqual(loop.unknown, [999]);
  assert.deepEqual(requests, [[501, 999], [501], [999], [502]]);
  assert.deepEqual(loop.dlc, [{ name: "Phantom Liberty", have: false, neededBy: 501 }]);
  write(path.join(game, "archive", "pc", "ep1", "ep1_1_nightcity.archive"), "x");
  assert.equal(core.hasPhantomLiberty(game), true);
  fs.rmSync(path.join(game, "archive", "pc", "ep1"), { recursive: true });
  assert.ok(core.walkSummary("Loop A", loop).includes("It needs Phantom Liberty, which this game folder doesn't have."));
  // The command line, over HTTP to a fake Nexus (EDGEDECK_NEXUS_GRAPHQL), fills the cache.
  const http = require("node:http");
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(answer(JSON.parse(body).query)));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { execFile } = require("node:child_process");
  const out = await new Promise((resolve, reject) =>
    execFile(process.execPath, [path.join(root, "bin", "edgedeck.mjs"), "--library", path.join(tmp, "req-cli"), "--game", game, "requirements", "790", "--json"], { env: { ...process.env, EDGEDECK_NEXUS_GRAPHQL: `http://127.0.0.1:${server.address().port}/v2/graphql` }, encoding: "utf8" }, (err, stdout, stderr) => (err ? reject(new Error(`${err.message}\n${stderr}`)) : resolve(stdout))),
  );
  server.close();
  const cli = JSON.parse(out);
  assert.deepEqual(cli.missing.map((m) => m.modId), [2380, 4198, 7780, 107, 35126], "an empty library: everything, RED4ext first");
  assert.ok(fs.existsSync(path.join(tmp, "req-cli", "requirements.json")), "the command line keeps what it learned");
  console.log("requirements: ok");
}

// Vortex's staging folder found where the user named it, or where Vortex's manifest says, or not at all.
{
  const fakeGame = path.join(tmp, "vortex-game");
  const staging = path.join(tmp, "Vortex Mods", "cyberpunk2077");
  fs.mkdirSync(path.join(staging, "Codeware-7780-1-20-5-1777845006", "red4ext", "plugins", "Codeware"), { recursive: true });
  fs.writeFileSync(path.join(staging, "Codeware-7780-1-20-5-1777845006", "red4ext", "plugins", "Codeware", "Codeware.dll"), "x");
  fs.mkdirSync(fakeGame, { recursive: true });
  const named = core.listVortexMods(fakeGame, staging);
  assert.equal(named.length, 1);
  assert.equal(named[0].name, "Codeware");
  assert.equal(named[0].modId, 7780);
  assert.ok(core.vortexStagingCandidates(fakeGame, staging)[0] === staging, "the user's folder is tried first");
  // The count for the Set up step, without counting files: the same mods as the full listing. Not
  // mods: empty folders, a collection's lone collection.json, Vortex's own "__" folders.
  fs.mkdirSync(path.join(staging, "Empty-1-1-0-1"), { recursive: true });
  fs.mkdirSync(path.join(staging, "Hollow-2-1-0-1", "a", "b"), { recursive: true });
  write(path.join(staging, "My Collection", "collection.json"), "{}");
  write(path.join(staging, "__vortex_staging_folder"), "x");
  write(path.join(staging, "__delete_if_empty", "x.txt"), "x");
  write(path.join(staging, "Deep-3-1-0-1", "a", "b", "c", "file.reds"), "x");
  assert.deepEqual([await core.countVortexMods(fakeGame, staging), core.listVortexMods(fakeGame, staging).length], [2, 2], "the count agrees with the listing");
  fs.rmSync(path.join(staging, "Deep-3-1-0-1"), { recursive: true });
  fs.writeFileSync(path.join(fakeGame, "vortex.deployment.json"), JSON.stringify({ stagingPath: staging, files: [{ source: "Codeware-7780-1-20-5-1777845006" }] }));
  assert.equal(core.findVortexStaging(fakeGame), staging, "the manifest's stagingPath is found without a setting");
  assert.equal(core.listVortexMods(fakeGame)[0].deployed, true);
  assert.equal(core.findVortexStaging(fakeGame, path.join(tmp, "nowhere")), staging, "a wrong setting falls through to the others");
  const emptyNamed = path.join(tmp, "empty-vortex");
  fs.mkdirSync(emptyNamed, { recursive: true });
  assert.deepEqual([core.findVortexStaging(fakeGame, emptyNamed), await core.countVortexMods(fakeGame, emptyNamed)], [emptyNamed, 0], "a folder the player named stays theirs, even empty");
  assert.ok(core.vortexStagingCandidates(fakeGame).some((p) => /Vortex Mods[\\/]cyberpunk2077$/.test(p)), "Vortex's other-drive suggestion is searched");
  // A mod known by another name than its download (Cyber Engine Tweaks ships as "CET ... - Scripting fixes").
  assert.equal(core.vortexDisplayName({ name: "CET 1.37.1 - Scripting fixes", modId: 107 }), "Cyber Engine Tweaks");
  assert.equal(core.vortexDisplayName({ name: "Flavorful", modId: 13575 }), "Flavorful", "unknown ids keep their own name");
  // Imported mods arrive on, deployed by Vortex or not; of two versions the newest is on, the older off.
  {
    for (const [folder, file] of [["Gloves-501-1-0-1700000001", "a.archive"], ["Gloves-501-2-0-1700000002", "a.archive"], ["Hat-502-1-0-1700000003", "h.archive"]]) {
      fs.mkdirSync(path.join(staging, folder, "archive", "pc", "mod"), { recursive: true });
      fs.writeFileSync(path.join(staging, folder, "archive", "pc", "mod", file), folder);
    }
    const vlib = core.loadLibrary(path.join(tmp, "vortex-on-lib"), fakeGame);
    const want = core.listVortexMods(fakeGame, staging).filter((m) => m.modId === 501 || m.modId === 502);
    // the newer Gloves first, so the older one arrives after it
    want.sort((a, b) => (a.version < b.version ? 1 : -1));
    assert.equal(want.find((m) => m.modId === 502).deployed, false);
    const r = core.importFromVortex(vlib, want);
    const on = (id, ver) => r.added.find((m) => m.source.modId === id && m.version === ver).enabled;
    assert.equal(on(502, "1.0"), true, "not deployed by Vortex, on all the same");
    assert.equal(on(501, "2.0"), true, "the newest version is on");
    assert.equal(on(501, "1.0"), false, "an older version arrives off");
    console.log("vortex import on: ok");
  }
  // Both ways Vortex names its folders, with versions that hold letters (real names from a staging folder).
  const parsed = (f) => core.parseVortexFolder(f);
  assert.deepEqual(parsed("Codeware-7780-1-20-5-1777845006"), { name: "Codeware", modId: 7780, version: "1.20.5" });
  assert.deepEqual(parsed("Preem Scanner - No Line Effect Removal-9215-1-0-1a-1695485728"), { name: "Preem Scanner - No Line Effect Removal", modId: 9215, version: "1.0.1a" }, "a letter in an older folder's version");
  assert.deepEqual(parsed("Eviction Notice-23187-1-0-3-for-2-3-1755569719"), { name: "Eviction Notice", modId: 23187, version: "1.0.3.for.2.3" }, "the id is the first number after the name, not the last");
  assert.deepEqual(parsed("Flushing Etiquette 27902 3.3.2 2026-11-07T18-59Z D2ZS2n36j"), { name: "Flushing Etiquette", modId: 27902, version: "3.3.2" }, "a newer Vortex's folder");
  assert.deepEqual(parsed("DroneEngineer 1.1.0 37244 5 2026-11-07T14-27Z 2w0lw1dVD"), { name: "DroneEngineer 1.1.0", modId: 37244, version: "5" }, "a version in the name stays in the name");
  assert.deepEqual(parsed("vibinFM 99718 1.6-beta 2026-10-02T11-04Z abcDEF123"), { name: "vibinFM", modId: 99718, version: "1.6-beta" });
  assert.equal(parsed("VBody_MiV2_0"), undefined, "a folder named by hand");
  fs.mkdirSync(path.join(staging, "Flushing Etiquette 27902 3.3.2 2026-11-07T18-59Z D2ZS2n36j", "archive", "pc", "mod"), { recursive: true });
  fs.writeFileSync(path.join(staging, "Flushing Etiquette 27902 3.3.2 2026-11-07T18-59Z D2ZS2n36j", "archive", "pc", "mod", "flushing.archive"), "x");
  const newer = core.listVortexMods(fakeGame, staging).find((m) => m.modId === 27902);
  assert.ok(newer && newer.name === "Flushing Etiquette" && newer.version === "3.3.2", "a newer Vortex's mod keeps its Nexus id at import");
  console.log("vortex staging: ok");
}

// Move library: a rename on the same drive, a checked copy across drives, and the next deploy switches
// the game's files between hardlinks and copies to match.
{
  const moveGame = path.join(tmp, "move-game");
  fs.mkdirSync(path.join(moveGame, "bin", "x64"), { recursive: true });
  fs.writeFileSync(path.join(moveGame, "bin", "x64", "Cyberpunk2077.exe"), "not really");
  const libA = path.join(tmp, "move-lib-a");
  let ml = core.loadLibrary(libA, moveGame);
  const mm = core.addMod(ml, cls("bare", "Bare").placements, { name: "Bare", source: { type: "folder" } });
  core.deploy(ml, moveGame, new Map());
  const deployed = () => core.readManifest(moveGame).files.filter((e) => e.mod === mm.id);
  assert.ok(deployed().length && deployed().every((e) => e.ino), "deployed as hardlinks on the same drive");
  const gameFile = path.join(moveGame, "archive", "pc", "mod", "CoolMod.archive");
  const inode = (f) => fs.statSync(f, { bigint: true }).ino;

  // Errors first: into itself, into a non-empty folder.
  await assert.rejects(core.moveLibrary(libA, path.join(libA, "sub")), /inside the library/);
  const busy = path.join(tmp, "busy");
  write(path.join(busy, "x.txt"), "x");
  await assert.rejects(core.moveLibrary(libA, busy), /not empty/);
  assert.equal(core.moveTarget(busy), path.join(busy, "EDGEdeck"), "a non-empty folder gets an EDGEdeck folder in it");
  assert.ok(core.holdsLibrary(libA));

  // The same drive: a rename, the hardlinks stay, nothing to deploy.
  const libB = path.join(tmp, "move-lib-b");
  let moved = await core.moveLibrary(libA, libB);
  assert.equal(moved.how, "rename");
  assert.ok(!fs.existsSync(libA) && core.holdsLibrary(libB));
  ml = core.loadLibrary(libB, moveGame);
  let mp = core.plan(ml, moveGame);
  assert.equal(mp.method, "link");
  assert.equal(mp.add.length, 0, "a renamed library keeps the game's hardlinks");

  // Another drive, when this machine has one (the repo's drive differs from the temp folder's on the
  // dev PC and on the CI runner): a checked copy, then copies in the game, then back to hardlinks.
  const otherDrive = path.parse(root).root.toLowerCase() !== path.parse(tmp).root.toLowerCase();
  if (otherDrive) {
    const far = fs.mkdtempSync(path.join(root, ".smoke-move-"));
    try {
      const libC = path.join(far, "lib");
      const before = fs.statSync(path.join(libB, "library", mm.id, "archive", "pc", "mod", "CoolMod.archive")).mtimeMs;
      let seen = 0;
      moved = await core.moveLibrary(libB, libC, (p) => (seen = p.files));
      assert.equal(moved.how, "copy");
      assert.equal(seen, moved.files);
      assert.deepEqual(moved.leftBehind, []);
      assert.ok(!fs.existsSync(libB), "the old folder is gone after the copy");
      assert.ok(Math.abs(fs.statSync(path.join(libC, "library", mm.id, "archive", "pc", "mod", "CoolMod.archive")).mtimeMs - before) < 2000, "the copy keeps modified times");
      ml = core.loadLibrary(libC, moveGame);
      mp = core.plan(ml, moveGame);
      assert.equal(mp.method, "copy", "another drive: copies");
      assert.ok(mp.add.some((d) => d.mod?.id === mm.id), "the hardlinked files are redone as copies");
      assert.ok(core.pendingChanges(ml, moveGame, mp).some((c) => c.kind === "relink" && /a copy instead of a hardlink/.test(c.detail)));
      const r1 = core.deploy(ml, moveGame, new Map());
      assert.equal(r1.method, "copy");
      assert.equal(r1.skipped.length, 0);
      assert.ok(deployed().every((e) => !e.ino), "copies now");
      assert.equal(fs.readFileSync(gameFile, "utf8"), fs.readFileSync(path.join(libC, "library", mm.id, "archive", "pc", "mod", "CoolMod.archive"), "utf8"));
      assert.equal(core.plan(ml, moveGame).add.length, 0, "a second deploy has nothing to do");

      // A cancelled copy leaves the library where it was and removes what it wrote.
      const libD = path.join(tmp, "move-lib-d");
      await assert.rejects(core.moveLibrary(libC, libD, undefined, () => true), /Cancelled/);
      assert.ok(!fs.existsSync(libD) && core.holdsLibrary(libC));

      // Back to the game's drive: copies become hardlinks again.
      moved = await core.moveLibrary(libC, libD);
      assert.equal(moved.how, "copy");
      ml = core.loadLibrary(libD, moveGame);
      mp = core.plan(ml, moveGame);
      assert.equal(mp.method, "link");
      assert.ok(core.pendingChanges(ml, moveGame, mp).some((c) => c.kind === "relink" && /a hardlink instead of a copy/.test(c.detail)));
      core.deploy(ml, moveGame, new Map());
      assert.ok(deployed().every((e) => e.ino), "hardlinks again");
      assert.equal(inode(gameFile), inode(path.join(libD, "library", mm.id, "archive", "pc", "mod", "CoolMod.archive")), "the game's file is the library's file");
    } finally {
      fs.rmSync(far, { recursive: true, force: true });
    }
    console.log("move library: ok (same drive and across drives)");
  } else {
    console.log("move library: ok (same drive only; no second drive here)");
  }
}

// installMods for the EDGEmods extension (EDGEdeck#16): a list of downloaded releases, in order, all
// or nothing; each turned on, never deployed. Its own library, so the checks see only these mods.
{
  const emLib = core.loadLibrary(path.join(tmp, "em-lib"), game);
  const emSrc = path.join(tmp, "em-src");
  const pack = (name, files) => {
    const dir = path.join(emSrc, name);
    for (const [rel, text] of Object.entries(files)) write(path.join(dir, rel), text);
    const file = path.join(tmp, "em-zips", name, "main.zip"); // every mod's file named main.zip: kept apart by mod and version
    fs.mkdirSync(path.dirname(file), { recursive: true });
    execFileSync(sevenZa, ["a", "-tzip", file, path.join(dir, "*")], { stdio: "ignore" });
    return file;
  };
  const item = (modId, version, files, extra = {}) => ({ source: "edgemods", modId, version, name: modId.replace(/-/g, " "), requires: [], files, ...extra });
  const noAsk = { sevenZa, pickOption: async () => undefined, fomodWindow: async () => undefined };
  const state = () => JSON.stringify({ info: emLib.info, mods: emLib.mods }) + fs.readdirSync(path.join(emLib.root, "library")).sort().join(",");

  // Two mods, the second needing the first; the second in two files (a main file and an optional one).
  const base = pack("base-1.0.0", { "r6/scripts/Base/base.reds": "// base 1.0.0" });
  const credMain = pack("cred-main", { "archive/pc/mod/StreetCred.archive": "cred" });
  const credOpt = pack("cred-opt", { "r6/tweaks/StreetCred/opt.yaml": "opt: 1" });
  let res = await core.installMods(emLib, [item("base-lib", "1.0.0", [base]), item("street-cred", "1.0.0", [credMain, credOpt], { requires: ["base-lib"] })], noAsk);
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.deepEqual(res.installed.map((x) => [x.modId, x.version]), [["base-lib", "1.0.0"], ["street-cred", "1.0.0"]]);
  const cred = emLib.mods.find((m) => m.id === res.installed[1].id);
  assert.deepEqual(cred.files, ["archive/pc/mod/StreetCred.archive", "r6/tweaks/StreetCred/opt.yaml"], "two files, one mod");
  assert.equal(cred.enabled, true);
  assert.equal(core.familyKey(cred), "edgemods:street-cred");
  assert.deepEqual(cred.source.requires, ["base-lib"]);
  assert.equal(cred.source.paths.length, 2);
  assert.ok(cred.source.path.includes(path.join("downloads", "edgemods", "street-cred", "1.0.0")), cred.source.path);
  assert.ok(!fs.existsSync(path.join(emLib.root, "downloads", "main.zip")), "nothing kept under the bare file name");
  assert.deepEqual(core.edgemodsMods(emLib, game).map((m) => [m.modId, m.version, m.on, m.deployed]), [["base-lib", "1.0.0", true, false], ["street-cred", "1.0.0", true, false]]);

  // The same release again: skipped, not added twice, and turned back on if it was off.
  cred.enabled = false;
  core.saveMod(emLib, cred);
  res = await core.installMods(emLib, [item("street-cred", "1.0.0", [credMain, credOpt])], noAsk);
  assert.equal(res.ok, true);
  assert.deepEqual(res.skipped.map((x) => x.id), [cred.id]);
  assert.equal(res.installed.length, 0);
  assert.equal(emLib.mods.filter((m) => core.familyKey(m) === "edgemods:street-cred").length, 1);
  assert.equal(cred.enabled, true);

  // A newer release joins the family and takes the older one's place; the older stays, off.
  const base11 = pack("base-1.1.0", { "r6/scripts/Base/base.reds": "// base 1.1.0" });
  res = await core.installMods(emLib, [item("base-lib", "1.1.0", [base11])], noAsk);
  assert.equal(res.ok, true);
  const fam = emLib.mods.filter((m) => core.familyKey(m) === "edgemods:base-lib");
  assert.equal(fam.length, 2);
  assert.deepEqual(fam.map((m) => [m.version, m.enabled]).sort(), [["1.0.0", false], ["1.1.0", true]]);
  const newer = fam.find((m) => m.version === "1.1.0");
  assert.ok(emLib.info.order.indexOf(newer.id) < emLib.info.order.indexOf(cred.id), "in the older version's place in the order");

  // All or nothing: the first item adds base-lib 1.2.0 and turns 1.1.0 off; the second has two files
  // putting the same path. Nothing of either stays.
  const before = state();
  const base12 = pack("base-1.2.0", { "r6/scripts/Base/base.reds": "// base 1.2.0" });
  const clashA = pack("clash-a", { "archive/pc/mod/Clash.archive": "a" });
  const clashB = pack("clash-b", { "archive/pc/mod/Clash.archive": "b" });
  res = await core.installMods(emLib, [item("base-lib", "1.2.0", [base12]), item("clash-mod", "1.0.0", [clashA, clashB])], noAsk);
  assert.equal(res.ok, false);
  assert.equal(res.failed.modId, "clash-mod");
  assert.equal(res.failed.step, "files");
  assert.match(res.failed.reason, /both put archive\/pc\/mod\/Clash\.archive/);
  assert.equal(res.undone.length, 1, "base-lib 1.2.0 was taken out again");
  assert.equal(state(), before, "the library is exactly as it was");
  const reread = core.loadLibrary(emLib.root, game);
  assert.equal(JSON.stringify({ info: reread.info, mods: reread.mods }), JSON.stringify({ info: emLib.info, mods: emLib.mods }), "and on disk too");
  assert.ok(!fs.existsSync(path.join(emLib.root, "downloads", "edgemods", "base-lib", "1.2.0", "main.zip")), "its kept download removed");

  // Bad items fail before anything changes, naming the step.
  res = await core.installMods(emLib, [item("Bad Id", "1.0.0", [base])], noAsk);
  assert.deepEqual([res.ok, res.failed.step], [false, "check"]);
  res = await core.installMods(emLib, [item("rar-mod", "1.0.0", [path.join(tmp, "x.rar")])], noAsk);
  assert.match(res.failed.reason, /not a \.zip or \.7z/);
  assert.equal(state(), before);

  // A choice: option folders without `option` ask; a closed question fails at "choice" and undoes.
  const opts = pack("opts", { "Option A/archive/pc/mod/A.archive": "a", "Option B/archive/pc/mod/B.archive": "b" });
  res = await core.installMods(emLib, [item("base-lib", "1.2.0", [base12]), item("opt-mod", "1.0.0", [opts])], noAsk);
  assert.deepEqual([res.ok, res.failed.step, res.undone.length], [false, "choice", 1]);
  assert.equal(state(), before);
  res = await core.installMods(emLib, [item("opt-mod", "1.0.0", [opts], { option: "Option B" })], noAsk);
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.deepEqual(emLib.mods.find((m) => m.id === res.installed[0].id).files, ["archive/pc/mod/B.archive"]);

  // A FOMOD: with fomodChoices no window; without, the window (here: closed) fails at "choice";
  // with a second file it fails at "files".
  const fomodZip = path.join(tmp, "em-zips", "fomod", "main.zip");
  fs.mkdirSync(path.dirname(fomodZip), { recursive: true });
  execFileSync(sevenZa, ["a", "-tzip", fomodZip, path.join(root, "scripts", "fixtures", "fomod", "basic", "*")], { stdio: "ignore" });
  const mid = state();
  res = await core.installMods(emLib, [item("fomod-mod", "1.0.0", [fomodZip])], noAsk);
  assert.deepEqual([res.ok, res.failed?.step], [false, "choice"]);
  res = await core.installMods(emLib, [item("fomod-mod", "1.0.0", [fomodZip, base])], noAsk);
  assert.deepEqual([res.ok, res.failed?.step], [false, "files"]);
  assert.equal(state(), mid);
  const choices = [{ step: "Size", group: "Size", plugins: ["Small"] }, { step: "Extras", group: "Extras", plugins: [] }];
  res = await core.installMods(emLib, [item("fomod-mod", "1.0.0", [fomodZip], { fomodChoices: choices })], noAsk);
  assert.equal(res.ok, true, JSON.stringify(res));
  const fm = emLib.mods.find((m) => m.id === res.installed[0].id);
  assert.equal(core.familyKey(fm), "edgemods:fomod-mod");
  assert.equal(fm.source.type, "edgemods");
  assert.ok(fm.fomod, "the choices are kept for its updates");
  assert.ok(fm.source.path.includes(path.join("downloads", "edgemods", "fomod-mod")), fm.source.path);

  // Needs from outside EDGEmods (#25): stored, matched by the Nexus id (CET, a framework, by its files) or by name, and
  // counted while off or missing; a link that is no Nexus page and matches nothing is listed, not counted.
  const cet = pack("cet-fake", { "bin/x64/plugins/cyber_engine_tweaks.asi": "cet" });
  res = await core.installMods(emLib, [item("cet-copy", "1.0.0", [cet])], noAsk);
  assert.equal(res.ok, true, JSON.stringify(res));
  const cetMod = emLib.mods.find((m) => m.id === res.installed[0].id);
  cetMod.enabled = false;
  core.saveMod(emLib, cetMod);
  const needsZip = pack("needs-mod", { "bin/x64/plugins/cyber_engine_tweaks/mods/NeedsCet/init.lua": "print('EDGEmods test mod loaded')" });
  const needs = [
    { name: "Cyber Engine Tweaks", url: "https://www.nexusmods.com/cyberpunk2077/mods/107" },
    { name: "Base Lib", url: "https://example.com/base-lib" },
    { name: "Nowhere Mod", url: "https://www.nexusmods.com/cyberpunk2077/mods/999999" },
    { name: "Some Tool", url: "https://example.com/tool" },
  ];
  await assert.rejects(core.installMods(emLib, [item("needs-mod", "1.0.0", [needsZip], { needs: [{ name: 3 }] })], noAsk).then((r) => (r.ok ? r : Promise.reject(new Error(r.failed.reason)))), /needs must be a list/);
  res = await core.installMods(emLib, [item("needs-mod", "1.0.0", [needsZip], { needs })], noAsk);
  assert.equal(res.ok, true, JSON.stringify(res));
  const nm = emLib.mods.find((m) => m.id === res.installed[0].id);
  assert.deepEqual(nm.source.needs, needs, "stored with the mod");
  const emCache = { mods: {}, unknown: {} };
  const states = () => core.declaredNeeds(emLib, nm).map((n) => [n.name, n.state]);
  assert.deepEqual(states(), [["cet copy", "off"], ["base lib", "on"], ["Nowhere Mod", "missing"], ["Some Tool", "outside"]], "CET by its Nexus id and files, Base Lib by name");
  assert.equal(core.needsCount(emLib, emCache, nm, game), 2, "off and missing count; outside does not");
  assert.equal(core.modNeeds(emLib, emCache, nm, game).needs.length, 4);
  cetMod.enabled = true;
  core.saveMod(emLib, cetMod);
  assert.equal(core.needsCount(emLib, emCache, nm, game), 1, "CET on: only the missing one is left");
  console.log("installMods: ok (and needs from outside EDGEmods)");
}

// Vortex, if present on this machine: list and classify, import a sample into the temp library, never write.
// A sample: the owner's 1,473 mods copied 35 GB into a temp folder on another drive in over an hour (2026-12-24).
const vortexAll = core.listVortexMods(game);
const vortex = vortexAll.slice(0, 20);
if (vortex.length) {
  const imported = core.importFromVortex(lib, vortex);
  console.log(`vortex: ${vortexAll.length} mods found, the first ${vortex.length} imported as a sample: ${imported.added.length} added, ${imported.skipped.length} skipped`);
  for (const s of imported.skipped) console.log(`  skipped ${s.name}: ${s.reason}`);
  for (const m of imported.added) console.log(`  ${m.name} ${m.version} [${m.kinds.join(" ")}] ${m.files.length} files, ${m.enabled ? "on" : "off"}`);
} else {
  console.log("vortex: not installed here, skipped");
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log("smoke: all passed");
