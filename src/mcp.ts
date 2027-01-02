// The MCP server: EDGEdeck's verbs as tools for an assistant, over stdio. Started by the extension
// (VS Code registers it for the agents it hosts), by `claude mcp add`, or by `edgedeck mcp`.
//   node dist/mcp.js [--library <folder>] [--game <folder>]
// Every call opens the library afresh, so changes made in VS Code in between are seen, and
// changes made here show up in VS Code through its library watcher.

import * as path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { openSession, verbs, type Verb } from "./verbs";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : undefined;
};
const options = { library: flag("library"), game: flag("game"), extensionRoot: path.resolve(__dirname, "..") };
const version = (() => {
  try {
    return (require(path.join(options.extensionRoot, "package.json")) as { version: string }).version;
  } catch {
    return "0.0.0";
  }
})();

const Instructions = `EDGEdeck manages Cyberpunk 2077 mods: a library of mods outside the game folder, deployed into the game with hardlinks.
Mods are named by id (see edgedeck_list). The list's order matters: the mod higher up wins a conflict.
Turning a mod on or off, adding, removing, moving and loading a loadout change only the library; nothing touches the game until edgedeck_deploy. Say so when you change something, and offer to deploy.
edgedeck_deploy and edgedeck_undo write to the game folder; ask the player before running them unless they asked for exactly that.
Frameworks (RED4ext, CET, redscript, ArchiveXL, TweakXL, Codeware, ...) are mods with the "framework" kind and most other mods need them. After a game patch, edgedeck_list's frameworks line says "game updated to ..." and which have updates.
Conflicts inside .archive files are seen only by the EDGEdeck extension with REDbridge; edgedeck_conflicts covers file paths.
edgedeck_requirements says what a Nexus mod needs and what the library lacks; a mod that is in the library but off can be turned on with edgedeck_turn.
edgedeck_list's notFromEdgedeck lists files in the game EDGEdeck did not put there (copied by hand or by another tool): the game loads them whatever the list says, so mention them when a mod misbehaves. Install builds through edgedeck_add, never by copying into the game folder. The EDGEdeck extension takes such files out on the player's word.`;

function run(fn: () => Verb | Promise<Verb>) {
  return async () => {
    try {
      const v = await fn();
      return { content: [{ type: "text" as const, text: `${v.text}\n\n${JSON.stringify(v.data, null, 2)}` }] };
    } catch (err) {
      return { isError: true, content: [{ type: "text" as const, text: err instanceof Error ? err.message : String(err) }] };
    }
  };
}

const session = () => openSession(options);

// Tools that write to the game folder or delete from the library. Claude Code asks the player
// before every call of a tool with this flag, in every permission mode, auto included.
const AskFirst = { "anthropic/requiresUserInteraction": true };

const server = new McpServer({ name: "edgedeck", version }, { instructions: Instructions });

server.registerTool(
  "edgedeck_list",
  {
    title: "List mods",
    description: "Every mod in the library with its id, version, kinds, size, on/off and status (deployed, not deployed yet, changed in game folder, update available, ...), the library's disk totals, the frameworks line with the game version, and the files in the game EDGEdeck did not put there (notFromEdgedeck).",
    inputSchema: { largest_first: z.boolean().optional().describe("Sort by size, biggest first") },
    annotations: { readOnlyHint: true },
  },
  ({ largest_first }) => run(() => verbs.list(session(), !!largest_first))(),
);

server.registerTool(
  "edgedeck_mod",
  {
    title: "Mod details",
    description: "One mod in full: every file it deploys with sizes, its folder in the library, where it came from (file, Nexus, Vortex, REDcode project), Nexus data, status and its conflicts.",
    inputSchema: { id: z.string().describe("The mod id from edgedeck_list") },
    annotations: { readOnlyHint: true },
  },
  ({ id }) => run(() => verbs.mod(session(), id))(),
);

server.registerTool(
  "edgedeck_add",
  {
    title: "Add a mod",
    description: "Adds a zip, 7z, rar or folder to the library, working out what kind of mod it is and where its files go. The mod starts on; deploy to put it in the game. An archive with several options fails with their labels; call again with option. A FOMOD installer installs by itself when the earlier choices still fit; otherwise it fails with its options, and you call again with fomodChoices.",
    inputSchema: { path: z.string().describe("Full path of the archive or folder"), name: z.string().optional().describe("A name; default is the file name"), option: z.string().optional().describe("Which option of a multi-option archive to take"), fomodChoices: z.array(z.object({ step: z.string(), group: z.string(), plugins: z.array(z.string()) })).optional().describe("For a FOMOD: the choices, one entry per step and group") },
  },
  ({ path: p, name, option, fomodChoices }) => run(() => verbs.add(session(), p, name, option, fomodChoices))(),
);

server.registerTool(
  "edgedeck_install_project",
  {
    title: "Install a project",
    description: "Takes a REDcode or WolvenKit project's packed/ folder into the library: adds it as version dev the first time, and on later calls replaces the files of the mod that follows the project. The mod is turned on; deploy to put it in the game. Pack the project first. When the library has a mod of the same name that does not follow this project (another project folder, or a download), the result says so; ask the player and call again with sameName.",
    inputSchema: {
      project: z.string().describe("Full path of the .cpmodproj file"),
      sameName: z.enum(["follow", "version"]).optional().describe("For a mod of the same name: follow = it follows this project from now on (no second mod); version = the project becomes another version of it, on in its place"),
    },
  },
  ({ project, sameName }) => run(() => verbs.installProject(session(), project, sameName))(),
);

