# Changelog

What changed in each EDGEdeck release, for players and modders. Each release takes its notes from its section here: the GitHub release (written by the release workflow), the VS Code Marketplace and Open VSX (which show this file), and, through a short summary of its own, the version's changelog on the Nexus Mods page (posted by the release workflow).

How to keep it:

- With each change a player or modder would notice, add a line under **Unreleased**, in its group: **New**, **Changed**, **Fixed** or **Other**. One change per line, in the commit that makes the change. Leave out what only the tests see.
- Before a release, rename **Unreleased** to `## <version> (<date>)` and start a new empty **Unreleased** above it. The release workflow stops before releasing anything if the version has no section.
- Links are full URLs, since the same text goes to GitHub, the stores and Nexus.
- Under each version's heading, a short summary for Nexus in an HTML comment, which GitHub, the stores and the docs site hide: a line `<!-- nexus`, then one line per change starting with `New:`, `Changed:`, `Fixed:`, `Removed:`, `Other:` or `Needs:`, plain text with no markdown, at most 120 characters a line and 12 lines, then a line `-->`. Nexus shows each line as one entry and cannot change it once posted; the release stops before publishing anything when the summary is missing or breaks a rule (EDGErepo's README, "Nexus changelogs").
- `npm run release:notes` prints the GitHub notes; `npm run release:notes -- --nexus` prints the Nexus summary with the full changelog's link.
- Sections before 0.28.0 predate the groups and are left as they were; entries before 0.27.0 keep the old name, REDdeck.

## Unreleased

**New**

- A mod installed from EDGEmods keeps what its release says it needs from outside EDGEmods (such as Cyber Engine Tweaks from Nexus Mods). EDGEdeck finds each in your library by its Nexus page or its name: the row says `needs N mods` while one is off or missing, the mod's details list them, and a deploy that puts the mod in the game says what it lacks, with **Turn them on**. `edgedeck requirements` and the assistants' `edgedeck_requirements` list them too: https://github.com/Edgemodders/EDGEdeck/issues/25

**Changed**

- A deploy that puts in a mod whose Nexus requirements are off or missing now says so in its message, with **Turn them on** for the ones in the library

## 0.38.1 (2027-01-01)

<!-- nexus
Changed: Connect an Assistant also connects five more assistant apps, by an entry in their own settings file
Changed: The game's version is read from the game itself, about 2 seconds sooner than before
Changed: Other EDGE tools can install their own releases through EDGEdeck
Fixed: REDbridge ends after 5 idle minutes, and when REDcode's Stop REDbridge asks (about 1 GB each)
Fixed: After a library change only the window you look at reads the archives, not every open window
Fixed: An EDGEmobile phone app is a mod under Mods, not a framework
Fixed: Keep the changed file deleted it when its mod was off; now it stays in the game
Fixed: The mod's details have Switch version..., and the right-click menu has it too
Fixed: Another window no longer reads a library file half written
Fixed: "1 file", not "1 files"; Switch version shows your own day, not UTC
-->

**Fixed**

- A change to the library, from any window, the command line or an assistant, made every open VS Code window read the archives again, each with a REDbridge of its own (about 1 GB each). Now only the window you are looking at reads them; the others wait until you look at them
- Another window could read a loadout, `library.json` or a mod's `mod.json` while it was being written and say "Unexpected end of JSON input": each is now written whole, then put in place

**Other**

- 0.38.0 reached only the VS Code Marketplace: Open VSX was down for maintenance and stopped the release. 0.38.1 brings 0.38.0's changes (https://edgemodders.github.io/EDGEdeck/changelog.html) to npm, the GitHub release and Nexus Mods, and to Open VSX once it takes releases again

## 0.38.0 (2027-01-01)

<!-- nexus
Changed: Connect an Assistant also connects five more assistant apps, by an entry in their own settings file
Changed: The game's version is read from the game itself, about 2 seconds sooner than before
Changed: Other EDGE tools can install their own releases through EDGEdeck
Fixed: REDbridge ends after 5 idle minutes, and when REDcode's Stop REDbridge asks (about 1 GB each)
Fixed: An EDGEmobile phone app is a mod under Mods, not a framework
Fixed: Keep the changed file deleted it when its mod was off; now it stays in the game
Fixed: The mod's details have Switch version..., and the right-click menu has it too
Fixed: "1 file", not "1 files"; Switch version shows your own day, not UTC
-->

**Changed**

