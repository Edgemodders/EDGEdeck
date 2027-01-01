// A small client for REDbridge, used only to look inside .archive files for conflicts. Spawns the
// bridge without a game (fast, light) and speaks JSON-RPC 2.0 over its stdio. REDbridge is GPL-3.0
// and lives in its own repository; the only contract with it is this protocol.

import { spawn, type ChildProcess } from "node:child_process";
import fs from "./fsx";
import * as path from "node:path";
import * as readline from "node:readline";
import { createMessageConnection, StreamMessageReader, StreamMessageWriter, type MessageConnection } from "vscode-jsonrpc/node";

export interface BridgeInfo {
  version: string;
  wolvenKit: string;
  gameDir: string | null;
  gameLoaded: boolean;
}

export interface ArchiveFile {
  /** Resource hash as a decimal string. */
  hash: string;
  name: string;
  size: number;
  archive: string;
}

export interface ModArchiveInfo {
  path: string;
  name: string;
  files: number;
  items: ArchiveFile[];
}

/** The oldest bridge with archive.openMod. */
export const MinBridgeVersion = "0.4.0";

/** How long EDGEdeck's REDbridge may sit without a call before it is ended: an idle one holds about 1 GB, one per editor window. */
export const BridgeIdleMs = 5 * 60_000;

export class BridgeClient {
  private process: ChildProcess | undefined;
  private connection: MessageConnection | undefined;
  private calls = 0;
  private lastCall = 0;
  private idle: NodeJS.Timeout | undefined;
  readonly log: string[] = [];
  /**
   * Called after the bridge ended to free its memory: after its idle time, or when REDcode's Stop REDbridge asked
   * (`free`). `running` is false then, and the owner starts a new one when needed.
   */
  onEnd: ((why: "idle" | "asked") => void) | undefined;

  readonly dotnetRoot: string | undefined;

  /** `idleMs` ends the process after that long without a call (0: never), which also lets go of the archives it read. */
  constructor(
    readonly exe: string,
    dotnetRoot?: string,
    readonly idleMs = 0,
  ) {
    this.dotnetRoot = dotnetRoot || defaultDotnetRoot();
  }

  get running(): boolean {
    return this.process !== undefined && this.process.exitCode === null;
  }

  /** The process id while it runs. */
  get pid(): number | undefined {
    return this.running ? this.process!.pid : undefined;
  }

  /**
   * Ends the process now to free its memory, as the idle time does (REDcode's Stop REDbridge, #24). Kept while a call
   * runs or ended less than `quietMs` ago ("busy"); "off" when none runs.
   */
  free(quietMs = 0): "freed" | "off" | "busy" {
    if (!this.running) return "off";
    if (this.calls > 0 || Date.now() - this.lastCall < quietMs) return "busy";
    void this.stop();
    this.onEnd?.("asked");
    return "freed";
  }

  start(): void {
    if (this.running) return;
    const env = { ...process.env };
    if (this.dotnetRoot) env.DOTNET_ROOT = this.dotnetRoot;
    const child = spawn(this.exe, [], { env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    this.process = child;
    readline.createInterface({ input: child.stderr! }).on("line", (line) => this.log.push(line));
    child.on("error", () => this.dispose());
    child.on("exit", () => this.dispose());
    const connection = createMessageConnection(new StreamMessageReader(child.stdout!), new StreamMessageWriter(child.stdin!));
    connection.listen();
    this.connection = connection;
  }

  /**
   * Ends the bridge. The promise settles once the process has exited (or after `waitMs`), which is
   * when Windows lets go of the archives it had open.
   */
  stop(waitMs = 5000): Promise<void> {
    clearTimeout(this.idle);
    this.dispose();
    const child = this.process;
    this.process = undefined;
    if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
    const exited = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, waitMs);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
    child.kill();
    return exited;
  }

  private dispose(): void {
    this.connection?.dispose();
    this.connection = undefined;
  }

  private async call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (!this.connection) throw new Error("The bridge is not running.");
    this.calls++;
    clearTimeout(this.idle);
    try {
      return await this.connection.sendRequest<T>(method, params);
    } finally {
      this.calls--;
      this.lastCall = Date.now();
      this.rest();
    }
  }

  /** Counts the idle time from now; a call under way keeps the bridge. */
  private rest(): void {
    clearTimeout(this.idle);
    if (!this.idleMs || this.calls > 0 || !this.running) return;
    this.idle = setTimeout(() => {
      if (this.calls > 0 || !this.running) return;
      void this.stop();
      this.onEnd?.("idle");
    }, this.idleMs);
    this.idle.unref?.();
  }

  info(): Promise<BridgeInfo> {
    return this.call("bridge.info");
  }

  openMod(file: string): Promise<ModArchiveInfo> {
    return this.call("archive.openMod", { path: file });
  }
}

/** Finds REDbridge.exe: a configured file or folder, a sibling REDbridge checkout, or PATH. */
export function findBridge(configured: string, extensionRoot: string): string | undefined {
  const isFile = (p: string) => {
    try {
      return fs.statSync(p).isFile();
    } catch {
      return false;
    }
  };
  if (configured) {
    if (isFile(configured)) return configured;
    const inFolder = path.join(configured, "REDbridge.exe");
    return isFile(inFolder) ? inFolder : undefined;
  }
  const candidates = [
    path.join(extensionRoot, "bridge", "REDbridge.exe"),
    path.join(extensionRoot, "..", "REDbridge", "src", "REDbridge", "bin", "Release", "net10.0", "REDbridge.exe"),
    ...(process.env.PATH ?? "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, "REDbridge.exe")),
  ];
  return candidates.find(isFile);
}

/**
 * Where a per-user .NET 10 runtime lives when there is one, for the bridge process only. REDbridge
 * needs .NET 10; a machine-wide install may have only older runtimes. The variable is set for the
 * child process, never for the user: a user-level DOTNET_ROOT makes every .NET program on the
 * machine look only there, which broke Vortex's .NET 9 check once.
 */
export function defaultDotnetRoot(): string | undefined {
  const root = path.join(process.env.LOCALAPPDATA ?? "", "Microsoft", "dotnet");
  try {
    const has10 = fs.readdirSync(path.join(root, "shared", "Microsoft.NETCore.App")).some((v) => v.startsWith("10."));
    return has10 ? root : undefined;
  } catch {
    return undefined;
  }
}

/** Compares dotted version strings numerically: negative when a is older than b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}