server.registerTool(
  "edgedeck_turn",
  {
    title: "Turn a mod on or off",
    description: "Turns a mod on or off in the library. The game changes only on the next deploy.",
    inputSchema: { id: z.string(), on: z.boolean() },
    annotations: { idempotentHint: true },
  },
  ({ id, on }) => run(() => verbs.turn(session(), id, on))(),
);

server.registerTool(
  "edgedeck_move",
  {
    title: "Move a mod in the order",
    description: "Moves a mod one place up or down. The mod higher in the list wins a conflict over the ones below it. Returns the whole order.",
    inputSchema: { id: z.string(), direction: z.enum(["up", "down"]) },
  },
  ({ id, direction }) => run(() => verbs.move(session(), id, direction))(),
);

server.registerTool(
  "edgedeck_rename",
  {
    title: "Rename a mod",
    description: "Gives a mod a new name in EDGEdeck, for all its versions; its files and the game do not change. New versions of it take the name too. An empty name puts the first name back.",
    inputSchema: { id: z.string(), name: z.string().describe("The new name, or empty for the first one") },
  },
  ({ id, name }) => run(() => verbs.rename(session(), id, name))(),
);

server.registerTool(
  "edgedeck_remove",
  {
    title: "Remove a mod",
    description: "Deletes a mod from the library. Its deployed files leave the game on the next deploy. The kept download, if any, stays.",
    inputSchema: { id: z.string() },
    annotations: { destructiveHint: true },
    _meta: AskFirst,
  },
  ({ id }) => run(() => verbs.remove(session(), id))(),
);

server.registerTool(
  "edgedeck_pending",
  {
    title: "What the next deploy does",
    description: "Every file the next deploy adds, replaces, puts back, relinks or removes, with the mod and the reason. Use it before edgedeck_deploy to say what will happen.",
    annotations: { readOnlyHint: true },
  },
  run(() => verbs.pending(session())),
);

server.registerTool(
  "edgedeck_deploy",
  {
    title: "Deploy",
    description: "Hardlinks (or copies, on another drive) the files of every mod that is on into the game folder, writes the archive load order, prepares REDmod packages and records a manifest. A file changed in the game folder since the last deploy is skipped and named; call again with keep (import the changed file into the library; for a mod that is off or removed, leave the changed file in the game, no longer EDGEdeck's) or restore (put the mod's file back; for a mod that is off or removed, take the file out). Refuses while Vortex manages the game folder.",
    inputSchema: {
      keep: z.array(z.string()).optional().describe("Game-folder paths whose changed file to keep"),
      restore: z.array(z.string()).optional().describe("Game-folder paths to overwrite with the mod's file, or take out for a mod that is off"),
      mod: z.string().optional().describe("A mod id: deploy only that mod's changes and leave other mods' changes waiting"),
    },
    annotations: { destructiveHint: true },
    _meta: AskFirst,
  },
  ({ keep, restore, mod }) => run(() => verbs.deploy(session(), keep, restore, mod))(),
);

server.registerTool(
  "edgedeck_undo",
  {
    title: "Undo deploy",
    description: "Removes every file EDGEdeck deployed, and nothing else, and puts backed-up files back.",
    annotations: { destructiveHint: true },
    _meta: AskFirst,
  },
  run(() => verbs.undo(session())),
);

server.registerTool(
  "edgedeck_changes",
  {
    title: "Changes in the game folder",
    description: "Deployed files that were changed or deleted by something else (Steam verify, the game, another tool) since the last deploy, and library files that went missing.",
    annotations: { readOnlyHint: true },
  },
  run(() => verbs.changes(session())),
);

server.registerTool(
  "edgedeck_conflicts",
  {
    title: "Conflicts by file path",
    description: "Mods that deploy the same path: the winner (higher in the order) and the losers. Conflicts inside .archive files are not included; the EDGEdeck extension shows those with REDbridge.",
    annotations: { readOnlyHint: true },
  },
  run(() => verbs.conflicts(session())),
);

server.registerTool(
  "edgedeck_loadout",
  {
    title: "Loadouts",
    description: "Loadouts are named sets of which mods are on; one is active (the mods' on/off state, what a deploy uses), the order is shared. save: a new loadout from the state now. load: make a loadout active by name, or import a .json file and make it active (deploy afterwards). list: every loadout, the active one marked with *.",
    inputSchema: { action: z.enum(["save", "load", "list"]), name: z.string().optional().describe("The loadout's name, for save and load") },
  },
  ({ action, name }) => run(() => verbs.loadout(session(), action, name))(),
);

server.registerTool(
  "edgedeck_requirements",
  {
    title: "What a mod needs",
    description: "The mods a Nexus mod needs, down every level, as Nexus lists them, and whether the library has each one on, off or not at all; also links outside Nexus and Phantom Liberty. For a mod installed from EDGEmods, also what its release declares it needs from outside EDGEmods (declared). Changes nothing in the library. To get the missing ones, the player uses Check requirements in the EDGEdeck extension, which downloads them (Nexus downloads for free accounts need the site's button).",
    inputSchema: { id: z.string().describe("A mod id from edgedeck_list, or a Nexus mod id") },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  ({ id }) => run(() => verbs.requirements(session(), id, version))(),
);

server.registerTool(
  "edgedeck_vortex",
  {
    title: "Vortex",
    description: "list: the mods Vortex has for Cyberpunk 2077 on this PC. import: copies them into the library; Vortex is left alone.",
    inputSchema: { action: z.enum(["list", "import"]) },
  },
  ({ action }) => run(() => verbs.vortex(session(), action))(),
);

void server.connect(new StdioServerTransport()).catch((err) => {
  process.stderr.write(`edgedeck mcp: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
