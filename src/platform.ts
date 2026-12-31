// Where EDGEdeck's own folders are on each system (#21, L2). Windows: %LOCALAPPDATA% and %APPDATA%. Linux: the XDG
// folders ($XDG_DATA_HOME, else ~/.local/share; $XDG_CONFIG_HOME, else ~/.config). The rest of EDGEdeck asks here.
// No VS Code imports: the command line and the MCP server use it too.

import * as os from "node:os";
import * as path from "node:path";

export const isWindows = process.platform === "win32";

/** Programs' local data: %LOCALAPPDATA%, or $XDG_DATA_HOME / ~/.local/share. */
export function localDataHome(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  if (platform === "win32") return env.LOCALAPPDATA || path.win32.join(env.USERPROFILE || os.homedir(), "AppData", "Local");
  return env.XDG_DATA_HOME || path.posix.join(env.HOME || os.homedir(), ".local", "share");
}

/** Programs' settings: %APPDATA%, or $XDG_CONFIG_HOME / ~/.config (where VS Code keeps its user settings on Linux). */
export function configHome(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  if (platform === "win32") return env.APPDATA || path.win32.join(env.USERPROFILE || os.homedir(), "AppData", "Roaming");
  return env.XDG_CONFIG_HOME || path.posix.join(env.HOME || os.homedir(), ".config");
}

/** EDGEdeck's own folder outside the editor: the assistants' server copy and its 7-Zip. */
export function edgedeckDataDir(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  return (platform === "win32" ? path.win32 : path.posix).join(localDataHome(env, platform), "EDGEdeck");
}

/** VS Code's user settings.json (VS Code itself, not EDGEkit, Insiders or VSCodium). */
export function vscodeUserSettingsFile(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  return (platform === "win32" ? path.win32 : path.posix).join(configHome(env, platform), "Code", "User", "settings.json");
}
