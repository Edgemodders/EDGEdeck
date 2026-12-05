// REDmod packages (the game's own mod format under mods/) need the game's redMod.exe to compile
// them into r6/cache/modded before a launch with -modded. EDGEdeck runs it after a deploy when any
// enabled mod is a REDmod package, in list order.

import { spawn } from "node:child_process";
import fs from "./fsx";
import * as path from "node:path";
import { readManifest } from "./deploy";
import type { Library } from "./library";

export function redModExe(gamePath: string): string {
  return path.join(gamePath, "tools", "redmod", "bin", "redMod.exe");
}

/** REDmod package folder names the enabled mods deploy, in list order. */
export function enabledRedmodPackages(lib: Library): string[] {
  const names: string[] = [];
  for (const mod of lib.mods) {
    if (!mod.enabled) continue;
    for (const f of mod.files) {
      const m = /^mods\/([^/]+)\//i.exec(f);
      if (m && !names.includes(m[1])) names.push(m[1]);
    }
  }
  return names;
}

/** REDmod package folder names in the game by the manifest, in list order: what one mod's deploy compiles. */
export function deployedRedmodPackages(lib: Library, gamePath: string): string[] {
  const inGame = new Set((readManifest(gamePath)?.files ?? []).map((e) => /^mods\/([^/]+)\//i.exec(e.path)?.[1]).filter((n): n is string => !!n));
  const names: string[] = [];
  for (const mod of lib.mods) {
    for (const f of mod.files) {
      const m = /^mods\/([^/]+)\//i.exec(f);
      if (m && inGame.has(m[1]) && !names.includes(m[1])) names.push(m[1]);
    }
  }
  return names;
}

export interface RedmodResult {
  ran: boolean;
  packages: string[];
  output: string;
}

/**
 * Writes the mod list and runs `redMod.exe deploy`. Skips when there is nothing to deploy or no tool.
 * `packages` defaults to the enabled mods' packages (a full deploy).
 */
export async function deployRedmod(lib: Library, gamePath: string, log?: (line: string) => void, packages = enabledRedmodPackages(lib)): Promise<RedmodResult> {
  const exe = redModExe(gamePath);
  if (!packages.length) return { ran: false, packages, output: "no REDmod packages enabled" };
  if (!fs.existsSync(exe)) return { ran: false, packages, output: `redMod.exe not found at ${exe}; the REDmod tools are a free DLC on the game's store page` };
  const listFile = path.join(lib.root, "redmod-modlist.txt");
  fs.writeFileSync(listFile, packages.join("\r\n") + "\r\n");
  const args = redmodArgs(gamePath, listFile);
  log?.(`redMod.exe ${args.join(" ")}`);
  const { code, output } = await runVerbatim(exe, args, path.dirname(exe));
  for (const line of output.split(/\r?\n/)) if (line.trim()) log?.(`  ${line}`);
  if (code !== 0) throw new Error(`REDmod deploy failed: ${output.split(/\r?\n/).filter((l) => l.trim()).slice(-3).join(" ")}`);
  // redMod.exe says it succeeded when it found nothing, for example when it could not read -root.
  if (/No root specified|No mods found/i.test(output)) {
    return { ran: false, packages, output: `REDmod found none of them (it said "${/No root specified[^\r\n]*|No mods found[^\r\n]*/i.exec(output)![0].trim()}"); the log has its output` };
  }
  return { ran: true, packages, output };
}

/**
 * redMod.exe's arguments, each value in quotes after its `=`. redMod.exe does not read an argument
 * quoted whole ("-root=C:\...\Cyberpunk 2077", what Node writes for a value with a space): it falls
 * back to its own folder as the root and finds no mods (#18). Windows paths cannot hold a quote.
 */
export function redmodArgs(gamePath: string, listFile: string): string[] {
  return ["deploy", `-root="${gamePath}"`, `-modlist="${listFile}"`, `-rttiSchemaPath="${path.join(gamePath, "tools", "redmod", "metadata.json")}"`];
}

/** Runs `exe` with `args` written into the command line as they are (no quoting by Node). */
function runVerbatim(exe: string, args: string[], cwd: string): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { cwd, windowsHide: true, windowsVerbatimArguments: true, argv0: `"${exe}"` });
    const chunks: Buffer[] = [];
    child.stdout.on("data", (d: Buffer) => chunks.push(d));
    child.stderr.on("data", (d: Buffer) => chunks.push(d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, output: Buffer.concat(chunks).toString("utf8").trim() }));
  });
}
