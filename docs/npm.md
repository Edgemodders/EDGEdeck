# @edgemodders/edgedeck-mcp

EDGEdeck's MCP server and command line, for managing Cyberpunk 2077 mods from an AI assistant or a script. It is the same library and deployer as the [EDGEdeck](https://marketplace.visualstudio.com/items?itemName=edgemodders.edgedeck) extension for VS Code, and the two can run side by side: they share the library folder, and the extension reloads when the tools change it.

Windows only, like the game's mod tools. Needs Node.js 20 or newer.

## The MCP server

```
npx -y @edgemodders/edgedeck-mcp [--library <folder>] [--game <folder>]
```

It talks MCP over stdio. Without `--library`, the library is the one the EDGEdeck extension uses (its setting `edgedeck.libraryPath` in VS Code's user settings), else `%USERPROFILE%\EDGEdeck`. Without `--game`, the game is the extension's `edgedeck.gamePath`, else the one the library remembers, else found through Steam, GOG or Epic. For Claude Code:

```
claude mcp add edgedeck -- npx -y @edgemodders/edgedeck-mcp
```

Tools:

| Tool | Does |
|---|---|
| `edgedeck_list` | Every mod: on or off, version, kinds, status, size; the frameworks line after a game patch; files in the game EDGEdeck did not put there |
| `edgedeck_mod` | One mod in detail: files, versions, Nexus info |
| `edgedeck_add` | Add a zip, 7z, rar, single mod file or folder to the library. A FOMOD installs by itself when its saved choices still fit; otherwise it answers with its options, and `fomodChoices` (one `{ step, group, plugins }` per group) gives them |
| `edgedeck_install_project` | Add or refresh a REDcode or WolvenKit project's packed output; `sameName` (`follow` or `version`) settles a mod of the same name from another folder |
| `edgedeck_turn` | Turn a mod on or off |
| `edgedeck_move` | Move a mod up or down; higher wins a conflict |
| `edgedeck_rename` | A new name for a mod in EDGEdeck, for all its versions; empty puts the first name back |
| `edgedeck_remove` | Remove a mod from the library |
| `edgedeck_pending` | What the next deploy would add, replace, put back or remove, and why |
| `edgedeck_deploy` | Put the active loadout in the game (refuses while the game runs); `mod` deploys that mod's changes only |
| `edgedeck_undo` | Take everything EDGEdeck deployed out again, putting backups back |
| `edgedeck_changes` | Deployed files changed or missing in the game folder since |
| `edgedeck_conflicts` | Files two enabled mods both have, and who wins |
| `edgedeck_requirements` | What a Nexus mod needs, down every level, as Nexus lists it, and whether the library has each on, off or not at all; for a mod from EDGEmods, also what its release declares it needs from outside EDGEmods (no Nexus key needed; changes nothing) |
| `edgedeck_loadout` | Save, switch to (load) or list loadouts |
| `edgedeck_vortex` | List and import the mods Vortex has for the game (Vortex is not changed) |

Nothing touches the game folder until `edgedeck_deploy` or `edgedeck_undo`; the server tells the assistant to ask the player first. These two and `edgedeck_remove` also carry `_meta: { "anthropic/requiresUserInteraction": true }`, so Claude Code asks you before every call, in every permission mode, auto mode included.

## The command line

```
npx -p @edgemodders/edgedeck-mcp edgedeck list
```

or, installed with `npm i -g @edgemodders/edgedeck-mcp`, just `edgedeck list`. Commands: `list`, `mod`, `add`, `install-project`, `on`, `off`, `up`, `down`, `rename`, `remove`, `pending`, `deploy`, `undo`, `changes`, `conflicts`, `requirements`, `loadout save|load|list`, `vortex list|import`, `mcp`. Options `--library`, `--game`, and `--json` for machine output.

## More

Guide and design: https://edgemodders.github.io/EDGEdeck/. Source and issues: https://github.com/Edgemodders/EDGEdeck. MIT licensed; it ships 7-Zip's `7za.exe` (GNU LGPL), see ThirdPartyNotices.txt. Not affiliated with CD PROJEKT.
