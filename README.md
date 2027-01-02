<p align="center">
  <img src="docs/assets/brand/banner.png" alt="EDGEdeck: a simple mod manager for Cyberpunk 2077, inside VS Code and REDcode. Verbs add, on/off, deploy, remove. Deploy with hardlinks, undoable. Sees conflicts inside archives." width="100%">
</p>

<p align="center">
  <a href="https://edgemodders.github.io/EDGEdeck/"><img src="docs/assets/brand/badges/docs.svg" alt="docs: read the docs"></a>
  <img src="docs/assets/brand/badges/status.svg" alt="status: 0.38.1 released">
  <img src="docs/assets/brand/badges/game.svg" alt="game: Cyberpunk 2077">
  <img src="docs/assets/brand/badges/vscode.svg" alt="VS Code: 1.80+">
  <a href="LICENSE"><img src="docs/assets/brand/badges/license.svg" alt="license: MIT"></a>
</p>

A mod manager for Cyberpunk 2077 that lives inside VS Code and [REDcode](https://github.com/Edgemodders/REDcode). One list of mods, four verbs, no jargon.

EDGEdeck was called REDdeck up to 0.26.6. It is a new extension (`edgemodders.edgedeck`); nothing carries over from REDdeck, so turn every mod off and deploy in REDdeck, uninstall it, then set up EDGEdeck as new.

EDGEdeck keeps your mods in a library outside the game folder, deploys the ones you turn on with hardlinks, and undoes it just as cleanly. It recognises the frameworks (RED4ext, CET, redscript, ArchiveXL, TweakXL and friends), prepares REDmod packages, installs REDnode packages into REDnode's apps folder, writes the archive load order, and, with [REDbridge](https://github.com/Edgemodders/REDbridge) present, shows conflicts between files *inside* mod archives, which file-level managers cannot see. The name: a deck of mods, a nod to the cyberdeck, and the mods waiting "on deck" before you deploy them.

**[Read the guide](https://edgemodders.github.io/EDGEdeck/guide.html)** &middot; [Design](https://edgemodders.github.io/EDGEdeck/design.html) &middot; [Releases](https://github.com/Edgemodders/EDGEdeck/releases) &middot; [REDcode](https://github.com/Edgemodders/REDcode) &middot; [REDbridge](https://github.com/Edgemodders/REDbridge) &middot; [REDnode](https://github.com/Edgemodders/REDnode)

> [!NOTE]
> **Status: 0.38.1 released on 2027-01-01, in daily use on two PCs**, on the VS Code Marketplace and Nexus Mods (Open VSX, down for maintenance, gets it once it takes releases again), with its command line and MCP server on npm. New in 0.38.1: only the window you are looking at reads the archives after a library change, and library files are written whole. New in 0.38.0 (which reached only the Marketplace): Connect an Assistant also connects Claude Desktop, Gemini CLI, Cursor, Windsurf and OpenCode; other EDGE tools install their own releases through EDGEdeck (EDGEanim's app first); REDbridge ends after 5 idle minutes and when REDcode's Stop REDbridge asks; an EDGEmobile phone app is a mod, not a framework; Switch version... in a mod's details. Since 0.37.1: a Filter in the Mods view and on the EDGEdeck page; files in the game that EDGEdeck did not put there are shown, with Take out; Get the frameworks offers the official releases in place of your own builds; update offers count only mods that are on; Connect an Assistant has a row for each assistant found; one deploy at a time per game folder, and a deploy of thousands of files several times faster. Since 0.37.0: a book button on the Mods view and on EDGEdeck's tabs opens that part of the EDGE wiki, and a mod's own Deploy button on the EDGEdeck page is a plain arrow again. Since 0.36.0: a framework built from source, on beside its Nexus download kept off, meets requirements; a mod's Needs table shows each requirement's version in the library, opens that mod's page and links to where it comes from; the EDGEdeck page marks the open REDcode project's row, or offers to add it. Since 0.35.0: requirements (what a Nexus mod needs, down every level, got for you: frameworks from GitHub, the rest from Nexus, and `needs N mods` in red on a mod that lacks one) and a click on any heading of the EDGEdeck page to sort by it. Add from zip, 7z, rar, folder, Nexus link or Vortex (imported mods arrive on), with files under `r6\storages` and other `r6` folders placed; FOMOD installers whose choices carry over to updates and come over from Vortex; one row per mod with a version dropdown, sections and Rename, and in the Mods view Deploy, Check for updates and Update icons on each row with cyan for changes waiting and green for an update, and the files of one Nexus page grouped under it; an eye that hides the mods that are off; hardlink deploy with a manifest, undo and backups; a pending-changes list that explains every file; conflicts by order with Let X win, and inside archives through REDbridge, which Get REDbridge fetches and keeps current; the Frameworks group with the game version and a warning after a game patch; Nexus sign-in, daily update checks and nxm download links (registered with no shell in between since 0.33.0, a security fix), with the speed shown and a Cancel button; the Mod manager button on EDGEmods, handed to the EDGEmods extension, which can install mods and what they need through EDGEdeck, all or nothing; a wide table page with search, facets, sizes and a Columns button (Added and Updated dates among them); loadouts; Run game with `-modded`; Get the frameworks from their GitHub releases, Update all, and Move library; a Set up group for new installs; REDcode's install loop, where a repacked project waits for the next deploy (fixed in 0.34.1); a `edgedeck` command line with `--json` and an MCP server for assistants. `npm run smoke` and `npm run test:ui` cover it. The [guide](https://edgemodders.github.io/EDGEdeck/guide.html) says how to use it.

## Install

| From | How |
|---|---|
| **VS Code Marketplace** or **Open VSX** (recommended, updates itself) | In VS Code, open the Extensions view (`Ctrl+Shift+X`), search for **EDGEdeck** and click Install. Or open its [Marketplace](https://marketplace.visualstudio.com/items?itemName=edgemodders.edgedeck) or [Open VSX](https://open-vsx.org/extension/edgemodders/edgedeck) page |
| **A `.vsix` file** | Download `edgedeck-<version>.vsix` from the [releases page](https://github.com/Edgemodders/EDGEdeck/releases). In the Extensions view, press `...` at its top, pick **Install from VSIX...** and choose the file |

Then click the EDGEdeck icon in the activity bar and follow the **Set up** group. Windows only; needs VS Code 1.80 or later (or VSCodium). The [guide](https://edgemodders.github.io/EDGEdeck/guide.html) walks through the rest.

## How it works

```
 Library (outside the game)            EDGEdeck (VS Code extension)           Game folder
 ┌───────────────────────────┐         ┌───────────────────────────┐         ┌──────────────────────────┐
 │ one folder per mod, laid  │  deploy │ Mods view: on/off, status │ hardlink│ archive/pc/mod/          │
 │ out exactly as it deploys │────────►│ classifier: kind + target │────────►│ r6/scripts, r6/tweaks    │
 │ mod.json, library.json    │◄────────│ deployer: manifest, undo  │◄────────│ red4ext/plugins, mods/   │
 │ downloads/ (originals)    │  undo   │ Nexus client, nxm links   │ verify  │ bin/x64/plugins/cet/mods │
 └───────────────────────────┘         └───────────────────────────┘         └──────────────────────────┘
                                       optional: REDcode (install a packed project), REDbridge (archive conflicts)
```

| You do | EDGEdeck does |
|---|---|
| **Install it** | The Set up group in the Mods view walks through the rest: find the game (Steam's library list, GOG, Epic), Get REDbridge, sign in to Nexus, take the download links, import from Vortex. Each row is a button. |
| **Open EDGEdeck** | The wide table: every mod with version, kinds, size and status in columns, a Filter box, status facets, a click on any heading to sort by it, the verbs across the top. For the bigger admin jobs; the sidebar is the compact companion. |
| **Get REDbridge** | Fetches the bridge that reads inside archives, and its .NET runtime if needed, into EDGEdeck's own folder. One click, nothing to configure. |
| **Show conflicts** | One page with every conflict, who wins, and a "Let ... win" button that changes the order. The deploy toast opens it. |
| **Add** a zip, 7z, rar, folder or Nexus link | Works out what kind of mod it is and where its files go. Asks only when it cannot tell. With EDGEdeck handling nxm links, the Mod manager download button on Nexus lands the file in the library. |
| Turn a mod **on** or **off** | Nothing on disk yet. The Deploy button counts the changes waiting, and Show pending changes lists each file with its reason. |
| Pick a **version** | One row per mod; the version cell is a dropdown of what is in the library, plus Get x.y from Nexus when there is a newer file. |
| **Patch day** | The Frameworks header says "game updated to 2.31" when the game changed since the last deploy, and EDGEdeck checks the frameworks on Nexus once for that version. |
| **Deploy** | Hardlinks the enabled mods into the game, writes the load order, prepares REDmod packages, records a manifest. |
| **Deploy** or **Undeploy** one mod | The first button on a mod's row, or its right-click menu: puts only that mod in the game, or takes only it out. Other mods' changes keep waiting. |
| A deployed file **changed in the game folder** | Deploy asks before touching it: keep your change (taken into the library) or put the mod's file back. With several, **Keep all** and **Put all back** answer them at once. |
| **Requirements** | After a Nexus download, asks Nexus what the mod needs, down every level, and offers to get what the library lacks: frameworks from GitHub, the rest from Nexus. A mod that is on and lacks one says `needs N mods` in red. No sign-in needed. |
| **Update all** | One question listing every mod with a newer file on Nexus or GitHub, then each is updated. A free Nexus account downloads one file at a time and gets the file pages for the rest; Premium downloads them all at once. The notification shows the speed and has Cancel. |
| **Run game** | Starts Cyberpunk 2077 with `-modded`, through Steam for a Steam install and from the exe otherwise. Deploys the changes waiting first. The play button in the Mods view's title bar, or Run game on the EDGEdeck page. |
| **Rename** | A name of your own for a mod in EDGEdeck, for all its versions and the ones that come later. Right-click a mod, or F2. Files and the game do not change. |
| **Remove** | Deletes the mod from the library. Deployed files come out on the next deploy. |
| **Add to REDcode project** | With a REDcode project open, copies a mod's loose files into its `source/resources` under their deploy paths, and an archive's resources, all or a pick, into `source/archive` through REDcode. The same item on an `.archive` in the Explorer does it for any archive, without adding it to the library. |
| Undo deploy | Removes every file in the manifest and nothing else. |

## Repository layout

| Path | Contents |
|---|---|
| `src/` | The extension. `core.ts` gathers the VS Code-free parts: classifier, library, deploy, extract, vortex |
| `bin/edgedeck.mjs` | The command line over the same core; `edgedeck mcp` starts the MCP server |
| `src/mcp.ts`, `src/verbs.ts` | The MCP server and the verbs it shares with the command line |
| `scripts/smoke.mjs` | End-to-end test of the core against a fake game folder |
| `images/` | Activity bar icon and extension icon |
| `docs/` | Documentation site: the guide, the design, the tests and the dev setup; `marketplace.md` is the stores' README, `npm.md` the npm package's |
| `nexus/` | The Nexus Mods page's source and its form fields |
| `tools/brand/` | Generates the banner, badges and icon |

## Build

```powershell
git clone https://github.com/Edgemodders/EDGEdeck.git
cd EDGEdeck
npm install
npm run build       # or: npm run watch
npm run smoke       # classify, add, deploy, undo against a temp folder
```

Open the folder in VS Code and press F5 to run the extension in a second window. Details in the [setup guide](https://edgemodders.github.io/EDGEdeck/dev-setup.html).

## Command line and MCP

```
node bin/edgedeck.mjs list                      # what is in the library and its status
node bin/edgedeck.mjs add "C:\Downloads\Mod.zip" --name "My Mod"
node bin/edgedeck.mjs install-project "C:\Mods\MyMod\MyMod.cpmodproj"   # a packed project, added or refreshed
node bin/edgedeck.mjs on my-mod && node bin/edgedeck.mjs deploy
node bin/edgedeck.mjs conflicts --json          # every command prints JSON with --json
```

`--library` and `--game` override the folders. The library's JSON files are the only state, so an assistant can read them directly and use the command line to act.

On npm as [`@edgemodders/edgedeck-mcp`](https://www.npmjs.com/package/@edgemodders/edgedeck-mcp): `npx -y @edgemodders/edgedeck-mcp` (server) and `edgedeck` (CLI), published with every release at the extension's version; `scripts/npm-package.mjs` assembles it from the build, the README is `docs/npm.md`.

The same verbs are MCP tools: `node dist/mcp.js --library <folder> --game <folder>` serves `edgedeck_list`, `edgedeck_mod`, `edgedeck_add`, `edgedeck_install_project`, `edgedeck_turn`, `edgedeck_move`, `edgedeck_rename`, `edgedeck_remove`, `edgedeck_pending`, `edgedeck_deploy`, `edgedeck_undo`, `edgedeck_changes`, `edgedeck_conflicts`, `edgedeck_requirements`, `edgedeck_loadout` and `edgedeck_vortex` over stdio. VS Code 1.101 and later picks the server up from the extension for the agents it hosts; **EDGEdeck: Connect an Assistant (MCP)...** (also in the Mods view's `...` menu) connects Claude Code with its own `claude mcp add`, or copies that line or a JSON entry for any other MCP client. The Mods view follows what an assistant changes.

## Roadmap

- **M0 Decide.** Name, repository, the word list, the extension scaffold.
- **M1 Library.** Add from archives and folders, the library layout, hardlink deploy with manifest and undo, changes made outside EDGEdeck, Vortex detection and import. Done.
- **M2 Kinds.** Frameworks group with game version check, REDmod packages, file and archive conflicts with reorder. Done.
- **M3 Nexus.** Sign in with a pasted personal key (browser sign-in with OAuth and PKCE is built but needs a client id from Nexus, not pursued for now), mod metadata, updates, nxm links. Done.
- **M4 Loop.** Install and test a REDcode project with one click: EDGEdeck's side is done, with an API that REDcode's Install calls; the REDcode side is in that repo. REDnode packages as a mod kind since 0.20.0.
- **M5 Share.** Loadouts, the `edgedeck` CLI and the MCP server (on npm since 0.26.4). On the VS Code Marketplace and Open VSX since 0.26.0. Done.
- **M6 Setup.** Move library and Get the frameworks shipped in 0.29.0, with Update all. Requirements (a Nexus mod's own, got for you) shipped in 0.35.0.

## Relation to Vortex

Vortex works and supports two hundred games. EDGEdeck supports one, so it can leave out profiles, activators, phases and the thirty-odd installer rules that make Vortex feel heavy for Cyberpunk. It keeps the parts that are unavoidable: a library outside the game, a deployment manifest, detection of changes made outside the manager, load order, conflicts and Nexus links. EDGEdeck refuses to deploy while Vortex manages the same game folder, and can import Vortex's library.

## Legal

MIT. This repository contains no game files, no mod files and no data extracted from the game. Single-player modding only. Nexus Mods is used through its public API under its acceptable use policy. REDmod, REDengine and Cyberpunk 2077 are CD PROJEKT's. A cyberdeck is theirs too; a deck of mods is ours.

## License

[MIT](LICENSE)
