---
title: Tests
---

# <span class="y">Tests</span>

Every test run on EDGEdeck so far: how to run it again, what to expect, and what it showed. The automated tests run on every release; the hand tests are the owner's, on the laptop and on the owner's PC (game on `E:`). New tests are added here when they are first run.

Releases up to 0.26.6 were published as REDdeck; this page uses the new name throughout.

Last updated 2026-12-04. Dates before 2026-10-17 come from the session records; anything not confirmed there is marked unverified.

## At a glance

| Test | Kind | Last run | Result |
|---|---|---|---|
| [Type check and build](#type-check-and-build) | Automated, every release | 2026-10-31 (0.29.2) | Pass |
| [Smoke test](#smoke-test) | Automated, every release | 2026-10-31 (0.29.2) | Pass |
| [UI test](#ui-test-in-a-real-vs-code) | Automated, by hand only (not in CI) | 2026-10-25 (`main` before 0.29.0) | Pass |
| [Release workflow](#release-workflow) | Automated, Run workflow from the Actions tab | 2026-10-31 (v0.29.2) | Pass |
| [npm package install](#npm-package-install) | By hand | 2026-10-16 (0.26.5) | Pass |
| [Hand tests by the owner](#hand-tests-by-the-owner) | By hand, real game | 2026-11-02 | 45 runs, see the table |
| [Waiting](#waiting-for-a-hand-test) | By hand | | 31, 32 and 34 to 38 and 40 to 49; 31, 32, 36, 40 to 46 and 49 run by script on a scratch profile, as expected; the owner closed the FOMOD tests (ED1) on 12-04, with 33 passed and 34 and 35 left to the field; 45 to 49 are for 0.35.0 (requirements), not released yet |

## Automated

### Type check and build

```powershell
npm install
npm run typecheck
npm run build
```

`typecheck` is `tsc --noEmit`. `build` bundles `dist/extension.js`, `core.js`, `mcp.js` and `uiTest.js` with esbuild and writes ThirdPartyNotices.txt. Expected: no errors.

### Smoke test

```powershell
npm run build
npm run smoke
```

`scripts/smoke.mjs` runs the core end to end against a fake game folder in a temp directory. It never touches a real library or game. Expected: ends with `smoke: all passed`.

| Area | Checks |
|---|---|
| Classifier | Bare archive (readme ignored), mixed archive, reds, tweak and xl, a CET folder, option folders as a choice, REDnode packages in three layouts (and REDnode itself as a framework), loose `.reds`, RED4ext plugin, REDmod, frameworks |
| Library and deploy | Extract a zip with 7za and add it; a conflict won by order; hardlinks (7 linked, none skipped); the deploy report (mods counted, paths, the load order files section); a single `.archive` goes to `archive/pc/mod` and in and out of `modlist.txt`; a second deploy does nothing; a reorder replaces the file |
| Outside changes | A changed file is skipped until answered, Keep imports it and relinks, a missing file comes back; a rebuilt mod relinks silently |
| Projects | Find the `.cpmodproj`, its packed files, re-sync; `installProject` adds as version dev, then refreshes in place and keeps its slot; beside a mod of the same name: separate (and `lostFiles` names it the loser), Keep both (`dev 2`, one family, on in its place), Use this project (the old mod follows the new folder, family key kept) |
| Families and order | Versions newest first, update, switch version, a new version takes the old one's place, two on in a family found; place above; sections (add, order, move, rename, delete, the section box); Nexus file lines (update chain, name, a retired file's successor, the newest of a line, the split of merged files, a real page's files: mod 3783) and page groups (child names, kept together in the order, the box that remembers, one section, moves and drags inside and past a group) |
| Loadouts | Version 1 save and load; Default from the current state, sync writes once, new, edit without touching mods, Make active both ways, the active one cannot be deleted, rename, export, import, delete |
| CLI and MCP | `edgedeck list --json`, off and on, conflicts, loadouts, deploy, changes, mod; the MCP server over stdio through the SDK's client (list, turn off reaches the files, pending, a bad id is an error, the tool count) |
| Off and Undo | Files and created folders leave; Undo puts a backed-up foreign file back and keeps the user's own files |
| Game | Archive conflict maths; REDmod's enabled list; finding the game through Steam libraries, GOG and Epic; the game version from a real install if present |
| REDbridge | A build next to the checkout is new enough and `archive.openMod` lists a sample (skipped if absent); the latest GitHub release has a `win-x64.zip` (skipped offline); `dotnet10Root` |
| Nexus | Single sign-on against a fake socket; OAuth with PKCE against a fake HTTP Nexus (state, code exchange, refusal, cancel, refresh, the user from the token, a 401 renewed once); nxm parsing, versions, newest file, the link handler; the registered forwarder run as Windows runs it, with a link that has `&` between its parameters |
| Add to Project | Loose files under `source/resources`, archives reported, a repeat counted as same, a changed file kept unless Replace |
| Frameworks | Game version against the manifest, the summary line |
| Vortex | Staging folders (user's choice first, the manifest's stagingPath, other drives), display names (CET by Nexus id 107); the live Vortex library if installed, imported read-only into the temp library |

Not covered: the running-game check (`gameRunning()`, 0.26.3), checked only as "not running" on the laptop.

### UI test in a real VS Code

```powershell
npm run build
npm run test:ui
```

Downloads a VS Code build into `.vscode-test/` once (about 350 MB), then runs `src/uiTest.ts` inside it with a scratch library and a fake game. Expected: `ui test: passed`. Not part of the release workflow.

| Check | Expected |
|---|---|
| Activation | `edgemodders.edgedeck` activates |
| Commands | The 43 it lists are registered |
| Library | Created on refresh |
| Deploy | A hand-made mod deploys without a dialog: the archive in the game, a manifest, `modlist.txt` reading `UiTest.archive` |
| Views | Check conflicts opens Conflicts, Show changes opens Pending changes, Open page opens EDGEdeck, Details opens |
| Wiki button | The EDGEdeck page's tab, as VS Code reports it (`mainThreadWebview-edgedeck.page`), maps to `mods-view.html#the-edgedeck-page` |

### Wiki links

```powershell
npm run check:wiki
```

Checks the book buttons' pages (`src/wikiPages.ts`): each of EDGEdeck's editor tabs maps to its page, every view has a page and a button, and every page and heading the buttons open exists on the live wiki (https://edgemodders.ai/wiki/). Run it when the wiki's EDGEdeck pages change, and before a release. Expected: `all passed`. First run 2026-12-11: 15 of 15.

### Release workflow

Run **Release** from the Actions tab with **Make a release** ticked (or `npm run release`). Unticked, it stops after packaging and keeps the `.vsix` and the Nexus zip as the run's artifact. `.github/workflows/release.yml` (`publish.yml` before 2026-10-22, when a pushed tag also released) checks the version is not released yet and the run is on main, stops when CHANGELOG.md has no section for it, runs typecheck, build and smoke, packages for win32-x64, builds the Nexus zip, publishes to the VS Code Marketplace and Open VSX, publishes `@edgemodders/edgedeck-mcp` to npm (skipped if that version exists), and makes the GitHub release, which makes the tag when there is none. `verify-tokens.yml`, run by hand, checks the store tokens.

| Run | Result |
|---|---|
| v0.26.0 (10-14), v0.26.1 (10-15), v0.26.2, v0.26.3 (10-16) | Pass |
| v0.26.4 (10-16) | **Failed at npm**: `npm publish dist/npm` was read as a GitHub repo; it needs `./dist/npm`. The extension reached both stores; the GitHub release was made by hand |
| v0.26.5 (10-16) | Pass, npm included |
| v0.26.6 (10-16) | Pass, the first with the Nexus zip (`EDGEdeck-0.26.6-nexus.zip` on the release) |
| v0.27.3 (10-17) | Pass: the first release as EDGEdeck, on the Marketplace, Open VSX and npm (from the session records; the run itself unverified) |
| Run workflow, unticked (10-22) | Pass: built and tested, `.vsix` and Nexus zip kept as the run's artifact, nothing published, no tag |
| v0.29.0 (10-26), with Update Nexus Mods | The stores published, then **npm failed**: `E404` on the PUT (the `NPM_TOKEN` no longer valid), then `EOTP` with a new token without Bypass 2FA. With a token that bypasses 2FA, Re-run failed jobs passed: the stores skipped 0.29.0, npm, the GitHub release, and Nexus (zip as the main file's new version, 0.28.0 archived, changelog, description pushed). The first release to reach Nexus from the workflow |
| v0.28.0 (10-22), Run workflow with Make a release | Pass, the first from the Actions tab: Marketplace, Open VSX, npm and the GitHub release, tag made on the commit. A first try stopped at the changelog check (still Unreleased), as meant. npm showed it within a minute, Open VSX after about 4, the Marketplace after about 7 |
| verify-tokens (10-14) | Pass on the last of four runs (one failure, cause not recorded) |

### npm package install

By hand, not scripted. Install the published `@edgemodders/edgedeck-mcp` into an empty folder, start `edgedeck-mcp --library <scratch>` through an MCP client, and run `edgedeck list --json --library <scratch>`.

Run 2026-10-16 on 0.26.5: **pass**. The server answered with 14 `edgedeck_*` tools and a `edgedeck_list` call; the CLI ran.

## Hand tests by the owner

| Date | Version | Where | Tested | Result, and what came of it |
|---|---|---|---|---|
| 10-12 | 0.7.0 | Laptop | Purging Vortex before the first deploy | Vortex reported a missing .NET runtime: a user-level `DOTNET_ROOT` from the REDbridge setup. Removed; **0.7.1** sets it for REDbridge only |
| 10-12 | 0.7.1 | Laptop | **First real deploy** | 358 files (357 hardlinks and `modlist.txt`), 17 mods with RED4ext, redscript, ArchiveXL, Codeware, CET; no outside changes; one conflict (`BackstoryManager.reds`). Led to the Conflicts panel in **0.8.0**. The game's own launch afterwards: unverified |
| 10-12 | 0.8.0 to 0.8.2 | Laptop | Show conflicts | "Works well." Dropdowns (**0.8.1**, "Looks good") and Deploy now (**0.8.2**) on request |
| 10-12 | 0.7 to 0.9 | Laptop | Nexus with a pasted API key | Key validated; the update check ran on 13 mods with Nexus ids (Codeware 1.20.3 to 1.20.5 offered) |
| 10-12 | 0.9.0, 0.9.1 | Laptop | The mods table page | "Looks good"; the framework chip first (**0.9.1**); a doubled "update available" fixed and update from the row added (**0.9.2**) |
| 10-12 | 0.9.2 | Laptop | Update from a live Nexus download | Downloaded several times, a row each. **0.10.0**: one row per mod with a version dropdown |
| 10-12 | 0.10.0 | Laptop | Switch back to an older Codeware | "Looks good", but Deploy said 18 changes. **0.10.1** counts paths: 9 |
| 10-13 | 0.11.0, 0.12.0 | PC | VSIX install, Get REDbridge | "Seemed to complete successfully" (REDbridge 0.4.0). Telling whether it ran led to the footer status (**0.13.1**) |
| 10-13 | 0.12.0 to 0.13.2 | PC | Finding a Steam game on `E:` | Not found. **0.13.0** reads Steam's library list, GOG and Epic; **0.13.2** logs what was checked. After clearing `edgedeck.gamePath` and reloading, found through Steam |
| 10-13 | 0.14.0 (unverified which) | PC | The build sent just before | "All looks good" |
| 10-13 | 0.17.x | PC | F5 from source | The build task failed after a pull: dependencies missing. `npm install` fixed it |
| 10-14 | 0.20.0 | PC | **REDnode package kind**: EDGEbuilder added and deployed, after all Vortex mods were purged | Worked: `red4ext\plugins\REDnode\apps\edgebuilder\rednode-app.json` in place |
| 10-14 | 0.20.0 | PC | Import from Vortex | "No Vortex mods were found": staging was on `E:`. **0.20.1** reads Vortex's stagingPath and other drives, and asks. RED4ext, redscript and Codeware were then re-added through EDGEdeck, and EDGEbuilder B1 passed in game that night |
| 10-14 | 0.21.0 | PC | Conflicts with EDGEbuilder 0.2.0 beside 0.1.1 | Every picker said "Resolve...": two versions both on, not one family. **0.21.1**: a new version takes the old one's place, one row per mod pair, Use only |
| 10-14 | 0.23.0 | PC | Sections, the section box, icon actions, resizable columns | "Looks good"; the yellow icons "too loud": grey with hover in **0.23.1** |
| 10-14 | 0.24.0 | PC | Folding sections | "Works great." |
| 10-14 | 0.25.0 test build | PC | Import from Vortex (TweakXL) | Everything pre-ticked, and a search hid over 900 ticked mods, so all imported and it looked hung. **0.25.0**: nothing ticked, progress with Cancel, a question above 20; section-wide Put in section and Remove on request |
| 10-14 | 0.25.0, 0.25.1 | PC | The section buttons | Not shown: VS Code kept the earlier build of the same version. Rebuilt as **0.25.1**, "It works now." Since then every build sent gets its own version |
| 10-14 | 0.25.1, 0.25.2 | PC | Deploying 6 mods | The toast gave files but no mods. **0.25.2** counts mods and adds View report: "It works very well." |
| 10-15 | 0.26.0 | PC | Adding a single `.archive`, then deploy | A single file could not be added, and `modlist.txt` was not updated. **0.26.1** fixes both; the fix not yet reported (below) |
| 10-16 | 0.26.1 | PC | Import from Vortex, search "Cyber Engine Tweaks" | Not found: named after its download. **0.26.2**: known names by Nexus id, a wider search. Not yet reported back (below) |
| 10-16 | 0.26.2 | PC | Turn a mod off, add an `.archive`, deploy | `EPERM` on the archive: the game was running. **0.26.3** waits for the game to close, the CLI refuses, a locked file gets a plain message |
| 10-16 | 0.26.3 or later | PC | Deploying EDGEbuilder 0.3.2 and 0.3.3 for its tests | Deployed; EDGEbuilder's retest passed. Nothing EDGEdeck-specific reported |
| 10-17 | 0.27.0 test build | PC | The switch to EDGEdeck: every mod off and deployed in REDdeck, REDdeck uninstalled, EDGEdeck installed from the .vsix and set up from nothing, mods added again and deployed | Worked. The empty Mods view had no Handle download links button (the step showed only in the Set up group of a non-empty list): **0.27.1** adds it to the welcome view |
| 10-17 | 0.27.0 test build | PC | A "Mod manager download" button on Nexus, after Handle download links | A console window flashed, then nothing. The registered PowerShell forwarder took the link as code, and the `&` between its parameters is a parse error there; this was so since nxm links came in (0.7). **0.27.1** quotes the link, rewrites an older EDGEdeck registration by itself, and logs each link it receives; the smoke test now runs the forwarder |
| 10-17 | 0.27.1 test build | PC | Start EDGEdeck with 0.27.0's registration in place | No "updated EDGEdeck's handler" line, and the registry kept the old command. The startup read stored its answer in a state object that `refresh()` had just replaced, so EDGEdeck never knew who handled the links at start (since REDdeck). **0.27.2** keeps the answer, and logs its version and where links go; on the laptop, with the old command written in, a real VS Code run logged "from an older build" and rewrote it |
| 10-17 | 0.27.2 test build | PC | A "Mod manager download" button on Nexus | The log said `Nexus link received` and showed the rewrite at start, then `Nexus: 422 ... Invalid parameter 'expires' value nil`. VS Code decodes the vscode:// query, so the nxm link's own `&` split it and only `?key=` came through (the UI test showed the old reading giving `...?key=a-b_c`). **0.27.3** takes everything after `url=`; smoke and UI tests check it |
| 10-17 | 0.27.3 test build | PC | A "Mod manager download" button on Nexus | **Passed.** The log showed the whole link (`key`, `expires`, `user_id`), and the file downloaded into the library as a new mod. The first real nxm test since links came in (0.7) |
| 10-17 | 0.27.3 | PC | The four waiting tests that need no project: loadouts (0.26.0), `modlist.txt` with a bare `.archive` (0.26.1), deploy with the game running (0.26.3), CET's known name in Import from Vortex (0.26.2) | **Passed.** A copied loadout changed nothing in the sidebar until made active, and its deploy removed the files of the mods turned off; a bare archive landed in `modlist.txt`; with the game open, Deploy showed the modal with **The game is closed now**; clicked with the game still running (twice) it came back and nothing deployed, and after quitting the game, clicking it deployed (EDGEdeck checks again only on the click); "CET" and "107" found Cyber Engine Tweaks |
| 10-17 | 0.27.3 | PC | The leftovers: light theme, Suggest the HUD theme, Undo deploy on the real game, the MCP server from an assistant | **Passed.** Readable in Light+; the theme suggestion offered the HUD theme; Undo deploy removed every deployed file; after Connect an assistant, the assistant answered "9 mods, 8 on, none deployed yet", true after the Undo, so it read the library and the game folder's manifest. Found: the command palette showed "EDGEdeck: EDGEdeck: Connect an assistant (MCP)..." (title and category both said EDGEdeck); fixed for the next build |
| 10-17 | 0.27.3 | PC | Add to Project into a REDcode project: loose files (0.18.0) and an archive (0.25.0), all resources, chosen ones, and a second time | **Passed.** Loose files went under `source\resources`, archive resources under `source\archive`, a repeat counted them as already there. The owner: this replaces installing a contributor's .archive into the game for WolvenKit to expand, copying out and removing it again. Seen: "project" alone read as EDGEdeck's library at first |
| 10-17 | 0.27.3 | PC | REDmod deploy (M1): the REDmod DLC installed, a REDmod package added and deployed | **Passed.** The first time a REDmod package went through EDGEdeck's deploy and `redMod.exe deploy` |
| 10-26 | Test build from `main` (after 0.28.0) | Not recorded | **Move library** (0.29.0) | **Passed.** |
| 10-26 | Test build from `main` (after 0.28.0) | Not recorded | **Get the frameworks** (0.29.0) | **Passed.** |
| 10-26 | Test build from `main` (after 0.28.0) | Not recorded | **Update all** and the row's update button (0.29.0) | **Passed.** |
| 11-01 | 0.29.3 | PC | **A project beside a mod of the same name** (0.28.0; waiting test 4, all 16 steps with a copy of TestMod2) | **Passed.** One question; Use this project kept one row, following the copy; Keep both made `dev 2`. Found: removing one version, the question named only the mod, not the version. Fixed for the next build: it names the version and its project folder, and says the others stay |
| 11-01 | 0.29.3 | Not recorded | **Adding REDnode itself** (waiting test 8) | **Failed.** `Error: ENOENT, not found in ...\red4ext\plugins\REDnode\host\resources\app.asar`, after "could not remove the temporary folder ... (EPERM)". Inside VS Code, Electron's fs reads every `.asar` as a folder; the 0.29.1 fix (retries) had been checked with plain Node, where that does not happen, so it missed the cause. Fixed for the next build: EDGEdeck's file work uses Electron's `original-fs` (`src/fsx.ts`); the UI test now adds a `.asar` inside the real extension host, and fails without the fix |
| 11-01 | 0.29.4 | Not recorded | Waiting tests 1 to 3 and 5 to 7: **Add to REDcode project** for an `.archive` (0.27.4), **Run game**, **Rename**, **Deploy one mod** from REDcode's Install and `deploy --mod`, **Claude Code asks before deploy, undo and remove** (0.28.0), **Check one mod for an update** (0.29.0) | **Passed.** Found on the way, fixed in 0.29.4 or in the steps: the menu item needed an open project folder (the steps said so after), its name is now Add to REDcode project, the library is named where it shows, and the command line needs `--library` |
| 11-01 | 0.29.4 | Not recorded | **Adding REDnode itself** again (test 8, after the `.asar` fix) | **Passed.** Named REDnode, no EPERM note, no `app.asar` error |
| 11-01 | 0.29.4 | Not recorded | Waiting tests 9 to 12: **EDGEbuilder in its own row** (a folder mod carrying its app), **the update check counts what the table shows**, **Update shown**, **a project that drops files** (0.29.2) | **Passed.** |
| 11-01 | 0.29.4 | Not recorded | Waiting tests 13 and 14: **Mod manager download in EDGEkit**, **old link setups update themselves** (0.29.3) | **Passed.** |
| 11-01 | 0.29.4 | Not recorded | Waiting test 15: **Deploy or undeploy one mod from its row** (0.29.4) | **Passed.** |
| 11-01 | EDGEkit 1.140.2 test build with the Nexus links task | PC | EDGEkit's installer checkbox, on a first install after uninstalling EDGEkit | **Passed.** The box started unticked with Vortex holding the links; ticked, the links went to EDGEkit's EDGEdeck; every step as written |
| 11-02 | `main` after 0.29.4 (for 0.30.0) | Not recorded | Waiting test 16: **files an older EDGEdeck merged are split**, page 3783 | **Passed**, with Gorilla Arms - remove knuckles as the merged file: a window still on 0.29.2 had taken that link and added it as version 1.0 of UV Framework. After updating that window's EDGEdeck, Check updates split it into its own row under the page. Led to the step "the test build in every window, not F5" |
| 11-02 | `main` after 0.29.4 (for 0.30.0) | Not recorded | Waiting tests 17 and 18: **each file of a page is a mod of its own**, **the page's row** | **Passed.** Led to a Remove from Library button on the page's row (test 19), and every remove tooltip reads "from Library" |
| 11-02 | `main` after 0.29.4 (for 0.30.0) | Not recorded | Waiting test 19: **remove a whole page** | **Passed** on the second run. The first run removed the files but left the rows about 10 seconds with no sign of work (a full reload after every remove); fixed the same day: the rows leave on confirm and a notification shows during the conflict check |
| 11-08 | `main` after 0.30.0 (for 0.30.1) | PC | **Hide mods that are off**, the Mods view's title bar eye | **Passed.** |
| 11-10 | `main` after 0.30.1 (for 0.31.0) | Not recorded | Waiting test 20: **same bytes copied over a deployed file** (#13), after REDcode's Pack and Play | **Passed**, as written |
| 11-10 | `main` after 0.30.1 (for 0.31.0) | Not recorded | Waiting test 21: **Run game, exe route** (#12), REDnode's overlay on F10 | **Passed**, as written |
| 11-10 | `main` after 0.30.1 (for 0.31.0) | Not recorded | Waiting test 22: **deploy with REDbridge running** (#10), parts A, B and C | **Passed.** The first run of A used ArchiveXL, whose archive sits under `red4ext/plugins`, which the scanner does not read, so REDbridge did not start again after the deploy; that is right (the scan reuses what it read and starts REDbridge only for an unread archive in `archive/pc/mod`), and the steps were corrected to say so |
| 11-10 | `main` after 0.30.1 (for 0.31.0) | Not recorded | Waiting test 23: **downloads at once on Premium, speed shown** (#9) | **Passed.** Led to a Cancel button on the download notifications (asked for by the owner the same day) |
| 11-10 | `main` after 0.30.1 (for 0.31.0) | Not recorded | Waiting test 24: **Vortex imports** (#6, #8), page 3783 | **Passed**, as written. A 12 GB download through EDGEdeck the same day ended in "File size (13308317994) is greater than 2 GiB": the MD5 for the log read the whole file at once; fixed the same day |
| 11-10 | `main` after 0.30.1 (for 0.31.0) | Not recorded | Waiting test 26: **Columns button** | **Passed**, as written |
| 11-10 | `main` after 0.30.1 (for 0.31.0) | Not recorded | Waiting test 27: **Added, Updated and Newest update first** (#7) | **Passed**, as written. The first run of 27 had REDcode in a window still on the Marketplace 0.30.1, so the project kept its old Updated date; with the test build installed in every window it passed |
| 11-10 | `main` after 0.30.1 (for 0.31.0) | Not recorded | Waiting test 28: **Cancel a download** | **Passed**, as written |
| 11-10 | `main` after 0.30.1 (for 0.31.0) | Not recorded | Waiting test 29: **A download over 2 GB**, the 12 GB file from 11-10 | **Passed**, as written. Downloading the same file twice showed two "opening" notifications for one zip; led to one download (and one add) per file at a time |
| 11-10 | `main` after 0.30.1 (for 0.31.0) | Not recorded | Waiting test 30: **the same thing twice** (a download, Deploy, Run game, Check updates) | **Passed**, as written |
| 12-04 | Test builds from `main` after 0.34.4 (for 0.35.0) | Not recorded | Waiting test 33: **FOMOD choices from Vortex**, Lunxara's E3 Jackets Collection with Hyst Pozer picked in Vortex | **Passed** with the build of 6e07d25: Import from Vortex listed it by its page's name, imported it with Vortex's pick, and its details showed "Choose Your Version: Hyst Pozer". Three fixes on the way: a mod EDGEdeck installed itself counted as "not in the library" (cd03d1a), the list named mods after the downloaded file (26545e1), and the choices took a second command (6e07d25). The update half (the next update installs with the pick) left to the field: it needs a new release of a mod on Nexus |
| 12-10 | `main` at 3468fc9 (for 0.35.0) | Not recorded | Test 53: **Sort by a column heading; the resize line** (headings sort on click and Enter, again reverses, a third time load order; Ver in number order; the chips as shortcuts; a grip drag resizes without sorting; the sort kept when the page redraws; Look: a dim line on each column edge, yellow under the mouse) | **Passed**: "I just tested everything and it works fine." Before, this session checked it in Chrome against the page rendered with six made-up mods; smoke covers the click cycle (`nextSort`) |
| 12-11 | `main` at c67608d (for 0.36.0) | F5 window (the extension from source), the owner's library | Test 54: **A framework built from source meets requirements; the Needs table** (Equipment-EX with ArchiveXL, Codeware, RED4ext and TweakXL built from the owner's 2.51 forks, on, beside the Nexus downloads kept off: no `needs N mods`; its Needs table shows each requirement's version in the library, the name opens that mod's page, From links to Nexus) | **Passed**: "I just tested it with F5 window and it works fine." Before, the CLI on the owner's library said "Equipment-EX has everything it needs"; smoke covers the case (a Nexus ArchiveXL off, a build on) |
| 12-11 | 0.36.0 (built files at ad4e839) | EDGEweb's script, a trial EDGEkit with a scratch library and a fake game | Test 55: **The open project on the EDGEdeck page** (the line with Add from REDcode project, the tag and cyan bar after it, the line gone, the "pack it" words with no `packed` folder; Look: the tag and the line read as one mark) | **Passed**: the steps by EDGEweb's script as expected; the Look answered "Yes" by the owner on EDGEweb's Overnight Results page on 12-12; counted as passed on the owner's word in chat on 12-13: "Yes, count them as passed". Found by the run, fixed in dfcac55: an empty `packed` folder did not get the "pack it" words |
| 12-11 | `main` at a1f882b (after 0.36.0) | EDGEweb's script, a trial EDGEkit with a scratch library and a fake game | Test 56: **The wiki button** (#19: the book last of the Mods view's own buttons, before `...`, opening the Mods view page at its heading in the editor's browser tab; Look: at the right end, as in REDcode) | **Passed**: the steps by EDGEweb's script as expected; the Look answered "Yes" by the owner on the Overnight Results page on 12-12; counted as passed on the owner's word in chat on 12-13: "Yes, count them as passed". The rest, by EDGEweb's script on 12-13 at 6714e03, as expected: the book on the EDGEdeck page, a mod's page, Pending changes and Conflicts opened each one's heading; **EDGEdeck: Open the Wiki** opened the front page, and the palette lists neither button command. Not tried: the FOMOD installer's tab (no mod with an installer at hand; its heading is in `npm run check:wiki`) |
| 12-16 | `main` at 5ec32d3 and e000de0 (for 0.37.1) | EDGEweb's script, a trial EDGEkit with a scratch library of 5,000 files and a fake game | Test 57: **Deploy shows at the click** (the Deploying notification at once from the title bar and from a mod's own button on the page, each step named, the count moving; Look: did it show as soon as you clicked) | **Passed**: the title bar's Deploy 0.15 to 0.18 s after the click, the page's button 0.07 to 0.23 s in seven presses at e000de0 (1.7 to 2.1 s before that fix); the Look answered "Yes" by the owner on EDGEweb's results page on 12-16 (the picture: the title bar's, 0.33 s after the click). One undeploy took about 24 s while other test editors used the drive; cause not known. Not tried on the owner's own library |
| 12-16 | `main` at 5ec32d3 (for 0.37.1) | EDGEweb's script, a trial EDGEkit with a scratch library and a fake game | Test 59: **Files in the game not from EDGEdeck** (an off mod's hand copy, a folder of no mod and a REDnode app: the yellow words, the page's list, Take out... with nothing ticked, Run game's question, Take 2 files out of the game; Look: was each warning clear about what EDGEdeck found) | **Passed**: every step as expected, the log file and the app left alone; the Look answered "Yes" by the owner on EDGEweb's results page on 12-16 (the picture: the page with the yellow line open). Seen: in the Mods view only the icon is yellow, hard to tell from the HUD theme's own. Not tried: taking files out of the owner's real game (a read-only scan of it on 12-16 finds REDnode's old host files, two archives of mods that are off, and each copied-in app on its own line) |

## Waiting for a hand test

Every hand test through 0.29.4 has passed (2026-11-01), tests 16 to 19 for 0.30.0 (2026-11-02), the eye for 0.30.1 (2026-11-08), and tests 20 to 30 for 0.31.0 (2026-11-10; 25 and the free half of 23 need a free account, see the note above test 23). Tests 31 to 35 came with PR #11 (the FOMOD installer); 0.32.0 shipped on 2026-11-15 after the contributor's runs noted in each row, and the owner has not run them yet. New ones go in this table, with the columns # (kept until the list is done), Test, Since and Steps; a passed one moves to the table above. Since 2026-12-13 (the owner's word in chat): a test whose steps EDGEweb's script ran as expected and whose Look the owner answered "Yes" on EDGEweb's Overnight Results page counts as passed. On the dashboard (2026-12-05) the owner's runs are owner items: ED8 is 50 on the real game; ED9 is 45, 46, 47, 49, 51 and 52 in one sitting on a scratch library, with what is left of 38; ED10 is 36, 37 and 40 to 44. Waiting on something else: 48 and the free half of 23 and 25 (a free Nexus account), 34 and 35 (a real FOMOD update on Nexus). Holding up nothing: 32's REDbridge-running case (ED1 was closed with it run by script) and 38's first half (needs a PC still on 0.32.0 or older).

| # | Test | Since | Steps |
|---|---|---|---|
| 31 | **FOMOD, first install** | 0.32.0 (PR #11) | Mod manager download of a FOMOD mod you don't have. **Expect:** the installer window opens (steps on the left, options with their pictures); Install adds one mod with only the picked files, a FOMOD tag in its Kind column, and `fomod` in the search box lists it. Tried by the contributor 11-09 on a multi-step FOMOD: passed. Run by script on 11-26 (the EDGEweb session, a scratch EDGEkit profile, a fake game folder, 0.34.3 at a49c530), through Add mod > A file with `scripts/fixtures/fomod/basic` zipped, not a Mod manager download: as expected. The window said "The author's suggested options are picked." with the steps Size and Extras; Install added one mod with only the picked files (`size.archive`, `core.reds`), the Kind column showed ARCHIVE REDS FOMOD, and `fomod` in the search listed it. The owner's first install of Lunxara's E3 Jackets Collection on 12-04 (the start of test 32) went through the window; not reported as a run of this test. The owner closed the FOMOD tests (ED1) on 12-04 |
| 32 | **FOMOD, same file again** | 0.32.0 (PR #11) | Add the same FOMOD file again. **Expect:** the window opens with the current choices ticked; a different pick reinstalls over the same mod (no second mod). Do it once with the EDGEdeck page open after a conflict scan (REDbridge running): the reinstall must not fail with "in use". Tried by the contributor 11-09: the reinstall passed; the REDbridge-running case not yet (its fix came after). The owner's run on 12-04 (0.34.4, Lunxara's E3 Jackets Collection, a reinstall with other options) failed with `EPERM: operation not permitted, rename '...\lunxara-s-e3-jackets-collection-fomod.new-...' -> '...\lunxara-s-e3-jackets-collection-fomod'`; the mod stayed as it was. A folder with a file some program has open cannot be renamed, and the new folder's files had just been written (likely a virus scanner reading them; not confirmed). Fixed the same day for 0.35.0: the swap waits up to about 10 s, then says plainly what happened. Rerun by the owner the same day with a test build of 46e8abc: the reinstall went through with no EPERM, and the mod's `mod.json` holds the variant picked (Hyst EBB); the details did not say which options were in, so since then they do ("Installer options: Choose Your Version: Hyst EBB"). The owner also saw a dialog on the installer window about clearing a notification; its wording is not recorded yet. The REDbridge-running case still to run. Run by script on 11-25 (the EDGEweb session, a scratch EDGEkit profile, a fake game folder, 0.34.2 at 922b22a), both halves as expected: the window came back with Large, Hats and Red ticked, Small and Blue reinstalled over the same mod (one row); with REDbridge 0.19.0 running after a scan of a real packed `.archive`, the reinstall logged "REDbridge stopped" and gave no "in use" or EPERM. The owner closed the FOMOD tests (ED1) on 12-04 with the REDbridge-running case run by script only |
| 34 | **FOMOD, options to review from a real update** | 0.32.0 (PR #11) | On a FOMOD mod whose new Nexus version changed its installer, press Update. **Expect:** the row says `options to review`; the link opens the window with the old choices that still fit, and the old version stays in use until Install. Not tried yet: no FOMOD mod had such an update. Left to the field (the owner's decision, 12-04): the case cannot be made on demand |
| 35 | **FOMOD in Update all, Premium** | 0.32.0 (PR #11) | Premium account, a FOMOD mod with an update whose saved choices fit: Update all. **Expect:** it installs with the saved choices and no window; one whose choices no longer fit waits as `options to review`. Not tried: the contributor's account is free. Left to the field (the owner's decision, 12-04): it needs a FOMOD mod with a new release on Nexus |
| 36 | **Changed files, all at once** | 0.33.0 | Deploy, then edit three deployed files in the game folder (for example a mod's `.reds` or `.lua`), and press Deploy. **Expect:** the first question says "File 1 of 3" and has **Keep all 3 changed files** and **Put all 3 back** beside the usual two buttons; one of those answers all three with no more questions. Answering one by one still works, and the last file shows only the usual two. Run by script on 11-25 (the EDGEweb session, a scratch EDGEkit profile, a fake game folder, 0.34.2 at 922b22a), as expected in all three runs: Keep all 3 (one question, the edits kept and taken into the library), Put all 3 back (the library's bytes back), and one by one (file 2 offered "Keep all 2" and "Put all 2 back", file 3 only the usual two). The files were changed by replacing them: an edit in place goes through the hardlink into the library copy, and Deploy sees nothing changed. Waiting for the owner |
| 38 | **Nexus links after the forwarder fix** | 0.33.0 | On a PC where EDGEdeck held Nexus links with 0.32.0 or older: install the new build and reload. **Expect:** the log says the old PowerShell forwarder was replaced; `reg query HKCU\Software\Classes\nxm\shell\open\command /ve` shows `"...Code.exe" --open-url -- "vscode://edgemodders.edgedeck/nxm?url=%1"`. Then a **Mod manager download** on Nexus: the file lands in the library as before, with no console window |
| 37 | **EDGEmods links** | 0.33.0 (#16 part 1) | Reload EDGEdeck, then open `edgemods://install/street-cred/1.0.0` from the browser's address bar. **Expect:** the editor comes forward with "EDGEmods links need the EDGEmods extension" and Show the extension, which searches for `edgemodders.edgemods`. **EDGEdeck: EDGEmods: stop handling links**, then the same link: Windows no longer opens the editor; **EDGEmods: handle links** takes them back |
| 39 | **Row icons: Deploy, Check for updates, Update** | 0.34.0 | In the Mods view, point at a Nexus mod's row. **Expect:** icons for deploy, move up, move down, check for updates, update and switch version; a mod without a Nexus id has no update icons. Check for updates says up to date or offers Update; a mod with a newer file gets a green icon and "update ... available". Update downloads it in the mod's place after one question. Deploy on an off mod turns it on and deploys only it. Passed by the owner on 2026-11-23 with the test build |
| 40 | **Project re-sync keeps the game folder as it was** | 0.34.1 | Add a REDcode project whose `packed/r6/scripts/TestMod/test.reds` says `// v1`, and deploy. Replace that file with a new one saying `// v2` (delete and write, not an edit in place) and reload the window. **Expect:** the row says `changed, deploy again`; the library copy says `// v2`, the game's file still `// v1`. Deploy asks nothing and puts `// v2` in the game. Run by script on 11-26 (the EDGEweb session, 0.34.3 at a49c530): as expected. Before the deploy the library copy was a new file (1 link) and the game kept the old one; the log said "packed output changed, library copy refreshed (1 files)"; after it the game's file was linked to the new library copy. Waiting for the owner |
| 41 | **Unpacking after a background update** | 0.34.2 | On a PC without 7-Zip, with EDGEdeck running, rename `bin/7za.exe` in the EDGEdeck folder the editor loaded (what a background update does to the old version), then add a `.zip` mod. **Expect:** "EDGEdeck was updated while this window was open, and the old version's files are gone. Reload the window ..." with a **Reload window** button, and nothing added; after the file is back and the window reloaded, the same zip adds. Run by script on 11-26 (the EDGEweb session, 0.34.3 at a49c530): as expected. Waiting for the owner |
| 42 | **FOMOD messages for a mod without a version** | 0.34.3 | Add a FOMOD zip whose name has no version (for example `Plain Fomod.zip`), install it, then add the same file again and install. **Expect:** "Plain Fomod is installed again with the options picked. ..." with one space before "is"; one row. Run by script on 11-26 (the EDGEweb session, 0.34.3 at a49c530): as expected; the log said "Reinstalled Plain Fomod from its installer (2 files, archive, reds)". Waiting for the owner |
| 43 | **Files under r6 are placed** | 0.34.4 | Add a zip holding `r6/scripts/HUDPainter/HUDPainter.reds`, `r6/storages/HUDPainter/DEFAULT.json`, `r6/storages/RedscriptConfigFramework/RedFunctions.card.json`, `r6/somethingnew/Thing/data.json`, `r6/somethingnew/Thing/readme.txt` and `r6/cache/modded/x.redscripts`, then deploy; then remove it and deploy. **Expect:** 4 files added; "not placed" names only the `r6\cache` file; the readme skipped quietly; the deploy puts the four in the game and nothing in `r6\cache`; remove and deploy takes them out again. For the real case, HUD Painter from https://www.nexusmods.com/cyberpunk2077/mods/14935 places `r6\storages\HUDPainter\DEFAULT.json`. Run by script on 11-27 (the EDGEweb session, the released 0.34.4 vsix in a scratch EDGEkit 1.143.2 profile, a fake game folder): as expected, the log "Added R6 Storages Test (4 files, reds, other, config)", after the remove only `bin\x64\Cyberpunk2077.exe` and the manifest left. The real HUD Painter not run. Waiting for the owner |
| 44 | **Game label and the archive log** | 0.34.4 | Point `edgedeck.gamePath` at a game folder whose exe gives no version; add a mod whose `.archive` is not a real one. Then point it at an empty folder. **Expect:** the page's header and the status bar's tooltip say "Cyberpunk 2077, version unknown"; the log says "Could not look inside ..., so its conflicts are not shown. It may not be a game archive, or another program has it open. REDbridge said: ..."; with the empty folder, "EDGEdeck: game not found" and a click opens the folder picker. Run by script on 11-27 (the EDGEweb session, as test 43): as expected. Waiting for the owner |
| 45 | **Requirements of a framework, no sign-in** | 0.35.0 | Signed out of Nexus (**Nexus: sign out**), an empty library: point `edgedeck.libraryPath` at a new folder and reload; put it back and reload after tests 45 to 48. Do not deploy or Run game while the scratch library is in use: it would take your real mods out of the game (deploying again from your own library puts them back). **Get the frameworks** with only ArchiveXL ticked. Then ArchiveXL's right-click menu, **Check requirements**. **Expect:** "ArchiveXL needs a mod you don't have: RED4ext." with **Get it** and **Not now** (no Choose... for one); Get it adds RED4ext from GitHub, on, and the message offers Deploy; no sign-in asked. Check requirements again: "ArchiveXL has everything it needs." `requirements.json` in the library has 4198 and 2380. Run by script on 12-02 (the EDGEweb session, a vsix built at 33f6931 in a scratch EDGEkit profile, a scratch library, a fake game folder, signed out): as expected. Get it added RED4ext 1.31.1, on, and the toast said "ArchiveXL's requirements: RED4ext 1.31.1. Deploy to make it real." with Deploy now. Waiting for the owner |
| 46 | **needs 1 mod, the filter and the details** | 0.35.0 | An empty library, signed out: **Get the frameworks** with only ArchiveXL and Codeware ticked, then reload the window. **Expect:** both rows say `needs 1 mod` in red, first in the status (the Mods view's icon red too, even while the mod waits for a deploy; red since 2026-12-04, the owner's choice); on the EDGEdeck page the words are a link and **Needs mods 2** is a filter chip; ArchiveXL's details have a Needs list with RED4ext "not in the library". Then get RED4ext (Get the frameworks), turn it off and press ArchiveXL's `needs 1 mod` link: "ArchiveXL needs RED4ext, which is in the library but off." with **Turn it on**, which turns it on; both rows lose the status. Also: with the Needs mods filter on when the last need is solved, the table goes back to All. Run by script on 12-02 (the EDGEweb session, as test 45): as expected. Three findings beyond the steps, fixed on 12-03: the table stayed empty under a filter whose chip had gone, the loadout box counted the mods on as of the last reload, and the details' Added date was the UTC one. The fixes rerun by script on 12-03 (the EDGEweb session, a vsix built at c28ac68, a new scratch library, signed out): as expected. The page went back to All 2 within 5 s of RED4ext arriving; the loadout box followed each turn on or off at once, a new loadout read `0 on` and then `1 on` with the active one's count unchanged; at 23:47 EST (04:47 UTC the next day) the details said the local date, the same as the Added column. Also seen: in the side bar at its default width the status is cut off (the label's tooltip has it). The red run by script on 12-04 at 6032811 (the EDGEweb session, a scratch profile and library, a fake game folder): `needs 1 mod` first in both Mods view rows, their icons red while not deployed, the page's links red and **Needs mods 2**; as expected. The mod's name stays the theme's colour: the Mods view colours only the icon (VS Code cannot colour a row's name). On the page the red link sat under the status; since 12-05 (f16e92a) it is above it, first as in the Mods view, reread by script the same night (the EDGEweb session): "needs 1 mod" on the first line, "not deployed yet" under it; as expected. Waiting for the owner |
| 47 | **Requirements from Nexus, Premium** | 0.35.0 | A Premium account: a Mod manager download of AMM (https://www.nexusmods.com/cyberpunk2077/mods/790) into a library without its requirements. **Expect:** after the download, "AMM - Appearance Menu Mod needs N mods you don't have: ..." (RED4ext, ArchiveXL, Codeware, Cyber Engine Tweaks, Appearance Runtime Plugin, less what the library has); **Choose...** lists them ticked, frameworks "from GitHub", the plugin "from Nexus"; **Get them** downloads all without a click, the frameworks from GitHub, and one message lists what came in. Nothing deployed |
| 48 | **Requirements from Nexus, free account** | 0.35.0 | As 47 with a free account and EDGEdeck handling download links. **Expect:** the frameworks come from GitHub at once; then a notification "Requirements: 1 of 1: Appearance Runtime Plugin. Press "Mod manager download" on the page that opened." and its Nexus file page opens; the button brings it in and the notification ends. Again with two Nexus-only requirements: Cancel during the second leaves the first in the library and the message says which did not come in. With another program handling the links: a message says so and offers **Handle download links** |
| 49 | **Command line and assistants** | 0.35.0 | `edgedeck requirements 790` (and `--json`) on a scratch library (`--library`), and `edgedeck_requirements` from Claude Code. **Expect:** the tree of AMM's requirements, each "not in the library", "in the library, off" or "on", RED4ext under ArchiveXL and Codeware; `edgedeck requirements 10395` (NIGHT CITY ALIVE) lists CET and RED4ext as Nexus mods (the author linked them as outside), REDmod outside Nexus, and Phantom Liberty by the game folder; a made-up id says Nexus does not know it. The walk stops at a mod that is on, so with ArchiveXL and Codeware on, RED4ext shows only under the mods that are not (test 46's scratch library has them on); `edgedeck off` RED4ext there and it shows as "in the library, off". Run by script on 12-02 (the EDGEweb session, as test 45, the built `dist/mcp.js` with `--library` for MCP): as expected for 790, 10395 and 99999999, with `--json` and MCP alike. A fake game folder said "Phantom Liberty: not in this game folder"; with `archive\pc\ep1\dummy.archive` it said "in the game" and the summary dropped the sentence. Not exercised: an "in the library, off" line on the command line. The stop at a mod that is on, and the off line, run by script on 12-04 at 6032811 (the EDGEweb session): with ArchiveXL, Codeware and RED4ext on, nothing under ArchiveXL and Codeware and RED4ext only under Appearance Runtime Plugin; after `edgedeck off red4ext`, "RED4ext (Nexus 2380): in the library, off" and the summary added "RED4ext is in the library but off."; as expected. Waiting for the owner |
| 50 | **REDmod mods prepared after a deploy** | 0.35.0 (#18) | The game in a folder with a space (any Steam install), a REDmod mod on (for example EDGEquest Q2 from its project), the game closed: Deploy. **Expect:** the toast says "1 REDmod mod prepared"; the log's `redMod.exe deploy -root="...Cyberpunk 2077"` output says `Found mod "<name>"` and goes through Stage 5/5, with no "No root specified"; `r6\cache\modded\mods.json` lists the mod. Then the game with `-modded`: ArchiveXL's log loads the mod's `.xl` from `mods\<name>\archives`. Checked on 12-04 by this session against a scratch game root with spaces (EDGEdeck's own call with the real redMod.exe): it found the mod and ran all five stages; the old form said "No root specified" and "No mods found", as in all 59 of EDGEdeck's runs in the owner's REDmod log. Not run on the real game |
| 51 | **A project folder added as a folder** | 0.35.0 (#18) | **Add mod** > A folder, picking a folder that holds a `.cpmodproj` with `packed/`, `tests/` and a `.quest.yaml` beside it. **Expect:** it is added as the project (source project, files from `packed/` only), the same as **Add from REDcode project**; nothing from `tests/`, no `r6/tweaks` file. The same folder through `edgedeck add <folder>` says it "is a project" and installs its packed output. Smoke covers the command line. Run by script on 12-04 at 6032811 (the EDGEweb session, a copy of EDGEquest_Q2's project file with `packed\`, `tests\x.archive` and `story.quest.yaml`): the command line said the folder "is a project" and installed `archive/pc/mod/proj51.archive` only; in the editor, Add mod > A folder gave "EDGEquest_Q2 added from its project.", source project, the one packed file, nothing from `tests\` and no `r6/tweaks` file; as expected. Waiting for the owner |
| 52 | **Reveal in File Explorer wording** | 0.35.0 (#17) | Right-click a mod in the Mods view, and open the view's `...` menu. **Expect:** **Reveal in File Explorer** (the mod's library folder), **Reveal in File Explorer (Game Folder)** (deployed mods: its files in the game), and in the `...` menu **Reveal Library in File Explorer**; each opens File Explorer where it says. On the EDGEdeck page the row's folder button's tooltip says Reveal in File Explorer. Run by script on 12-04 at 6032811 (the EDGEweb session): the three names where expected; Reveal Library opened the library folder, a mod's Reveal in File Explorer its library folder, and (Game Folder) on a mod not deployed said "ArchiveXL is not in the game folder yet; deploy to put it there." and opened nothing; as expected. (Game Folder) on deployed mods run by script on 12-05 (the EDGEweb session, code as at a3a5af3, a scratch library, a fake game folder): a mod with one file opened its folder with the file selected; a mod whose files spread over `r6\scripts\B52` and its `sub` folder opened `r6\scripts\B52`; the tree's `r6/scripts` folder node opened `r6\scripts`, and each file node opened its own folder with the file selected; a mod turned off and deployed said "Mod A is not in the game folder: the mod is off." and opened nothing; as expected. The tree has one level of folder nodes (`r6/scripts`), with deeper folders as each file's label, by design since 0.13.0; the step as sent assumed a `sub` folder node. Waiting for the owner |
| 58 | **Official frameworks in place of your own build** | 0.37.1 | Your own library with the 2.51 fork builds of Codeware, ArchiveXL and TweakXL on, the game closed: **Get the frameworks**. **Expect:** those three say "your own build is on, <version> is out" and are ticked (RED4ext too while its 1.32.0 has no version); OK adds each from GitHub under its own name, at its newest release (on 12-15: Codeware 1.22.1, ArchiveXL 1.29.1, TweakXL 1.13.1), on and where the build was, and each build stays in the library, off; the message lists them "in place of" the builds. Deploy, then the game starts with them (RED4ext's log loads the three plugins). Get the frameworks again: all current, none ticked. The first step run by script on 12-15 at 5ec32d3 (the EDGEweb session, a TweakXL build of one file): as expected, "your own build is on, 1.13.1 is out", ticked; nothing downloaded. Waiting for the owner |
| 60 | **A mod turned off stays out** | 0.37.1 (the owner's choice, 2026-12-16) | A library with a mod that is off, and a hand copy of the same files in the game (for example `red4ext/plugins/Plug/Plug.dll` in both, with different contents), the game closed. Turn the mod on and **Deploy**; turn it off and **Deploy**; then **Undo deploy**. **Expect:** after the first deploy the mod's file is in the game and the hand copy in the library's `backup` folder; after the second neither is in the game, the message says "The older file placed by hand stays in the library, out of the game.", and the mod's row has no "not from EDGEdeck"; Undo deploy's question says 1 file goes back into the game, and then the hand copy is there again with its own contents. Look: after turning the mod off and deploying, does the message make clear where the old file is? Run by script on 12-16 at d9f919a (the EDGEweb session, a scratch library and a fake game folder): every step as expected. Seen and fixed after it: the hand copy's empty folder stayed in the game, Undo deploy asked to "Remove 0 deployed files", and the message said "The older 1 file". Waiting for the owner's answer to the Look |

### Test 30, step by step

1. On Nexus, press **Mod manager download** on a large file of a mod you don't have, then press it again at once. **Expect:** one "Downloading" notification and a notice `That file is already downloading.`; one "Opening" notification when it finishes; the mod added once. Remove it afterwards.
2. On the EDGEdeck page, with changes waiting, double-click **Deploy**. **Expect:** one deploy, and `A deploy is already under way.` if the second click landed while it ran.
3. Double-click **Run game**. **Expect:** one game starts; `The game is already starting.`
4. Press **Check updates** twice quickly. **Expect:** one check; `Already checking for updates.`

### Tests 23 to 28, step by step

**Free accounts are not hand-tested by the owner:** the owner's account is Premium, and Nexus's terms allow one account per person. What only a free account shows is covered this way: one download at a time and its `waiting: ... ahead` line (#9) by the smoke test's queue checks and abldvd's own use on a free account (PR #9); the update page that opens at the Mod manager download (#5) by abldvd's hand test on 0.30.0 (PR #5), merged unchanged. A free account's queued notifications, and the expired-link message, have not been seen for this build.

The four below use the test build in **every** VS Code window (the Checks run's `.vsix`, **Extensions > ... > Install from VSIX**, then reload each window). The log is **View > Output > EDGEdeck**.

**23. Downloads at once on Premium, speed shown** (the owner's Premium account)

1. Signed in with the Premium account (**EDGEdeck: Nexus: sign in**). The Set up strip must not show "Handle Nexus download links"; if it does, press it.
2. On Nexus, open three mods you don't have, each in its own tab, and press **Mod manager download** on a file in each, one right after the other. Pick files of a few MB or more, so they take a while.
3. **Expect:** all three start at once, with no `waiting` line, and each notification shows its progress as `12 of 70 MB · 1.4 MB/s · 42 s left`. The log has a `Downloaded ...` line for each.
4. Remove the three test mods afterwards.

**24. Vortex imports** (on a PC with Vortex)

Before you start: in Vortex, **Settings > Mods**, turn off **Enable mods when installed** and **Deploy mods when enabled**, and don't press Deploy in Vortex during the test (a Vortex deploy writes `vortex.deployment.json`, and EDGEdeck then stops deploying until you purge in Vortex). Remove any -KS- UV Texture Framework files EDGEdeck has from tests 16 to 19 (the page row's **Remove from Library**).

1. On https://www.nexusmods.com/cyberpunk2077/mods/3783?tab=files, use **Manual download** (Mod manager download goes to EDGEdeck now) for **1. UV Framework** and **Nanarc's Arm Tattoo Overlays**. The zips have newer-style names such as `UV Framework 3783 4.1 2026-...Z abc123.zip`.
2. Drag both zips onto Vortex's **Mods** tab and install them; leave them disabled. In Vortex's staging folder (**Settings > Mods > Mod Staging Folder**) each has a folder named like its zip.
3. In VS Code: **EDGEdeck: Import from Vortex** (point it at that folder if it asks), and tick the two. **Expect** in the list: clean names (`UV Framework`, no id, date or hash), the version beside each, and `Nexus 3783 · ... files · not deployed by Vortex` under each (`will be off` before 2026-12-04, when imported mods started arriving on).
4. On the EDGEdeck page, **expect** both to have a version and an active **Open on Nexus** button (the arrow icon). They may show as one mod with two versions; step 5 is what fixes that.
5. Press **Check updates**. **Expect:** a row **-KS- UV Texture Framework** with **UV Framework** and **Nanarc's Arm Tattoo Overlays** under it as two mods, each with its own box; neither is offered the other's file as an update, and neither is turned off. The log has `Nexus mod 3783 has files that are mods of their own; now separate: ...`.
6. Clean up: remove both in EDGEdeck and in Vortex; turn Vortex's two settings back on if you use them.

**26. Columns button**

1. Open the EDGEdeck page. **Columns** is at the right, above the table, next to **+ Section**. Hover each name in its list and each column heading: a 2 to 5 word tooltip.
2. Untick **Size** and **Status**. **Expect:** both columns go at once, and section rows and page rows still reach across the whole table.
3. Close the page and open it again, then **Developer: Reload Window**. **Expect:** still hidden.
4. Press **Largest first**. **Expect:** Size shows while it is on; in the Columns list Size stays unticked, with the tooltip "Shown while sorted". Press it again.
5. Hover a heading's right edge until a yellow line shows, and drag it wider. Tick **Status** again. **Expect:** the dragged width stays. Double-click the edge to go back to automatic widths.
6. Tick everything back on.

**27. Added, Updated and Newest update first**

1. Under **Columns**, tick **Added** and **Updated**. **Expect:** two date columns. Hover their headings: `First added to the library` and `Last updated in the library`. A mod with one version shows the same date in both; one you updated (another version in its Ver list) shows a later Updated.
2. In a REDcode project that EDGEdeck installed, pack it again (or **Install through EDGEdeck**). **Expect:** that mod's Updated becomes today; Added stays.
3. Untick both. Press **Newest update first**. **Expect:** the button lights up; one list without sections, the latest Updated on top; the Updated column shows while it is on; dragging a row does nothing.
4. Press **Largest first**. **Expect:** it lights up and Newest update first goes off. Press it again: sections back, both date columns hidden.

**28. Cancel a download** (Premium)

1. On Nexus, press **Mod manager download** on a large file (a few hundred MB) of a mod you don't have.
2. While it downloads, press **Cancel** on its notification. **Expect:** the notification goes; no error message; the log says `Download cancelled: <file> (<mod>)`; nothing new in the library; the file is not in the library's `downloads` folder (the page footer's "kept downloads" link).
3. Press **Mod manager download** on the same file again and let it finish. **Expect:** it downloads from the start and is added as usual. Remove it afterwards.

**29. A download over 2 GB** (the 12 GB mod from 11-10)

1. Press **Mod manager download** on the same file again. Its zip is still in the library's `downloads` folder from the run that failed, so it is not downloaded again.
2. **Expect:** the log says `... is already in downloads, not downloading again`, then (after a while: EDGEdeck reads 12 GB for the MD5, in the background) `Downloaded ... md5 <32 letters and digits>`, and the mod is added. No "greater than 2 GiB" error. Adding a mod this size takes a while: it is unpacked and copied into the library.
3. Remove it afterwards if you don't want it; its zip stays in `downloads` until you delete it there.

### Test 22, step by step

What it checks: before a deploy, an undo or a remove, EDGEdeck stops its own REDbridge (the archive scanner) and waits for it to exit, so it cannot hold an archive Windows needs to replace. It starts again only when the conflict scan meets an archive in `archive/pc/mod` it has not read yet; for archives it has read, the scan uses what it saved, and REDbridge stays off until it is needed. `REDbridge stopped` appears only when it was running. On the reporter's PC the scanner held `WeaponCharms.archive` and the deploy stopped with "in use, so Windows would not change it". The hold may not happen on every PC, so the test also checks the stop and the restart in the log.

**Before you start**

- The game is closed, and EDGEdeck (not Vortex) manages the game folder.
- REDbridge is installed: the EDGEdeck page's footer shows a green dot and `REDbridge 0.12...`. If it says "No REDbridge", use **Get REDbridge** there first.
- A mod with an `.archive` file in `archive/pc/mod` (its Kind shows `archive`) that has **two versions** in the library (its Ver cell is a list), deployed. That is the reported case: the old version's archive, hardlinked into the game, gets replaced. Frameworks such as ArchiveXL keep their archive under `red4ext/plugins`, which the scanner does not read, so they do not cover it. If no such mod has two versions, do B and C.
- Open the log: **View > Output**, then pick **EDGEdeck** in the list at the right of the panel.
- Optional: Task Manager, **Details** tab, sorted by name, to watch `REDbridge.exe`.

**A. Switch versions and deploy (the reported case)**

1. Open the EDGEdeck page and wait a few seconds. **Expect** in the log: `REDbridge 0.12... (WolvenKit ...) at ...`, then `Archive scan: <n> archives, ...`. `REDbridge.exe` is in Task Manager.
2. In the mod's Ver list, pick its other version. Press **Deploy**.
3. **Expect:** the deploy finishes with its usual message, and no "in use, so Windows would not change it" error. In the log, in this order: `REDbridge stopped, so it lets go of the archives it read`, then `Deployed (link): ...`, then `Archive scan: ...`. The version you picked has an archive the scanner has not read, so `REDbridge 0.12...` comes just before that scan line, and in Task Manager `REDbridge.exe` goes away during the deploy and comes back after it.
4. Pick the first version again and deploy. **Expect** the same, except that REDbridge may stay off: the scanner has read both versions' archives now.

**B. Turn a mod off and deploy**

1. Untick a deployed mod with an `.archive` file and press **Deploy**.
2. **Expect:** no error; `REDbridge stopped, ...` if REDbridge was running, then `Deployed (link): ...` and `Archive scan: ...`. REDbridge stays off here: the scan has nothing new to read.
3. Tick it again and deploy.

**C. Remove a mod**

1. Add any small mod with an `.archive` file (a spare download is fine) and wait for `Archive scan: ...` in the log, so the scanner has read it.
2. Press its **Remove from Library** button and confirm.
3. **Expect:** no error; its row goes at once; the log shows `REDbridge stopped, so it lets go of the archives it read`, then `Removed ...`, then the scan again. Its folder is gone from the library's `library` folder. (Step 1 is where REDbridge starts again: the new mod's archive is one it has not read, so `REDbridge 0.12...` comes before that scan.)

**Passed** when A, B and C give no "in use" error, the log shows `REDbridge stopped` before each change made while REDbridge was running, and REDbridge starts again whenever the scan has a new archive to read. **If an "in use" error appears:** note the file it names, whether `REDbridge.exe` was in Task Manager at that moment, and copy the EDGEdeck log from the step before.

### Tests 16 to 18, step by step

The page is -KS- UV Texture Framework (https://www.nexusmods.com/cyberpunk2077/mods/3783?tab=files): two main files, **1. UV Framework 4.1** and **2. (OPTIONAL) UV HQ Arms**, and optional files such as **Nanarc's Arm Tattoo Overlays**. Nothing here needs a deploy; don't deploy until the clean-up.

**16. The split** (do this first, while EDGEdeck 0.29.4 from the Marketplace is installed):

1. On the page's Files tab, press **Mod manager download** on **1. UV Framework 4.1**, then on **2. (OPTIONAL) UV HQ Arms**. 0.29.4 shows the bug: HQ Arms arrives as an older version of the framework, switched off, and the framework's version list shows 4.1 and 1.1.
2. Install the test build: in the Extensions view, **...** > **Install from VSIX...** > `dist\edgedeck-win32-x64-0.29.4.vsix` in the EDGEdeck repo (made by `npm run package`). It still says 0.29.4; that is expected. Then reload **every** VS Code window, or close all but one. Not F5: a Mod manager download goes to whichever window VS Code picks, and a window still running the old EDGEdeck takes the link with the old code (on 11-02 a window open since 11-01, on 0.29.2, added Gorilla Arms as a version of the framework while the F5 window showed the new rows). The `EDGEdeck <version> starting` line at the top of each window's EDGEdeck log says which code it runs.
3. Press **Check updates** on the EDGEdeck page.
4. **Expect:** a message that **-KS- UV Texture Framework: (OPTIONAL) UV HQ Arms** is now a mod of its own. The list has a row **-KS- UV Texture Framework** with two files under it: **UV Framework** 4.1 (on) and **(OPTIONAL) UV HQ Arms** 1.1 (off). Neither has a version list, and neither is offered an update.

**17. New downloads** (the test build installed):

1. Remove **(OPTIONAL) UV HQ Arms** (its remove icon), then press **Mod manager download** on it again on Nexus.
2. **Expect:** no "new version of" message. It arrives on, as a file under the page's row. The UV Framework file stays on.
3. In the Optional files section, press **Mod manager download** on **Nanarc's Arm Tattoo Overlays**. **Expect:** a third file under the page's row, 1.0, on.
4. Press **Mod manager download** on **1. UV Framework 4.1** again. **Expect:** "already in the library"; nothing is downloaded and the other files stay on.
5. Press the check icon on the page's row. **Expect:** all three up to date.

**18. The page's row** (the three files from test 17, all on):

1. Untick **(OPTIONAL) UV HQ Arms**. **Expect:** the page's box shows a dash, and its row says `3 files from one Nexus page, 2 on`.
2. Click the page's box. **Expect:** all three off.
3. Click it again. **Expect:** UV Framework and the tattoo overlays come back on; HQ Arms stays off.
4. Click the arrow before the page's name. **Expect:** its files fold away. Close the EDGEdeck page and open it again: still folded. Unfold it.
5. Type `hq arms` in the search box. **Expect:** the page's row and HQ Arms only. Clear the search.
6. On a file, press Move up and Move down. **Expect:** it trades places with the page's other files, and its Move up is greyed out at the top of the group. Drag a file onto a mod outside the group. **Expect:** no drop line; nothing moves.
7. Drag the page's row below another mod. **Expect:** all three files move together. Use the page's section button to put it in a section of yours. **Expect:** all three files go there.
8. In the Mods view (the sidebar): the same page row with its three files under it. Its box does what step 2 and 3 did.
9. Click **(OPTIONAL) UV HQ Arms**. **Expect:** the detail panel says it is one of 3 files from the Nexus page -KS- UV Texture Framework, and names the other two.
10. **Clean up:** remove the three files, and the section if you made one. Reinstall EDGEdeck from the Marketplace if you want to leave the test build.
