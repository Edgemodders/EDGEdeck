// Facts about the game install: its version, read from the executable's version resource.

import { execFile, execFileSync } from "node:child_process";
import fs from "./fsx";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import { peProductVersion } from "./peVersion";

const run = promisify(execFile);

export function gameExe(gamePath: string): string {
  return path.join(gamePath, "bin", "x64", "Cyberpunk2077.exe");
}

/**
 * Whether Cyberpunk 2077 is running. The game keeps mod files open, so Windows refuses to replace
 * or delete them until it quits (a deploy then fails with EPERM). Any copy of the game counts.
 */
export function gameRunning(): boolean {
  if (process.platform !== "win32") {
    // Under Proton the game's process carries the exe's name (#21, L5). pgrep exits 0 when something matches.
    try {
      execFileSync("pgrep", ["-f", "Cyberpunk2077\\.exe"], { stdio: "ignore", timeout: 5000 });
      return true;
    } catch {
      return false;
    }
  }
  try {
    const out = execFileSync("tasklist", ["/FI", "IMAGENAME eq Cyberpunk2077.exe", "/NH", "/FO", "CSV"], { encoding: "utf8", windowsHide: true, timeout: 5000 });
    return /cyberpunk2077\.exe/i.test(out);
  } catch {
    return false;
  }
}

/**
 * How Run game starts the game: through Steam when the game sits in a Steam library (or `how` says
 * steam), else the exe. Always with -modded, which loads REDmod mods and is harmless without any.
 */
export function launchTarget(gamePath: string, how: "auto" | "steam" | "exe"): { kind: "steam"; url: string } | { kind: "exe"; exe: string; args: string[] } {
  const steam = how === "steam" || (how === "auto" && /[\\/]steamapps[\\/]common[\\/]/i.test(gamePath));
  if (steam) return { kind: "steam", url: "steam://run/1091500//-modded/" };
  return { kind: "exe", exe: gameExe(gamePath), args: ["-modded"] };
}

/**
 * The environment for a program started for the player (Run game's exe route): VS Code's extension
 * host runs with ELECTRON_RUN_AS_NODE, which the game would pass on to every program it starts, and
 * an Electron app (REDnode's overlay host) then runs as plain Node and exits (EDGEdeck #12).
 */
export function playerEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = { ...base };
  for (const k of Object.keys(env)) if (k.toUpperCase() === "ELECTRON_RUN_AS_NODE") delete env[k];
  return env;
}

export function isGameFolder(gamePath: string): boolean {
  return !!gamePath && fs.existsSync(gameExe(gamePath));
}

/** A registry string value, or undefined. */
function regValue(key: string, name: string): string | undefined {
  try {
    const out = execFileSync("reg.exe", ["query", key, "/v", name], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    const m = new RegExp(`${name}\\s+REG_\\w+\\s+(.+)`).exec(out);
    return m?.[1].trim();
  } catch {
    return undefined;
  }
}

/** Every Steam library folder, from steamapps/libraryfolders.vdf. */
export function steamLibraries(): string[] {
  const windows = process.platform === "win32";
  const roots = windows
    ? [regValue("HKCU\\Software\\Valve\\Steam", "SteamPath"), regValue("HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam", "InstallPath"), "C:\\Program Files (x86)\\Steam"].filter((r): r is string => !!r).map((r) => r.replace(/\//g, "\\"))
    : linuxSteamRoots(process.env.HOME || os.homedir());
  const libs = new Set<string>();
  for (const r of roots) {
    const vdf = path.join(r, "steamapps", "libraryfolders.vdf");
    if (!windows && !fs.existsSync(vdf)) continue;
    libs.add(r);
    if (!fs.existsSync(vdf)) continue;
    for (const p of libraryPaths(fs.readFileSync(vdf, "utf8"), windows)) libs.add(p);
  }
  return [...libs];
}

/**
 * Where Steam lives on Linux (#21, L3): the native install (~/.local/share/Steam, with the ~/.steam links to it) and
 * Flatpak Steam's folder, which the owner's laptop uses. Only folders with a libraryfolders.vdf count.
 */
export function linuxSteamRoots(home: string): string[] {
  return [
    path.posix.join(home, ".local", "share", "Steam"),
    path.posix.join(home, ".steam", "steam"),
    path.posix.join(home, ".steam", "root"),
    path.posix.join(home, ".var", "app", "com.valvesoftware.Steam", ".local", "share", "Steam"),
  ];
}

/** The library folders a libraryfolders.vdf names; on Windows its paths are written with doubled backslashes. */
export function libraryPaths(vdf: string, windows = process.platform === "win32"): string[] {
  return [...vdf.matchAll(/"path"\s+"([^"]+)"/g)].map((m) => (windows ? m[1].replace(/\\\\/g, "\\") : m[1]));
}

/** Where Cyberpunk 2077 is installed: Steam libraries, GOG, Epic, the Steam default. */
export function findGame(): string | undefined {
  const steam = steamLibraries().map((l) => path.join(l, "steamapps", "common", "Cyberpunk 2077"));
  // GOG and Epic on Linux (Heroic, Lutris): later, only if asked (the owner's decision, 2026-12-30).
  if (process.platform !== "win32") return steam.find(isGameFolder);
  const candidates = [
    ...steam,
    regValue("HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\1423049311", "path"),
    path.join(process.env.ProgramFiles ?? "C:\\Program Files", "Epic Games", "Cyberpunk 2077"),
    path.join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "GOG Galaxy", "Games", "Cyberpunk 2077"),
  ].filter((c): c is string => !!c);
  return candidates.find(isGameFolder);
}

/**
 * The product version of Cyberpunk2077.exe, for example "2.31", or undefined when unreadable. Read from the exe's
 * version resource in JavaScript (peVersion.ts); PowerShell only on Windows, when that finds none.
 */
export async function gameVersion(gamePath: string): Promise<string | undefined> {
  const exe = gameExe(gamePath);
  if (!fs.existsSync(exe)) return undefined;
  const read = peProductVersion(exe);
  if (read || process.platform !== "win32") return read;
  try {
    const { stdout } = await run(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", `(Get-Item -LiteralPath '${exe.replace(/'/g, "''")}').VersionInfo.ProductVersion`],
      { windowsHide: true, timeout: 15000 },
    );
    const v = stdout.trim();
    return v || undefined;
  } catch {
    return undefined;
  }
}
