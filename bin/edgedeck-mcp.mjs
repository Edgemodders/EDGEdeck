#!/usr/bin/env node
// EDGEdeck's MCP server on its own, for assistants and plugins: the same server as `edgedeck mcp` and
// the one the extension registers in VS Code, over stdio.
//
//   edgedeck-mcp [--library <folder>] [--game <folder>]
//
// Without --library, the library is the setting edgedeck.libraryPath in VS Code's user settings
// (%APPDATA%\Code\User\settings.json), else %USERPROFILE%\EDGEdeck. Without --game, the game is the
// setting edgedeck.gamePath, else the library's remembered game, else found through Steam, GOG or Epic.
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
createRequire(import.meta.url)(path.join(root, "dist", "mcp.js"));
