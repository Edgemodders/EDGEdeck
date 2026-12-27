// Which assistants this PC has, and whether each already reaches EDGEdeck's MCP server: for "Connect an Assistant
// (MCP)...", one "Connect ..." row for each assistant found (the owner's yes, 2026-12-26, for every EDGE tool; EDGEfx is
// the pattern, its src/connect.ts at 8b0103a, with e7bebd5's withCommands and titled, copied with the server name, EDGEdeck's --library and --game arguments
// and its words changed). Claude Code and Codex for now, each through its own command. EDGEchat's point: when an
// installed, enabled Claude Code plugin already carries the server, a registration of our own beside it runs every tool
// twice, so we say so and add none. No VS Code imports: the home folder and the way a command runs are given, so the
// tests use a scratch home and stand-in commands, never the owner's real settings.
import fs from './fsx';
import * as path from 'node:path';

/** Runs a command line in a shell (claude is often a .cmd on Windows), in `cwd` when given. */
export type Run = (line: string, cwd?: string) => Promise<{ ok: boolean; out: string }>;

export const SERVER = 'edgedeck';

export type Assistant = {
  id: 'claude' | 'codex';
  name: string;
  /** Its command answered on the PATH. Without it the row can only copy the command. */
  cli: boolean;
  /** How EDGEdeck reaches it now. */
  connected: { user: boolean; here: boolean; plugin?: string };
};

/** What runs the server: node, or the editor's own binary as Node. */
export type Runner = { command: string; env: Record<string, string> };

const readJson = (file: string): any => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return undefined; } };
const samePath = (a: string, b: string) => a.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === b.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/** An installed and enabled Claude Code plugin that carries a server of this name, as `plugin:<plugin>:<server>`. */
export function pluginWith(home: string, server: string): string | undefined {
  const installed = readJson(path.join(home, '.claude', 'plugins', 'installed_plugins.json'))?.plugins ?? {};
  const enabled = readJson(path.join(home, '.claude', 'settings.json'))?.enabledPlugins ?? {};
  for (const [key, installs] of Object.entries<any[]>(installed)) {
    if (enabled[key] !== true) continue; // an entry there only turns on a plugin that is installed; both are needed
    for (const install of Array.isArray(installs) ? installs : []) {
      const dir = install?.installPath;
      if (typeof dir !== 'string') continue;
      const manifest = readJson(path.join(dir, '.claude-plugin', 'plugin.json'));
      let servers = manifest?.mcpServers;
      if (typeof servers === 'string') servers = readJson(path.resolve(dir, servers))?.mcpServers ?? readJson(path.resolve(dir, servers));
      servers ??= readJson(path.join(dir, '.mcp.json'))?.mcpServers ?? readJson(path.join(dir, '.mcp.json'));
      if (servers && typeof servers === 'object' && server in servers) return `plugin:${manifest?.name ?? key.split('@')[0]}:${server}`;
    }
  }
  return undefined;
}

/** Where each assistant's installers put its command: the native installer, then npm's. */
export const spotsOf = (home: string): Record<'claude' | 'codex', string[]> => ({
  claude: [path.join(home, '.local', 'bin', 'claude.exe'), path.join(home, 'AppData', 'Roaming', 'npm', 'claude.cmd')],
  codex: [path.join(home, '.local', 'bin', 'codex.exe'), path.join(home, 'AppData', 'Roaming', 'npm', 'codex.cmd')],
});

/**
 * The way commands run, with `claude` and `codex` found where their installers put them when the PATH does not have
 * them, so more modders get a Connect that works instead of a line to copy (REDcode's 7e14725, EDGEmat's 50c7b03).
 */