- **Connect an Assistant (MCP)...** also connects **Claude Desktop**, **Gemini CLI**, **Cursor**, **Windsurf** and **OpenCode** when they are on the PC: their Connect row writes EDGEdeck's entry, with your library, into that app's own settings file, after keeping a copy of the file beside it (`<file>.<time>.edgedeck-backup`), and every other entry stays. A file with comments in it, or one EDGEdeck cannot write, is left as it was, with the entry to copy. Each app also has **Copy the ... entry**
- EDGEdeck reads the game's version from `Cyberpunk2077.exe` itself instead of starting PowerShell, which took about 2 seconds on the developer's PC: the version shows that much sooner after a start, and the command line's and assistants' list and deploy answer that much faster (the first piece of the Linux work, https://github.com/Edgemodders/EDGEdeck/issues/21)
- For other EDGE tools: EDGEdeck's API has `installRelease`, which adds a tool's own downloaded release (such as EDGEanim's app for the game) to the library and turns it on in place of its older version, and `releaseMod`, which says which version is in. A one-mod deploy (`deployMod`) now also takes out files that only an older version of the same mod had, so an update leaves nothing of the old one in the game

**Fixed**

- A file of a mod you turned off that changed in the game folder since the deploy: **Keep the changed file** deleted it all the same; now it stays in the game, no longer EDGEdeck's, and shows as not from EDGEdeck. The question offers **Take it out** in place of putting back a file the mod no longer has, and Pending changes says the file changed instead of only "remove"
- REDbridge, which EDGEdeck starts to look inside `.archive` files for conflicts, kept running as long as the editor window stayed open: about 1 GB for each window, for days. It now ends after 5 minutes without a read and starts again at the next one (it starts in a second or two). It also ends when REDcode's **Stop REDbridge** asks, unless it is reading an archive that moment: https://github.com/Edgemodders/EDGEdeck/issues/24
- "1 files" in the Mods view, the details, the log and what assistants read: now "1 file"
- An EDGEmobile phone app (a REDnode app with its phone page in `red4ext/plugins/REDnode/mobile-apps/<id>/`) was added as a framework and listed under Frameworks. It is now a REDnode app under Mods, named and versioned from its manifest, and a zip with only the phone page works too. A phone app you added before keeps its old kind until you add it again. When a new version has only one of the two halves the earlier one had, the message says so: the other half leaves the game at the next deploy
- The mod's details and several messages sent you to "the version list", which nothing was called: the details now have a **Switch version...** button, the Mods view's right-click menu has it too, and the messages name it
- **Switch version...** showed the day a version was added by UTC, a day ahead late in the evening in the Americas; it now shows your own day, as the details do. The same for the day Nexus was last checked in the Mods view's tooltip

## 0.37.1 (2026-12-30)

<!-- nexus
New: A Filter in the Mods view and on the EDGEdeck page narrows the list as you type, until you clear it
New: Files in the game that EDGEdeck did not put there are shown, with Take out to move them into the library
Changed: Get the frameworks offers the official releases in place of your own framework builds
Changed: Update offers and Update all count only mods that are on
Changed: Turning a mod off keeps the hand copy it had replaced in the library instead of putting it back
Changed: Deploy shows its progress as soon as you click
Changed: Connect an Assistant has a row for each assistant found on the PC
Fixed: Two deploys at once no longer lose one's record: one deploy or Undo runs at a time per game folder
Fixed: A deploy of thousands of files is several times faster
Fixed: The Set up steps update at once after Import from Vortex
Fixed: A deploy stopped partway records what it put in, so it can still be undone
Fixed: VS Code no longer stalls at start with a large Vortex mods folder
-->

**New**

- **Filter...** (the funnel) in the Mods view's title bar narrows the list as you type, by words in a mod's name or a file's path, every word needed, keeping sections, page groups and folders; it stays on, said above the list, until **Clear the Filter**, as in every EDGE tool's side bar. **Switch loadout** and **Refresh** moved from the title bar into its `...` menu, which stays in reach with the filter's buttons at the side bar's usual width. Mods, folders and sections you opened or folded stay that way after a filter or the eye hid them, and a row you fold while a filter is on stays folded
- EDGEdeck tells you about files in the game folder it did not put there (copied by hand or by another tool), which the game loads whatever the list says: a mod that is off but still in the game, or older files left in a mod's folder, says "N files in game not from EDGEdeck" in yellow in the Mods view, on the page and in its details, with a button to take them out of the game; folders, archives and REDnode apps that no mod in the library has are listed on the page with **Take out...**, where you tick which ones go; the Deploy message names them, and **Run game** asks before starting while any are there (Start anyway remembers that set). Taking out moves the files into the library's `taken-out` folder, nothing is deleted. Also **EDGEdeck: Take Out Files Not from EDGEdeck** in the Command Palette, and `notFromEdgedeck` in `edgedeck list` and `edgedeck_list` for assistants

**Changed**

- Turning a mod off and deploying no longer brings back a hand copy of it that EDGEdeck had replaced: the copy stays in the library's `backup` folder and the message says so. Only in the folders mods use; a file of the game's own still goes back, and **Undo deploy** still puts everything back
- EDGEdeck's MCP server and command line (`@edgemodders/edgedeck-mcp` on npm), started without `--library`, use the library set in the extension's **Library path** setting in VS Code, so an assistant sees a library you moved; the same for the game folder without `--game` (https://github.com/Edgemodders/EDGEdeck/issues/20)
- **Get the frameworks** offers the official release in place of a framework build of your own (on, with no version, not from Nexus): ticked, it goes in under the framework's real name with its version, on where your build was, and your build is kept, off, so update checks can follow the framework again
- The update notice, **Update all** and the frameworks check after a game patch count only mods that are on: updating a mod that is off and deploying changed nothing in the game, which read as if the update had failed. A mod that is off still shows its update on the page and in its details, with its own Update button, and **Update shown** on a filtered page updates exactly the rows showing
- The book on EDGEdeck's title bar is **EDGEdeck Wiki** and opens EDGEdeck's front page of the wiki (https://edgemodders.ai/wiki/edgedeck/); the Mods view's own page is **Open the Mods View in the Wiki** in its `...` menu. The sidebar's header reads just **EDGEdeck**, not "EDGEdeck: Mods"
- **Connect an Assistant (MCP)...** is in the Mods view's `...` menu as well as the Command Palette, with that name and the same choices as every EDGE tool with an MCP server: a **Connect** row for each assistant on the PC (Claude Code and Codex), each saying whether EDGEdeck is connected already, which runs that assistant's own `mcp add` for you; the command to copy for each; then a JSON entry for any other MCP client, and the server file. When the EDGE plugin for Claude Code already brings EDGEdeck's tools, the row says so and adds nothing, and when an entry of your own is there too it says the tools run twice and offers the line that removes yours, without removing anything itself. Claude Code's and Codex's commands are found where their installers put them even when they are not on the PATH. The server is copied to `%LOCALAPPDATA%\EDGEdeck\server`, so updating EDGEdeck no longer leaves an assistant pointing at a folder that is gone
- The EDGEdeck page's box is a **Filter**, as on every EDGE tool's pages: while its words or a chip narrow the table, the funnel before it is filled, a line above the rows says the whole filter and how many mods it shows, and one **Clear the Filter** button beside the box clears the words and the chip together. A table the filter emptied says what emptied it
- The EDGEdeck page's box is a **Filter**, as on every EDGE tool's pages: while its words or a chip narrow the table, the funnel before it is filled, a line above the rows says the whole filter and how many mods it shows, and one **Clear the Filter** button beside the box clears the words and the chip together. A table the filter emptied says what emptied it. The filter stays on until you clear it, also when the page is closed and opened again
- The EDGEdeck page's buttons answer as in the other EDGE tools: a faint yellow fill when pointed at, and a short flash when pressed
- Deploy shows its progress notification as soon as you click, saying what it is doing (looking for changed files, stopping REDbridge, the file count, preparing REDmod mods), and the file count moves while it works; before, nothing showed for some seconds on a large library

**Fixed**

- The **Set up** steps follow the library at once: after **Import from Vortex**, adding the frameworks by hand or removing them, "Import from Vortex" and "Get the frameworks" no longer stay until a Refresh
- Two deploys into one game folder at the same time (from the extension, the command line, an assistant, or another library) could lose one's record of the files it put in, so EDGEdeck afterwards called its own files "not from EDGEdeck". Now one deploy or Undo deploy runs at a time: a second one says another deploy is under way, and by whom, before it asks anything
- `edgedeck add` on the command line (and `edgedeck_add` for assistants) reads the version from the file or folder name, as the extension does (`REDnode-0.98.1` is version 0.98.1); before, a mod added there had no version unless it was a REDnode package
- A deploy stopped partway (a file in use) now records the files it already put in, so Undo deploy and the next deploy take them out instead of treating them as files placed by hand
- A deploy of thousands of files is faster, in the editor, from the command line and from an assistant: EDGEdeck no longer writes its whole deploy record again every 200 files (3,000 files: 7 s before, under 2 s now)
- A Vortex mods folder set in **Vortex staging path** is used even while it is empty; before, EDGEdeck fell back to Vortex's usual folders
- VS Code no longer stalls for many seconds while EDGEdeck starts with a large Vortex mods folder: the number of Vortex mods for **Import from Vortex** is counted in the background, without counting every file (13 s held the window on a PC with 1,473 Vortex mods, and other extensions waited)
- A file in the game that is in the way of a deploy is moved aside also when the library is on another drive; before, that deploy stopped with an error. A second file in the way at the same path no longer overwrites the first one's backup

## 0.37.0 (2026-12-13)

<!-- nexus
New: A book button on the Mods view and on EDGEdeck's tabs opens that part of the EDGE wiki in an editor tab
New: EDGEdeck: Open the Wiki opens EDGEdeck's front page of the EDGE wiki
Fixed: A mod's own Deploy button on the EDGEdeck page no longer draws as a solid yellow square
Fixed: An open REDcode project with an empty packed folder is told to pack in REDcode first
-->

**New**

- A book button on the Mods view's title bar opens its page of the EDGE wiki in an editor tab; the same button on EDGEdeck's own tabs (the EDGEdeck page, a mod's page, Pending changes, Conflicts, the FOMOD installer) opens the page about that tab, and **EDGEdeck: Open the Wiki** opens EDGEdeck's front page (https://edgemodders.ai/wiki/edgedeck/index.html), as REDcode's button does

**Fixed**

- On the EDGEdeck page, the Deploy button of a mod that is not in the game drew as a solid yellow square, like the big Deploy button; it is a plain arrow again, yellow only while the mod is on and has changes waiting
- The line for an open REDcode project that is not in the library also says "pack it in REDcode first" when its `packed` folder is there but empty, not only when it is missing

## 0.36.0 (2026-12-11)

<!-- nexus
New: The EDGEdeck page marks the open REDcode project's row, or offers to add the project when it is not in the library
New: A mod's Needs table shows the version in your library that meets each requirement, and where it comes from
Changed: A requirement's name in the Needs table opens that mod's page in EDGEdeck
Fixed: A framework you built yourself, on beside its Nexus download kept off, now meets requirements
-->

**New**

- The EDGEdeck page marks the row of the REDcode project open in the window ("open project"); when that project is not in the library yet, a line above the list adds it with Add from REDcode project.
- A mod's Needs table shows the version in your library that meets each requirement, and a From column links to where it comes from (Nexus, or the site's name).

**Changed**

- A requirement's name in the Needs table opens that mod's page in EDGEdeck instead of its Nexus page.

**Fixed**

- A framework you built yourself (on) beside the Nexus download of it (kept off) now meets requirements: mods no longer say "needs N mods" for it.

## 0.35.0 (2026-12-10)

<!-- nexus
New: Requirements: after a Nexus download, EDGEdeck says what the mod needs that you lack and can get it for you
New: Frameworks come from GitHub, other requirements from Nexus; asking Nexus needs no sign-in
New: A mod that lacks a requirement says "needs N mods" in red, with a Needs mods filter and Check requirements
New: Click a column heading on the EDGEdeck page to sort by it; click again to reverse, a third time for load order
New: A dim line on each column edge of the EDGEdeck page shows where to drag to resize
Changed: No longer marked as a preview on the VS Code Marketplace and Open VSX
Changed: Mods imported from Vortex arrive on; adding a folder that holds a WolvenKit project adds the project
Changed: Reveal in File Explorer, Reveal in File Explorer (Game Folder) and Reveal Library in File Explorer
Fixed: REDmod mods were never prepared when the game's path has a space, as every Steam install has
Fixed: Reinstalling a FOMOD mod with other options could fail with EPERM; Vortex import finds mods by page name
Fixed: EDGEquest's .quest.yaml and .happening.yaml files are no longer put in r6/tweaks
-->

**New**

- Requirements: after a mod comes in from Nexus (a Mod manager download, or Update), EDGEdeck asks Nexus what it needs, and what those need in turn, and says what your library lacks: "AMM needs 3 mods you don't have: ArchiveXL, Cyber Engine Tweaks and Appearance Runtime Plugin." **Get them** brings them in, on; **Choose...** picks some; **Not now** leaves it. A requirement that is in the library but off is turned on. Nothing reaches the game until you deploy. Asking Nexus needs no sign-in.
- Getting requirements: the frameworks (RED4ext, CET, redscript, ArchiveXL, TweakXL, Codeware) come from their GitHub releases, as Get the frameworks does. Other mods come from Nexus as their newest main file, and you pick one when a mod has several. A Premium account downloads them all at once. A free account goes through the site's Mod manager download button: EDGEdeck opens each page in turn and moves on when its download arrives. Cancel stops the rest, and what came in stays.
- **Check requirements** on any mod with a Nexus id, in its right-click menu, in its details and from its status on the EDGEdeck page, for mods added before this existed.
- A mod that is on and lacks a requirement says "needs 2 mods" in red, first in its status, and its icon in the Mods view is red whatever else waits; on the EDGEdeck page the words are a red link above the rest of the status, and the **Needs mods** filter lists them. Its details have a Needs list with a tick for each one you have. Links outside Nexus are listed to get by hand, and Phantom Liberty is checked against the game folder.
- The mods that are on are asked about once a day. The setting `edgedeck.checkRequirements` (on) turns that, and the check after a download, off; Check requirements still asks.
- A FOMOD mod's details say which installer options it was installed with, for example "Choose Your Version: Hyst EBB".
- The command line's `edgedeck requirements <id>` and the assistants' `edgedeck_requirements` show what a mod needs, down every level, and what the library has of each.
- On the EDGEdeck page, click a column heading (Mod, Ver, Kind, Size, Added, Updated, Status) to sort the list by it. Click again to reverse, a third time to go back to the load order. Size and the dates start with the largest or newest, the others A to Z, with version numbers in order (2.10 after 2.9). An arrow marks the sorted column. While sorted, the list is one flat list with no sections and no dragging, as with Largest first, which is now the same as sorting by Size.
- Each column edge on the EDGEdeck page shows a dim line, so you can see where to drag to resize; it lights up yellow under the mouse.

**Changed**

- EDGEdeck is no longer marked as a preview on the VS Code Marketplace and Open VSX.
- Mods imported from Vortex arrive on, whether or not Vortex had them deployed; before, only the ones Vortex had deployed did. When two versions of one mod come in, or the library already has it, the newest is on and the others off. Nothing reaches the game until you deploy.
- The commands that open File Explorer use the words every EDGE tool uses: **Reveal in File Explorer** (a mod's library folder), **Reveal in File Explorer (Game Folder)** (its files in the game, was Reveal in Game Folder) and **Reveal Library in File Explorer** (was Open library folder). Issue https://github.com/Edgemodders/EDGEdeck/issues/17.
- Adding a folder that holds a WolvenKit or REDcode project (a `.cpmodproj`) adds the project: its packed output, which follows each pack, as Add from project does. Before, everything in the folder that looked like a mod file was installed, test builds and sources included. Issue https://github.com/Edgemodders/EDGEdeck/issues/18.

**Fixed**

- On the EDGEdeck page, a filter whose last mod no longer fits it (an update installed, a requirement got) left the table saying "No mod matches." with no filter lit; the page now goes back to All.
- The loadout box on the EDGEdeck page counted the mods on as of the last window reload; it now counts them as they are.
- A mod's details showed the date it was added, and the date Nexus was checked, in UTC, so late in the evening they said tomorrow; they now use your own date.
- Installing a FOMOD mod again with other options could fail with "EPERM: operation not permitted, rename ...", because Windows refuses to move a folder while a program reads a file in it, as a virus scanner does with files just written. EDGEdeck now waits up to about 10 seconds for it; if Windows still refuses, it says so plainly, and the mod stays as it was.
- **Import FOMOD choices from Vortex** said a mod "is not in the library" when EDGEdeck had installed that mod itself; it now says the mod keeps the options picked in EDGEdeck. Its message also says that the choices are for the mods' next update and that the files in the library do not change.
- **Import from Vortex** listed a mod under its downloaded file's name, which can differ from what Vortex shows ("ErebusEquity's Wraith Jackets" for Lunxara's E3 Jackets Collection), so searching for it found nothing. The list now shows the Nexus page's name and, below it, the name Vortex shows, and an imported mod takes the page's name.
- **Import from Vortex** now brings the installer options picked in Vortex along with each FOMOD mod, so its next update installs with them; before, that took **Import FOMOD choices from Vortex** as well, which is still there for mods imported earlier.
- REDmod mods were never prepared after a deploy when the game's folder has a space in its path, as every Steam install has ("Cyberpunk 2077"): the REDmod tool could not read the game folder it was given, found no mods and still said it succeeded. EDGEdeck now passes the folder so the tool reads it, and says so when the tool finds none of the mods. A start with `-modded` can prepare them as well, which may have hidden this; when nothing had, a REDmod mod's archives and its ArchiveXL `.xl` were not loaded. Issue https://github.com/Edgemodders/EDGEdeck/issues/18.
- EDGEquest's story files (`.quest.yaml`, `.happening.yaml`) are no longer put in `r6/tweaks`, where TweakXL would read them as tweaks; they are listed as not placed.

## 0.34.4 (2026-11-27)

<!-- nexus
Fixed: Files under r6\storages (settings and presets, as in HUD Painter) and other r6 folders are placed again
Fixed: A mod added before this fix lacks those files: remove it and add it again (the download is kept)
Fixed: A game folder whose version cannot be read shows "version unknown", not "game not found"
Fixed: A clearer log line when a mod's .archive cannot be read for conflicts
-->

**Fixed**

- Files under `r6\storages`, where some mods keep their settings and presets (for example HUD Painter, https://www.nexusmods.com/cyberpunk2077/mods/14935), are placed again instead of left out with "not placed". So is any other file a mod ships in a folder under `r6`, except the game's own `r6\cache` and `r6\logs`. A mod added before this fix lacks those files: remove it and add it again (its download is kept, so Nexus does not download it twice).
- The EDGEdeck page and the status bar no longer say "game not found" for a game folder whose version EDGEdeck cannot read; they say "Cyberpunk 2077, version unknown".
- When EDGEdeck cannot look inside a mod's `.archive` for conflicts, the log says so in plain words and says what may be wrong, instead of only REDbridge's "Access to the path is denied".

## 0.34.3 (2026-11-26)

<!-- nexus
Fixed: The FOMOD installer's messages no longer have a double space after a mod without a version
-->

**Fixed**

- The FOMOD installer's messages and log lines no longer have a double space after the name of a mod without a version.

## 0.34.2 (2026-11-25)

<!-- nexus
Fixed: After a background update, unpacking failed with "7za.exe ENOENT"; now it offers Reload window
-->

**Fixed**

- After VS Code updated EDGEdeck in the background, unpacking a mod (an update, an add) in a window still running the old version failed with "spawn ...7za.exe ENOENT", because VS Code had removed the old version's files. Now an installed 7-Zip is used instead when there is one; otherwise EDGEdeck says it was updated and offers Reload window, and Update all stops there instead of failing each mod.

## 0.34.1 (2026-11-24)

<!-- nexus
Fixed: Packing a REDcode project again changed the game folder at once; now the new files wait for Deploy
-->

**Fixed**

- With hardlink deploy, packing a REDcode project again changed its file in the game folder at once, without a deploy, and the mod still said "deployed". Now the new files wait in the library: the mod says "changed, deploy again" and the next deploy puts them in the game, so Undo deploy and the deploy report cover them. The same for REDcode's Install, which deploys next.

## 0.34.0 (2026-11-23)

<!-- nexus
New: Check for updates and Update on a mod's row in the Mods view (right-click or hover icons)
New: A Deploy icon on each mod's row deploys only that mod
New: Ready for the EDGEmods extension: it can install mods and what they need, all or nothing
Changed: Mods view icons: cyan while changes wait for a deploy, green with an update on Nexus
Changed: Switch version on a mod's row is an icon now
-->

**New**

- Ready for the EDGEmods extension (https://edgemods.ai): when it installs a mod and what the mod needs, EDGEdeck adds them to the library in order, all or nothing, and turns them on; if one fails, the library is left exactly as it was and the message says which mod failed and why. A mod from EDGEmods shows "From EDGEmods" in the list, and its newer releases become new versions of the same mod. EDGEdeck does not deploy them by itself (https://github.com/Edgemodders/EDGEdeck/issues/16).
- A mod from Nexus has Check for updates and Update in its right-click menu in the Mods view, and as icons when you point at its row. Check for updates asks Nexus about that mod only; Update asks and, when there is a newer file, downloads it in the mod's place. A mod with a newer file on Nexus has a green icon and "update ... available" at the end of its row. The green can be changed with the theme color edgedeck.update.

**Changed**

- The Mods view's icons use the EDGEdeck page's colors: cyan while a mod's changes wait for a deploy (not deployed yet, changed, or off but still in the game), yellow only when something needs a look (a conflict, or a file changed in the game folder). A Nexus page's row with several files takes the color of its files. The cyan can be changed with the theme color edgedeck.pending.
- Switch version on a mod's row in the Mods view is an icon now, like the others, and the row has a Deploy icon too, first in the row: it turns the mod on and deploys only that mod.

## 0.33.0 (2026-11-21)

<!-- nexus
Fixed: Security: a crafted Nexus link could run commands on your PC through EDGEdeck's link handler (0.27.0 to 0.32.0)
New: Mod manager buttons on EDGEmods (edgemods.ai) open in EDGEdeck and go to the EDGEmods extension
Changed: Several files changed in the game folder: Keep all and Put all back answer the rest at once
-->

**New**

- EDGEdeck takes the links from the Mod manager button on EDGEmods (https://edgemods.ai) mod pages, by itself when no other program holds them, and hands them to the EDGEmods extension. Without that extension it says the link needs it and offers to show it. "EDGEdeck: EDGEmods: stop handling links" gives them away, "EDGEmods: handle links" takes them back (https://github.com/Edgemodders/EDGEdeck/issues/16).

**Changed**

- When several deployed files changed in the game folder, Deploy's question for each now also has Keep all and Put all back, which answer that file and the rest at once instead of one question per file.

**Fixed**

- Security: a crafted Nexus download link (nxm://) opened from a web page could run its own commands on your PC through the small PowerShell forwarder EDGEdeck registered for those links (EDGEdeck 0.27.0 to 0.32.0). Windows now starts the editor directly with the link, and EDGEdeck replaces the old forwarder by itself the first time it starts. If Vortex or another program holds Nexus links right now, nothing of EDGEdeck's is registered and nothing changes.

## 0.32.0 (2026-11-15)

<!-- nexus
New: FOMOD installer: pick a mod's options when you add it; updates keep your choices
New: Import FOMOD choices from Vortex for mods you brought over
New: A FOMOD tag in the page's Kind column; type fomod in the search box to list those mods
New: Add the same FOMOD file again to change its options
Fixed: A FOMOD mod no longer installs every option at once
Fixed: Nexus's newer file names give the mod its own name and version
Fixed: A number inside a mod's name is no longer read as its Nexus id
-->

**New**

- FOMOD installers: choose options when you add a FOMOD mod; updates keep your choices and only ask when the installer changed.
- Import FOMOD choices from Vortex for mods you brought over.
- Mods installed through the FOMOD installer show a FOMOD tag in the Kind column; type fomod in the search box to list them.
- To change a FOMOD mod's options, add the same file again (or press Mod manager download again on Nexus): its installer opens with your current choices.

**Fixed**

- A FOMOD mod no longer installs every option at once, and its option folders are no longer offered as whole-mod choices.
- Adding a file with Nexus's newer name (`Name 12345 1.2.0 2026-11-08T15-32Z hash`) gives the mod its name and version without the id, date and hash, and finds the mod of that Nexus page in the library, so a FOMOD file goes over it instead of becoming a second mod.
- A number inside a mod's name in an older Nexus file name (`Cyberpunk-2077-HD Reworked-7652-2-0-...`) is no longer read as its Nexus id, when adding the file or importing from Vortex.

## 0.31.0 (2026-11-10)

**New**

- A Nexus download's notification has a Cancel button. A file still waiting for its turn leaves the queue; one downloading stops, and the part already downloaded is deleted. In Update all, a cancelled file is skipped and the others go on.
- The EDGEdeck page has a Columns button: tick the columns you want to see (Version, Kind, Size, Status) and the others step aside. The mod's box, its name and its buttons always show. EDGEdeck remembers the choice, and a column you sort by (Largest first) shows while that sort is on. Column widths you drag are now kept for each column, so turning one off or on keeps the others' widths.
- **Added and Updated columns, and Newest update first.** Under the page's Columns button, Added is when a mod first came into the library and Updated when the version in use came in (or a project's files were last synced). A Newest update first button next to Largest first lists every mod by Updated, newest on top, across the sections; like Largest first, it holds dragging until you turn it off. To see only the mods with a newer file on Nexus, use the Update available filter after Check updates. Thanks to abldvd (https://github.com/Edgemodders/EDGEdeck/pull/7).
- A Nexus download's notification shows its speed and the time left, as in "12 of 70 MB · 1.4 MB/s · 42 s left". Getting REDbridge shows them too.

**Changed**

- Nexus downloads run one at a time; the others say "waiting: 2 downloads ahead" until their turn. Nexus caps a free account's speed for the whole account (3 MB/s, 1.5 MB/s with an ad blocker), so files downloading at once only shared it. A Premium account has no cap, so its downloads still run all at once.

**Fixed**

- Pressing a button twice no longer starts the same thing twice. A second Mod manager download of a file that is still downloading, a second Deploy, Update all or Run game while the first is going, and the like now give a short notice instead; before, the same file could be downloaded and added twice at once.
- A Nexus download larger than 2 GB no longer ends in "File size ... is greater than 2 GiB" once it has downloaded; it is added to the library like any other. Comparing a mod's file with one already in a REDcode project (Add to Project) works for files that large too.
- Largest first on the EDGEdeck page now shows as pressed while it is on. It worked, but its button never lit up.
- Deploy no longer asks "Keep the changed file, or put the mod's file back?" about a file that was replaced by a copy with the same bytes, as REDcode's Pack and Play does when it swaps an archive into the running game. EDGEdeck now compares the bytes and quietly puts its own file back; a file whose bytes really changed is still asked about. https://github.com/Edgemodders/EDGEdeck/issues/13
- Run game with the launch setting on `exe` no longer stops REDnode's overlay from opening: the game no longer inherits a VS Code setting (`ELECTRON_RUN_AS_NODE`) that made REDnode 0.58.0 and older close its overlay at once, leaving F10 with only a cursor. https://github.com/Edgemodders/EDGEdeck/issues/12
- A deploy no longer stops partway with "in use, so Windows would not change it" because of EDGEdeck's own archive scanner. Before a deploy, an undo or a remove, EDGEdeck now stops its REDbridge and waits for it to exit, so it lets go of the archives it read. The next conflict scan starts it again. https://github.com/Edgemodders/EDGEdeck/issues/10
- **Optional files imported from Vortex no longer get another file as their update.** A mod imported from Vortex knew its Nexus page but not its file, so every file of one page (the main file and its optional ones) was one mod, the update check offered the page's newest main file to all of them, and Update all turned the others off. Now the update check finds each mod's file from its Vortex folder's name and makes each file a mod of its own, as for files downloaded from Nexus. A mod whose file is still unknown gets no update on a page that offers more than one mod. See https://github.com/Edgemodders/EDGEdeck/issues/4
- **Import from Vortex keeps the Nexus link of mods a newer Vortex downloaded.** Newer Vortex names its folders `Name 12345 1.2.0 2026-11-07T18-59Z hash` instead of `Name-12345-1-2-0-1762541940`, and versions with a letter (`1-0-1a`, `r10`, `beta`) did not match either. Those mods came in without their Nexus id: no Open on Nexus Mods, no update check, and a name with the date and hash in it. Now both kinds of folder give the name, the Nexus id and the version. Mods imported before keep what they have; remove and import them again to link them.
- **Update all works for free Nexus accounts.** For a member without Premium, Update all and a row's update opened each file's page at its manual download, which saves the file to the browser's downloads folder. They now open the Mod manager download page, the one Nexus's own "Mod manager download" button opens, so the file comes back to EDGEdeck through the nxm link.

## 0.30.1 (2026-11-08)

**New**

- The Mods view's title bar has an eye button, Hide mods that are off: the sidebar list then shows only the mods that are on, with a line above it saying how many are hidden. Click it again to show all mods. EDGEdeck remembers the choice.

## 0.30.0 (2026-11-02)

**New**

- **The files of one Nexus page sit under one row.** With two or more files of a page in the library (a second main file, an optional patch), the list shows a row named after the page with a row per file under it, on the EDGEdeck page and in the Mods view. The page's box turns every file off and remembers which were on; ticking it again turns those back on. Its row moves, drags, changes section and removes from the library for all its files, and folds them away; each file keeps its own versions and box, and moves among the page's files. See https://edgemodders.github.io/EDGEdeck/guide.html

**Changed**

- **Removing is quick to show.** A removed mod's row leaves the list as soon as you confirm, instead of after several seconds, and a notification shows while EDGEdeck checks the other mods' archives for conflicts again. The same for removing a section's mods and a whole Nexus page.

**Fixed**

- **Several files from one Nexus Mods page are separate mods.** A second main file (Male and Female, 1K and 4K) or an optional file from the same page was added as a new version of the first file, under its name, and turned it off; with the same version number it was not downloaded at all. Now each file is a mod of its own, named after the page and the file, with its own versions, and the update check offers each one the newer version of that same file only. Files an earlier EDGEdeck put together are split apart at the next update check or download from that page, and EDGEdeck says which.

## 0.29.4 (2026-11-01)

**New**

- **Deploy or undeploy one mod from its row.** The first button in each row's Actions on the EDGEdeck page puts that mod alone in the game (**Deploy**, yellow while its changes wait) or takes it out (**Undeploy**), turning it on or off to match; every other mod's changes keep waiting for the full Deploy. The detail panel has the same button, and the Mods view's right-click menu has **Deploy this mod** and **Undeploy**. See https://edgemodders.github.io/EDGEdeck/guide.html#one-mod-at-a-time

**Changed**

- **The library shows where you look.** The Mods view's header reads `Library: 38 mods · Loadout: Default`, and the EDGEdeck page has **Library** at the right of the loadout row, with the count of mods and versions; clicking it opens the folder. The list is the library: every mod in it, on or off, is kept there. The `edgedeck.libraryPath` setting says so too, and that **Move library...** is the way to change it.
- **The Explorer's menu item on an `.archive` is now Add to REDcode project**, the same words as on a mod. It used to read "Add an archive to the REDcode project...".

**Fixed**

- **Mods with a `.asar` file add, deploy and size correctly.** Inside VS Code, every `.asar` file was read as a folder, so adding REDnode (whose host has `resources\app.asar`) failed with "ENOENT, not found in ...app.asar", and the temporary folder could not be removed (EPERM). EDGEdeck now handles them as the files they are.
- **Removing one version of a mod says which one.** The question names the version, and the project folder for a mod built from a project, and says the other versions stay. It used to name only the mod.

## 0.29.3 (2026-11-01)

**Changed**

- **The Set up group offers Handle Nexus download links from the start.** It used to wait until you had signed in to Nexus Mods, so the choice stayed hidden on a new install.

**Fixed**

- **Mod manager download works in EDGEkit, and whichever program holds `vscode://` links.** EDGEdeck's link forwarder now hands Nexus links straight to the editor EDGEdeck runs in, with that editor's own link scheme. Before, it always used `vscode://`, so in [EDGEkit](https://edgemodders.github.io/EDGEkit/) the button opened VS Code or nothing, and a test build of VS Code, VS Code Insiders, Cursor or VSCodium holding that protocol sent the links somewhere else. Existing setups switch over the next time EDGEdeck starts.
- **A Nexus link that arrives while EDGEdeck has no library open says so.** It used to be dropped without a word.

## 0.29.2 (2026-10-31)

**Changed**

- **Update all follows the search and the filter.** On the EDGEdeck page, with a search typed or a filter chip picked (**Update available** shows just the mods with updates), the button reads **Update shown** and updates only the mods left showing, with their count. With nothing narrowing the list it updates every mod, as before.

**Fixed**

- **The update check counted mods the table did not show.** After Check updates, the message counted every older version kept off in the library as a mod with a newer file, so it could say 11 while the table marked one. It now counts each mod once, as the table does, names them, and offers **Update all**.
- **A project that drops files is re-synced.** When packing a REDcode or WolvenKit project only removed or renamed files, nothing in it was newer, so EDGEdeck kept the old files in the project's mod and deployed them. EDGEdeck now also notices when the list of packed files changes.
- **A mod hidden in a project's row.** A project that carries a copy of a REDnode app beside its own files (a test mod with EDGEbuilder in it, say) was taken for a new version of that app, so the app vanished into the project's version list. Now a mod counts as a REDnode app only when all its files are that app's.

## 0.29.1 (2026-10-27)

**Fixed**

- **Adding REDnode itself.** REDnode's zip comes with apps of its own, and EDGEdeck took the first of them for the mod: the name offered was "Ask mod", and REDnode's versions were grouped as that app. Now only a zip holding one REDnode app is named and grouped by that app; REDnode is named from its file.
- **A version at the end of a file name stays out of the name.** Adding `REDnode-0.40.1.zip` offers the name `REDnode`, with 0.40.1 as its version.
- **"EPERM, Permission denied" after adding a large mod.** Removing the temporary unpacked copy could fail while Windows still held a file in it (an antivirus checking a new .exe, for example), and the add was reported as an error though the mod was in the library. EDGEdeck now retries, and a leftover only goes in the log.

## 0.29.0 (2026-10-26)

**New**

- **Move library.** The library can live anywhere you like; on the game's drive, deploy uses hardlinks, which take no extra space. **Move library...** (in the Mods view's ... menu, or from the page's footer when deploy is copying) moves it to a folder you pick: a rename on the same drive, or a copy that is checked file by file before the old folder is removed. A folder that already holds a library is used as it is. When the library and the game are on different drives, Set up offers the move.
- **Get the frameworks.** One button gets RED4ext, Cyber Engine Tweaks, redscript, ArchiveXL, TweakXL and Codeware: on the Frameworks group's header, in Set up while any is missing, on the page, and in the `...` menu. A list shows what the library has and what is out, with the missing and older ones ticked. The files come from each author's GitHub release, the same as on Nexus, so no Nexus account is needed. Each joins the same mod as a Nexus download of it, so versions and update checks work as before. After a game patch, the page offers **Update the frameworks**.
- **Update all.** Every mod with an update waiting gets its newest file in one go, after one question: the **Update all** button on the EDGEdeck page (greyed out while nothing waits, with a count when something does), and a hover button on the Frameworks group's header in the Mods view while any mod has an update. A frameworks update comes from the author's GitHub release, so it needs no click even without Nexus Premium; for other mods, free members get each file's Nexus page opened, where Mod manager download sends it to EDGEdeck. One summary at the end offers Deploy.
- **Update one mod from its row.** The page's Actions column has an update button on each mod with an update waiting.
- **Check one mod for an update.** Each mod from Nexus has a check button in the page's Actions column: it asks Nexus about that mod only, says whether a newer file is there, and offers Update when one is.

**Changed**

- **Deploy follows the library's drive.** After the library moves onto the game's drive, the next deploy turns the game's copies into hardlinks; after it moves away, hardlinks into copies. Pending changes say why each file is redone.

## 0.28.0 (2026-10-22)

**New**

- **Run game.** A play button in the Mods view's title bar, and **Run game** on the EDGEdeck page, start Cyberpunk 2077 with `-modded`, so REDmod mods load. A game in a Steam library starts through Steam, any other from `bin\x64\Cyberpunk2077.exe`; the setting `edgedeck.launch` can force one way. Changes waiting are deployed first, so the game gets what the list shows, and a game already running is left alone. The same as REDcode's Run Game.
- **A project beside a mod of the same name.** Installing a project (REDcode's Install, or Add from REDcode project) when EDGEdeck already has a mod of that name from another project folder or a download asks once: **Use this project** (the existing mod follows the new folder from now on, no second mod) or **Keep both** (the project becomes another version of that mod, `dev 2`, and is on in its place; Switch version goes back). Before, the second folder became a second mod, and the older build could keep winning the files they share. The command line takes `--follow` or `--keep-both`, the MCP tool `sameName`.
- **The deploy message says when a project lost.** When another mod wins files over a project's mod, EDGEdeck says "The game still has X for N files, not the project Y", with **Let Y win**. For REDcode, `deploy()` in the API returns these as `lost`.
- **Rename a mod.** Right-click a mod and pick **Rename...** (or press F2 on it, or use the button in its detail panel) to give it a name of your own in EDGEdeck. Every version gets the name, new versions take it when they arrive, and its section and loadouts stay. Its files and the game do not change. An empty name puts the first one back. Also `edgedeck rename` and the MCP tool `edgedeck_rename`.
- **Add an archive to the REDcode project...** puts the resources of any `.archive` file, one a contributor sent you say, straight into the open REDcode project's `source\archive`, without adding it to the library or the game. Right-click the file in the Explorer, or run the command and pick it. It asks for all resources or a pick, and keeps the ones the project already has unless you say Replace, as for a mod's archive.
- **Deploy one mod.** For REDcode's Install: `deployMod(id)` in the API, `edgedeck deploy --mod <id>` and `mod` on the MCP deploy tool put in, refresh or take out that mod's files only. Other mods' changes keep waiting for the next Deploy, and the message says how many. `modlist.txt` lists only the archives then in the game. A REDmod change runs REDmod over the REDmods in the game, which it always prepares together.

**Changed**

- **Claude Code asks before deploy, undo and remove.** The MCP tools `edgedeck_deploy`, `edgedeck_undo` and `edgedeck_remove` are marked as needing the player's say, so Claude Code asks before every call in every permission mode. Before, in auto mode, "deploy my mods" ran a deploy without asking.
- **Add to Project is now Add to REDcode project**, so it is clear the files go to the REDcode project, not to EDGEdeck's library.

**Fixed**

- The command palette showed "EDGEdeck: EDGEdeck: Connect an assistant (MCP)..."; it says EDGEdeck once.

## 0.27.3 (2026-10-17)

- **REDdeck is now EDGEdeck**, part of the EDGE platform: a mod manager that will not stay tied to one engine. It is a new extension, `edgemodders.edgedeck`, so it installs next to REDdeck rather than updating it, and nothing carries over: before switching, turn every mod off and deploy in REDdeck, then uninstall it.
- Every name follows: the commands and settings are `edgedeck.*`, the library folder is `%USERPROFILE%\EDGEdeck`, the game folder's manifest is `edgedeck.deployment.json`, the MCP tools are `edgedeck_*`, and the command line is `edgedeck`. On npm it is `@edgemodders/edgedeck-mcp`.
- New icon and banner. The repository is now [Edgemodders/EDGEdeck](https://github.com/Edgemodders/EDGEdeck) and the docs are at https://edgemodders.github.io/EDGEdeck/.
- **Nexus download links work.** The forwarder that the registry runs for an nxm link passed the link to PowerShell as code, where the `&` between its parameters is an error, so a "Mod manager download" button flashed a console window and did nothing. The link is now quoted, EDGEdeck rewrites an older registration of its own when it starts, and the log notes each link it receives.
- An empty Mods view has a **Handle download links** button after sign-in; the step was only in the Set up group of a non-empty list.
- The log starts with the version, and says at each start where Nexus download links go.
- **Who handles Nexus links was never known at start.** The registry was read, but the answer was stored in a state object that the first refresh had already replaced, so the Set up step and the handler update worked from nothing. Found because 0.27.1's handler update never ran on the owner's PC.
- **The whole Nexus link arrives.** VS Code hands over the vscode:// link's query decoded, so the nxm link's own `&expires=...&user_id=...` read as separate parameters and only `...?key=...` reached the download, which Nexus refused (`Invalid parameter 'expires'`). Everything after `url=` is the link now; the UI test checks it through VS Code's own Uri.
- 0.27.0 to 0.27.2 were test builds only, never published. Entries below this one are REDdeck's.

## 0.26.6 (2026-10-16)

- **A Nexus Mods download.** Each release now also has `REDdeck-<version>-nexus.zip`: the extension's .vsix, a README with the install steps, and the licenses, for REDdeck's page on Nexus Mods. The extension itself does not change.

## 0.26.5 (2026-10-16)

- **`@edgemodders/reddeck-mcp` is on npm from this version.** 0.26.4's release stopped before npm (the publish step read its folder as a GitHub repository); the extension itself went out as usual. Nothing else changes.

## 0.26.4 (2026-10-16)

- **REDdeck's tools on npm: `@edgemodders/reddeck-mcp`** (first published with 0.26.5). The MCP server and the command line, without VS Code: `npx -y @edgemodders/reddeck-mcp` serves the 14 `reddeck_*` tools over stdio (for Claude Code: `claude mcp add reddeck -- npx -y @edgemodders/reddeck-mcp`), and `reddeck` is the command line. Same library and deployer as the extension, and the same version: every REDdeck release publishes both. Windows only.
- `bin/reddeck-mcp.mjs` starts the server on its own, as `reddeck mcp` does.

## 0.26.3 (2026-10-15)

- **Deploy and Undo deploy check that the game is closed.** Cyberpunk 2077 keeps mod files open while it runs, so Windows refused to replace or delete them and a deploy stopped partway with an EPERM error. REDdeck now says the game is running and waits for "The game is closed now"; the command line refuses with the same reason.
- **A file in use is explained.** If a file in the game folder is still locked during a deploy (another program holding it), the message names the file, says to close what has it open, and that what was done so far is kept.

## 0.26.2 (2026-10-15)

- **Import from Vortex finds mods by the names you know.** REDdeck named Vortex mods after their download file, so Cyber Engine Tweaks showed as "CET 1.37.1 - Scripting fixes" and a search for its name found nothing. Common framework mods now show their usual name (Cyber Engine Tweaks, redscript, RED4ext, ArchiveXL, TweakXL, Codeware and others, by Nexus mod id), and the search also matches the download's own name, the version and the Nexus id. Mods imported this way get the usual name in the library too.

## 0.26.1 (2026-10-15)

- **modlist.txt follows the archives you add and remove.** It was written once and then left alone, so an archive added later deployed but was missing from the load order list. Deploy now rewrites it whenever it should say something else; your next deploy fixes an out-of-date one (it shows as one change waiting).
- **Add mod takes a single mod file**, such as an `.archive`, `.reds` or `.lua`, not only a zip, 7z or rar. REDdeck puts it where its type goes, and asks when it cannot tell. The command line's `add` does the same.

## 0.26.0 (2026-10-14)

- **Loadouts you switch between.** A loadout is a named set of which mods are on and which version of each (what other managers call a profile). One is always active: the Mods view shows it, turning mods on or off saves into it, and Deploy uses it. Your library's state now becomes the loadout Default. The library, sections and load order are shared.
- **Switch loadout** in the Mods view's title bar makes another one active (deploy afterwards); the view's header names the active one.
- **The REDdeck page's Loadout dropdown** shows any loadout. One that is not active can be edited there (checkboxes, section boxes, versions) without touching the game or the Mods view; a banner says so, and **Make active** switches to it. Buttons beside the dropdown make a new loadout (a copy, or every mod off), rename, export, import and delete one.
- **Save as new loadout**, **Export the active loadout** and **Import a loadout** in the Mods view's menu. Loadout files from earlier versions load as loadouts; the order they carried is no longer applied.
- The command line's `loadout load` and the MCP tool make a loadout active by name, or import a file and make it active; `list` marks the active one.

## 0.25.2 (2026-10-14)

- **The deploy message counts mods.** It says how many files went in for how many mods, what was removed, and how many mods are in the game now, so 31 files is clearly "for 6 mods".
- **A report of every deploy.** **View** on the deploy message opens it: each mod's files added, replaced or removed, with their paths under the game folder, and anything skipped. Reports are kept in the library's `deploys` folder (the last 30). The command line's deploy writes one too and prints where.

## 0.25.1 (2026-10-14)

0.25.0 was only ever a test build; its changes are listed here.

- **Add to Project takes archives too.** For a mod's `.archive` file, REDdeck lists the resources inside and asks for all of them or a pick, then REDcode extracts them into the project's `source\archive` at their game paths. Resources the project already has are kept unless you say Replace. Needs REDcode 0.6.1 and REDbridge 0.7.1 or newer, which add `redcode.extractToProject`; without REDcode, archives are skipped as before and the message says why.
- **Readable on light themes.** REDdeck's pages darken the HUD accents (yellow, cyan, green, red) when VS Code uses a light theme, so status and highlights read on white.
- **A section's mods, all at once.** Each section's header has two more buttons: put its mods in another section, and remove them from the library (one question, listing them; every version of each goes). Both act on the mods the section shows, so the search and the filter chips choose: filter to Off, then Remove on a section, to clear out what you no longer use. Deleting a section itself is now the X.
- **Import from Vortex picks nothing by itself.** The list started with every mod ticked, so searching for one and pressing OK imported them all. Now nothing is ticked (the box at the top ticks all), mods already imported are left out, and the progress note counts through the mods with a Cancel button instead of sitting still while the files copy. Importing more than 20 at once asks first, naming the first ten.
- **The HUD theme, suggested once.** The first time the REDdeck page opens under another colour theme, REDdeck offers REDnode HUD, the theme its pages are drawn for, with a button to install or switch to it. It never asks again by itself; **REDdeck: Suggest the HUD theme** asks on demand.

## 0.24.0 (2026-10-14)

- **Sections fold.** Click a section's name (or its arrow) on the mods page to fold it down to its header and click again to open it. Folded sections stay folded across restarts. A search or a filter opens them while it lasts, so nothing is hidden from a search. A folded header still takes dropped rows, and its box still turns the whole section on or off.

## 0.23.1 (2026-10-14)

- The action icons are a soft grey: they brighten on the row under the mouse, and the one under the pointer turns yellow (red for Remove).

## 0.23.0 (2026-10-14)

- **Sections of your own.** + Section on the mods page makes a section, shown between Frameworks and Mods, in the page and the Mods view. Put a mod in one with its section button, or drag its row onto the section's header. A section can be renamed, moved up or down and deleted; deleting one sends its mods back to Mods (or Frameworks) and removes nothing. Sections only group the list: the order still decides who wins a conflict. They are kept in library.json (`sections`, `sectionOf`) by mod family, so a new version stays in its section.
- **A box on each section's header** turns every mod in it on or off. It shows a dash when some are on.
- **Icon buttons instead of the ... menu:** Details, Move up, Move down, Section, Open folder, Open on Nexus (when it is from Nexus) and Remove, in a column now headed Actions. Move up and down move a mod past its neighbour within its section, on the page, in the Mods view and in the detail panel.
- **Drag a row** onto another to put it directly above or below that one, in that one's section.
- **Resizable columns:** drag the edge of a column heading; double-click it to go back to automatic widths. Status takes the room that is left. Widths are kept while the page is open.

## 0.22.0 (2026-10-14)

- **Reveal in Game Folder** on a mod, a folder or a file in the Mods view shows where it sits in the game, in File Explorer: a file is selected in its folder, a folder opens, and a mod opens the deepest folder its deployed files share (or selects its only file). When nothing of it is in the game yet, REDdeck says so instead. **Reveal in File Explorer** still opens the mod's copy in the library.

## 0.21.1 (2026-10-14)

- A new version takes the old one's place. Adding a mod that is a newer version of one already in the library puts it in the old version's place in the order, gives it the old version's on/off state, and turns the old one off, so two versions never overwrite each other's files. An older version arrives switched off. A toast says which, and the old version stays in the version list for going back. The same happens from the command line and the MCP server.
- A REDnode package is one mod across versions by its manifest's id, whatever its file is called, and it takes its name and version from its manifest when added.
- Deploy notices two versions of one mod switched on, from libraries made before this version, and offers to keep the newest.
- The conflicts page shows one row per pair of mods with the files they share folded inside, and one Choose menu per row, since a choice settles every file of the pair. A line above the table says what the last choice did. When the pair is two versions of the same mod, the menu offers "Use only" each version.

## 0.21.0 (2026-10-14)

- An API for other extensions, from `extensions.getExtension("edgemodders.reddeck").exports`: `apiVersion`, `gamePath()`, `projectMod(projectFile)`, `installProject(projectFile)`, `pendingMods(except)`, `deploy()` and `turnOff(id)`. REDcode's Install uses it, so REDdeck stays the one tool that writes to the game folder.
- `installProject` takes a REDcode or WolvenKit project's packed output: added as version dev the first time, and after that the same mod gets the new files in place, keeps its place in the order and is turned on. Also `reddeck install-project <.cpmodproj>` and the `reddeck_install_project` MCP tool.
- The command line works from a folder whose path has a space in it, such as "Cyberpunk 2077": it looked for `dist/core.js` under `Cyberpunk%202077`.

## 0.20.1 (2026-10-13)

- Import from Vortex finds Vortex's mods when Vortex keeps them outside its default folder in AppData, as it must when the game is on another drive. REDdeck looks in Vortex's deployment manifest, the default folder, and "Vortex Mods\cyberpunk2077" (and similar) on every drive, the game's first. When none has mods, it asks for the folder (Vortex shows it under Settings > Mods > Mod Staging Folder) and remembers it in `reddeck.vortexStagingPath`.

## 0.20.0 (2026-10-13)

- REDnode packages are a kind of their own. A zip or folder with a `rednode-app.json` deploys into REDnode's apps folder, `red4ext/plugins/REDnode/apps/<id>/`, under the id the manifest gives, wherever the manifest sits in the zip; a zip laid out with that path already works too. REDnode itself stays in the Frameworks group. Overlay apps and Node mods such as EDGEbuilder and REDagent install like any other mod, and the REDnode host picks them up while it runs.

## 0.19.0 (2026-10-13)

- Nexus sign-in through the browser, with OAuth and PKCE, the way Vortex signs in: Nexus: sign in opens the Nexus sign-in page, you approve REDdeck, the tab says "Signed in" and REDdeck has an access token and a refresh token in VS Code's secret storage. The sign-in renews itself; when it cannot, REDdeck asks you to sign in again. The REST API takes the token as a Bearer header, so update checks, file lists and downloads are as before. Needs the client id Nexus assigns to REDdeck in `reddeck.nexusClientId`; until then sign-in opens the API Access page and asks for the key as before.
- A pasted personal key is always a choice: Nexus: set API key (paste, instead of signing in) in the command palette, and a "Paste a key instead" button when the browser sign-in fails. Sign out removes whichever you used.

## 0.18.0 (2026-10-13)

- Add to Project, on a mod, a folder or a file in the Mods view when a REDcode project (a `.cpmodproj`) is open in the workspace. Loose files (scripts, CET Lua, TweakXL YAML, ArchiveXL files, configs) are copied into the project's `source/resources` under their deploy paths, so the packed mod carries them at the same place. A file the project already has with other content is left alone unless you say Replace. `.archive` files are skipped with a note: their resources need extracting into `source/archive`, which REDcode's Game Assets view does. Without a project, a toast says so and offers REDcode's New Project.

## 0.17.1 (2026-10-13)

- Update REDbridge: a command of its own, the same as running Get REDbridge again. It asks "Update REDbridge 0.4.0 to 0.5.1?", installs the new one and removes the old folder, which is about 70 MB. The page footer shows "0.5.1 available" next to the running bridge once the daily check has found it.

## 0.17.0 (2026-10-13)

- An MCP server with REDdeck's verbs as tools: list, mod details, add, turn on or off, move, remove, pending, deploy, undo, changes, conflicts, loadouts, Vortex. It ships in the extension as `dist/mcp.js` with the SDK bundled, needs only Node, and reads the library afresh on every call. VS Code 1.101 and later registers it for the agents it hosts; "REDdeck: Connect an assistant (MCP)..." copies the one line Claude Code needs, or a JSON entry for other clients; `reddeck mcp` starts it from the command line.
- The Mods view reloads when an assistant or the command line changes the library or deploys, so what you see is what is on disk.
- `reddeck mod <id>` prints one mod in full: files with sizes, source, Nexus data, status, conflicts. The command line and the MCP server share one verbs module, so their answers are the same.

## 0.16.0 (2026-10-13)

- A "Set up" group at the top of the Mods view, and a row of buttons on the REDdeck page, while something is missing: the game folder, REDbridge, a Nexus sign-in, the Nexus download links, or an import from Vortex when Vortex has mods and the library has none from it. Each row is a button; the x hides a row you do not want. The same steps appear as buttons in the empty view before the first mod.
- REDdeck: Set up... in the command palette lists every step, done or not, and brings hidden ones back.

## 0.15.0 (2026-10-13)

- The Frameworks group says what the game version is and whether it changed since the last deploy ("game updated to 2.31 · 2 updates"), in the Mods view and on the REDdeck page, with the explanation in a tooltip. A deploy records the game version in the manifest.
- When the game changed, REDdeck checks the frameworks on Nexus once for that version and says which have newer files, or asks to sign in when there is no key. A warning icon marks the group while a framework is behind.
- `reddeck list` prints the frameworks line, and `reddeck deploy` records the game version too.

## 0.14.0 (2026-10-12)

- Sizes everywhere, for finding what eats the disk. The Mods view shows each mod's size next to its version, each folder's size, and each file's size. The REDdeck page has a Size column, a "Largest first" chip that sorts every mod by size, and group totals. The footer says how much the library holds in mods, how much in kept downloads (the original zips, safe to delete; the link opens the folder) and how much in deploy backups. The detail panel shows the size per folder and file. `reddeck list` prints sizes and `--size` sorts by them.

## 0.13.3 (2026-10-12)

- Once a day, when the bridge in use is the copy REDdeck fetched, REDdeck asks GitHub whether there is a newer REDbridge release and offers it with a "Get it" button. A bridge you built or configured yourself is left alone.

## 0.13.2 (2026-10-12)

- The log says where the game path came from (the setting, detection, or not found) and, when detection fails, which Steam libraries it checked. Detection runs once per reload rather than on every status refresh.
- The command line ignores a remembered game path that no longer exists.

## 0.13.1 (2026-10-12)

- The REDdeck page's footer says which REDbridge is running, with a green dot, once it has answered ("REDbridge 0.4.0 (WolvenKit 9.1.0)"), or offers Get REDbridge when there is none. The Conflicts panel's "Inside archives" heading names it too.

## 0.13.0 (2026-10-12)

- A mod in the Mods view expands into the folders it deploys to (archive/pc/mod, r6/scripts/Foo, a CET mod folder, a RED4ext plugin) and the files in each. A file opens in the editor from the library copy, which is the same file as the deployed one when deploy uses hardlinks. Clicking the mod's name still opens its details.

## 0.12.1 (2026-10-12)

- REDdeck finds the game on its own: every Steam library in Steam's own list, then GOG and Epic, instead of only the default Steam folder on C:. When it still cannot, the status bar says so and a click opens a folder picker ("REDdeck: Pick the game folder..."); picking bin or bin\x64 by mistake is forgiven. The `reddeck` command line uses the same lookup.

## 0.12.0 (2026-10-12)

- "Get REDbridge" fetches the latest REDbridge release from GitHub into REDdeck's own storage folder, and the .NET 10 runtime into your user profile if the machine has none, after one question that says what it will download. Nothing to configure afterwards: REDdeck finds that copy on its own. The "needs REDbridge" notes now offer the button instead of a setting to edit.

## 0.11.0 (2026-10-12)

- Pending changes, file by file. On the REDdeck page a mod's "not deployed yet" or "changed, deploy again" status is a link: it opens a quick pick of what the next deploy does for that mod (add, replace, put back, relink, remove) with the reason, plus Deploy now and a way into the full panel. The change count next to Deploy, and "Show pending changes" in the Mods view menu, open the Pending changes panel: every file the next deploy touches, with a search box and chips per mod and per kind. `reddeck pending` prints the same from the command line. For inspecting a deployment before pressing the button, or chasing a file problem.

## 0.10.1 (2026-10-12)

- The Deploy button's change count is the number of paths a deploy touches. A file replaced by another version counted twice before, so switching a 9-file mod's version said 18.

## 0.10.0 (2026-10-12)

- One row per mod. The versions of a mod in the library (same Nexus mod, or same name) are one row on the REDdeck page and one node in the Mods view. The version column is a dropdown: pick a version and it takes the mod's place in the order and its on/off state, and the other versions go off. "Get X from Nexus" sits at the bottom of the dropdown when there is a newer version. "Switch version..." does the same from the Mods view's menu.
- No duplicates. An update or an nxm link for a file already in the library makes that version active instead of downloading it again, and a file already in downloads is not fetched twice. A second version of a mod gets its version in its id (`codeware-1-20-5`), and the same name as the first.
- "update X available" shows only when X is newer than every version in the library, so it goes away once the update is in.

## 0.9.2 (2026-10-12)

- Update from inside REDdeck. The yellow "update X available" text on the mods page, "Update to X" in a row's menu and the same button in the detail panel ask once, then download the newest file from Nexus into the library, put it in the old version's place in the order and turn the old version off. Deploy makes it real. Nexus gives direct downloads to Premium members only; for everyone else REDdeck opens the file page, and "Mod manager download" there finishes the same way when REDdeck handles nxm links.
- A file added from an nxm link for a mod already in the library now takes the old entry's place and turns it off, instead of leaving both on.
- The mods page no longer shows the update twice in the status column.

## 0.9.1 (2026-10-12)

- The yellow framework chip always comes first in a mod's kinds, on the page and in the detail panel.

## 0.9.0 (2026-10-12)

- The mods page: the wide table from the design doc, in the editor area. "Open REDdeck" (the table icon on the Mods view, or the command) shows every mod with its version, kind chips and status in columns, grouped into Frameworks and Mods, with a checkbox per row and a row menu (details, move up and down, open folder, open on Nexus, remove). Across the top: Add mod, Check updates or Nexus sign in, Conflicts with a count, Undo deploy and Deploy with the number of pending changes. At the bottom: the library path, whether deploy hardlinks or copies, and the last deploy time.
- A search box filters by name, version, kind or status as you type, and facet chips narrow the list to On, Off, Deployed, Not deployed, Needs deploy, Changed in game folder, Conflicts or Update available, each with its count. The search and facet survive refreshes.

## 0.8.2 (2026-10-12)

- "Deploy now" in the Conflicts panel, shown with the number of files a deploy would change, and on the toast after every Resolve choice. A resolve still changes only the library; the game folder changes when you press Deploy.

## 0.8.1 (2026-10-12)

- The Conflicts panel's row actions are one Resolve dropdown per row instead of a run of buttons, so rows stay one line tall.

## 0.8.0 (2026-10-12)

- A Conflicts panel. The deploy toast says "1 conflict, resolved by order" with a "Show conflicts" button; "Show conflicts" in the view menu opens the same page. It lists every conflict by file path and, with REDbridge, inside archives grouped by the pair of mods, with who wins and who loses, and a "Let ... win" button beside each that moves the loser to directly above the winner. "Turn off ..." is there too. Deploy again to make it real.
- The archive scan's own toast now has the same "Show conflicts" button and no longer sends you to a mod's details.

## 0.7.1 (2026-10-12)

- REDdeck finds a per-user .NET 10 runtime for REDbridge on its own, so `reddeck.dotnetRoot` is only for unusual layouts. Do not set DOTNET_ROOT as a user environment variable for REDbridge: every .NET program on the machine then looks only there, and Vortex's .NET 9 check fails.

## 0.7.0 (2026-10-12)

- "Nexus: sign in" replaces copying a key. With the application slug Nexus registers for REDdeck (setting `reddeck.nexusApplication`), it opens the Nexus authorise page and the key arrives on its own when you click Authorise, the same single sign-on Vortex uses. Without a slug it opens the API Access page and asks you to paste the key, which is the old flow with one step fewer. "Nexus: sign out" forgets the key. "Nexus: set API key (paste)" stays for people who prefer it.

## 0.6.1 (2026-10-12)

- The extension id is now `edgemodders.reddeck`: the repos moved to the Edgemodders organization and the publisher follows. If you had registered nxm links with 0.6.0, run "Nexus: handle download links" again so the forwarder points at the new id.

## 0.6.0 (2026-10-11)

M5, first part: loadouts and the command line.

- "Save loadout" writes which mods are on and in what order to `loadouts/<name>.json` in the library; "Load loadout" applies one: the mods it names go on or off and into its order, mods it does not name are turned off, mods it names that are not in the library are listed. A loadout is a plain file to keep in a project or share.
- `reddeck` command line over the same library and deployer: list, add, on, off, up, down, remove, deploy, undo, changes, conflicts, loadout save/load/list, vortex list/import. `--json` on every command, for scripts and assistants. Run it with `node bin/reddeck.mjs` from a checkout, or `npx reddeck` once published.

## 0.5.0 (2026-10-11)

M4, the REDdeck side of the REDcode loop.

- "Add from REDcode project" (also in Add mod, and on a `.cpmodproj` in the Explorer) takes a REDcode or WolvenKit project's packed output as a mod that follows the project. Every refresh compares the packed folder with the library copy and re-syncs it when the project was packed again; the list then says "changed, deploy again".
- Deploy relinks a mod whose library file was replaced (a rebuilt archive, a re-synced project) without asking. The question about a changed file is only for files changed in the game folder.

## 0.4.0 (2026-10-11)

M3: Nexus Mods.

- "Nexus: set API key" stores your personal API key in VS Code's secret storage and checks it against Nexus.
- "Nexus: check for updates" asks Nexus for the newest file of every mod that has a Nexus id (added from a link, or imported from Vortex) and shows "update 1.2.3 available" in the list and the detail panel. It also runs once a day on start when a key is stored; `reddeck.nexusCheckUpdatesOnStart` turns that off.
- "Nexus: handle download links" registers REDdeck for nxm links for the current user, through a small PowerShell forwarder that opens a `vscode://edgemodders.reddeck/nxm` link; the extension downloads the file into the library and adds it with the name and version from Nexus. "Nexus: stop handling download links" gives them back. It says who had them before (Vortex, usually).
- "Nexus: add from a link" takes a pasted nxm link. Free members need the link from the site's Mod manager download button, which carries a key; Premium members get direct links.
- "Open on Nexus Mods" on any mod with a Nexus id, in the list and the detail panel, which also shows the author and summary once checked.
- `npm run test:ui` runs REDdeck inside a real VS Code: activation, commands, a deploy, the archive scan and the detail panel.

## 0.3.0 (2026-10-11)

M2, first part.

- Detail panel: click a mod to see its status, kinds, source, files by folder, conflicts by file path with the winner, and conflicts inside archives. The four verbs plus move up and down are buttons there too.
- Archive conflicts: with REDbridge 0.4.0 or later (`reddeck.bridgePath`, or a REDbridge checkout next to this one), REDdeck opens every enabled mod's `.archive` and reports resources that two mods both contain, in plain words: "loses 3 archive files", "overrides 2 archive files". The bridge starts without a game, so this is quick. "Check archive conflicts" runs it on demand; it also runs after every change.
- REDmod packages: after a deploy, `redMod.exe deploy` runs with the enabled packages in list order. The game must then be launched with `-modded`.
- The game version from `Cyberpunk2077.exe` shows next to the view title and in the status bar.
- Settings `reddeck.bridgePath` and `reddeck.dotnetRoot`.

## 0.2.0 (2026-10-11)

M1: the library and deployment.

- Add mod from a zip or 7z (bundled 7-Zip), from a rar when 7-Zip or WinRAR is installed, or from a folder. One classifier maps the files to their game paths and asks when an archive comes with option folders.
- Deploy with hardlinks when the library is on the game's drive, copies otherwise. Every deployed file is recorded in `reddeck.deployment.json`; a file that was already in the way is moved to the library's backup folder and restored on undo.
- Undo deploy removes exactly what the manifest lists and the folders REDdeck created.
- Changes made outside REDdeck: a deployed file that changed in the game folder is left alone until you answer "keep the changed file" or "put the mod's file back"; a missing file comes back on the next deploy.
- Conflicts between mods are resolved by list order, highest wins; move up and move down change the winner. `archive/pc/mod/modlist.txt` is written in that order.
- Import from Vortex copies its staged mods into the library and marks the ones Vortex has deployed as on. Vortex is never written to, and REDdeck refuses to deploy while Vortex's manifest is in the game folder.
- Status per mod in plain words: deployed, off, not deployed yet, changed in game folder, n conflicts.
- `npm run smoke` runs the core against a fake game folder.

## 0.1.0 (2026-10-11)

- Extension scaffold: the Mods view over a library folder, Add mod from a folder, on/off checkboxes, Remove, Reveal in File Explorer.
- Settings `reddeck.gamePath` and `reddeck.libraryPath`.
