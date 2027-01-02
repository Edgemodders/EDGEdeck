// The detail panel: one webview in the editor area showing a mod's files, status and conflicts,
// with the same four verbs as the list. HUD style, same tokens as the docs site.

import * as vscode from "vscode";
import type { ArchiveConflictSummary } from "./conflicts";
import type { Plan } from "./deploy";
import type { ModInfo } from "./library";
import type { Need } from "./requirements";
import { localDay } from "./sizes";

export interface DetailData {
  mod: ModInfo;
  /** The Deploy/Undeploy button: this mod alone into the game, or out of it. */
  oneMod: "deploy" | "undeploy";
  status: string;
  plan: Plan | undefined;
  archive: ArchiveConflictSummary | undefined;
  names: Map<string, string>;
  bridge: string;
  /** A version on Nexus newer than every version of this mod in the library. */
  update?: string;
  /** The version of a downloaded FOMOD update waiting for its options to be reviewed. */
  review?: string;
  /** This mod's versions in the library, newest first. */
  versions: { id: string; version: string; enabled: boolean }[];
  /** The Nexus page group this mod is a file of: the page's name and every file of it in the library (pageGroups.ts). */
  page?: { name: string; files: { id: string; name: string; enabled: boolean }[] };
  /** Bytes per file and in all. */
  size: { total: number; files: Map<string, number> };
  /** What Nexus last said this mod needs (requirements.ts); undefined without a Nexus id, no `checked` before the first check. */
  needs?: { checked?: string; needs: Need[]; unknown?: boolean };
  /** Files of this mod in the game that EDGEdeck did not put there (handPlaced.ts). */
  strays?: number;
}

const NeedWords: Record<Need["state"], [string, string]> = {
  on: ["ok", "on"],
  off: ["warn", "in the library, off"],
  missing: ["warn", "not in the library"],
  outside: ["dim", "not on Nexus: get it by hand"],
  dlc: ["ok", "in the game"],
  dlcMissing: ["warn", "not in this game folder"],
};

/** What the mod's FOMOD installer was given: "Choose Your Version: Hyst EBB". A step and group of one name are said once. */
function optionsLine(mod: ModInfo): string {
  const choices = mod.fomod?.choices ?? [];
  if (!choices.length) return "";
  const from = mod.fomod?.from === "vortex" ? " (brought over from Vortex)" : mod.fomod?.from === "inferred" ? " (worked out from the files)" : "";
  const parts = choices.map((c) => {
    const where = c.step === c.group || !c.group ? c.step : `${c.step}, ${c.group}`;
    return `${esc(where)}: <b>${c.plugins.length ? c.plugins.map(esc).join(", ") : "none"}</b>`;
  });
  return `<div class="dim">Installer options${from}: ${parts.join("; ")}. Add the same file again to pick others.</div>`;
}

/** Where a requirement comes from, as a link: Nexus for a Nexus mod, else the site's name (a DLC has none). */
function siteLink(x: Need): string {
  if (!x.url) return "";
  let site = "Nexus";
  if (!x.modId) {
    try {
      site = new URL(x.url).hostname.replace(/^www\./, "");
    } catch {
      site = "Link";
    }
  }
  return `<a href="${esc(x.url)}">${esc(site)}</a>`;
}

function needsSection(d: DetailData): string {
  const n = d.needs;
  if (!n) return "";
  // What its EDGEmods release declares (#25) is known without asking Nexus: its own table, before Nexus's part.
  const declared = n.needs.filter((x) => x.declared);
  const declaredPart = declared.length ? `${needsTable(declared)}<p class="dim">As its EDGEmods release declares it.</p>` : "";
  // A mod with no Nexus id has nothing for Nexus to check.
  if (!d.mod.source.modId) return declaredPart ? `<h2>Needs</h2>${declaredPart}` : "";
  const nexus = n.needs.filter((x) => !x.declared);
  const button = `<div class="bar"><button data-action="requirements" title="Ask Nexus what it needs, down every level, and get what is missing">Check requirements</button></div>`;
  if (n.unknown) return `<h2>Needs</h2>${declaredPart}<p class="dim">Nexus does not know this mod's page (checked ${esc(localDay(n.checked))}): it may be hidden or removed.</p>${button}`;
  if (!n.checked) return `<h2>Needs</h2>${declaredPart}<p class="dim">${declaredPart ? "Nexus's list: not checked yet." : "Not checked yet."}</p>${button}`;
  if (!nexus.length) return `<h2>Needs</h2>${declaredPart}<p class="dim">Nothing else, as Nexus listed it on ${esc(localDay(n.checked))}.</p>${button}`;
  return `<h2>Needs</h2>${declaredPart}${needsTable(nexus)}<p class="dim">As Nexus listed it on ${esc(localDay(n.checked))}. Check requirements also looks at what these need in turn.</p>${button}`;
}

