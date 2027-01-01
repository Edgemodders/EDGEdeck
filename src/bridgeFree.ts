// Answers REDcode's Stop REDbridge (#24): REDcode asks every program with a REDbridge of its own to end it while it is
// not using it, since each holds about 1 GB. The protocol is REDcode's (its docs/api.md, "Stop REDbridge"; its
// extensions/redcode/src/bridgeRest.ts, MIT, whose answerFree this follows): the one that asks makes the folder
// free\<id> in %LOCALAPPDATA%\REDcode and writes free-request.json there; each answers in that folder. No VS Code imports.

import type { FSWatcher } from "node:fs";
import fs from "./fsx";
import * as path from "node:path";
import type { BridgeClient } from "./bridgeClient";
import { localDataHome } from "./platform";

export interface FreeRequest {
  id: string;
  at: string;
  /** The process that asks. */
  pid: number;
}

export interface FreeAnswer {
  /** REDbridge's process id. */
  pid: number;
  tool: "EDGEdeck";
  /** The window's workspace name. */
  where?: string;
  result: "freed" | "busy";
}

/** %LOCALAPPDATA%\REDcode, where REDcode's windows and tools meet (EDGEDECK_REDCODE_STATE for tests). */
export function redcodeStateDir(): string {
  return process.env.EDGEDECK_REDCODE_STATE || path.join(localDataHome(), "REDcode");
}

/** Keep a REDbridge used this short a time ago: it is likely in the middle of a longer job (REDcode's rule). */
const QuietMs = 5000;

/** Reads one request and answers it when it is new, recent and this window's REDbridge runs. Returns the answer written. */
export function answerRequest(dir: string, client: BridgeClient | undefined, where: string | undefined, seen: Set<string>, now = Date.now()): FreeAnswer | undefined {
  let request: FreeRequest;
  try {
    request = JSON.parse(fs.readFileSync(path.join(dir, "free-request.json"), "utf8")) as FreeRequest;
  } catch {
    return undefined;
  }
  if (typeof request.id !== "string" || !/^[\w-]+$/.test(request.id) || seen.has(request.id)) return undefined;
  seen.add(request.id);
  const at = Date.parse(request.at);
  if (isNaN(at) || Math.abs(now - at) > 10_000) return undefined;
  const pid = client?.pid;
  if (!client || pid === undefined) return undefined;
  const result = client.free(QuietMs);
  if (result === "off") return undefined;
  const answer: FreeAnswer = { pid, tool: "EDGEdeck", where, result };
  const answers = path.join(dir, "free", request.id);
  // The folder is the asker's: gone means it stopped waiting, so write nothing.
  if (!fs.existsSync(answers)) return answer;
  try {
    const file = path.join(answers, `${pid}.json`);
    const part = `${file}.${process.pid}.part`;
    fs.writeFileSync(part, JSON.stringify(answer));
    fs.renameSync(part, file);
  } catch {
    // The one that asked has gone.
  }
  return answer;
}

/** Watches REDcode's folder for a Stop REDbridge request while the extension runs. */
export function answerFree(client: () => BridgeClient | undefined, where: () => string | undefined, onAnswer?: (a: FreeAnswer) => void): { dispose(): void } {
  const dir = redcodeStateDir();
  const seen = new Set<string>();
  let watcher: FSWatcher | undefined;
  try {
    fs.mkdirSync(dir, { recursive: true });
    watcher = fs.watch(dir, (_event, file) => {
      if (file && String(file).toLowerCase() !== "free-request.json") return;
      setTimeout(() => {
        const a = answerRequest(dir, client(), where(), seen);
        if (a) onAnswer?.(a);
      }, 50);
    });
    watcher.on("error", () => undefined);
    watcher.unref();
  } catch {
    // No watch: this REDbridge ends after its idle time only.
  }
  return { dispose: () => watcher?.close() };
}
