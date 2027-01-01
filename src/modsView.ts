// The Mods view: one list, grouped into Frameworks, the user's sections and Mods, with a checkbox and a status per mod.
// A mod expands into the folders and files it deploys; a file opens from the library copy. A Nexus
// page with two or more of its files in the library is one row over them (pageGroups.ts). The eye in
// the title bar hides the mods that are off; the headers' counts still count them.

import * as path from "node:path";
import * as vscode from "vscode";
import { families } from "./families";
import { frameworkDetail, frameworkSummary, type FrameworkCheck } from "./frameworks";
import { modFolder, type Library, type ModInfo } from "./library";
import { childName, type PageGroup } from "./pageGroups";
import { sectionsOf } from "./sections";
import { filesText, formatBytes, localDay, modSize } from "./sizes";
import { filterMod } from "./viewFilter";

/** One thing EDGEdeck needs or can use that is not in place yet; the row is a button for it. */
export interface SetupStep {
  id: "game" | "drive" | "frameworks" | "bridge" | "nexus" | "links" | "edgemodsLinks" | "vortex";
  label: string;
  detail: string;
  command: string;
}

/**
 * A mod's icon color, as on the EDGEdeck page: red when it is on and lacks a requirement (owner's
 * choice, 2026-12-04: it likely won't work, and that outranks the rest), yellow when something needs a look (a conflict, a file
 * changed in the game folder), cyan while a change waits for a deploy (not deployed yet, changed, off
 * but still in the game), green when it is on with a newer file on Nexus, the accent when it is on
 * and deployed, dim when it is off.
 */
export function statusColor(status: string, enabled: boolean): string {
  // A missing requirement first: the mod likely won't work in the game, whatever else waits.
  if (/needs \d+ mods?/.test(status)) return "errorForeground";
  if (status.includes("conflict") || status.includes("changed in game folder") || status.includes("not from EDGEdeck")) return "editorWarning.foreground";
  if (/not deployed yet|deploy again|still deployed/.test(status)) return "edgedeck.pending";
  if (!enabled) return "disabledForeground";
  return /update .+ available/.test(status) ? "edgedeck.update" : "edgedeck.accent";
}

/** The color of a row over several mods: the first of these any of them has, else on or off. */
const ColorOrder = ["errorForeground", "editorWarning.foreground", "edgedeck.pending", "edgedeck.update"];

const SetupIcons: Record<SetupStep["id"], string> = { game: "folder-opened", drive: "server", frameworks: "layers", bridge: "cloud-download", nexus: "account", links: "link", edgemodsLinks: "link", vortex: "archive" };

export type ModNode =
  | { type: "group"; label: string; mods: ModInfo[]; steps?: SetupStep[]; user?: boolean; pages?: PageGroup[] }
  | { type: "setup"; step: SetupStep }
  /** A Nexus page with two or more of its files in the library, over a row per file. */
  | { type: "page"; group: PageGroup }
  /** `label`: a file's name under its page group. `files`: the ones the Filter keeps, when it keeps only some. */
  | { type: "mod"; mod: ModInfo; label?: string; files?: string[] }
  /** `filtered`: under a mod the Filter keeps for some files only; shown open. */
  | { type: "folder"; mod: ModInfo; label: string; files: string[]; filtered?: boolean }
  | { type: "file"; mod: ModInfo; file: string };

/** The game-folder prefix a file belongs under, for grouping (one level of folder nodes; deeper folders show as the file's label): archive/pc/mod, r6/scripts, red4ext/plugins/Foo, a CET mod folder. */
function topFolder(f: string): string {
  const depth = f.startsWith("bin/x64/plugins/cyber_engine_tweaks/mods/") ? 5 : f.startsWith("archive/") ? 3 : f.startsWith("red4ext/plugins/") ? 3 : 2;
  const parts = f.split("/");
  return parts.length > depth ? parts.slice(0, depth).join("/") : parts.slice(0, -1).join("/");
}

