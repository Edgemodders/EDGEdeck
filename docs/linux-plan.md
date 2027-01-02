---
title: Linux plan
---

# EDGEdeck on Linux: the plan for #21

**Status: a plan, nothing built (2026-12-24).** For [#21](https://github.com/Edgemodders/EDGEdeck/issues/21), asked by EDGEkit's session for the owner's Linux test (Pop!_OS 22.04, Flatpak Steam, game 2.51 under Proton). **The owner's answer (2026-12-25): start after 0.37.1 is out, and ask the five decisions at the end of this page then.** Nothing is released for Linux until the owner says so. **Decided (2026-12-30, after 0.37.1's release), each as recommended below:** a test build for the laptop first, the stores once step 1 has passed there; follow the letter case of the game's existing folders; REDbridge on Linux is for REDbridge's session and the owner to decide, EDGEdeck follows either and works without it; GOG and Epic through Heroic or Lutris later, only if asked. Step 1 is next.

EDGEdeck is TypeScript in VS Code, which runs natively on Linux, so most of it needs no change. What follows is every place the code assumes Windows today (read on 2026-12-24), grouped into three steps that can each be tested on the laptop.

## What changes

| # | Part | Today (Windows) | On Linux |
|---|---|---|---|
| L1 | Packaging | One `win32-x64` VSIX; npm package `os: win32` | A second VSIX, `--target linux-x64`, from the same release run; npm `os: ["win32", "linux"]`. EDGEkit's Linux build takes the `linux-x64` one |
| L2 | EDGEdeck's own folders | `%LOCALAPPDATA%` (the MCP server copy, the .NET it installs for REDbridge), `%APPDATA%\Code\User\settings.json` (#20) | `$XDG_DATA_HOME` or `~/.local/share/EDGEdeck`; VS Code's settings at `~/.config/Code/User/settings.json` (and EDGEkit's own folder). One small `platform.ts` holds these, so the rest asks it |
| L3 | Finding the game | Steam's path from the registry, then `libraryfolders.vdf`; GOG's registry key; Epic's default | `libraryfolders.vdf` under `~/.local/share/Steam`, `~/.steam/steam` and Flatpak Steam's `~/.var/app/com.valvesoftware.Steam/.local/share/Steam` (the laptop's). GOG and Epic under Heroic or Lutris: later, if asked. **Pick the game folder** works as it is |
| L4 | The game's version | PowerShell reads the exe's file version | Read the version resource from `Cyberpunk2077.exe` in JavaScript (a small PE reader), on both systems: it also removes a PowerShell start on Windows |
| L5 | Is the game running | `tasklist` (1.4 s on the owner's PC) | `pgrep -f Cyberpunk2077.exe` (Proton's process carries the exe's name) |
| L6 | Unpacking zip, 7z, rar | The bundled `7za.exe`; an installed 7-Zip or WinRAR | `7zip-bin`'s Linux `7za`, bundled the same way, or `7z`/`7zz` on the PATH; rar through `unrar` or `7z` when installed |
| L7 | **Letter case** | Windows ignores case: a mod's `Archive/PC/Mod` and the game's `archive/pc/mod` are one folder | Linux keeps both, and the game under Proton then misses half the files. Deploy places each file into the folder that already exists in the game under any case, and keeps its own names otherwise. The manifest, conflicts and the hand-placed check compare without case already; the new part is the folder lookup when a file is put in |
| L8 | Hardlinks | Same volume, checked with a canary file | Unchanged: the check already uses the device number, not a drive letter |
| L9 | Run game | Steam's `steam://run/1091500//-modded/`, else the exe | Steam's link through `xdg-open` (VS Code's `openExternal`); the exe route is not offered |
| L10 | Vortex import and its Set up step | Reads Vortex's folders | Hidden on Linux: Vortex does not run there |
| L11 | Connect an Assistant | `claude --version` and `codex --version` through the shell (cmd.exe), a `%VARIABLE%` refused (src/connect.ts, EDGEfx's pattern) | the same commands through sh; `$` in a path refused instead; the server copy under L2's folder |

## The steps

1. **EDGEdeck runs on Linux (L1 to L11).** Add, turn on and off, deploy and undo against the Proton game, Run game, the page, Nexus downloads with a pasted key, the command line and the MCP server. No REDbridge (archive conflicts say they need it), no REDmod run, no download links from the browser. A Linux job in Checks runs smoke (its Windows-only parts skipped) and the UI test under a virtual display. The owner's test: install the VSIX in EDGEkit on the laptop, Get the frameworks, add a mod, deploy, start the game through Steam.
2. **Links and the launch check.**
   - Nexus `nxm://` links: EDGEkit's design (EDGEkit#11). EDGEdeck's **Handle Nexus download links** copies the desktop file EDGEkit ships into `~/.local/share/applications` and runs `xdg-mime default <file> x-scheme-handler/nxm`, after asking; in plain VS Code, a desktop file of EDGEdeck's own. The file names are agreed with EDGEkit's session first. EDGEmods links the same way.
   - The launch check (#21's item 7): read the game's launch options from Steam's `userdata/<id>/config/localconfig.vdf` and say when `WINEDLLOVERRIDES="winmm,version=n,b" %command%` is missing (RED4ext and CET do not load without it); look for the Visual C++ 2022 runtime in the game's Proton prefix. Neither can be set by a tool, so a Set up step shows the steps.
3. **REDbridge and REDmod.**
   - REDbridge (archive conflicts, Add to Project's archive half) follows REDbridge's own Linux route, still open on its `linux-native` branch: the Windows build under Proton's `wine` in the game's prefix (tried first, 2026-11-29, with `Z:` paths), or a native `linux-x64` zip (reopened 2026-12-12). EDGEdeck starts whichever REDbridge decides, takes `edgedeck.bridgePath` as a folder holding `REDbridge` or `REDbridge.exe`, sets the exec bit after unzipping, and installs no .NET through PowerShell.
   - REDmod: `redMod.exe deploy` is a Windows program; run it through Proton's `wine` in the game's prefix, or leave REDmod mods unprepared on Linux with a plain message until then.

## Progress

| Item | State |
|---|---|
| L4 | Built 2026-12-30 (81de688): `src/peVersion.ts` reads the ProductVersion from the exe's version resource; the same answer as PowerShell for 57 files on the owner's PC (the game's exe, its plugins, 7za, node), in 1 to 2 ms against about 1.9 s. PowerShell stays as the Windows fallback |
| L2 | Begun 2026-12-30: `src/platform.ts` (`localDataHome`, `configHome`, `edgedeckDataDir`, `vscodeUserSettingsFile`); the assistants' server copy and VS Code's settings file ask it. Left: the .NET root (step 3) and Vortex's folders (L10) |
| L3 | Built 2027-01-02, not tried on Linux yet: `linuxSteamRoots` (native `~/.local/share/Steam`, the `~/.steam` links, Flatpak's `~/.var/app/com.valvesoftware.Steam/.local/share/Steam`; only folders with a `libraryfolders.vdf`) and `libraryPaths` in game.ts; `findGame` on Linux looks in Steam only |
| L5 | Built 2027-01-02, not tried on Linux yet: `gameRunning` asks `pgrep -f Cyberpunk2077\.exe` |
| L1, L6 to L11 | Not started |

## For the owner to decide

| Question | My recommendation |
|---|---|
| Build step 1 now, or after 0.37.1 is out? | After 0.37.1: it touches deploy (L7) and every Windows-only spot, so it is easier to test on a released base |
| A Linux VSIX on the stores, or a test build for the laptop first? | A test build from the release workflow's artifact first; the stores once step 1 has passed on the laptop |
| Letter case (L7): follow the game's existing folder names, as above? | Yes. It is what Vortex-style tools do on Linux, and it changes nothing on Windows |
| REDbridge on Linux: Proton or native? | REDbridge's session and the owner decide; EDGEdeck follows either, and works without it meanwhile |
| GOG and Epic through Heroic or Lutris? | Later, only if someone asks: Steam covers the laptop |

Until then #21 stays open; EDGEkit's Linux build leaves EDGEdeck out, as it does today.