export async function withCommands(home: string, run: Run): Promise<Run> {
  const found: [string, string][] = [];
  for (const [id, spots] of Object.entries(spotsOf(home))) {
    if ((await run(`${id} --version`)).ok) continue;
    const spot = spots.find((p) => fs.existsSync(p));
    if (spot) found.push([id, spot]);
  }
  if (!found.length) return run;
  return (line, cwd) => run(found.reduce((l, [id, spot]) => l.replace(new RegExp(`^${id}(?= )`), () => `"${spot}"`), line), cwd);
}

/** A message with the tool's name in front, once: "EDGEdeck: EDGEdeck is connected" reads badly (EDGEmat's 50c7b03). */
export const titled = (said: string): string => (said.startsWith('EDGEdeck') ? said : `EDGEdeck: ${said}`);

/** The assistants found on this PC: by their command, or by their settings folder when the command is not on the PATH. */
export async function findAssistants(home: string, run: Run, folder?: string): Promise<Assistant[]> {
  const found: Assistant[] = [];
  const [claudeCli, codexCli] = await Promise.all([run('claude --version'), run('codex --version')]);
  if (claudeCli.ok || fs.existsSync(path.join(home, '.claude.json')) || fs.existsSync(path.join(home, '.claude'))) {
    const config = readJson(path.join(home, '.claude.json')) ?? {};
    const project = folder ? Object.entries<any>(config.projects ?? {}).find(([p]) => samePath(p, folder))?.[1] : undefined;
    found.push({
      id: 'claude', name: 'Claude Code', cli: claudeCli.ok,
      connected: { user: !!config.mcpServers?.[SERVER], here: !!project?.mcpServers?.[SERVER], plugin: pluginWith(home, SERVER) },
    });
  }
  if (codexCli.ok || fs.existsSync(path.join(home, '.codex'))) {
    let toml = '';
    try { toml = fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8'); } catch { /* none yet */ }
    found.push({ id: 'codex', name: 'Codex', cli: codexCli.ok, connected: { user: new RegExp(`^\\s*\\[mcp_servers\\.("?)${SERVER}\\1\\]`, 'm').test(toml), here: false } });
  }
  return found;
}

/** What a row says of how EDGEdeck reaches the assistant now. */
export function stateOf(a: Assistant): string {
  if (a.connected.plugin && (a.connected.user || a.connected.here)) return `connected twice: by the EDGE plugin (${a.connected.plugin}) and by an entry of its own${a.connected.user ? '' : ' in this folder'}`;
  if (a.connected.plugin) return `connected by the EDGE plugin (${a.connected.plugin})`;
  if (a.connected.user) return 'connected';
  if (a.connected.here) return 'connected in this folder only';
  return a.cli ? '' : `its ${a.id} command is not on the PATH`;
}

// Every argument quoted, so the line pastes the same in cmd, PowerShell and Git Bash (which eats bare backslashes).
const quote = (s: string) => `"${s}"`;

/**
 * A folder for the server's --library or --game, without separators at its end: "E:\Mods\" would end in a backslash
 * before the closing quote, which escapes it. A drive root becomes "E:/".
 */
export function bareFolder(p: string): string {
  const t = p.replace(/[\\/]+$/, '');
  return /^[a-z]:$/i.test(t) ? `${t}/` : t;
}

/** The server's own arguments after its file: the library, and the game folder when one is set. */
export function serverArgs(library: string, game?: string): string[] {
  return ['--library', bareFolder(library), ...(game ? ['--game', bareFolder(game)] : [])];
}

/** The one line that registers the server with an assistant, for every session of it. */
export function addLine(id: Assistant['id'], runner: Runner, file: string, args: string[] = []): string {
  const env = Object.entries(runner.env);
  const tail = ['--', quote(runner.command), quote(file), ...args.map((a) => (a.startsWith('--') ? a : quote(a)))];
  if (id === 'claude') return ['claude mcp add --scope user', SERVER, ...env.map(([k, v]) => `-e ${k}=${v}`), ...tail].join(' ');
  return ['codex mcp add', SERVER, ...env.map(([k, v]) => `--env ${k}=${v}`), ...tail].join(' ');
}

/** `copy`: a line for the modder to copy and run, when the right step is theirs to take. */
export type Outcome = { ok: boolean; said: string; line: string; removed: string[]; copy?: string };

/**
 * The lines that take away an assistant's own entries for the server, beside a plugin that carries it: never run by
 * EDGEdeck, since some keep their own on purpose (a newer server than the plugin's, while developing it).
 */
export function removeLines(a: Assistant): string[] {
  if (a.id !== 'claude') return a.connected.user ? [`codex mcp remove ${SERVER}`] : [];
  return [...(a.connected.user ? [`claude mcp remove --scope user ${SERVER}`] : []), ...(a.connected.here ? [`claude mcp remove --scope local ${SERVER}`] : [])];
}

/**
 * Connects one assistant: takes away EDGEdeck's earlier registrations (Claude Code's in this folder too), then adds it
 * for every session. Adds nothing when a plugin already carries the server, and refuses a path with an unexpanded
 * %VARIABLE% (the server's, or the library's or game's), which the shell would change or the assistant could not run.
 */
export async function connect(a: Assistant, run: Run, runner: Runner, file: string, folder?: string, args: string[] = []): Promise<Outcome> {
  const line = addLine(a.id, runner, file, args);
  if (a.connected.plugin) {
    const extra = removeLines(a);
    if (!extra.length) return { ok: false, line, removed: [], said: `The EDGE plugin already connects EDGEdeck to ${a.name} (${a.connected.plugin}). A registration of EDGEdeck's own beside it would run every tool twice, so none was added.` };
    return {
      // One line each, joined by a line break: Windows PowerShell 5.1 refuses && (EDGEweb's run of EDGEfx's).
      ok: false, line, removed: [], copy: extra.join('\n'),
      said: `EDGEdeck is connected to ${a.name} twice: by the EDGE plugin (${a.connected.plugin}) and by an entry of its own${a.connected.user ? '' : ' in this folder'}, so every tool runs twice. Nothing was changed. To keep only the plugin's, run ${extra.length > 1 ? 'these two lines' : 'this'}: ${extra.join(', then ')}${a.connected.here ? ' (the local one in this folder)' : ''}. Keep your own only if you mean to, such as a newer server than the plugin's.`,
    };
  }
  const odd = [file, runner.command, ...args].find((s) => /%[^%\s]+%/.test(s));
  if (odd) return { ok: false, line, removed: [], said: `A path in the command has a %VARIABLE% in it (${odd}), which ${a.name} could not run or the shell would change. Copy the command and put the real path in.` };
  if (!a.cli) return { ok: false, line, removed: [], said: `${a.name}'s ${a.id} command isn't on the PATH${a.id === 'claude' ? " (Claude Code's VS Code extension keeps its own)" : ''}. Copy the command and run it where ${a.name} works.` };
  const removed: string[] = [];
  if (a.id === 'claude') {
    if (a.connected.user && (await run(`claude mcp remove --scope user ${SERVER}`)).ok) removed.push('for every session');
    if (a.connected.here && folder && (await run(`claude mcp remove --scope local ${SERVER}`, folder)).ok) removed.push('in this folder');
  } else if (a.connected.user && (await run(`codex mcp remove ${SERVER}`)).ok) removed.push('for every session');
  const added = await run(line);
  if (added.ok) return { ok: true, line, removed, said: `EDGEdeck is connected to ${a.name}. Start a new ${a.name} session and ask it to list your mods.` };
  const first = (added.out.split(/\r?\n/).find(Boolean) ?? 'no answer').replace(/[.!?]?$/, '.');
  return {
    ok: false, line, removed,
    said: `${a.name} didn't take the server: ${first}${removed.length ? ` EDGEdeck's earlier registration (${removed.join(', ')}) was removed before, so ${a.name} has none now: copy the command and run it where ${a.name} works.` : ''}`,
  };
}