export class ModsView implements vscode.TreeDataProvider<ModNode> {
  private readonly changed = new vscode.EventEmitter<ModNode | undefined>();
  readonly onDidChangeTreeData = this.changed.event;

  constructor(
    private readonly library: () => Library | undefined,
    private readonly status: (mod: ModInfo) => string,
    private readonly frameworks: () => FrameworkCheck | undefined = () => undefined,
    private readonly setup: () => SetupStep[] = () => [],
    /** The title bar's eye: true leaves out the mods that are off, and sections with none on. */
    private readonly hideOff: () => boolean = () => false,
    /** The Filter's words (viewFilter.ts); none while it is off. */
    private readonly filter: () => string[] = () => [],
  ) {}

  /** What of a mod the Filter keeps, by its names (a page group's file also by the group's and its own). */
  private kept(mod: ModInfo, page?: PageGroup, label?: string): ReturnType<typeof filterMod> {
    return filterMod([mod.name, ...(page ? [page.name] : []), ...(label ? [label] : [])], mod.files, this.filter());
  }

  /**
   * Which rows the player opened or folded, by row. VS Code forgets the state of a row a filter (or
   * the eye) hid, so after Clear the Filter an open mod came back folded (EDGEfx's finding, 2026-12-21);
   * each row is given its own state back from here. A row the Filter opened for its matches is not one.
   */
  private readonly open = new Map<string, boolean>();

  /** A row's own key, as the unfiltered list shows it. */
  private rowKey(node: ModNode): string | undefined {
    if (node.type === "group") return node.steps ? "setup" : `section:${node.label}`;
    if (node.type === "page") return `page:${node.group.key}`;
    if (node.type === "mod") return `mod:${node.mod.id}`;
    if (node.type === "folder") return `folder:${node.mod.id}/${node.label}`;
    return undefined;
  }

  /** The key of a row the Filter opened for its matches (a mod kept for some files, and its folders). */
  private filterKey(node: ModNode): string | undefined {
    if (node.type === "mod" && node.files) return `filter:mod:${node.mod.id}`;
    if (node.type === "folder" && node.filtered) return `filter:folder:${node.mod.id}/${node.label}`;
    return undefined;
  }

  /**
   * From the view's expand and collapse events. A row folded by hand stays folded, the Filter on or
   * not (the owner's rule for every tool, 2026-12-25): a row the Filter opened and the player folded is
   * kept folded while the Filter shows it, and after Clear the Filter too. Opening one the Filter opened
   * changes nothing after Clear: the list then shows it as the player left it before.
   */
  remember(node: ModNode, open: boolean): void {
    const fk = this.filterKey(node);
    if (fk) {
      this.open.set(fk, open);
      const k = this.rowKey(node);
      if (k && !open) this.open.set(k, false);
      return;
    }
    const k = this.rowKey(node);
    if (k) this.open.set(k, open);
  }

  /** A row the Filter opened: open unless the player folded it. Each Filter starts afresh. */
  private filterState(node: ModNode): vscode.TreeItemCollapsibleState {
    const fk = this.filterKey(node);
    return fk && this.open.get(fk) === false ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.Expanded;
  }

  /** Forgets which rows the Filter opened were folded: called when the Filter is cleared or changed to a new one. */
  forgetFilterRows(): void {
    for (const k of [...this.open.keys()]) if (k.startsWith("filter:")) this.open.delete(k);
  }

  /** A row's state: what the player left it at, else its usual one. */
  private stateOf(node: ModNode, usual: vscode.TreeItemCollapsibleState): vscode.TreeItemCollapsibleState {
    const k = this.rowKey(node);
    const o = k ? this.open.get(k) : undefined;
    return o === undefined ? usual : o ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed;
  }

  /** Whether the Filter alone keeps a mod (the eye left aside), by the same names the list uses. */
  filterKeeps(mod: ModInfo, page?: PageGroup, label?: string): boolean {
    return !!this.kept(mod, page, label);
  }