function needsTable(needs: Need[]): string {
  const rows = needs
    .map((x) => {
      const [cls, word] = NeedWords[x.state];
      // The name opens the mod's own page when the library has it; the site is its own column.
      const name = x.id ? `<a class="mod" data-mod="${esc(x.id)}" title="Its page in EDGEdeck">${esc(x.name)}</a>` : esc(x.name);
      // The version in the library that meets it: Nexus names no version, so this is what is in use.
      const version = x.family ? (x.version ? `<span class="mono">${esc(x.version)}</span>` : `<span class="dim">no version</span>`) : "";
      return `<tr><td>${name}${x.notes ? `<div class="dim">${esc(x.notes)}</div>` : ""}</td><td>${version}</td><td class="${cls}">${x.state === "on" || x.state === "dlc" ? "&#10003; " : ""}${word}</td><td>${siteLink(x)}</td></tr>`;
    })
    .join("");
  return `<table><thead><tr><th>Mod</th><th title="The version in your library">Version</th><th>Here</th><th>From</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function fmt(n: number): string {
  return n >= 1 << 30 ? `${(n / (1 << 30)).toFixed(1)} GB` : n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`;
}

export class DetailPanel {
  private panel: vscode.WebviewPanel | undefined;
  private current: string | undefined;

  constructor(private readonly onAction: (action: string, id: string) => void) {}

  get modId(): string | undefined {
    return this.panel ? this.current : undefined;
  }

