// EDGEdeck's own settings as VS Code's user settings hold them, for the command line and the MCP
// server when they get no --library or --game (#20: Codex starts the server with no arguments).
// Only VS Code's own folder is read, as redcode-mcp does; EDGEkit, Insiders and VSCodium keep
// theirs elsewhere. EDGEDECK_VSCODE_SETTINGS names another file (the tests use it).

import fs from "./fsx";
import * as path from "node:path";

export function vscodeSettingsFile(): string | undefined {
  const override = process.env.EDGEDECK_VSCODE_SETTINGS?.trim();
  if (override) return override;
  const appData = process.env.APPDATA;
  return appData ? path.join(appData, "Code", "User", "settings.json") : undefined;
}

/** JSONC to JSON: drops // and block comments outside strings, and commas before } or ]. */
export function stripJsonc(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? text.length : end + 2;
    } else {
      out += c;
      i++;
    }
  }
  return dropTrailingCommas(out);
}

/** Drops a comma whose next non-space character is } or ]; strings are left alone. */
function dropTrailingCommas(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === ",") {
      const next = text.slice(i + 1).match(/^\s*(.)/)?.[1];
      if (next !== "}" && next !== "]") out += c;
    } else out += c;
  }
  return out;
}

/** A string setting, trimmed; empty, missing, another type or an unreadable file all count as unset. */
export function vscodeSetting(key: string, file = vscodeSettingsFile()): string | undefined {
  if (!file) return undefined;
  try {
    const all = JSON.parse(stripJsonc(fs.readFileSync(file, "utf8").replace(/^﻿/, ""))) as Record<string, unknown>;
    const value = all?.[key];
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}