  /** Whether a mod is in the list: the eye's choice and the Filter's. */
  private shows(mod: ModInfo, page?: PageGroup, label?: string): boolean {
    return (!this.hideOff() || mod.enabled) && !!this.kept(mod, page, label);
  }

  /** A page group's file rows, as the eye and the Filter leave them. */
  private pageChildren(g: PageGroup): ModNode[] {
    const out: ModNode[] = [];
    for (const f of g.families) {
      const label = childName(g, f);
      if (!this.shows(f.active, g, label)) continue;
      const k = this.kept(f.active, g, label);
      out.push({ type: "mod", mod: f.active, label, files: k && "files" in k ? k.files : undefined });
    }
    return out;
  }

  refresh(): void {
    this.changed.fire(undefined);
  }

  getChildren(node?: ModNode): ModNode[] {
    const lib = this.library();
    if (!lib) return [];
    if (!node) {
      // No mods: the view's welcome content takes over, with the setup buttons in it.
      if (!lib.mods.length) return [];
      // One node per mod; a mod with several versions in the library shows its active one.
      const groups: ModNode[] = [];
      const steps = this.setup();
      // The Set up rows are not mods: a Filter narrowing the list leaves them out until it is cleared.
      if (steps.length && !this.filter().length) groups.push({ type: "group", label: "Set up", mods: [], steps });
      for (const sec of sectionsOf(lib)) {
        const node: ModNode = { type: "group", label: sec.name, mods: sec.families.map((f) => f.active), user: sec.user, pages: sec.groups };
        // A section with nothing in it shows as it always did; the Filter and the eye leave out sections they emptied.
        if ((!this.filter().length && !this.hideOff()) || this.getChildren(node).length) groups.push(node);
      }
      return groups;
    }
    if (node.type === "group") {
      if (node.steps) return node.steps.map((step) => ({ type: "setup", step }));
      // A page group's files sit under one row, where its first file is.
      const out: ModNode[] = [];
      const seen = new Set<string>();
      for (const mod of node.mods) {
        const page = node.pages?.find((g) => g.families.some((f) => f.active.id === mod.id));
        if (page) {
          if (!seen.has(page.key) && this.pageChildren(page).length) out.push({ type: "page", group: page });
          seen.add(page.key);
        } else if (this.shows(mod)) {
          const k = this.kept(mod);
          out.push({ type: "mod", mod, files: k && "files" in k ? k.files : undefined });
        }
      }
      return out;
    }
    if (node.type === "page") return this.pageChildren(node.group);
    if (node.type === "mod") {
      const groups = new Map<string, string[]>();
      for (const f of node.files ?? node.mod.files) groups.set(topFolder(f), [...(groups.get(topFolder(f)) ?? []), f]);
      return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([label, files]) => ({ type: "folder", mod: node.mod, label, files, filtered: !!node.files }));
    }
    if (node.type === "folder") return node.files.map((file) => ({ type: "file", mod: node.mod, file }));
    return [];
  }

  getTreeItem(node: ModNode): vscode.TreeItem {
    if (node.type === "group" && node.steps) {
      const item = new vscode.TreeItem(node.label, this.stateOf(node, vscode.TreeItemCollapsibleState.Expanded));
      item.id = "group:setup";
      item.description = `${node.steps.length} to do`;
      item.contextValue = "setupGroup";
      item.tooltip = "Things EDGEdeck needs or can use. Click a row to do it; the x hides a row you do not want.";
      return item;
    }
    if (node.type === "setup") {
      const item = new vscode.TreeItem(node.step.label, vscode.TreeItemCollapsibleState.None);
      item.id = `setup/${node.step.id}`;
      item.description = node.step.detail;
      item.tooltip = node.step.detail;
      item.iconPath = new vscode.ThemeIcon(SetupIcons[node.step.id], new vscode.ThemeColor("edgedeck.accent"));
      item.contextValue = "setup";
      item.command = { command: node.step.command, title: node.step.label };
      return item;
    }
    if (node.type === "group") {
      const on = node.mods.filter((m) => m.enabled).length;
      const item = new vscode.TreeItem(node.label, this.stateOf(node, vscode.TreeItemCollapsibleState.Expanded));
      item.id = `group:section:${node.label}`;
      item.description = `${node.mods.length}, ${on} on`;
      item.contextValue = "group";
      const check = node.label === "Frameworks" && !node.user ? this.frameworks() : undefined;
      // The Frameworks header carries Get the frameworks, and Update all while any mod that is on has an update waiting.
      if (node.label === "Frameworks" && !node.user) item.contextValue = families(this.library()!).some((f) => f.update && f.nexusId && f.on) ? "frameworksGroupUpdates" : "frameworksGroup";
      if (check) {
        const summary = frameworkSummary(check);
        if (summary) item.description += ` · ${summary}`;
        item.tooltip = new vscode.MarkdownString(frameworkDetail(check).join("  \n"));
        if (check.changed || check.updates.length) item.iconPath = new vscode.ThemeIcon("warning", new vscode.ThemeColor("editorWarning.foreground"));
      }
      return item;
    }
    if (node.type === "page") {
      const g = node.group;
      const on = g.families.filter((f) => f.on).length;
      const item = new vscode.TreeItem(g.name, this.stateOf(node, vscode.TreeItemCollapsibleState.Expanded));
      item.id = g.key;
      item.description = `${g.families.length} files from one Nexus page, ${on} on`;
      item.tooltip = new vscode.MarkdownString(
        [`**${g.name}**`, `${g.families.length} files from Nexus mod ${g.nexusId}, each a mod of its own with its own versions.`, "The box turns every file off and remembers which were on; ticking it again turns those back on."].join("  \n"),
      );
      // The worst of its files' states: a warning, else waiting for a deploy, else an update, else on or off.
      const colors = g.families.map((f) => statusColor(this.status(f.active), f.active.enabled));
      const color = ColorOrder.find((c) => colors.includes(c)) ?? (on ? "edgedeck.accent" : "disabledForeground");
      item.iconPath = new vscode.ThemeIcon("files", new vscode.ThemeColor(color));
      item.contextValue = "page";
      item.checkboxState = on ? vscode.TreeItemCheckboxState.Checked : vscode.TreeItemCheckboxState.Unchecked;
      return item;
    }
    if (node.type === "folder") {
      const item = new vscode.TreeItem(node.label || "(game folder)", node.filtered ? this.filterState(node) : this.stateOf(node, vscode.TreeItemCollapsibleState.Collapsed));
      item.id = node.filtered ? `${node.mod.id}/${node.label}?filter` : `${node.mod.id}/${node.label}`;
      const lib = this.library();
      const sizes = lib ? modSize(lib, node.mod).files : undefined;
      const bytes = sizes ? node.files.reduce((n, f) => n + (sizes.get(f) ?? 0), 0) : 0;
      item.description = `${node.files.length} file${node.files.length === 1 ? "" : "s"} · ${formatBytes(bytes)}`;
      item.iconPath = vscode.ThemeIcon.Folder;
      item.contextValue = "folder";
      item.tooltip = new vscode.MarkdownString([`**${node.label || "(game folder)"}**`, `${node.files.length} file${node.files.length === 1 ? "" : "s"} · ${formatBytes(bytes)}`, `From ${node.mod.name} ${node.mod.version}`.trim()].join("  \n"));
      return item;
    }
    if (node.type === "file") {
      const lib = this.library();
      const name = node.file.split("/").pop() ?? node.file;
      const item = new vscode.TreeItem(name, vscode.TreeItemCollapsibleState.None);
      item.id = `${node.mod.id}/${node.file}`;
      const sz = lib ? modSize(lib, node.mod) : undefined;
      const bytes = sz?.files.get(node.file) ?? 0;
      const when = sz?.mtimes.get(node.file);
      item.description = `${formatBytes(bytes)} · ${node.file.slice(0, -name.length - 1).replace(/^.*\//, "")}`;
      const ext = path.extname(name).toLowerCase();
      const kind = ({ ".archive": "REDengine archive", ".xl": "ArchiveXL config", ".reds": "redscript source", ".lua": "CET script", ".yaml": "TweakXL tweak", ".yml": "TweakXL tweak", ".tweak": "TweakXL tweak", ".dll": "RED4ext plugin or library", ".asi": "ASI plugin", ".json": "JSON", ".ini": "settings", ".txt": "text" } as Record<string, string>)[ext] ?? (ext ? `${ext.slice(1)} file` : "file");
      item.tooltip = new vscode.MarkdownString(
        [`**${name}**`, `${kind} · ${formatBytes(bytes)} (${bytes.toLocaleString()} bytes)`, when ? `Modified ${new Date(when).toLocaleString()}` : "", `Deploys to \`${node.file}\``, `From ${node.mod.name} ${node.mod.version}`.trim(), "Click to open the library copy. With hardlink deploy it is the same file as the one in the game folder."].filter(Boolean).join("  \n"),
      );
      item.contextValue = "file";
      if (lib) {
        const uri = vscode.Uri.file(path.join(modFolder(lib, node.mod), ...node.file.split("/")));
        item.resourceUri = uri;
        item.command = { command: "vscode.open", title: "Open", arguments: [uri] };
      }
      return item;
    }
    const { mod } = node;
    const status = this.status(mod);
    // Kept by the Filter for some of its files only: open, so the files it matched show. Its own id, so
    // VS Code does not carry the row's folded state over from the unfiltered list.
    const item = new vscode.TreeItem(node.label ?? mod.name, node.files ? this.filterState(node) : mod.files.length ? this.stateOf(node, vscode.TreeItemCollapsibleState.Collapsed) : vscode.TreeItemCollapsibleState.None);
    item.id = node.files ? `${mod.id}?filter` : mod.id;
    const others = families(this.library()!).find((f) => f.active.id === mod.id)?.mods.length ?? 1;
    const lib = this.library();
    const size = lib ? formatBytes(modSize(lib, mod).total) : "";
    item.description = [mod.version + (others > 1 ? ` (+${others - 1})` : ""), size, status].filter(Boolean).join("  ·  ");
    item.tooltip = new vscode.MarkdownString(
      [
        `**${mod.name}** ${mod.version}${others > 1 ? ` (${others} versions in the library)` : ""}`,
        `${mod.kinds.join(", ")} · ${filesText(mod.files.length)} · ${size} in the library`,
        `Added ${new Date(mod.added).toLocaleString()}`,
        mod.source.type === "edgemods" ? `From EDGEmods (${mod.source.edgemodsId})` : mod.source.type === "github" ? `From its GitHub release${mod.source.modId ? ` (Nexus mod ${mod.source.modId})` : ""}` : mod.source.type === "nexus" || mod.source.modId ? `Nexus mod ${mod.source.modId}${mod.nexus?.author ? ` by ${mod.nexus.author}` : ""}${mod.nexus?.checked ? ` · checked ${localDay(mod.nexus.checked)}` : ""}` : mod.source.type === "vortex" ? "Imported from Vortex" : mod.source.type === "project" ? `REDcode project ${mod.source.path ?? ""}` : mod.source.path ? `From ${mod.source.path}` : "",
        status ? `Status: ${status}` : "",
        "Click for details. Expand for folders and files.",
      ].filter(Boolean).join("  \n"),
    );
    // modNexus: the row also has Check for updates and Update.
    item.contextValue = mod.source.modId ? "modNexus" : "mod";
    item.command = { command: "edgedeck.details", title: "Details", arguments: [node] };
    item.checkboxState = mod.enabled ? vscode.TreeItemCheckboxState.Checked : vscode.TreeItemCheckboxState.Unchecked;
    const icon = status.includes("conflict") ? "warning" : status.includes("changed") ? "edit" : "package";
    item.iconPath = new vscode.ThemeIcon(icon, new vscode.ThemeColor(statusColor(status, mod.enabled)));
    return item;
  }
}
