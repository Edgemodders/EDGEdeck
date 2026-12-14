#!/usr/bin/env node
// The EDGEdeck command line: the same library and deployer as the extension, for scripts, CI and
// assistants. State is the library's JSON files, so every command prints JSON with --json.
//
//   edgedeck list [--size]              what is in the library, its size and status (--size: largest first)
//   edgedeck mod <id>                   one mod in full: files, sizes, source, Nexus data, conflicts
//   edgedeck add <file|folder> [--name N] [--option FOLDER] [--fomod-choices JSON]
//                                       --fomod-choices: for a FOMOD, [{"step":"..","group":"..","plugins":[".."]}]
//   edgedeck install-project <.cpmodproj> [--follow | --keep-both]
//                                       add a REDcode or WolvenKit project's packed output, or refresh it, and turn it on;
//                                       beside a mod of the same name: --follow makes that mod follow this project,
//                                       --keep-both adds the project as another version of it, on in its place
//   edgedeck on <id> | off <id>         turn a mod on or off
//   edgedeck up <id> | down <id>        change the order (first wins conflicts)
//   edgedeck rename <id> [name...]    a new name in EDGEdeck, for all its versions (no name: the first one back)
//   edgedeck remove <id>
//   edgedeck deploy [--keep PATH...] [--restore PATH...] [--mod ID]   --mod: that mod's changes only
//   edgedeck undo
//   edgedeck changes                    files changed in the game folder since the deploy
//   edgedeck pending                    what the next deploy adds, replaces, puts back or removes, and why
//   edgedeck conflicts                  conflicts by file path (archive conflicts need the extension)
//   edgedeck requirements <id>          what a mod needs, down every level, from Nexus, and what the library has (id: a mod id or a Nexus mod id)
//   edgedeck loadout save <name> | load <name or file> | list
//   edgedeck vortex list | import
//   edgedeck mcp                        serve the same verbs as MCP tools over stdio
//
// Options: --library <folder> (default: the setting edgedeck.libraryPath in VS Code's user settings,
// else %USERPROFILE%\EDGEdeck), --game <folder> (default: the setting edgedeck.gamePath, else the
// library's remembered game, else the game found through Steam, GOG or Epic), --json.

import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
// fileURLToPath decodes the URL: a folder with a space ("Cyberpunk 2077") arrives as %20 otherwise.
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const args = process.argv.slice(2);
const flags = {};
const positional = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a.startsWith("--")) {
    const key = a.slice(2);
    const multi = key === "keep" || key === "restore";
    const value = args[i + 1] !== undefined && !args[i + 1].startsWith("--") ? args[++i] : true;
    if (multi) (flags[key] ??= []).push(value);
    else flags[key] = value;
  } else positional.push(a);
}
const [cmd, ...rest] = positional;

if (cmd === "mcp") {
  // The bundled server reads --library and --game from process.argv itself.
  require(path.join(root, "dist", "mcp.js"));
} else {
  const core = require(path.join(root, "dist", "core.js"));
  const json = !!flags.json;
  const out = (v) => console.log(json ? JSON.stringify(v.data, null, 2) : v.text);
  const fail = (msg) => {
    console.error(json ? JSON.stringify({ error: msg }) : `error: ${msg}`);
    process.exit(1);
  };
  const parseChoices = (v) => {
    const shape = '--fomod-choices needs a JSON array of { "step": string, "group": string, "plugins": [string, ...] }';
    let j;
    try { j = JSON.parse(String(v)); } catch { return fail(shape); }
    if (!Array.isArray(j)) return fail(shape);
    const fits = (c) => !!c && typeof c === "object" && typeof c.step === "string" && typeof c.group === "string" && Array.isArray(c.plugins) && c.plugins.every((n) => typeof n === "string");
    const bad = j.map((c, i) => (fits(c) ? 0 : i + 1)).filter(Boolean);
    if (bad.length) return fail(`${shape}; not like that: entry ${bad.join(", ")}`);
    return j.map((c) => ({ step: c.step, group: c.group, plugins: c.plugins }));
  };
  const need = (value, what) => value ?? fail(`${cmd} needs ${what}`);
  // For the user agent Nexus asks for; the npm package has its own package.json at the same place.
  const ownVersion = () => {
    try { return JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version; } catch { return undefined; }
  };
  const usage = () => console.log(fs.readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).slice(1).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));

  try {
    const s = core.openSession({ library: flags.library, game: flags.game, extensionRoot: root });
    const v = core.verbs;
    switch (cmd) {
      case "list": out(await v.list(s, !!flags.size)); break;
      case "mod": out(v.mod(s, need(rest[0], "a mod id"))); break;
      case "add": out(await v.add(s, need(rest[0], "a file or folder"), flags.name, flags.option, flags["fomod-choices"] === undefined ? undefined : parseChoices(flags["fomod-choices"]))); break;
      case "install-project": out(v.installProject(s, need(rest[0], "a .cpmodproj file"), flags.follow ? "follow" : flags["keep-both"] ? "version" : undefined)); break;
      case "on":
      case "off": out(v.turn(s, need(rest[0], "a mod id"), cmd === "on")); break;
      case "up":
      case "down": out(v.move(s, need(rest[0], "a mod id"), cmd)); break;
      case "rename": out(v.rename(s, need(rest[0], "a mod id"), rest.slice(1).join(" "))); break;
      case "remove": out(v.remove(s, need(rest[0], "a mod id"))); break;
      case "deploy": out(await v.deploy(s, flags.keep ?? [], flags.restore ?? [], typeof flags.mod === "string" ? flags.mod : undefined)); break;
      case "undo": out(v.undo(s)); break;
      case "changes": out(v.changes(s)); break;
      case "pending": out(v.pending(s)); break;
      case "conflicts": out(v.conflicts(s)); break;
      case "requirements": out(await v.requirements(s, need(rest[0], "a mod id or a Nexus mod id"), ownVersion())); break;
      case "loadout": out(v.loadout(s, rest[0] === "save" || rest[0] === "load" ? rest[0] : "list", rest[1])); break;
      case "vortex": out(v.vortex(s, rest[0] === "import" ? "import" : "list")); break;
      default:
        usage();
        if (cmd) process.exit(1);
    }
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }
}