  show(data: DetailData): void {
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel("edgedeck.detail", data.mod.name, { viewColumn: vscode.ViewColumn.Active, preserveFocus: true }, { enableScripts: true });
      this.panel.onDidDispose(() => {
        this.panel = undefined;
        this.current = undefined;
      });
      this.panel.webview.onDidReceiveMessage((m: { action: string; id: string }) => this.onAction(m.action, m.id));
    }
    this.current = data.mod.id;
    this.panel.title = data.mod.name;
    this.panel.webview.html = render(data, this.panel.webview.cspSource);
    this.panel.reveal(undefined, true);
  }

  /** Re-renders if the panel shows this mod. */
  update(data: DetailData): void {
    if (this.panel && this.current === data.mod.id) {
      this.panel.title = data.mod.name;
      this.panel.webview.html = render(data, this.panel.webview.cspSource);
    }
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** The panel's HTML from its data; exported so a check can render it without a webview. */
export function render(d: DetailData, csp: string): string {
  const { mod } = d;
  const nonce = Math.random().toString(36).slice(2);
  const name = (id: string) => esc(d.names.get(id) ?? id);
  const fileConflicts = (d.plan?.conflicts ?? []).filter((c) => c.winner === mod.id || c.losers.includes(mod.id));
  const archive = d.archive;
  const archiveRows = archive
    ? archive.conflicts.filter((c) => c.mods.includes(mod.id)).map((c) => {
        const winner = c.mods[0];
        const others = c.mods.filter((m) => m !== mod.id).map(name).join(", ");
        const verdict = winner === mod.id ? `<span class="ok">this mod wins</span> over ${others}` : `<span class="warn">${name(winner)} wins</span>`;
        return `<tr><td class="mono">${esc(c.resource)}</td><td>${verdict}</td></tr>`;
      })
    : [];
  const groups = new Map<string, string[]>();
  for (const f of mod.files) {
    const top = f.split("/").slice(0, f.startsWith("bin/x64/plugins/cyber_engine_tweaks/mods/") ? 5 : f.startsWith("archive/") ? 3 : 2).join("/");
    groups.set(top, [...(groups.get(top) ?? []), f]);
  }
  const fileRows = [...groups.entries()]
    .map(([top, files]) => `<details ${files.length <= 12 ? "open" : ""}><summary><span class="mono">${esc(top)}/</span> <span class="dim">${files.length} file${files.length === 1 ? "" : "s"}, ${fmt(files.reduce((n, f) => n + (d.size.files.get(f) ?? 0), 0))}</span></summary><ul>${files.map((f) => `<li class="mono">${esc(f.slice(top.length + 1))} <span class="dim">${fmt(d.size.files.get(f) ?? 0)}</span></li>`).join("")}</ul></details>`)
    .join("");
  const fileConflictRows = fileConflicts
    .map((c) => {
      const win = c.winner === mod.id;
      return `<tr><td class="mono">${esc(c.path)}</td><td>${win ? `<span class="ok">this mod wins</span> over ${c.losers.map(name).join(", ")}` : `<span class="warn">${name(c.winner)} wins</span>`}</td></tr>`;
    })
    .join("");
  const source = mod.source.type === "edgemods" ? `EDGEmods: ${esc(mod.source.edgemodsId ?? "")}${mod.source.requires?.length ? ` (needs ${esc(mod.source.requires.join(", "))})` : ""}` : mod.source.type === "github" ? `GitHub release ${esc(mod.source.path ?? "")}${mod.source.modId ? ` (Nexus mod ${mod.source.modId})` : ""}` : mod.source.type === "nexus" ? `Nexus mod ${mod.source.modId}` : mod.source.type === "vortex" ? `imported from Vortex${mod.source.modId ? ` (Nexus mod ${mod.source.modId})` : ""}` : mod.source.path ? `${mod.source.type}: ${esc(mod.source.path)}` : mod.source.type;
  const update = d.update;
  const versionsLine = d.versions.length > 1 ? `<div class="dim">Versions in the library: ${d.versions.map((v) => (v.id === mod.id ? `<b>${esc(v.version)}</b> (this one)` : `${esc(v.version)}${v.enabled ? " (on)" : ""}`)).join(", ")}. <b>Switch version...</b> below picks the one in use.</div>` : "";
  const pageLine = d.page
    ? `<div class="dim">One of ${d.page.files.length} files from the Nexus page ${esc(d.page.name)}${mod.source.fileTitle ? ` (on Nexus: ${esc(mod.source.fileTitle)})` : ""}. The others: ${d.page.files
        .filter((f) => f.id !== mod.id)
        .map((f) => `${esc(f.name)}${f.enabled ? " (on)" : ""}`)
        .join(", ")}. Each is a mod of its own; the page's box on the EDGEdeck page turns them all off or back on.</div>`
    : "";
  const nexusLine = mod.source.modId
    ? `<div class="dim">Nexus mod ${mod.source.modId}${mod.nexus?.author ? ` by ${esc(mod.nexus.author)}` : ""}${mod.nexus?.checked ? `, checked ${esc(localDay(mod.nexus.checked))}` : ""}. ${update ? `<span class="warn">Version ${esc(update)} is on Nexus.</span>` : mod.nexus ? "Up to date." : "Not checked yet."}</div>${mod.nexus?.summary ? `<p class="dim">${esc(mod.nexus.summary)}</p>` : ""}`
    : "";
  const archiveNote = !archive
    ? `<p class="dim">${d.bridge ? "Checking archives..." : "Conflicts inside .archive files need REDbridge. Run <span class='mono'>EDGEdeck: Get REDbridge</span> once and EDGEdeck fetches it."}</p>`
    : archiveRows.length
      ? `<table><thead><tr><th>Resource inside the archives</th><th>Who wins</th></tr></thead><tbody>${archiveRows.join("")}</tbody></table>`
      : `<p class="dim">No resource inside this mod's archives overlaps with another enabled mod.</p>`;

  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' ${csp}; script-src 'nonce-${nonce}';">
<style>
:root { --bg: var(--vscode-editor-background); --fg: var(--vscode-editor-foreground); --dim: var(--vscode-descriptionForeground); --line: var(--vscode-widget-border, #262c3d); --yellow: #fcee0a; --cyan: #19f3ff; --green: #5dffa1; --red: #ff2a52; --ink: #0b0d12; }
/* Light themes: the HUD accents darkened so they read on white. */
body.vscode-light, body.vscode-high-contrast-light { --yellow: #7a6a00; --cyan: #00727a; --green: #17803d; --red: #c4002b; --ink: #ffffff; }
body { font-family: var(--vscode-font-family); font-size: 13px; color: var(--fg); background: var(--bg); padding: 16px 20px; max-width: 980px; }
h1 { font-size: 22px; margin: 0 0 4px; letter-spacing: .02em; text-transform: uppercase; } h1 span { color: var(--yellow); }
h2 { font-size: 11px; letter-spacing: .16em; text-transform: uppercase; color: var(--cyan); margin: 22px 0 8px; }
.meta { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 14px; }
.chip { font-family: var(--vscode-editor-font-family); font-size: 11px; letter-spacing: .06em; text-transform: uppercase; padding: 2px 8px; border: 1px solid var(--line); color: var(--dim); }
.chip.on { color: var(--yellow); border-color: var(--yellow); }
.bar { display: flex; gap: 8px; flex-wrap: wrap; margin: 12px 0; }
button { font: inherit; background: transparent; color: var(--fg); border: 1px solid var(--line); padding: 5px 12px; cursor: pointer; }
button:hover { border-color: var(--yellow); color: var(--yellow); }
button.danger:hover { border-color: var(--red); color: var(--red); }
table { border-collapse: collapse; width: 100%; } th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: var(--dim); font-weight: 500; }
.mono { font-family: var(--vscode-editor-font-family); font-size: 12px; } .dim { color: var(--dim); } .ok { color: var(--green); } .warn { color: var(--yellow); }
a[href] { color: var(--vscode-textLink-foreground); }
a.mod { cursor: pointer; color: var(--vscode-textLink-foreground); } a.mod:hover { text-decoration: underline; }
details { margin: 4px 0; } summary { cursor: pointer; } ul { margin: 4px 0 8px 18px; padding: 0; } li { list-style: none; }
.status { font-size: 14px; }
</style></head><body>
<h1>${esc(mod.name)} <span>${esc(mod.version)}</span></h1>
<div class="status">${esc(d.status)}${d.names.size ? "" : ""}</div>
<div class="meta">${[...mod.kinds].sort((a, b) => (a === "framework" ? -1 : b === "framework" ? 1 : 0)).map((k) => `<span class="chip ${k === "framework" ? "on" : ""}">${k}</span>`).join("")}<span class="chip">${mod.files.length === 1 ? "1 file" : `${mod.files.length} files`}</span><span class="chip">${fmt(d.size.total)}</span><span class="chip ${mod.enabled ? "on" : ""}">${mod.enabled ? "on" : "off"}</span></div>
<div class="dim">${source}. Added ${esc(localDay(mod.added))}.</div>
${versionsLine}
${pageLine}
${nexusLine}
${optionsLine(mod)}
<div class="bar">
  <button data-action="toggle">${mod.enabled ? "Turn off" : "Turn on"}</button>
  ${d.oneMod === "undeploy" ? `<button data-action="deployOne" title="${mod.enabled ? "Turn it off and take" : "Take"} only its files out of the game">Undeploy</button>` : `<button data-action="deployOne" title="${mod.enabled ? "Its" : "Turn it on; its"} changes go into the game now, other mods' changes keep waiting">Deploy this mod</button>`}
  ${d.strays ? `<button data-action="takeOut" title="Kept in the library">Take ${d.strays === 1 ? "it" : `${d.strays.toLocaleString()} files`} out of the game</button>` : ""}
  <button data-action="moveUp" title="Wins conflicts against the mods below it">Move up</button>
  <button data-action="moveDown">Move down</button>
  <button data-action="open">Open folder</button>
  <button data-action="rename" title="A new name in EDGEdeck; files and the game do not change">Rename</button>
  ${d.versions.length > 1 ? `<button data-action="switchVersion" title="Pick the version in use">Switch version...</button>` : ""}
  ${mod.source.modId ? `<button data-action="nexus">Open on Nexus</button>` : ""}
  ${d.review ? `<button data-action="reviewFomod" title="Open the installer for the downloaded update; the version in use stays until you install">Review options of ${esc(d.review)}</button>` : ""}
  ${update ? `<button data-action="update" title="Download it from Nexus and put it in this mod's place">Update to ${esc(update)}</button>` : ""}
  <button data-action="remove" class="danger">Remove</button>
</div>
${needsSection(d)}
<h2>Conflicts by file path</h2>
${fileConflictRows ? `<table><thead><tr><th>File</th><th>Who wins</th></tr></thead><tbody>${fileConflictRows}</tbody></table>` : `<p class="dim">No other enabled mod deploys the same file paths.</p>`}
<h2>Conflicts inside archives</h2>
${archiveNote}
<h2>Files</h2>
${fileRows || `<p class="dim">No files.</p>`}
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  for (const b of document.querySelectorAll("button[data-action]")) b.addEventListener("click", () => vscode.postMessage({ action: b.dataset.action, id: ${JSON.stringify(mod.id)} }));
  for (const a of document.querySelectorAll("a[data-mod]")) a.addEventListener("click", () => vscode.postMessage({ action: "details", id: a.dataset.mod }));
</script>
</body></html>`;
}
