// EDGEdeck: a simple mod manager for Cyberpunk 2077. The extension is a thin shell over src/core.ts:
// the Mods view, the four verbs (add, on/off, deploy, remove), undo, import from Vortex, the detail
// panel, and the archive conflict scan through REDbridge when it is available.

import { exec, execFile, spawn } from "node:child_process";
import fs from "./fsx";
import * as os from "node:os";
import * as path from "node:path";
import * as vscode from "vscode";
import { BridgeClient, BridgeIdleMs, compareVersions, findBridge, MinBridgeVersion } from "./bridgeClient";
import { answerFree } from "./bridgeFree";
import { edgedeckDataDir } from "./platform";
import { classify, rednodeManifest } from "./classifier";
import { enabledArchives, findArchiveConflicts, type ArchiveConflictSummary, type ArchiveListing } from "./conflicts";
import { deployAsync, deployMethod, detectChanges, modDeployPaths, modStatus, modsRemoved, modsTouched, writeDeployReport, pendingChanges, plan, readManifest, setDeployer, checkGameFree, undo, vortexManages, type Change, type Decision, type DeployResult, type PendingChange, type Plan } from "./deploy";
import { ChangesPanel, type ChangesMessage } from "./changesPanel";
import { dotnet10Root, installBridge, installDotnetRuntime, installedBridge, latestBridgeRelease, removeOlderBridges } from "./bridgeInstall";
import { ConflictsPanel, type ConflictsMessage } from "./conflictsPanel";
import { DetailPanel } from "./detailPanel";
import { activeFiles, findFomodRoot } from "./fomod";
import { finishFomodAdd, fomodAddStep, prepareFomodAdd, reprepareFomodAdd, sameVersionStep, type PreparedFomod } from "./fomodAdd";
import { openFomodInstaller } from "./fomodPanel";
import { activateVersion, droppedAppHalves, families, familyOf, renameFamily, familyUpdate, findSameVersion, type Family, settleNewVersion, familiesWithTwoOn, familyKey, versionFrom, cleanName, toolReleaseFamily, toolReleaseKeys } from "./families";
import { lineFile, lineName, lineOfFile, newestInLine, onlyLine, otherLineFiles, splitPage } from "./nexusLines";
import { cleanChoices, hasFomod, PageColumnsKey } from "./pageColumns";
import { childName, gatherGroups, groupOfFamily, groupToggle, pageGroups, setFamiliesOn, type PageGroup } from "./pageGroups";
import { checkFrameworks, frameworkDetail, frameworkSummary, type FrameworkCheck } from "./frameworks";
import { filterWords } from "./viewFilter";
import { FrameworkSources, frameworkFamily, frameworkStates, latestFrameworkRelease, missingFrameworks, takeOverFromBuild, type FrameworkRelease, type FrameworkSource, type FrameworkState } from "./frameworkGet";
import { FolderListings, moveOutOfGame, strays, takenOutFolder, unknownInGame, type Stray, type Unknown } from "./handPlaced";
import { loadRequirements, modNeeds, needsCount, refreshRequirements, saveRequirements, walkRequirements, walkSummary, type RequirementsCache, type Walk, type WalkItem } from "./requirements";
import { ModsPage, type PageMessage, type PageRow } from "./modsPage";
import { addSection, deleteSection, moveGroupInSection, moveInSection, moveSection, placeGroupNextTo, placeNextTo, putInSection, renameSection, sectionNameOf, sectionNameProblem, sectionsOf, setSectionOn } from "./sections";
import { filesText, formatBytes, forgetSizes, librarySize, localDay, modSize } from "./sizes";
import { edgemodsMods, installMods, type EdgemodsMod, type InstalledItem, type InstallItem, type InstallResult } from "./installMods";
import { ExtensionReplacedError, findSevenZip, removeTemp, unpackOrCopy } from "./extract";
import { findGame, gameRunning, gameVersion, isGameFolder, launchTarget, playerEnv, steamLibraries } from "./game";
import { holdsLibrary, moveLibrary, moveTarget, sameDrive } from "./libraryMove";
import { addMod, defaultLibraryPath, downloadsFolder, keepDownload, loadLibrary, modFolder, placeAbove, removeMod, saveLibrary, saveMod, sourcePath, type Library, type ModInfo, type ModSource } from "./library";
import { activeLoadout, deleteLoadout, exportLoadout, findLoadout, importLoadout, listLoadouts, loadoutNameProblem, loadoutState, makeActive, newLoadout, readLoadout, renameLoadout, saveLoadout, setInLoadout, syncActiveLoadout } from "./loadouts";
import { ModsView, type ModNode, type SetupStep } from "./modsView";
import { registerWiki } from "./wiki";
import { addLine, connect, findAssistants, SERVER, serverArgs, stateOf, titled, withCommands, type Assistant, type Run, type Runner } from "./connect";
import { md5OfFile } from "./fileBytes";
import { AlreadyUnderWay, single as singleBase, type SingleOptions } from "./single";
import { DownloadCancelled, DownloadQueue, downloadsAtOnce, progressText, SpeedMeter } from "./downloads";
import { download, modPageUrl, newestFile, NexusClient, versionNewer, type NexusFiles } from "./nexus";
import { ApiKeysPage, hasWebSocket, signIn } from "./nexusSso";
import { fetchUser, needsRefresh, OAuthTokens, refreshTokens, signInWithOAuth, tokenUser } from "./nexusOAuth";
import { currentEdgemodsHandler, currentNxmHandler, describeHandler, edgemodsCommand, EdgemodsScheme, forwarderCommand, linkFromQuery, nxmFromQuery, nxmReadError, parseNxm, readForwarder, registerEdgemodsHandler, registerNxmHandler, unregisterEdgemodsHandler, unregisterNxmHandler, UriAuthority, type LinkTarget } from "./nxm";
import { deployedRedmodPackages, deployRedmod, enabledRedmodPackages } from "./redmod";
import { addToProject, classifyProject, findProjectFile, hasPackedFiles, installProject, projectMod, projectName, sameNameMod, syncProjects, type BesideHow, type InstallProjectResult } from "./project";
import { countVortexMods, importFromVortex, importVortexChoices, listVortexMods,readVortexChoices, readVortexNames, vortexDisplayName, vortexStagingCandidates, vortexStateDir, type VortexChoices } from "./vortex";

let library: Library | undefined;
let view: ModsView;
let tree: vscode.TreeView<ModNode>;
let detail: DetailPanel;
let status: vscode.StatusBarItem;
let log: vscode.OutputChannel;
let sevenZa: string | undefined;
let extensionRoot = "";
/** Whether the signed-in Nexus account has Premium, kept at sign-in; undefined until known. */
const NexusPremiumKey = "edgedeck.nexusPremium";
/** Nexus downloads, as many at once as the account allows (downloadsAtOnce in downloads.ts says why). */
const downloadQueue = new DownloadQueue(() => downloadsAtOnce(globalState?.get<boolean>(NexusPremiumKey)));
let storageDir = "";
/** The game folder found through Steam, GOG or Epic, looked up once per reload. */
let detectedGame: string | undefined;
let extensionVersion = "0.0.0";
/** Started by a test runner, in a throwaway editor: leaves the user's nxm registration alone. */
let testRun = false;
let secrets: vscode.SecretStorage;
let globalState: vscode.Memento;
let bridge: BridgeClient | undefined;
let bridgeExe = "";
let scanTimer: NodeJS.Timeout | undefined;
/** A change came while nobody looked at this window: its archive scan waits (queueScan). */
let scanWaiting = false;
let state: { plan?: Plan; changes: Change[]; archive?: ArchiveConflictSummary; version?: string; bridgeInfo?: string; bridgeUpdate?: string; setup: SetupStep[]; nxmHandler?: string; edgemodsHandler?: string; vortexMods: number; strays: Map<string, Stray>; unknown: Unknown[] } = { changes: [], setup: [], vortexMods: 0, strays: new Map(), unknown: [] };

/** The game folder's listings for the stray scan, read again when the deploy record or the game changes. */
let gameListings: { key: string; listings: FolderListings } | undefined;
const archiveCache = new Map<string, { mtimeMs: number; resources: Map<string, string> }>();

export function activate(context: vscode.ExtensionContext): EDGEdeckApi {
  extensionRoot = context.extensionPath;
  storageDir = context.globalStorageUri.fsPath;
  extensionVersion = String((context.extension.packageJSON as { version?: string }).version ?? "0.0.0");
  testRun = context.extensionMode === vscode.ExtensionMode.Test;
  setDeployer("EDGEdeck in VS Code");
  secrets = context.secrets;
  globalState = context.globalState;
  log = vscode.window.createOutputChannel("EDGEdeck");
  log.appendLine(`EDGEdeck ${extensionVersion} starting`);
  status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 40);
  status.command = "edgedeck.deploy";
  status.show();
  sevenZa = findSevenZip(extensionRoot);

  view = new ModsView(() => library, statusFor, frameworkCheck, () => state.setup, hideOff, () => filterWords(viewFilter()));
  void vscode.commands.executeCommand("setContext", HideOffKey, hideOff());
  void vscode.commands.executeCommand("setContext", "edgedeck.filterOn", !!viewFilter());
  // Checkboxes by hand: a page group's box is not the sum of its files' boxes (pageGroups.ts).
  tree = vscode.window.createTreeView("edgedeck.mods", { treeDataProvider: view, showCollapseAll: false, manageCheckboxStateManually: true });
  // The view keeps each row's open or folded state itself: VS Code forgets it for a row a filter hid.
  context.subscriptions.push(
    tree.onDidExpandElement((e) => view.remember(e.element, true)),
    tree.onDidCollapseElement((e) => view.remember(e.element, false)),
  );
  detail = new DetailPanel((action, id) => run(() => detailAction(action, id)));
  conflictsPanel = new ConflictsPanel((m) => run(() => conflictsAction(m)));
  modsPage = new ModsPage((m) => run(() => pageAction(m)));
  changesPanel = new ChangesPanel((m) => run(() => changesAction(m)));
  registerWiki(context);

  context.subscriptions.push(
    log,
    status,
    tree,
    { dispose: () => bridge?.stop() },
    // A scan that waited for this window to be looked at (queueScan).
    vscode.window.onDidChangeWindowState(() => scanIfWaiting()),
    tree.onDidChangeVisibility(() => scanIfWaiting()),
    vscode.window.tabGroups.onDidChangeTabs(() => scanIfWaiting()),
    // REDcode's Stop REDbridge (#24): end this window's REDbridge when it is not in use.
    answerFree(
      () => bridge,
      () => vscode.workspace.name,
      (a) => a.result === "busy" && log.appendLine("REDbridge kept: REDcode's Stop REDbridge asked while it was reading an archive"),
    ),
    tree.onDidChangeCheckboxState((e) => {
      for (const [node, checked] of e.items) {
        if (node.type === "page" && library) {
          const group = pageGroups(families(library)).find((g) => g.key === node.group.key);
          if (group) toggleGroup(group);
          continue;
        }
        if (node.type !== "mod" || !library) continue;
        node.mod.enabled = checked === vscode.TreeItemCheckboxState.Checked;
        saveMod(library, node.mod);
        log.appendLine(`${node.mod.name}: ${node.mod.enabled ? "on" : "off"}`);
      }
      refresh();
    }),
    vscode.commands.registerCommand("edgedeck.addMod", () => run(addModCommand)),
    vscode.commands.registerCommand("edgedeck.importVortex", () => run(importVortexCommand)),
    vscode.commands.registerCommand("edgedeck.addProject", (uri?: vscode.Uri) => run(() => addProjectCommand(uri?.fsPath))),
    vscode.commands.registerCommand("edgedeck.saveLoadout", () => run(saveLoadoutCommand)),
    vscode.commands.registerCommand("edgedeck.loadLoadout", () => run(loadLoadoutCommand)),
    vscode.commands.registerCommand("edgedeck.exportLoadout", () => run(() => exportLoadoutCommand(library ? activeLoadout(library, state.version) : ""))),
    vscode.commands.registerCommand("edgedeck.importLoadout", () => run(importLoadoutCommand)),
    vscode.commands.registerCommand("edgedeck.deploy", () => run(deployCommand)),
    vscode.commands.registerCommand("edgedeck.undo", () => run(undoCommand)),
    vscode.commands.registerCommand("edgedeck.takeOut", () =>
      run(async () => {
        await takeOutCommand({ all: true });
      }),
    ),
    vscode.commands.registerCommand("edgedeck.runGame", () => run(runGameCommand)),
    vscode.commands.registerCommand("edgedeck.hideOff", () => setHideOff(true)),
    vscode.commands.registerCommand("edgedeck.filter", () => run(filterCommand)),
    vscode.commands.registerCommand("edgedeck.filterChange", () => run(filterCommand)),
    vscode.commands.registerCommand("edgedeck.clearFilter", () => setViewFilter("")),
    vscode.commands.registerCommand("edgedeck.showAll", () => setHideOff(false)),
    vscode.commands.registerCommand("edgedeck.moveLibrary", () => run(moveLibraryCommand)),
    vscode.commands.registerCommand("edgedeck.getFrameworks", () => run(getFrameworksCommand)),
    vscode.commands.registerCommand("edgedeck.updateAll", () => run(updateAllCommand)),
    vscode.commands.registerCommand("edgedeck.importFomodChoices", () => run(importFomodChoicesCommand)),
    vscode.commands.registerCommand("edgedeck.reviewFomod", (arg?: string | ModNode) => run(() => reviewFomodCommand(arg))),
    vscode.commands.registerCommand("edgedeck.remove", (node: ModNode) => run(() => removeCommand(modOf(node)))),
    vscode.commands.registerCommand("edgedeck.deployMod", (node: ModNode) => run(() => deployModCommand(modOf(node)))),
    vscode.commands.registerCommand("edgedeck.undeployMod", (node: ModNode) => run(() => undeployModCommand(modOf(node)))),
    // From the context menu with the row; from F2 with nothing, so the selected row.
    vscode.commands.registerCommand("edgedeck.rename", (node?: ModNode) => run(() => renameCommand(modOf(node ?? tree.selection[0])))),
    vscode.commands.registerCommand("edgedeck.details", (node: ModNode) => run(() => showDetails(modOf(node)))),
    vscode.commands.registerCommand("edgedeck.checkConflicts", () => run(showConflicts)),
    vscode.commands.registerCommand("edgedeck.openPage", () => run(showPage)),
    vscode.commands.registerCommand("edgedeck.suggestTheme", () => run(() => suggestTheme(true))),
    vscode.commands.registerCommand("edgedeck.showChanges", () => run(() => showChanges())),
    vscode.commands.registerCommand("edgedeck.getBridge", () => run(getBridgeCommand).then(() => refreshSetup())),
    vscode.commands.registerCommand("edgedeck.updateBridge", () => run(getBridgeCommand).then(() => refreshSetup())),
    vscode.commands.registerCommand("edgedeck.setup", () => run(setupCommand)),
    vscode.commands.registerCommand("edgedeck.mcpSetup", () => run(mcpSetupCommand)),
    ...registerMcp(),
    { dispose: () => stopWatching() },
    vscode.commands.registerCommand("edgedeck.hideSetupStep", (node: ModNode) => run(() => hideSetupStep(node))),
    secrets.onDidChange((e) => {
      if (e.key === NexusKeySecret || e.key === NexusTokensSecret) void refreshSetup();
    }),
    vscode.commands.registerCommand("edgedeck.pickGame", () => run(pickGameCommand)),
    vscode.commands.registerCommand("edgedeck.switchVersion", (node: ModNode) => run(() => switchVersionCommand(modOf(node)))),
    vscode.commands.registerCommand("edgedeck.moveUp", (node: ModNode) => move(modOf(node), -1)),
    vscode.commands.registerCommand("edgedeck.moveDown", (node: ModNode) => move(modOf(node), 1)),
    vscode.commands.registerCommand("edgedeck.addToProject", (node: ModNode) => run(() => addToProjectCommand(node))),
    vscode.commands.registerCommand("edgedeck.addArchiveToProject", (uri?: vscode.Uri) => run(() => addArchiveToProjectCommand(uri))),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      updateProjectContext();
      void updatePage();
    }),
    vscode.commands.registerCommand("edgedeck.revealInGame", (node: ModNode) => run(() => revealInGameCommand(node))),
    vscode.commands.registerCommand("edgedeck.openInExplorer", (node: ModNode) => {
      if (node?.type === "mod" && library) vscode.env.openExternal(vscode.Uri.file(modFolder(library, node.mod)));
    }),
    vscode.commands.registerCommand("edgedeck.openLibrary", () => {
      if (library) vscode.env.openExternal(vscode.Uri.file(library.root));
    }),
    vscode.commands.registerCommand("edgedeck.nexusSignIn", () => run(() => nexusSignInCommand().then(() => undefined))),
    vscode.commands.registerCommand("edgedeck.nexusSignOut", () => run(nexusSignOutCommand)),
    vscode.commands.registerCommand("edgedeck.nexusSetKey", () => run(() => nexusSetKeyCommand().then(() => undefined))),
    vscode.commands.registerCommand("edgedeck.nexusOpen", (node: ModNode) => run(() => nexusOpenCommand(modOf(node)))),
    vscode.commands.registerCommand("edgedeck.checkUpdates", () => run(() => checkUpdatesCommand(false))),
    vscode.commands.registerCommand("edgedeck.checkModUpdate", (node: ModNode) => run(async () => {
      const mod = modOf(node);
      if (mod) await checkUpdatesCommand(false, [mod]);
    })),
    vscode.commands.registerCommand("edgedeck.updateMod", (node: ModNode) => run(() => checkAndUpdateCommand(modOf(node)))),
    vscode.commands.registerCommand("edgedeck.checkRequirements", (node?: ModNode) => run(() => checkRequirementsCommand(modOf(node ?? tree.selection[0])))),
    vscode.commands.registerCommand("edgedeck.nexusAddLink", () => run(nexusAddLinkCommand)),
    vscode.commands.registerCommand("edgedeck.nexusHandleLinks", () => run(nexusHandleLinksCommand).then(() => refreshSetup(true))),
    vscode.commands.registerCommand("edgedeck.nexusReleaseLinks", () => run(nexusReleaseLinksCommand).then(() => refreshSetup(true))),
    vscode.commands.registerCommand("edgedeck.edgemodsHandleLinks", () => run(edgemodsHandleLinksCommand).then(() => refreshSetup(true))),
    vscode.commands.registerCommand("edgedeck.edgemodsReleaseLinks", () => run(edgemodsReleaseLinksCommand).then(() => refreshSetup(true))),
    vscode.window.registerUriHandler({ handleUri: (uri) => void run(() => handleUri(uri)) }),
    vscode.commands.registerCommand("edgedeck.refresh", () => reload()),
    vscode.commands.registerCommand("edgedeck.showLog", () => log.show(true)),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("edgedeck")) {
        void bridge?.stop();
        bridge = undefined;
        reload();
      }
    }),
  );

  reload();
  // Once an assistant was connected: its copy of the server follows this version of the extension. Never from an F5
  // window or a test run, whose build would then run in the player's assistant (EDGEfab's b90ce1d, EDGEfx's pattern);
  // Connect an Assistant puts it in place there only for a pick that uses it.
  if (fs.existsSync(mcpServerFile()) && context.extensionMode === vscode.ExtensionMode.Production) setTimeout(() => mcpServerCopy(), 5000);
  return api;
}

/**
 * What other extensions get from extensions.getExtension("edgemodders.edgedeck").exports. REDcode
 * uses it to install a packed project as a mod and deploy it, so one tool owns the game folder.
 * Keep it small and stable: bump apiVersion when a call changes meaning.
 */
export interface EDGEdeckApi {
  apiVersion: 1;
  /** The game folder EDGEdeck deploys to, or "" when it has none. */
  gamePath(): string;
  /** The id of the mod that follows this project, if EDGEdeck has one. */
  projectMod(projectFile: string): string | undefined;
  /**
   * Adds the project's packed output, or refreshes the mod that follows it, and turns it on. Does not
   * deploy. When EDGEdeck has a mod of the same name that does not follow this project, asks once:
   * use this project for it, keep both (the project as another version, on), or cancel (undefined).
   */
  installProject(projectFile: string): Promise<{ id: string; name: string; files: number; added: boolean } | undefined>;
  /** Names of the mods, other than `except`, whose changes wait for a deploy. */
  pendingMods(except?: string): string[];
  /** Deploys as EDGEdeck: Deploy does, with its questions and its result message. Undefined when refused or cancelled. */
  deploy(): Promise<ApiDeployResult | undefined>;
  /**
   * Deploys one mod's changes only: its files go in, are refreshed or come out (when it is off). Other
   * mods' changes stay waiting (`waiting` counts their files), and a file another mod wins stays
   * theirs. Same questions and result message as deploy(). Undefined when refused or cancelled.
   */
  deployMod(id: string): Promise<ApiDeployResult | undefined>;
  /** Turns a mod off; the next deploy removes its files from the game. */
  turnOff(id: string): void;
  /**
   * For the EDGEmods extension (EDGEdeck#16, since 0.34.0): installs downloaded EDGEmods releases in
   * the given order, requirements first, all or nothing, and turns each on in the active loadout.
   * Does not deploy. A release the library has already is listed in `skipped`. On a failure the
   * library is as it was before the call, and `failed` says which mod, at what step, and why.
   */
  installMods(mods: InstallItem[], options?: { title?: string }): Promise<InstallResult>;
  /** For the EDGEmods extension (EDGEdeck#16, since 0.34.0): every EDGEmods release in the library. */
  edgemodsMods(): EdgemodsMod[];
  /**
   * For a tool's own release (EDGEanim's app for the game, asked for by REDcode and EDGEanim): adds the
   * downloaded file (its SHA-256 checked by the caller) to the library and turns it on in place of its
   * older version, which stays in the library, off. Does not deploy: call deployMod(id), which also takes
   * out files only the older version had. The same version already there is turned on, not added again
   * (`added` false). `key` names the family for every version (a REDnode app's id, such as "edgeanim";
   * a zip of that app the player added by hand is found by it too). Undefined when cancelled.
   */
  installRelease?(item: ReleaseItem): Promise<{ id: string; version: string; added: boolean; replaced?: string } | undefined>;
  /** The version of a tool's release that is on, else the newest in the library; undefined when there is none. */
  releaseMod?(key: string): { id: string; version: string; on: boolean; deployed: boolean } | undefined;
}

/** installRelease's file: the downloaded release and what its maker knows of it. */
export interface ReleaseItem {
  /** The .zip (or a folder); EDGEdeck copies the files it needs into its library. */
  file: string;
  /** The same for every version, such as "edgeanim": the family. */
  key: string;
  name: string;
  version: string;
  /** The release's page, kept as the mod's source. */
  page: string;
}

/**
 * A deploy's result for other extensions. `lost`: mods that are on but lost files to a mod above them
 * (ids, and the winner's name), so REDcode can say when the game still has another build.
 */
export interface ApiDeployResult {
  linked: number;
  removed: number;
  kept: number;
  skipped: string[];
  conflicts: number;
  lost: { mod: string; files: number; winner: string; winnerName: string }[];
  /** deployMod: files of other mods' changes left for the next deploy. */
  waiting?: number;
}

function apiResult(result: DeployResult): ApiDeployResult {
  const nameOf = (id: string) => library?.mods.find((m) => m.id === id)?.name ?? id;
  return {
    linked: result.linked,
    removed: result.removed,
    kept: result.kept,
    skipped: result.skipped,
    conflicts: state.plan?.conflicts.length ?? 0,
    lost: result.lost.map((l) => ({ ...l, winnerName: nameOf(l.winner) })),
    ...(result.waiting !== undefined ? { waiting: result.waiting } : {}),
  };
}

function needLibrary(): Library {
  if (!library) throw new Error("EDGEdeck has no library loaded; see the EDGEdeck log.");
  return library;
}

/** A mod in a sentence: name, version, and the project folder when it follows one (two can share a name). */
function describeMod(mod: ModInfo): string {
  return `${mod.name}${mod.version ? ` ${mod.version}` : ""}${mod.source.type === "project" && mod.source.path ? ` (${path.dirname(mod.source.path)})` : ""}`;
}

/**
 * Before a project goes in: when EDGEdeck has a mod of its name that does not follow it (another
 * project folder, or a download), asks once what to do with the two. Undefined when there is nothing
 * to ask, "cancel" when the question was closed.
 */
async function askBeside(lib: Library, projectFile: string): Promise<{ mod: ModInfo; how: BesideHow } | undefined | "cancel"> {
  const other = sameNameMod(lib, projectFile);
  if (!other) return undefined;
  const isProject = other.source.type === "project";
  const a = await vscode.window.showWarningMessage(
    `EDGEdeck already has ${describeMod(other)}. What should happen to it?`,
    {
      modal: true,
      detail: [
        isProject ? `Use this project: ${other.name} follows ${path.dirname(projectFile)} from now on and gets its files. No second mod.` : "",
        `Keep both: this project becomes another version of ${other.name} and is on in its place. Switch version goes back.`,
      ].filter(Boolean).join("\n\n"),
    },
    ...(isProject ? ["Use this project"] : []),
    "Keep both",
  );
  if (!a) return "cancel";
  return { mod: other, how: a === "Use this project" ? "follow" : "version" };
}

/** installProject with the same-name question, logged. Undefined when the user cancelled. */
async function installProjectAsking(projectFile: string, forWhom: string): Promise<InstallProjectResult | undefined> {
  const lib = needLibrary();
  const beside = await askBeside(lib, projectFile);
  if (beside === "cancel") {
    log.appendLine(`${projectName(projectFile)}: not added (cancelled at the same-name question)`);
    return undefined;
  }
  const before = beside && describeMod(beside.mod);
  const r = installProject(lib, projectFile, beside);
  const how = r.beside?.how === "follow" ? `; ${before} follows this project now` : r.beside ? `; another version of ${before}, on in its place` : "";
  log.appendLine(`${r.added ? "Added" : "Refreshed"} ${r.mod.name} ${r.mod.version} from project ${projectFile}${forWhom} (${filesText(r.mod.files.length)}, ${r.mod.kinds.join(", ")})${how}`);
  refresh();
  return r;
}

const api: EDGEdeckApi = {
  apiVersion: 1,
  gamePath: () => settings().gamePath,
  projectMod: (projectFile) => library?.mods.find((m) => m.source.type === "project" && m.source.path?.toLowerCase() === projectFile.toLowerCase())?.id,
  installProject: async (projectFile) => {
    const r = await installProjectAsking(projectFile, " for REDcode");
    return r && { id: r.mod.id, name: r.mod.name, files: r.mod.files.length, added: r.added };
  },
  pendingMods: (except) => {
    const lib = needLibrary();
    const { gamePath } = settings();
    if (!isGameFolder(gamePath)) return [];
    const ids = new Set(pendingChanges(lib, gamePath, plan(lib, gamePath)).map((c) => c.mod));
    ids.delete(except ?? "");
    ids.delete("edgedeck");
    return [...ids].map((id) => lib.mods.find((m) => m.id === id)?.name ?? id);
  },
  deploy: async () => {
    const result = await deployNow();
    return result && apiResult(result);
  },
  deployMod: async (id) => {
    const mod = needLibrary().mods.find((m) => m.id === id);
    if (!mod) throw new Error(`EDGEdeck has no mod with id ${id}`);
    const result = await deployNow(mod);
    return result && apiResult(result);
  },
  turnOff: (id) => {
    const lib = needLibrary();
    const mod = lib.mods.find((m) => m.id === id);
    if (!mod) throw new Error(`EDGEdeck has no mod with id ${id}`);
    mod.enabled = false;
    saveMod(lib, mod);
    refresh();
  },
  installMods: (mods, options) => installEdgemods(mods, options?.title),
  edgemodsMods: () => (library ? edgemodsMods(library, settings().gamePath) : []),
  installRelease: (item) => installRelease(item),
  releaseMod: (key) => {
    const lib = needLibrary();
    const fam = typeof key === "string" ? toolReleaseFamily(lib, key) : undefined;
    if (!fam) return undefined;
    const ids = new Set((readManifest(settings().gamePath)?.files ?? []).map((e) => e.mod));
    return { id: fam.active.id, version: fam.active.version, on: fam.active.enabled, deployed: ids.has(fam.active.id) };
  },
};

/**
 * installRelease for other extensions: a tool's downloaded release into the library, on in place of its
 * older version. The add runs as Add mod does (options asked, a FOMOD window when it has one), quietly.
 */
async function installRelease(item: ReleaseItem): Promise<{ id: string; version: string; added: boolean; replaced?: string } | undefined> {
  const lib = needLibrary();
  for (const f of ["file", "key", "name", "version", "page"] as const) if (typeof item?.[f] !== "string" || !item[f].trim()) throw new Error(`installRelease needs ${f}.`);
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(item.key)) throw new Error(`installRelease's key ${item.key} holds characters a family key cannot.`);
  if (!fs.existsSync(item.file)) throw new Error(`installRelease: ${item.file} is not there.`);
  const fam = toolReleaseFamily(lib, item.key);
  const turnOn = (mod: ModInfo) => {
    if (!mod.enabled || (fam && fam.active.id !== mod.id)) activateVersion(lib, mod);
    if (!mod.enabled) {
      mod.enabled = true;
      saveMod(lib, mod);
    }
  };
  const before = fam?.active;
  const same = fam?.mods.find((m) => m.version === item.version);
  if (same) {
    // Said as it was before: turnOn changes it (EDGEweb's run, 2026-12-29: "on" was written for a mod that was off).
    const wasOn = same.enabled;
    turnOn(same);
    log.appendLine(`${item.name} ${item.version}: already in the library, ${wasOn ? "on" : "turned on"}`);
    refresh();
    return { id: same.id, version: same.version, added: false, ...(before && before.id !== same.id ? { replaced: before.id } : {}) };
  }
  const mod = await addFrom(item.file, { name: fam?.name ?? item.name, version: item.version, source: { type: "github", path: item.page }, quiet: true, family: fam?.key });
  if (!mod) return undefined;
  if (!toolReleaseKeys(item.key).includes(familyKey(mod))) {
    mod.family = `release:${item.key.toLowerCase()}`;
    saveMod(lib, mod);
  }
  turnOn(mod);
  log.appendLine(`${item.name} ${item.version}: added from ${item.page}${before ? `, on in place of ${before.version || "the earlier one"}` : ""}`);
  refresh();
  return { id: mod.id, version: mod.version, added: true, ...(before && before.id !== mod.id ? { replaced: before.id } : {}) };
}

/** One installMods call at a time: a second one while the first runs is refused, not queued. */
let installingEdgemods = false;

/** installMods for the EDGEmods extension: the questions in VS Code, a progress line, the log. */
async function installEdgemods(mods: InstallItem[], title?: string): Promise<InstallResult> {
  const first = Array.isArray(mods) && typeof mods[0]?.modId === "string" ? mods[0].modId : "";
  if (!library) return { ok: false, failed: { modId: first, step: "check", reason: "EDGEdeck has no library loaded; the EDGEdeck log says why." }, undone: [] };
  if (installingEdgemods) return { ok: false, failed: { modId: first, step: "check", reason: "EDGEdeck is already installing mods from EDGEmods. Try again when it has finished." }, undone: [] };
  installingEdgemods = true;
  const lib = library;
  try {
    const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: title || "Installing from EDGEmods" }, (progress) =>
      installMods(lib, mods, {
        sevenZa,
        progress: (text) => progress.report({ message: text }),
        pickOption: async (item, options) =>
          (await vscode.window.showQuickPick(options.map((o) => ({ label: o.label })), { placeHolder: `${item.name} comes with a choice. Which one?`, title: "Choose an option", ignoreFocusOut: true }))?.label,
        fomodWindow: (item, p) =>
          openFomodInstaller({ title: `${item.name} ${item.version}`, subtitle: installerSubtitle(p), cfg: p.cfg, root: p.root, choices: p.applied.choices, warnings: p.applied.warnings, ctx: { activeFiles: activeFiles(lib) } }),
      }),
    );
    if (result.ok) {
      const list = (xs: InstalledItem[]) => xs.map((x) => `${x.modId} ${x.version} (${x.id})`).join(", ");
      log.appendLine(`From EDGEmods: installed ${result.installed.length ? list(result.installed) : "nothing new"}${result.skipped.length ? `; already in the library: ${list(result.skipped)}` : ""}; all on, not deployed`);
    } else {
      log.appendLine(`From EDGEmods: nothing installed. ${result.failed.modId} failed at ${result.failed.step}: ${result.failed.reason}${result.undone.length ? ` (undone: ${result.undone.join(", ")})` : ""}`);
    }
    return result;
  } finally {
    installingEdgemods = false;
    refresh();
  }
}

export function deactivate(): void {
  void bridge?.stop();
}

function modOf(node: ModNode | undefined): ModInfo | undefined {
  return node && (node.type === "mod" || node.type === "folder" || node.type === "file") ? node.mod : undefined;
}

// ---- setup: what is missing, as rows in the tree, buttons on the page and welcome content ---

const SetupHiddenKey = "edgedeck.setupHidden";

/** Every step, done or not, in the order they matter. */
async function allSetupSteps(): Promise<(SetupStep & { done: boolean })[]> {
  const signedIn = await nexusSignedIn();
  const handler = describeHandler(state.nxmHandler);
  return [
    { id: "game", label: "Find the game folder", detail: "Not found through Steam, GOG or Epic", command: "edgedeck.pickGame", done: isGameFolder(settings().gamePath) },
    libraryDriveStep(),
    frameworksStep(),
    { id: "bridge", label: "Get REDbridge", detail: "Sees conflicts inside archives; a 70 MB download", command: "edgedeck.getBridge", done: !!bridgeExe },
    { id: "nexus", label: "Sign in to Nexus Mods", detail: "For updates and downloads from the site", command: "edgedeck.nexusSignIn", done: signedIn },
    { id: "links", label: "Handle Nexus download links", detail: `Mod manager download buttons go to ${handler} now`, command: "edgedeck.nexusHandleLinks", done: handler === "EDGEdeck" },
    edgemodsLinksStep(),
    vortexStep(),
  ];
}

function vortexStep(): SetupStep & { done: boolean } {
  return { id: "vortex", label: "Import from Vortex", detail: `${state.vortexMods} mod${state.vortexMods === 1 ? "" : "s"} in Vortex, none in the library yet`, command: "edgedeck.importVortex", done: !state.vortexMods || !!library?.mods.some((m) => m.source.type === "vortex") };
}

/**
 * The steps that hang on the library itself follow it at once: after an import from Vortex (EDGEweb's run, 2026-12-30:
 * "Get the frameworks" and "Import from Vortex" stayed until a Refresh), an add or a remove. Only when one of them
 * changed between done and not done, so a toggle costs two checks, not the whole list.
 */
function libraryStepsChanged(): boolean {
  const hidden = new Set(globalState.get<string[]>(SetupHiddenKey, []));
  return [frameworksStep(), vortexStep()].some((s) => !hidden.has(s.id) && state.setup.some((x) => x.id === s.id) === s.done);
}

/** Recomputes the steps to show; `full` re-reads the nxm handler from the registry. */
async function refreshSetup(full = false): Promise<void> {
  const target = linkTarget();
  let stale = false;
  let want: LinkTarget | undefined;
  if (full) {
    // Read first, then store: refresh() replaces `state` while the read waits, and
    // `state.nxmHandler = await ...` would write into the object it replaced.
    const handler = await currentNxmHandler();
    state.nxmHandler = handler;
    // Our own entry, but not the current one: the PowerShell forwarder of 0.27.0 to 0.32.0 (a
    // crafted link could run code through it), one for an editor no longer there, or one for
    // another editor that is (the user handed the links to it there: kept for that editor).
    const fw = handler ? readForwarder(handler) : undefined;
    const elsewhere = fw?.exe && fs.existsSync(fw.exe) && fw.exe.toLowerCase() !== target.exe?.toLowerCase() ? fw.exe : undefined;
    if (fw) want = elsewhere ? { exe: elsewhere, scheme: fw.scheme } : target.exe ? target : undefined;
    stale = !!fw && !!want && handler !== forwarderCommand(want);
    const current = !fw ? "" : !stale ? (elsewhere ? `, through ${elsewhere}` : ", current") : fw.old ? ", the old PowerShell forwarder" : ", from an older build";
    log.appendLine(`Nexus download links go to: ${describeHandler(handler)}${current}${nxmReadError ? ` (${nxmReadError.trim()})` : ""}`);
  }
  // Never from a test run: its editor is a throwaway copy.
  if (stale && want && !testRun) {
    try {
      await registerNxmHandler(want);
      state.nxmHandler = forwarderCommand(want);
      log.appendLine(`Nexus download links: updated EDGEdeck's handler, through ${want.exe}`);
    } catch (err) {
      log.appendLine(`Nexus download links: could not update the handler: ${(err as Error).message}`);
    }
  }
  if (full) await refreshEdgemodsLinks(target);
  const hidden = new Set(globalState.get<string[]>(SetupHiddenKey, []));
  const all = await allSetupSteps();
  state.setup = all.filter((s) => !s.done && !hidden.has(s.id));
  for (const s of all) void vscode.commands.executeCommand("setContext", `edgedeck.setup.${s.id}`, !s.done && !hidden.has(s.id));
  view.refresh();
  void updatePage();
}

async function hideSetupStep(node: ModNode | undefined): Promise<void> {
  if (node?.type !== "setup") return;
  const hidden = new Set(globalState.get<string[]>(SetupHiddenKey, []));
  hidden.add(node.step.id);
  await globalState.update(SetupHiddenKey, [...hidden]);
  log.appendLine(`Setup: "${node.step.label}" hidden. EDGEdeck: Set up... shows every step again.`);
  await refreshSetup();
}

/** The palette's "EDGEdeck: Set up...": every step with its state, and hidden ones come back. */
async function setupCommand(): Promise<void> {
  await globalState.update(SetupHiddenKey, []);
  await refreshSetup(true);
  const all = await allSetupSteps();
  const picked = await vscode.window.showQuickPick(
    all.map((s) => ({ label: `${s.done ? "$(check)" : "$(circle-large-outline)"} ${s.label}`, description: s.done ? "done" : s.detail, step: s })),
    { title: "EDGEdeck: Set up", placeHolder: "Pick a step to do it" },
  );
  if (picked && !picked.step.done) await vscode.commands.executeCommand(picked.step.command);
}

function settings(): { gamePath: string; libraryPath: string; bridgePath: string; dotnetRoot: string; checkUpdates: boolean; vortexStaging: string } {
  const cfg = vscode.workspace.getConfiguration("edgedeck");
  return {
    gamePath: cfg.get<string>("gamePath", "") || detectedGame || "",
    libraryPath: cfg.get<string>("libraryPath", "") || defaultLibraryPath(),
    bridgePath: cfg.get<string>("bridgePath", ""),
    dotnetRoot: cfg.get<string>("dotnetRoot", ""),
    checkUpdates: cfg.get<boolean>("nexusCheckUpdatesOnStart", true),
    vortexStaging: cfg.get<string>("vortexStagingPath", ""),
  };
}

/** `single` (single.ts) with the log: one at a time per key; a second start gets a short notice. */
function single<A extends unknown[], R>(key: Parameters<typeof singleBase>[0], what: Parameters<typeof singleBase>[1], fn: (...args: A) => Promise<R>, opts: SingleOptions = {}): (...args: A) => Promise<R> {
  return singleBase(key, what, fn, { ...opts, log: (line) => log.appendLine(line) });
}

async function run(fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof AlreadyUnderWay) {
      void vscode.window.showInformationMessage(err.message);
      return;
    }
    if (err instanceof DownloadCancelled) return; // The player pressed Cancel; the log has a line.
    if (err instanceof ExtensionReplacedError) {
      log.appendLine(`Error: ${err.message}`);
      void vscode.window.showWarningMessage(err.message, "Reload window").then((a) => a && vscode.commands.executeCommand("workbench.action.reloadWindow"));
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    log.appendLine(`Error: ${message}`);
    void vscode.window.showErrorMessage(`EDGEdeck: ${message}`, "Show log").then((a) => a && log.show(true));
  }
}

/** The latest Vortex count started: an older one finishing late is dropped. */
let vortexCount = 0;

function reload(): void {
  forgetSizes();
  const configured = vscode.workspace.getConfiguration("edgedeck").get<string>("gamePath", "");
  detectedGame = configured ? undefined : findGame();
  const { libraryPath, gamePath } = settings();
  try {
    library = loadLibrary(libraryPath, gamePath);
    const how = configured ? "from the edgedeck.gamePath setting" : detectedGame ? "found through Steam, GOG or Epic" : "not found";
    log.appendLine(`Library: ${libraryPath} (${library.mods.length} mods), game: ${gamePath || "(none)"} (${how})`);
    if (!configured && !detectedGame) {
      const libs = steamLibraries();
      log.appendLine(`  Steam libraries checked: ${libs.length ? libs.join("; ") : "none (Steam is not in the registry)"}`);
      log.appendLine("  Use EDGEdeck: Pick the game folder... to set it, and please report the lines above if the game is in one of those libraries.");
    }
  } catch (err) {
    library = undefined;
    log.appendLine(`Could not open the library at ${libraryPath}: ${String(err)}`);
    void vscode.window.showErrorMessage(`EDGEdeck could not open the library at ${libraryPath}. See the log.`);
  }
  bridgeExe = findBridge(settings().bridgePath, extensionRoot) ?? installedBridge(storageDir) ?? "";
  reloadRequirements();
  // Counted in the background: the Set up step follows when the number is in, the window never waits.
  const counting = ++vortexCount;
  void countVortexMods(gamePath, settings().vortexStaging || undefined).then(
    (n) => {
      if (counting !== vortexCount || n === state.vortexMods) return;
      state.vortexMods = n;
      void run(() => refreshSetup());
    },
    (err) => {
      if (counting !== vortexCount) return;
      state.vortexMods = 0;
      log.appendLine(`Vortex staging folder not readable: ${String(err)}`);
    },
  );
  void run(() => refreshSetup(true));
  void gameVersion(gamePath).then((v) => {
    state.version = v;
    tree.description = v ? `Cyberpunk 2077 ${v}` : undefined;
    updateStatus();
    view.refresh();
    void updatePage();
    void run(() => gameChanged(v));
  });
  refresh();
  watchLibrary(libraryPath, gamePath);
  void run(maybeCheckUpdates);
  void run(maybeCheckBridge);
  void run(maybeCheckRequirements);
}

// ---- Add to REDcode project: a mod's files, or any .archive, into the open REDcode project ------

/** The open project: the first .cpmodproj directly inside a workspace folder, as REDcode sees it. */
function currentProject(): string | undefined {
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    const file = findProjectFile(folder.uri.fsPath);
    if (file) return file;
  }
  return undefined;
}

function updateProjectContext(): void {
  void vscode.commands.executeCommand("setContext", "edgedeck.projectOpen", !!currentProject());
}

/** What redcode.extractToProject returns (REDcode request #1): project-relative paths. */
interface ExtractResult {
  written: string[];
  kept: string[];
  failed: string[];
}

/**
 * Puts resources from an .archive file into the open project's source\archive, through REDcode's
 * redcode.extractToProject. Asks which resources (all, or a pick), and whether to replace the ones
 * the project already has with those from `from` (a mod's name, or the archive's). Undefined when
 * the user backed out.
 */
async function extractArchiveToProject(file: string, from: string, projectLabel: string): Promise<{ written: string[]; summary: string } | undefined> {
  const archiveName = path.basename(file);
  let resources: Map<string, string>;
  try {
    resources = await archiveResources(file);
  } catch (err) {
    return { written: [], summary: `${archiveName} not read: ${err instanceof Error ? err.message : String(err)}` };
  }
  const names = [...resources].map(([hash, n]) => n || hash).sort((a, b) => a.localeCompare(b));
  if (!names.length) return { written: [], summary: `${archiveName} holds no resources` };
  const how = await vscode.window.showQuickPick(
    [
      { label: `All ${names.length} resource${names.length === 1 ? "" : "s"}`, all: true },
      { label: "Choose resources...", all: false },
    ],
    { title: `${archiveName}: put which resources in ${projectLabel}?`, placeHolder: "They go to source\\archive at their game paths, through REDcode" },
  );
  if (!how) return undefined;
  let paths = names;
  if (!how.all) {
    const picked = await vscode.window.showQuickPick(
      names.map((n) => ({ label: n.split("\\").pop() ?? n, description: n })),
      { title: `${archiveName}: resources for ${projectLabel}`, canPickMany: true, matchOnDescription: true, placeHolder: "Type to filter by name or path" },
    );
    if (!picked?.length) return undefined;
    paths = picked.map((p) => p.description);
  }
  const call = (overwrite: boolean, list: string[]) => vscode.commands.executeCommand<ExtractResult>("redcode.extractToProject", { archive: file, paths: list, overwrite });
  let r = await call(false, paths);
  if (r.kept.length) {
    const a = await vscode.window.showWarningMessage(`${r.kept.length} of these ${r.kept.length === 1 ? "is" : "are"} already in ${projectLabel}. Replace ${r.kept.length === 1 ? "it" : "them"} with the one${r.kept.length === 1 ? "" : "s"} from ${from}?`, { modal: true, detail: r.kept.slice(0, 8).join("\n") + (r.kept.length > 8 ? `\n...and ${r.kept.length - 8} more` : "") }, "Replace", "Keep mine");
    if (a === "Replace") {
      // REDcode reports kept files as project paths: source\archive\<game path>.
      const again = await call(true, r.kept.map((k) => k.replace(/^source[\\/]archive[\\/]/i, "")));
      r = { written: [...r.written, ...again.written], kept: [], failed: [...r.failed, ...again.failed] };
    }
  }
  const bits = [`${r.written.length} resource${r.written.length === 1 ? "" : "s"} from ${archiveName} under source\\archive`];
  if (r.kept.length) bits.push(`${r.kept.length} kept as yours`);
  if (r.failed.length) bits.push(`${r.failed.length} failed (see REDcode's log)`);
  return { written: r.written, summary: bits.join(", ") };
}

/** The open project, or undefined after saying there is none (and offering REDcode's New Project). */
async function projectOrSay(): Promise<string | undefined> {
  const project = currentProject();
  if (project) return project;
  const commands = await vscode.commands.getCommands(true);
  const canCreate = commands.includes("redcode.newProject");
  const a = await vscode.window.showWarningMessage("No REDcode project is open. Open the folder that holds a .cpmodproj file, or create a project with REDcode.", ...(canCreate ? ["New Project"] : []));
  if (a === "New Project") await vscode.commands.executeCommand("redcode.newProject");
  return undefined;
}

/**
 * Add an archive to the REDcode project: an .archive from anywhere (one a contributor sent, say)
 * straight into the project's source\archive, without adding it to the library or the game.
 */
async function addArchiveToProjectCommand(uri: vscode.Uri | undefined): Promise<void> {
  const project = await projectOrSay();
  if (!project) return;
  const commands = await vscode.commands.getCommands(true);
  if (!commands.includes("redcode.extractToProject")) {
    void vscode.window.showWarningMessage("Putting an archive's resources in a project needs REDcode 0.6.1 or newer.");
    return;
  }
  let file = uri?.fsPath;
  if (!file) {
    const picked = await vscode.window.showOpenDialog({ title: "Add an archive to the REDcode project", canSelectMany: false, filters: { "Cyberpunk 2077 archive": ["archive"] }, openLabel: "Add to project" });
    file = picked?.[0]?.fsPath;
  }
  if (!file) return;
  const name = projectName(project);
  const r = await extractArchiveToProject(file, path.basename(file), name);
  if (!r) return;
  log.appendLine(`Add to project (${name}): ${r.summary} (${file})${r.written.length ? `\n  ${r.written.join("\n  ")}` : ""}`);
  if (commands.includes("redcode.refreshProject")) void vscode.commands.executeCommand("redcode.refreshProject");
  void vscode.window.showInformationMessage(`${r.summary}.`);
}

async function addToProjectCommand(node: ModNode | undefined): Promise<void> {
  const mod = modOf(node);
  if (!library || !mod || !node) return;
  const project = await projectOrSay();
  if (!project) return;
  const files = node.type === "file" ? [node.file] : node.type === "folder" ? node.files : mod.files;
  const name = projectName(project);
  let result = addToProject(library, mod, files, project);
  if (result.kept.length) {
    // A file the project already has, with other content: ask, since replacing it loses edits.
    const replace = new Set<string>();
    for (const rel of result.kept) {
      const f = rel.split(path.sep).slice(2).join("/");
      const a = await vscode.window.showWarningMessage(`${rel} is already in ${name} with different content. Replace it with ${mod.name}'s file?`, { modal: true }, "Replace", "Keep mine");
      if (a === "Replace") replace.add(f);
    }
    if (replace.size) {
      const again = addToProject(library, mod, [...replace], project, replace);
      result = { ...result, copied: [...result.copied, ...again.copied], kept: result.kept.filter((r) => !again.copied.includes(r)) };
    }
  }
  const n = result.copied.length;
  const parts = [n ? `${n} file${n === 1 ? "" : "s"} added to ${name} under source\\resources` : `Nothing added to ${name}`];
  if (result.same.length) parts.push(`${result.same.length} already there`);
  if (result.kept.length) parts.push(`${result.kept.length} kept as yours`);
  const commands = await vscode.commands.getCommands(true);
  const extracted: string[] = [];
  if (result.archives.length) {
    if (commands.includes("redcode.extractToProject")) {
      for (const rel of result.archives) {
        const r = await extractArchiveToProject(sourcePath(library, mod, rel), mod.name, name);
        if (r) {
          extracted.push(...r.written);
          parts.push(r.summary);
        }
      }
    } else {
      parts.push(`${result.archives.length} .archive file${result.archives.length === 1 ? "" : "s"} skipped: putting an archive's resources in a project needs REDcode`);
    }
  }
  log.appendLine(`Add to project (${name}): ${parts.join("; ")}${[...result.copied, ...extracted].length ? `\n  ${[...result.copied, ...extracted].join("\n  ")}` : ""}`);
  if (commands.includes("redcode.refreshProject")) void vscode.commands.executeCommand("redcode.refreshProject");
  const single = result.copied.length === 1 && !extracted.length ? path.join(path.dirname(project), result.copied[0]) : undefined;
  void vscode.window.showInformationMessage(`${parts.join(". ")}.`, ...(single ? ["Open"] : [])).then((a) => {
    if (a === "Open" && single) void vscode.window.showTextDocument(vscode.Uri.file(single));
  });
}

// ---- MCP: the verbs as tools for assistants ----------------------------------------------------

function mcpArgs(): string[] {
  const s = settings();
  const args = [path.join(extensionRoot, "dist", "mcp.js"), "--library", s.libraryPath];
  if (s.gamePath) args.push("--game", s.gamePath);
  return args;
}

/**
 * Registers the server with VS Code's own MCP support (1.101 and later), so agents VS Code hosts
 * see EDGEdeck's tools without any setup. VS Code's binary runs it as Node. Older VS Code: nothing.
 */
function registerMcp(): vscode.Disposable[] {
  const lm = (vscode as unknown as { lm?: { registerMcpServerDefinitionProvider?: (id: string, p: unknown) => vscode.Disposable } }).lm;
  const Def = (vscode as unknown as { McpStdioServerDefinition?: new (label: string, command: string, args: string[], env: Record<string, string>, version?: string) => unknown }).McpStdioServerDefinition;
  if (!lm?.registerMcpServerDefinitionProvider || !Def) return [];
  const changed = new vscode.EventEmitter<void>();
  return [
    changed,
    lm.registerMcpServerDefinitionProvider("edgedeck.mcp", {
      onDidChangeMcpServerDefinitions: changed.event,
      provideMcpServerDefinitions: () => [new Def("EDGEdeck", process.execPath, mcpArgs(), { ELECTRON_RUN_AS_NODE: "1" }, extensionVersion)],
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("edgedeck")) changed.fire();
    }),
  ];
}

/** Where Connect an Assistant puts the MCP server: %LOCALAPPDATA%\EDGEdeck\server\edgedeck-mcp.cjs (on Linux under ~/.local/share). */
function mcpServerFile(): string {
  return path.join(edgedeckDataDir(), "server", "edgedeck-mcp.cjs");
}

/**
 * The MCP server copied where an update of the extension does not move it, with what it looks for one
 * folder up from itself (as in the extension): bin\7za.exe, and a package.json with its version, so a
 * client sees which EDGEdeck it came from. Run by the command and at each start once a copy exists, so
 * it follows the installed extension. A copy that fails (a 7za.exe a running server holds) is logged and
 * the one there is kept.
 */
function mcpServerCopy(): string {
  const file = mcpServerFile();
  const base = path.dirname(path.dirname(file));
  const copy = (from: string, to: string) => {
    try {
      if (fs.existsSync(to) && fs.statSync(to).size === fs.statSync(from).size && to.endsWith(".exe")) return;
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
    } catch (err) {
      log.appendLine(`MCP: could not copy ${path.basename(from)} to ${to}: ${err instanceof Error ? err.message : String(err)}; the copy there stays`);
    }
  };
  copy(path.join(extensionRoot, "dist", "mcp.js"), file);
  const sevenZa = path.join(extensionRoot, "bin", "7za.exe");
  if (fs.existsSync(sevenZa)) copy(sevenZa, path.join(base, "bin", "7za.exe"));
  try {
    fs.writeFileSync(path.join(base, "package.json"), JSON.stringify({ name: "edgedeck-mcp", version: extensionVersion, private: true }, null, 2));
  } catch {
    // Only the version a client shows.
  }
  return file;
}

/** A command line through the shell (claude and codex are often .cmd files), off the extension host's thread. */
const shellRun: Run = (line, cwd) =>
  new Promise((resolve) => exec(line, { windowsHide: true, timeout: 60000, ...(cwd ? { cwd } : {}) }, (err, stdout, stderr) => resolve({ ok: !err, out: `${stdout}${stderr}`.trim() })));

/** Node 20 or later on the PATH runs the server; else this editor's own binary as Node. */
function serverRunner(): Promise<Runner> {
  return new Promise((resolve) => {
    execFile("node", ["--version"], { windowsHide: true, timeout: 10000 }, (err, out) => {
      const major = Number(/^v(\d+)/.exec(String(out).trim())?.[1] ?? 0);
      resolve(!err && major >= 20 ? { command: "node", env: {} } : { command: process.execPath, env: { ELECTRON_RUN_AS_NODE: "1" } });
    });
  });
}

/**
 * "EDGEdeck: Connect an Assistant (MCP)...", also in the Mods view's "..." menu: the EDGE tools' one
 * pattern (EDGEfx's, the owner's yes of 2026-12-26). A "Connect ..." row for each assistant found
 * (Claude Code, Codex), each through its own command, its state as the description; a "Copy the ...
 * command" row for each; then a JSON entry and the server file for any MCP client. A plugin that
 * already carries the server is said, and nothing is added beside it. The detection and the commands
 * are in src/connect.ts. EDGEDECK_CONNECT_HOME points it at a scratch home folder, for tests.
 */
async function mcpSetupCommand(): Promise<void> {
  if (!fs.existsSync(path.join(extensionRoot, "dist", "mcp.js"))) {
    void vscode.window.showErrorMessage("EDGEdeck: the MCP server file is missing. Reinstall EDGEdeck, then try again.");
    return;
  }
  const file = mcpServerFile();
  const s = settings();
  const args = serverArgs(s.libraryPath, s.gamePath || undefined);
  const home = process.env.EDGEDECK_CONNECT_HOME || os.homedir();
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const shell = await withCommands(home, shellRun);
  const [run, found] = await Promise.all([serverRunner(), findAssistants(home, shell, folder)]);
  const editorsNode = run.command === process.execPath;
  // VS Code's own chat starts the server registerMcp registers, only where it is on: EDGEkit turns it
  // off (chat.disableAIFeatures), and Claude Code never reads those registrations, so nothing more is claimed.
  const editorMcp = !!(vscode as unknown as { lm?: { registerMcpServerDefinitionProvider?: unknown } }).lm?.registerMcpServerDefinitionProvider && !!(vscode as unknown as { McpStdioServerDefinition?: unknown }).McpStdioServerDefinition;
  const chatOn = editorMcp && vscode.workspace.getConfiguration("chat").get<boolean>("disableAIFeatures") !== true;
  const inVsCode = chatOn ? "VS Code's own chat already sees EDGEdeck's tools. For any other assistant, pick one below." : "Pick how to connect an assistant to EDGEdeck's tools.";
  type Row = vscode.QuickPickItem & { act: "connect" | "copy" | "json" | "reveal"; who?: Assistant };
  const rows: Row[] = [
    ...found.map((a): Row => ({
      label: `$(plug) Connect ${a.name}`,
      description: stateOf(a),
      detail: a.connected.plugin && (a.connected.user || a.connected.here)
        ? "Every tool runs twice. Pick it for the line that removes EDGEdeck's own entry, leaving the plugin's."
        : a.connected.plugin
          ? `Nothing to do: the plugin brings EDGEdeck's tools to ${a.name}. A second registration would run every tool twice.`
          : a.config
            ? `Writes EDGEdeck's entry, with your library, into ${a.config}, after keeping a copy of the file beside it. Every other entry stays.`
            : `Registers EDGEdeck for every ${a.name} session, with your library, replacing an older registration. Then start a new ${a.name} session.`,
      act: "connect",
      who: a,
    })),
    ...found.filter((a) => !a.connected.plugin).map((a): Row => a.config
      ? { label: `$(json) Copy the ${a.name} entry`, description: "to add it yourself", detail: `The same entry, to paste into ${path.basename(a.config)}.`, act: "copy", who: a }
      : { label: `$(terminal) Copy the ${a.name} command`, description: "to run it yourself", detail: "The same registration, as one line to paste in a terminal.", act: "copy", who: a }),
    { label: "$(json) Copy a JSON entry", description: "for other MCP clients", detail: "The server entry for a client's MCP settings file.", act: "json" },
    { label: "$(file) Reveal the server file", description: file, detail: "Any MCP client can run it with Node 20 or later and --library <folder>.", act: "reveal" },
  ];
  const picked = await vscode.window.showQuickPick(rows, { title: "EDGEdeck: Connect an Assistant (MCP)", placeHolder: inVsCode });
  if (!picked) return;
  // Put in place only now, for the pick that uses it: an F5 window opening the list leaves the server the player's
  // assistant runs as it is (EDGEfab's b90ce1d).
  mcpServerCopy();
  if (!fs.existsSync(file)) {
    void vscode.window.showErrorMessage(`EDGEdeck: the MCP server could not be put at ${file}. The EDGEdeck log says why.`);
    return;
  }
  const node = editorsNode ? " It runs with VS Code's own Node, since Node 20 or later isn't on the PATH: connect again if VS Code moves." : "";
  if (picked.act === "reveal") {
    await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(file));
    return;
  }
  if (picked.act === "json") {
    await vscode.env.clipboard.writeText(JSON.stringify({ [SERVER]: { command: run.command, args: [file, ...args], ...(Object.keys(run.env).length ? { env: run.env } : {}) } }, null, 2));
    void vscode.window.showInformationMessage(`Copied the JSON entry for EDGEdeck's server.${node}`);
    return;
  }
  const a = picked.who!;
  const line = addLine(a.id, run, file, args);
  log.appendLine(a.config ? `MCP: EDGEdeck's entry for ${a.config}` : `MCP: ${line}`);
  if (picked.act === "copy") {
    await vscode.env.clipboard.writeText(line);
    void vscode.window.showInformationMessage(a.config ? `Copied. Add it to ${a.config}, then start ${a.name} again.${node}` : `Copied. Paste it in a terminal, then start a new ${a.name} session.${node}`);
    return;
  }
  const result = await connect(a, shell, run, file, folder, args);
  if (result.removed.length) log.appendLine(`MCP: removed EDGEdeck's earlier registration with ${a.name} (${result.removed.join(", ")})`);
  log.appendLine(`MCP: ${result.said}`);
  if (result.ok) {
    void vscode.window.showInformationMessage(`${result.said}${node}`);
    return;
  }
  if (a.connected.plugin) {
    if (!result.copy) {
      void vscode.window.showInformationMessage(result.said);
      return;
    }
    // Connected twice: the modder's own entry is theirs to remove, so the line is only copied.
    if ((await vscode.window.showWarningMessage(titled(result.said), "Copy the Remove Command")) === "Copy the Remove Command") await vscode.env.clipboard.writeText(result.copy);
    return;
  }
  const copyIt = a.config ? "Copy the Entry" : "Copy the Command";
  const choice = await vscode.window.showWarningMessage(titled(result.said), copyIt, "Show Log");
  if (choice === copyIt) await vscode.env.clipboard.writeText(result.copy ?? line);
  else if (choice === "Show Log") log.show(true);
}

// ---- watching: pick up what an assistant or the command line changed ---------------------------

let watchers: import("node:fs").FSWatcher[] = [];
let watchTimer: NodeJS.Timeout | undefined;
let seenManifestTime: string | undefined;

function fingerprint(lib: Library | undefined): string {
  return lib ? `${lib.info.order.join(",")}|${lib.mods.map((m) => `${m.id}:${m.enabled ? 1 : 0}:${m.version}:${m.files.length}`).join(",")}` : "";
}

function stopWatching(): void {
  for (const w of watchers) w.close();
  watchers = [];
  if (watchTimer) clearTimeout(watchTimer);
}

/** Reloads when the library or the game's manifest changed and the change was not ours. */
function watchLibrary(libraryRoot: string, gamePath: string): void {
  stopWatching();
  if (library) {
    try {
      syncActiveLoadout(library, state.version);
      const mods = families(library).length;
      tree.description = `Library: ${mods} mod${mods === 1 ? "" : "s"} · Loadout: ${activeLoadout(library, state.version)}`;
    } catch (err) {
      log.appendLine(`Loadout: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  seenManifestTime = readManifest(gamePath)?.time;
  const onChange = (): void => {
    if (watchTimer) clearTimeout(watchTimer);
    watchTimer = setTimeout(() => {
      try {
        const fresh = loadLibrary(libraryRoot, gamePath);
        const manifestTime = readManifest(gamePath)?.time;
        if (fingerprint(fresh) === fingerprint(library) && manifestTime === seenManifestTime) return;
        log.appendLine("The library changed outside this window (an assistant or the command line); reloading.");
        reload();
      } catch (err) {
        log.appendLine(`Watch: ${String(err)}`);
      }
    }, 800);
  };
  for (const [dir, recursive] of [[libraryRoot, true], [gamePath, false]] as [string, boolean][]) {
    if (!dir || !fs.existsSync(dir)) continue;
    try {
      watchers.push(fs.watch(dir, { recursive }, onChange));
    } catch (err) {
      log.appendLine(`Cannot watch ${dir}: ${String(err)}`);
    }
  }
}

/** Once a day, when the bridge in use is the copy EDGEdeck fetched: is there a newer release? */
async function maybeCheckBridge(): Promise<void> {
  const ours = installedBridge(storageDir);
  if (!ours || bridgeExe !== ours) return;
  const last = globalState.get<number>("edgedeck.lastBridgeCheck", 0);
  if (Date.now() - last < 24 * 3600 * 1000) return;
  await globalState.update("edgedeck.lastBridgeCheck", Date.now());
  let release;
  try {
    release = await latestBridgeRelease();
  } catch (err) {
    log.appendLine(`REDbridge release check skipped: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }
  const installedTag = path.basename(path.dirname(ours));
  if (compareVersions(release.version, installedTag.replace(/^v/, "")) <= 0) return;
  log.appendLine(`REDbridge ${release.version} is available (installed: ${installedTag})`);
  state.bridgeUpdate = release.version;
  void updatePage();
  void vscode.window.showInformationMessage(`REDbridge ${release.version} is available; you have ${installedTag.replace(/^v/, "")}.`, "Get it", "Not now").then((a) => {
    if (a === "Get it") void run(getBridgeCommand);
  });
}

/** Recomputes the plan and the status of every mod; cheap enough to run after every change. */
function refresh(): void {
  const { gamePath } = settings();
  if (library) {
    // The list shows a page group's files together; the order that decides conflicts must agree.
    if (gatherGroups(library)) log.appendLine("Order: each Nexus page's files kept together");
    try {
      for (const m of syncProjects(library)) log.appendLine(`${m.name}: packed output changed, library copy refreshed (${filesText(m.files.length)})`);
    } catch (err) {
      log.appendLine(`Project sync failed: ${String(err)}`);
    }
  }
  if (library && fs.existsSync(gamePath)) {
    try {
      state = { ...state, plan: plan(library, gamePath), changes: detectChanges(gamePath) };
    } catch (err) {
      log.appendLine(`Could not plan: ${String(err)}`);
      state = { ...state, plan: undefined, changes: [] };
    }
  } else {
    state = { ...state, plan: undefined, changes: [] };
  }
  scanStrays(gamePath);
  seenManifestTime = readManifest(gamePath)?.time;
  void vscode.commands.executeCommand("setContext", "edgedeck.empty", !library || library.mods.length === 0);
  void vscode.commands.executeCommand("setContext", "edgedeck.deployed", !!readManifest(gamePath));
  updateProjectContext();
  updateStatus();
  updateTreeMessage();
  view.refresh();
  updateDetail();
  updateConflicts();
  void updatePage();
  updateChanges();
  queueScan();
  if (libraryStepsChanged()) void run(() => refreshSetup());
}

/**
 * The archive scan after a change, only in a window someone is looking at: focused, with the Mods view or one of
 * EDGEdeck's tabs showing. A library change reaches every open window (the watcher), and each scan starts a REDbridge
 * of about 1 GB (EDGEweb, 2027-01-01: 18 windows, one change, 9 GB). The others scan when they are looked at again.
 */
function queueScan(): void {
  clearTimeout(scanTimer);
  if (!lookedAt()) {
    scanWaiting = true;
    return;
  }
  scanWaiting = false;
  scanTimer = setTimeout(() => void run(() => scanArchives(false)), 400);
}

function lookedAt(): boolean {
  if (!vscode.window.state.focused) return false;
  if (tree.visible) return true;
  return vscode.window.tabGroups.all.some((g) => g.activeTab?.input instanceof vscode.TabInputWebview && /edgedeck\./i.test(g.activeTab.input.viewType));
}

/** A scan that waited runs once the window is looked at. */
function scanIfWaiting(): void {
  if (scanWaiting && lookedAt()) queueScan();
}

/**
 * Files in the game folder EDGEdeck did not put there (handPlaced.ts): by mod in `state.strays`, and
 * folders of no mod in `state.unknown`. The folder listings are read again only when the deploy record
 * changes (a deploy or undo, here or from the command line) or after a reload or a take-out, so a
 * toggle costs set lookups, not a walk of the game folder.
 */
function scanStrays(gamePath: string): void {
  if (!library || !isGameFolder(gamePath)) {
    state = { ...state, strays: new Map(), unknown: [] };
    return;
  }
  try {
    const manifest = readManifest(gamePath);
    const key = `${gamePath}|${manifest?.time ?? ""}`;
    if (gameListings?.key !== key) {
      gameListings = { key, listings: new FolderListings(gamePath) };
      state = { ...state, unknown: unknownInGame(library, gamePath, manifest) };
    }
    state = { ...state, strays: new Map(strays(library, manifest, gameListings.listings).map((s) => [s.key, s])) };
  } catch (err) {
    log.appendLine(`Could not look for files placed outside EDGEdeck: ${String(err)}`);
    state = { ...state, strays: new Map(), unknown: [] };
  }
}

/** Forgets the game folder's listings, so the next refresh reads them again. */
function rescanGameFolder(): void {
  gameListings = undefined;
}

/** "3 files in game not from EDGEdeck", for a mod's status. */
function strayText(n: number): string {
  return `${n.toLocaleString()} file${n === 1 ? "" : "s"} in game not from EDGEdeck`;
}

const plural = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;

/** Each thing in the game EDGEdeck did not place, as a line: "REDnode (off, 9,212 files)", "red4ext/plugins/REDswap (2 files)". */
function strayLines(): string[] {
  return [
    ...[...state.strays.values()].map((s) => `${s.name} (${s.on ? "on, but " : "off, "}${plural(s.files.length, "file")}${s.on ? " not deployed by EDGEdeck" : ""})`),
    ...state.unknown.map((u) => `${u.path} (${plural(u.files.length, "file")})`),
  ];
}

/** A list of lines for a message: the first `max`, then "and N more". */
function listSome(lines: string[], max = 8): string {
  return lines.length > max ? `${lines.slice(0, max).join("\n")}\nand ${lines.length - max} more` : lines.join("\n");
}

/** For the deploy message: what is in the game that EDGEdeck did not put there; empty when nothing. */
function strayNote(): string {
  const mods = [...state.strays.values()];
  const n = state.unknown.length;
  if (!mods.length && !n) return "";
  const named = mods.slice(0, 3).map((s) => `${s.name} (${plural(s.files.length, "file")}${s.on ? "" : ", off"})`);
  const more = mods.length > 3 ? `${mods.length - 3} more mods` : "";
  const other = n ? `${plural(n, "other thing")} in the mod folders` : "";
  return ` In the game but not from EDGEdeck: ${[...named, more, other].filter(Boolean).join(", ")}.`;
}

/**
 * Before Run game: the game loads what is in its folder, whatever EDGEdeck's list says. Warns while
 * anything is there that EDGEdeck did not put there, once for each set (Start anyway remembers it).
 * False when the player chose not to start.
 */
async function strayWarning(): Promise<boolean> {
  rescanGameFolder();
  refresh();
  const lines = strayLines();
  if (!lines.length) return true;
  // What is there, not how many files: an app that writes into its own folder is still the same set.
  const print = JSON.stringify([...[...state.strays.values()].map((s) => `${s.key}:${s.on}`), ...state.unknown.map((u) => u.path)]);
  if (globalState.get<string>("edgedeck.strayAccepted") === print) return true;
  const a = await vscode.window.showWarningMessage(
    "These are in the game folder, but EDGEdeck did not put them there. The game loads them whatever EDGEdeck's list says.",
    { modal: true, detail: `${listSome(lines)}\n\nTake out... lets you pick which to move into the library's taken-out folder; nothing is deleted.` },
    "Take out...",
    "Start anyway",
  );
  if (a === "Start anyway") {
    void globalState.update("edgedeck.strayAccepted", print);
    return true;
  }
  if (a === "Take out...") return takeOutCommand({ all: true });
  return false;
}

/**
 * Take out of the game: files EDGEdeck did not put there, moved into `<library>/taken-out/<time>/`
 * with their game paths. One mod's (`mod`) after one modal; the folders of no mod (`unknown`), or both
 * (`all`), from a list to tick, since some may be there on purpose (a REDnode app REDnode installed):
 * only mods that are off start ticked. True when they were moved.
 */
async function takeOutCommand(what: { mod?: ModInfo; unknown?: boolean; all?: boolean }): Promise<boolean> {
  if (!library) return false;
  const { gamePath } = settings();
  rescanGameFolder();
  refresh();
  const mods = what.mod ? [state.strays.get(familyKey(what.mod))].filter((s): s is Stray => !!s) : what.all ? [...state.strays.values()] : [];
  const unknown = what.unknown || what.all ? state.unknown : [];
  if (!mods.length && !unknown.length) {
    void vscode.window.showInformationMessage("Nothing in the game folder here that EDGEdeck did not put there.");
    return false;
  }
  if (!(await gameClosed("taking files out of the game"))) return false;
  const dest = takenOutFolder(library.root);
  let files: string[];
  if (what.mod) {
    const one = mods[0];
    const it = one.files.length === 1 ? "it" : "them";
    const a = await vscode.window.showWarningMessage(
      `${plural(one.files.length, "file")} of ${one.name} ${one.files.length === 1 ? "is" : "are"} in the game folder, but EDGEdeck did not put ${it} there (copied by hand or by another tool)${one.on ? "" : ", and the mod is off"}. Take ${it} out of the game?`,
      { modal: true, detail: `${listSome(one.files, 5)}\n\nMoved to ${dest}, keeping their folders; nothing is deleted.` },
      one.files.length === 1 ? "Take it out" : "Take them out",
    );
    if (!a) return false;
    files = one.files;
  } else {
    const items = [
      ...mods.map((s) => ({ label: s.name, description: `${s.on ? "on" : "off"}, ${plural(s.files.length, "file")} not from EDGEdeck`, picked: !s.on, files: s.files })),
      ...unknown.map((u) => ({ label: u.path, description: `${plural(u.files.length, "file")}, no mod in the library has it`, picked: false, files: u.files })),
    ];
    const picked = await vscode.window.showQuickPick(items, {
      canPickMany: true,
      matchOnDescription: true,
      ignoreFocusOut: true,
      title: "Take out of the game",
      placeHolder: "Tick what to move into the library's taken-out folder. Nothing is deleted",
    });
    if (!picked?.length) return false;
    files = picked.flatMap((p) => p.files);
  }
  const result = await withBridgeStopped(async () => moveOutOfGame(gamePath, files, dest));
  log.appendLine(`Took out of the game: ${filesText(result.moved)} into ${dest}${result.failed.length ? `; in use, left in place: ${result.failed.join(", ")}` : ""}`);
  rescanGameFolder();
  refresh();
  const redeploy = mods.some((s) => s.on) && pendingCount() > 0 ? " Deploy to put the library's own files in." : "";
  const failed = result.failed.length ? ` ${plural(result.failed.length, "file")} would not move (in use); see the log.` : "";
  void vscode.window.showInformationMessage(`Took ${plural(result.moved, "file")} out of the game.${redeploy}${failed}`, "Open the folder").then((b) => {
    if (b) void vscode.env.openExternal(vscode.Uri.file(dest));
  });
  return result.failed.length === 0;
}

/** Reveal in File Explorer for a path in the game folder: a folder opens, a file is selected. */
async function revealInGame(rel: string | undefined): Promise<void> {
  if (!rel) return;
  const abs = path.join(settings().gamePath, ...rel.split("/"));
  if (!fs.existsSync(abs)) {
    void vscode.window.showInformationMessage(`${rel} is no longer in the game folder.`);
    return;
  }
  if (fs.statSync(abs).isDirectory()) await vscode.env.openExternal(vscode.Uri.file(abs));
  else await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(abs));
}

/** More than 0 while EDGEdeck replaces or deletes files the bridge may have open: no scan starts it then. */
let bridgeHeld = 0;

/**
 * Runs `fn` with EDGEdeck's REDbridge stopped. The bridge keeps the archives it read open, and a
 * hardlinked library archive is the game folder's file too, so Windows would refuse to replace or
 * delete it (EDGEdeck #10). The scan that refresh() queues afterwards starts the bridge again.
 */
async function withBridgeStopped<T>(fn: () => PromiseLike<T>): Promise<T> {
  bridgeHeld++;
  try {
    if (bridge?.running) {
      log.appendLine("REDbridge stopped, so it lets go of the archives it read");
      await bridge.stop();
    }
    bridge = undefined;
    return await fn();
  } finally {
    bridgeHeld--;
  }
}

/** EDGEdeck's own REDbridge process, started on first use. */
async function ensureBridge(): Promise<BridgeClient> {
  if (bridge?.running) return bridge;
  if (bridgeHeld) throw new Error("REDbridge waits while EDGEdeck changes files; try again in a moment.");
  if (!bridgeExe) throw new Error("This needs REDbridge. Run EDGEdeck: Get REDbridge.");
  const started = new BridgeClient(bridgeExe, settings().dotnetRoot, BridgeIdleMs);
  bridge = started;
  started.onEnd = (why) => {
    log.appendLine(
      why === "idle"
        ? `REDbridge was idle for ${BridgeIdleMs / 60_000} minutes and was ended to free its memory; the next archive read starts it again`
        : "REDbridge was ended to free its memory, as REDcode's Stop REDbridge asked; the next archive read starts it again",
    );
    if (bridge === started) bridge = undefined;
  };
  started.start();
  const info = await started.info();
  log.appendLine(`REDbridge ${info.version} (WolvenKit ${info.wolvenKit}) at ${bridgeExe}`);
  state.bridgeInfo = `REDbridge ${info.version} (WolvenKit ${info.wolvenKit})`;
  if (compareVersions(info.version, MinBridgeVersion) < 0) {
    void started.stop();
    if (bridge === started) bridge = undefined;
    bridgeExe = "";
    throw new Error(`REDbridge ${info.version} is older than ${MinBridgeVersion}, which added archive.openMod. Run npm run update in the REDbridge folder.`);
  }
  return started;
}

/** The resources inside a mod archive, hash to game path, read through REDbridge and kept until the file changes. */
async function archiveResources(file: string): Promise<Map<string, string>> {
  const st = fs.statSync(file);
  const cached = archiveCache.get(file);
  if (cached && cached.mtimeMs === st.mtimeMs) return cached.resources;
  const r = await (await ensureBridge()).openMod(file);
  const resources = new Map(r.items.map((i) => [i.hash, i.name]));
  archiveCache.set(file, { mtimeMs: st.mtimeMs, resources });
  return resources;
}

/** The game as the page and the status bar name it. A game folder whose exe gives no version is still found. */
function gameLabel(): string {
  if (state.version) return `Cyberpunk 2077 ${state.version}`;
  return isGameFolder(settings().gamePath) ? "Cyberpunk 2077, version unknown" : "game not found";
}

/** Paths a deploy would add, replace or remove: a replaced path counts once. */
function pendingCount(): number {
  const p = state.plan;
  if (!p) return 0;
  return new Set([...p.add.map((d) => d.rel), ...p.stale.map((e) => e.path)].map((x) => x.toLowerCase())).size;
}

function statusFor(mod: ModInfo, withUpdate = true): string {
  if (!library || !state.plan) return "";
  const parts = [modStatus(library, settings().gamePath, mod, state.plan, readManifest(settings().gamePath), state.changes)];
  const up = withUpdate ? familyUpdate(library, mod) : undefined;
  if (up) parts.push(`update ${up} available`);
  // The page shows these two as links of their own. A missing requirement goes first: the side bar
  // cuts the status short, and that is the part that says the mod likely won't work.
  const needs = withUpdate ? needsFor(mod) : 0;
  // Files of this mod in the game that EDGEdeck did not put there: next to first, the game loads them
  // whatever the list says.
  const stray = withUpdate ? state.strays.get(familyKey(mod)) : undefined;
  if (stray) parts.unshift(strayText(stray.files.length));
  if (needs) parts.unshift(`needs ${needs} mod${needs === 1 ? "" : "s"}`);
  const a = state.archive;
  if (a && mod.enabled) {
    const lost = a.lost.get(mod.id) ?? 0;
    const won = a.won.get(mod.id) ?? 0;
    if (lost) parts.push(`loses ${lost} archive file${lost === 1 ? "" : "s"}`);
    if (won) parts.push(`overrides ${won} archive file${won === 1 ? "" : "s"}`);
  }
  return parts.filter(Boolean).join(", ");
}

function updateStatus(): void {
  if (!library) {
    status.text = "$(package) EDGEdeck: no library";
    status.tooltip = "Set edgedeck.libraryPath";
    return;
  }
  const p = state.plan;
  const pending = p ? p.add.length + p.stale.length : 0;
  const on = library.mods.filter((m) => m.enabled).length;
  const game = gameLabel();
  status.command = "edgedeck.deploy";
  if (!isGameFolder(settings().gamePath)) {
    status.text = `$(package) EDGEdeck: game not found`;
    status.tooltip = "EDGEdeck looked in Steam's libraries, GOG and Epic. Click to pick the Cyberpunk 2077 folder.";
    status.command = "edgedeck.pickGame";
  } else if (p?.vortex) {
    status.text = `$(package) ${on} of ${library.mods.length} mods on · Vortex manages the game`;
    status.tooltip = `${game}. Purge in Vortex, then deploy with EDGEdeck. Click to see.`;
  } else if (pending) {
    status.text = `$(package) ${on} of ${library.mods.length} mods on · Deploy (${pending} change${pending === 1 ? "" : "s"})`;
    status.tooltip = `${game}. Click to deploy.`;
  } else {
    status.text = `$(package) ${on} of ${library.mods.length} mods on · deployed`;
    status.tooltip = `${game}. Library: ${library.root}`;
  }
}

// ---- archive conflicts through REDbridge ------------------------------------------------------

async function scanArchives(explicit: boolean): Promise<void> {
  scanning = true;
  updateConflicts();
  if (!library) return;
  if (!bridgeExe) {
    state.archive = undefined;
    if (explicit) {
      void vscode.window.showInformationMessage("Conflicts inside archives need REDbridge, which EDGEdeck can fetch for you.", "Get REDbridge").then((a) => {
        if (a) void run(getBridgeCommand);
      });
    }
    return;
  }
  const wanted = enabledArchives(library);
  if (!wanted.length) {
    state.archive = findArchiveConflicts([]);
    view.refresh();
    updateDetail();
    return;
  }
  const listings: ArchiveListing[] = [];
  for (const { mod, archive } of wanted) {
    // A deploy, undo or remove stopped the bridge: leave the last result; the refresh after it scans again.
    if (bridgeHeld) {
      scanning = false;
      return;
    }
    const file = sourcePath(library, mod, archive);
    if (!fs.existsSync(file)) continue;
    try {
      listings.push({ mod: mod.id, archive, resources: await archiveResources(file) });
    } catch (err) {
      // REDbridge's own words can mislead (a file that is not a game archive comes back as "Access to the path is denied").
      const said = err instanceof Error ? err.message : String(err);
      log.appendLine(`Could not look inside ${file}, so its conflicts are not shown. It may not be a game archive, or another program has it open. REDbridge said: ${said}`);
    }
  }
  state.archive = findArchiveConflicts(listings);
  scanning = false;
  const n = state.archive.conflicts.length;
  log.appendLine(`Archive scan: ${listings.length} archives, ${n} overlapping resource${n === 1 ? "" : "s"}`);
  view.refresh();
  updateDetail();
  updateConflicts();
  if (explicit && !conflictsPanel.open) void vscode.window.showInformationMessage(n ? `${n} resources overlap between enabled mods.` : "No resources overlap between the enabled mods' archives.", "Show conflicts").then((a) => {
    if (a) void showConflicts();
  });
}

// ---- details -----------------------------------------------------------------------------------

function detailData(mod: ModInfo) {
  return {
    mod,
    oneMod: oneModAction(mod),
    status: statusFor(mod),
    plan: state.plan,
    archive: state.archive,
    names: new Map((library?.mods ?? []).map((m) => [m.id, m.name])),
    bridge: bridgeExe,
    update: library ? familyUpdate(library, mod) : undefined,
    review: library ? familyOf(library, mod).mods.find((m) => m.fomod?.pending)?.fomod?.pending?.version : undefined,
    versions: library ? familyOf(library, mod).mods.map((m) => ({ id: m.id, version: m.version, enabled: m.enabled })) : [],
    needs: library ? modNeeds(library, requirementsCache, mod, settings().gamePath) : undefined,
    strays: state.strays.get(familyKey(mod))?.files.length,
    page: (() => {
      const g = library ? groupOfFamily(pageGroups(families(library)), familyKey(mod)) : undefined;
      return g ? { name: g.name, files: g.families.map((f) => ({ id: f.active.id, name: childName(g, f), enabled: f.on })) } : undefined;
    })(),
    size: library ? modSize(library, mod) : { total: 0, files: new Map<string, number>(), mtimes: new Map<string, number>() },
  };
}

function showDetails(mod: ModInfo | undefined): void {
  if (!mod) return;
  detail.show(detailData(mod));
}

// ---- the mods page -------------------------------------------------------------------------------

let modsPage: ModsPage;
/** The loadout the EDGEdeck page shows and edits; the active one unless the user picked another. */
let pageLoadout = "";

/** The loadout the page edits when it is not the active one, else undefined (edits go to the mods). */
function editedLoadout(): string | undefined {
  return library && pageLoadout && pageLoadout !== activeLoadout(library, state.version) ? pageLoadout : undefined;
}

/** An ISO time as seconds; 0 when missing or unreadable. */
function seconds(iso: string | undefined): number {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.round(t / 1000) : 0;
}

/**
 * The page's Added and Updated: when the mod first came into the library (its oldest version), and
 * when the version in use came in or last had its files replaced in place (a project re-synced).
 */
function libraryDates(fam: Family, mod: ModInfo): { added: number; updated: number } {
  const firsts = fam.mods.map((m) => seconds(m.added)).filter((t) => t > 0);
  const updated = Math.max(seconds(mod.added), seconds(mod.updated));
  return { added: firsts.length ? Math.min(...firsts) : updated, updated };
}

function pageRow(fam: Family, manifestMods: Set<string>, viewed?: { mod: ModInfo; enabled: boolean }): PageRow {
  const p = state.plan;
  const mod = viewed?.mod ?? fam.active;
  // A downloaded FOMOD update waiting for its options: said first, it is the thing to do.
  const review = fam.mods.some((m) => m.fomod?.pending);
  const status = statusFor(mod, false);
  return {
    id: mod.id,
    name: fam.name,
    version: mod.version,
    versions: fam.mods.map((m) => ({ id: m.id, version: m.version, active: m.id === mod.id })),
    kinds: mod.kinds,
    enabled: viewed ? viewed.enabled : mod.enabled,
    status: review ? ["options to review", status].filter(Boolean).join(", ") : status,
    review,
    framework: mod.kinds.includes("framework"),
    fomod: hasFomod(mod),
    deployed: manifestMods.has(mod.id),
    size: library ? modSize(library, mod).total : 0,
    ...libraryDates(fam, mod),
    needsDeploy: !!p && (p.add.some((d) => d.mod?.id === mod.id) || p.stale.some((e) => e.mod === mod.id)),
    changed: state.changes.some((c) => c.entry.mod === mod.id && c.kind === "changed"),
    conflicts: p ? p.conflicts.filter((c) => c.winner === mod.id || c.losers.includes(mod.id)).length : 0,
    update: fam.update?.version,
    needs: needsFor(mod, viewed ? viewed.enabled : mod.enabled),
    strays: state.strays.get(fam.key)?.files.length,
    nexusId: fam.nexusId,
    // Another loadout than the active one: the game is not its business here.
    oneMod: viewed ? undefined : oneModAction(mod),
  };
}

async function pageData() {
  const s = settings();
  const manifest = readManifest(s.gamePath);
  const manifestMods = new Set((manifest?.files ?? []).map((e) => e.mod));
  const when = manifest?.time ? new Date(manifest.time) : undefined;
  const active = library ? activeLoadout(library, state.version) : "";
  if (library && (!pageLoadout || !findLoadout(library.root, pageLoadout))) pageLoadout = active;
  const editing = library && pageLoadout !== active ? findLoadout(library.root, pageLoadout) : undefined;
  const viewed = library && editing ? loadoutState(library, readLoadout(editing.file)) : undefined;
  const isOn = (f: Family) => (viewed ? !!viewed.get(f.key)?.enabled : f.on);
  // The REDcode project open in this window: its family's row is marked, or a line adds it.
  const projectFile = library ? currentProject() : undefined;
  const followed = projectFile ? projectMod(library!, projectFile) : undefined;
  const projectKey = followed ? familyKey(followed) : undefined;
  const sections = library
    ? sectionsOf(library).map((sec) => ({
        name: sec.name,
        user: sec.user,
        rows: sec.families.map((f) => {
          const r = { ...pageRow(f, manifestMods, viewed?.get(f.key)), project: f.key === projectKey };
          const g = groupOfFamily(sec.groups, f.key);
          return g ? { ...r, group: g.key, name: childName(g, f) } : r;
        }),
        groups: sec.groups.map((g) => ({ key: g.key, name: g.name, nexusId: g.nexusId, on: g.families.filter(isOn).length, files: g.families.length, remembered: g.families.some((f) => library!.info.groupOn?.[g.key]?.includes(f.key)) })),
      }))
    : [];
  return {
    rows: sections.flatMap((sec) => sec.rows),
    sections,
    // The active loadout's file is written on reload; its count comes from the mods, which change at once.
    loadouts: library
      ? (() => {
          const onNow = families(library).filter((f) => f.on).length;
          return listLoadouts(library.root).map((l) => ({ name: l.name, on: l.name === active ? onNow : l.on }));
        })()
      : [],
    activeLoadout: active,
    viewing: pageLoadout,
    collapsed: globalState.get<string[]>(FoldedKey, []),
    columns: cleanChoices(globalState.get(PageColumnsKey)),
    filter: globalState.get<{ q: string; facet: string }>(PageFilterKey),
    game: gameLabel(),
    library: library?.root ?? s.libraryPath,
    method: state.plan?.method ?? ("link" as const),
    lastDeploy: when ? when.toLocaleString() : undefined,
    pending: pendingCount(),
    signedIn: await nexusSignedIn(),
    vortex: !!state.plan?.vortex,
    bridge: state.bridgeInfo ?? (bridgeExe ? "REDbridge found, starts on the next archive scan" : undefined),
    bridgeUpdate: state.bridgeUpdate,
    sizes: library ? librarySize(library) : { mods: 0, downloads: 0, backups: 0 },
    frameworks: frameworkNote(),
    setup: state.setup.map((s) => ({ id: s.id, label: s.label, detail: s.detail })),
    project: projectFile && !followed ? { name: projectName(projectFile), packed: hasPackedFiles(projectFile) } : undefined,
    unknown: state.unknown.map((u) => ({ path: u.path, files: u.files.length })),
  };
}

/** The Frameworks group's note on the page. */
function frameworkNote(): { summary: string; detail: string; warn: boolean; get?: string } | undefined {
  const c = frameworkCheck();
  if (!c || !c.frameworks.length) return undefined;
  const summary = frameworkSummary(c);
  const missing = library ? missingFrameworks(library).length : 0;
  const get = missing ? "Get the frameworks" : c.changed || c.updates.length ? "Update the frameworks" : undefined;
  return summary || get ? { summary, detail: frameworkDetail(c).join("\n"), warn: c.changed || c.updates.length > 0, get } : undefined;
}

async function showPage(): Promise<void> {
  modsPage.show(await pageData());
  void suggestTheme();
}

/** The house colour theme of the EDGE tools, from the REDcode repository. */
const HudThemeId = "edgemodders.rednode-hud-theme";
const HudThemeLabel = "REDnode HUD";
const ThemeSuggestedKey = "edgedeck.themeSuggested";

/**
 * Once, the first time the EDGEdeck page opens under another theme: offers the REDnode HUD theme,
 * which EDGEdeck's pages are drawn for. Never asks again by itself, whatever the answer; the
 * edgedeck.suggestTheme command asks on demand.
 */
async function suggestTheme(asked = false): Promise<void> {
  if (!asked && globalState.get<boolean>(ThemeSuggestedKey)) return;
  const workbench = vscode.workspace.getConfiguration("workbench");
  if (workbench.get<string>("colorTheme") === HudThemeLabel) {
    if (asked) void vscode.window.showInformationMessage("REDnode HUD is already your colour theme.");
    return;
  }
  await globalState.update(ThemeSuggestedKey, true);
  const installed = !!vscode.extensions.getExtension(HudThemeId);
  const use = installed ? "Use REDnode HUD" : "Install REDnode HUD";
  const a = await vscode.window.showInformationMessage("EDGEdeck is drawn for REDnode HUD, the colour theme of the EDGE modding tools. Try it? You can switch back any time with Preferences: Color Theme.", use, "No thanks");
  if (a !== use) return;
  if (!installed) {
    try {
      await vscode.commands.executeCommand("workbench.extensions.installExtension", HudThemeId);
    } catch (err) {
      log.appendLine(`Installing ${HudThemeId}: ${err instanceof Error ? err.message : String(err)}`);
      void vscode.window.showInformationMessage("REDnode HUD could not be installed: it may not be in the extension store yet. Run EDGEdeck: Suggest the HUD theme to try again later.");
      return;
    }
  }
  await workbench.update("colorTheme", HudThemeLabel, vscode.ConfigurationTarget.Global);
}

async function updatePage(): Promise<void> {
  if (modsPage?.open) modsPage.update(await pageData());
}

async function pageAction(m: PageMessage): Promise<void> {
  const mod = m.id ? library?.mods.find((x) => x.id === m.id) : undefined;
  switch (m.action) {
    case "add":
      return addModCommand();
    case "deploy":
      return deployCommand();
    case "run":
      return runGameCommand();
    case "undo":
      return undoCommand();
    case "updates":
      return checkUpdatesCommand(false);
    case "signIn":
      await nexusSignInCommand();
      return;
    case "conflicts":
      return showConflicts();
    case "library":
      if (library) void vscode.env.openExternal(vscode.Uri.file(library.root));
      return;
    case "moveLibrary":
      return moveLibraryCommand();
    case "getFrameworks":
      return getFrameworksCommand();
    case "updateAll":
      return updateAllCommand(m.ids);
    case "changes":
      return showChanges(m.id);
    case "addProject":
      return addProjectCommand(currentProject());
    case "takeOutUnknown":
      await takeOutCommand({ unknown: true });
      return;
    case "revealGame":
      return revealInGame(m.id);
    case "getBridge":
      return getBridgeCommand().then(() => refreshSetup());
    case "setup": {
      const step = state.setup.find((s) => s.id === m.id);
      if (step) await vscode.commands.executeCommand(step.command);
      return;
    }
    case "downloads":
      if (library) {
        fs.mkdirSync(downloadsFolder(library.root), { recursive: true });
        void vscode.env.openExternal(vscode.Uri.file(downloadsFolder(library.root)));
      }
      return;
    case "newSection":
      await newSectionCommand();
      return;
    case "renameSection":
      return renameSectionCommand(m.section);
    case "deleteSection":
      return deleteSectionCommand(m.section);
    case "moveSection":
      if (library && m.section && m.delta) {
        moveSection(library, m.section, m.delta);
        refresh();
      }
      return;
    case "sectionMoveMods":
      return sectionMoveModsCommand(m.section, m.ids ?? []);
    case "sectionRemoveMods":
      return sectionRemoveModsCommand(m.section, m.ids ?? []);
    case "columns":
      // The page has already shown or hidden them; kept for next time, outside the library.
      await globalState.update(PageColumnsKey, cleanChoices(m.columns));
      return;
    case "filter":
      // The page's Filter stays on until cleared, also when the page is closed: kept outside the library, no re-render.
      if (m.filter && typeof m.filter.q === "string" && typeof m.filter.facet === "string") await globalState.update(PageFilterKey, { q: m.filter.q.slice(0, 200), facet: m.filter.facet });
      return;
    case "fold": {
      // Kept for next time; the page has already folded it, so no re-render.
      const folded = new Set(globalState.get<string[]>(FoldedKey, []));
      if (m.section) {
        if (m.on) folded.add(m.section);
        else folded.delete(m.section);
        await globalState.update(FoldedKey, [...folded]);
      }
      return;
    }
    case "loadoutView":
      if (m.loadout) pageLoadout = m.loadout;
      return updatePage();
    case "loadoutNew":
      return newLoadoutCommand();
    case "loadoutRename":
      return renameLoadoutCommand(pageLoadout);
    case "loadoutDelete":
      return deleteLoadoutCommand(pageLoadout);
    case "loadoutActivate":
      return switchLoadout(pageLoadout);
    case "loadoutExport":
      return exportLoadoutCommand(pageLoadout);
    case "loadoutImport":
      return importLoadoutCommand();
    case "sectionOn":
      if (library && m.section && editedLoadout()) {
        const name = editedLoadout()!;
        for (const f of sectionsOf(library).find((sec) => sec.name === m.section)?.families ?? []) setInLoadout(library, name, f.active, { enabled: !!m.on });
        log.appendLine(`${name}: every mod in ${m.section} ${m.on ? "on" : "off"}`);
        return updatePage();
      }
      if (library && m.section) {
        const n = setSectionOn(library, m.section, !!m.on);
        log.appendLine(`${m.section}: every mod ${m.on ? "on" : "off"} (${n} changed)`);
        refresh();
      }
      return;
    case "groupOn":
    case "groupMove":
    case "groupSection":
    case "groupNexus":
    case "groupCheck":
    case "groupRemove":
    case "placeGroup":
      return groupAction(m);
  }
  if (!mod || !library) return;
  const edited = editedLoadout();
  if (edited && (m.action === "toggle" || m.action === "activate")) {
    // Another loadout than the active one: only its file changes; the mods and the game do not.
    const now = loadoutState(library, readLoadout(findLoadout(library.root, edited)!.file)).get(familyKey(mod));
    if (m.action === "toggle") setInLoadout(library, edited, mod, { enabled: !now?.enabled });
    else setInLoadout(library, edited, mod, { version: mod });
    return updatePage();
  }
  switch (m.action) {
    case "toggle":
      mod.enabled = !mod.enabled;
      saveMod(library, mod);
      log.appendLine(`${mod.name}: ${mod.enabled ? "on" : "off"}`);
      refresh();
      break;
    case "details":
      showDetails(mod);
      offerReview(mod);
      break;
    case "reviewFomod":
      await reviewFomodCommand(mod.id);
      break;
    case "activate":
      switchVersion(mod);
      break;
    case "moveUp":
      move(mod, -1);
      break;
    case "moveDown":
      move(mod, 1);
      break;
    case "open":
      void vscode.env.openExternal(vscode.Uri.file(modFolder(library, mod)));
      break;
    case "nexus":
      await nexusOpenCommand(mod);
      break;
    case "checkUpdate":
      await checkUpdatesCommand(false, [mod]);
      break;
    case "requirements":
      await checkRequirementsCommand(mod);
      break;
    case "takeOut":
      await takeOutCommand({ mod });
      break;
    case "deployOne":
      await deployOrUndeployCommand(mod);
      break;
    case "update":
      await updateModCommand(mod);
      break;
    case "remove":
      await removeCommand(mod);
      break;
    case "pickSection":
      await pickSectionCommand(mod);
      break;
    case "putIn":
      if (m.section) {
        putInSection(library, mod, m.section);
        refresh();
      }
      break;
    case "place": {
      const target = m.target ? library.mods.find((x) => x.id === m.target) : undefined;
      if (target) {
        placeNextTo(library, mod, target, !!m.below);
        log.appendLine(`${mod.name}: placed ${m.below ? "below" : "above"} ${target.name}`);
        refresh();
      }
      break;
    }
  }
}

/** The page's buttons on a page group's row. */
async function groupAction(m: PageMessage): Promise<void> {
  if (!library || !m.group) return;
  const group = pageGroups(families(library)).find((g) => g.key === m.group);
  if (!group) return;
  const first = group.families[0].active;
  switch (m.action) {
    case "groupOn":
      return toggleGroup(group, editedLoadout());
    case "groupMove":
      if (m.delta && moveGroupInSection(library, group.key, m.delta)) refresh();
      return;
    case "groupSection":
      return pickSectionCommand(first);
    case "groupNexus":
      return nexusOpenCommand(first);
    case "groupCheck":
      return checkUpdatesCommand(false, group.families.map((f) => f.active));
    case "groupRemove":
      return removeGroupCommand(group);
    case "placeGroup": {
      const target = m.target ? library.mods.find((x) => x.id === m.target) : undefined;
      if (target) {
        placeGroupNextTo(library, group.key, target, !!m.below);
        log.appendLine(`${group.name}: placed ${m.below ? "below" : "above"} ${target.name}`);
        refresh();
      }
      return;
    }
  }
}

/** Removes every file of a page group from the library, every version of each, on or off, after one question. */
async function removeGroupCommand(group: PageGroup): Promise<void> {
  if (!library) return;
  const mods = group.families.flatMap((f) => f.mods);
  const on = group.families.filter((f) => f.on).length;
  const n = group.families.length;
  const detail = [
    group.families.map((f) => childName(group, f)).join("\n"),
    mods.length > n ? `\n\nEvery version of each is removed: ${mods.length} library entries.` : "",
    on ? `\n\n${on} of them ${on === 1 ? "is" : "are"} on; ${on === 1 ? "its" : "their"} files leave the game on the next deploy.` : "",
  ].join("");
  const button = `Remove ${n}`;
  const a = await vscode.window.showWarningMessage(`Remove all ${n} files of ${group.name} from Library?`, { modal: true, detail }, button);
  if (a !== button) return;
  if (library.info.groupOn?.[group.key]) {
    delete library.info.groupOn[group.key];
    saveLibrary(library);
  }
  log.appendLine(`Removing ${group.name}: ${n} files (${mods.length} library entries): ${group.families.map((f) => childName(group, f)).join(", ")}`);
  await removeEntries(`${n} files of ${group.name}`, mods);
}

/**
 * Removes library entries with feedback at once: the page drops their rows before anything else
 * (`gone`), the folders go, and the list updates in place (no full reload: the library in memory
 * is already right, and a reload re-reads Vortex and the game version, seconds on a real PC). A
 * notification stays up while the other mods' archives are checked for conflicts again.
 * `rows`: the page rows that leave; one version of a mod with others left keeps its row.
 */
async function removeEntries(what: string, mods: ModInfo[], rows: string[] = mods.map((m) => m.id)): Promise<void> {
  if (!library || !mods.length) return;
  if (rows.length) await modsPage.gone(rows);
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Removing ${what}` }, async (progress) => {
    await withBridgeStopped(async () => {
      for (const m of mods) removeMod(library!, m);
    });
    refresh();
    // refresh() queues the archive scan; run it here instead, so the notification lasts as long as it does.
    clearTimeout(scanTimer);
    if (bridgeExe && library!.mods.some((m) => m.enabled)) {
      progress.report({ message: "removed; checking the other mods' archives for conflicts" });
      await scanArchives(false);
    }
  });
  log.appendLine(`Removed ${what}`);
}

/**
 * A page group's box: with any of its files on, every file off (the ones on are remembered);
 * with none on, the remembered ones back on, or all. In `loadout` (another loadout than the
 * active one, shown on the page) only that loadout's file changes.
 */
function toggleGroup(group: PageGroup, loadout?: string): void {
  if (!library) return;
  if (loadout) {
    const viewed = loadoutState(library, readLoadout(findLoadout(library.root, loadout)!.file));
    const choice = groupToggle(library, group, (f) => !!viewed.get(f.key)?.enabled);
    for (const f of choice.families) setInLoadout(library, loadout, f.active, { enabled: choice.on });
    log.appendLine(`${loadout}: ${group.name} ${choice.on ? `on (${choice.families.map((f) => childName(group, f)).join(", ")})` : "off, every file"}`);
    void updatePage();
    return;
  }
  const choice = groupToggle(library, group);
  setFamiliesOn(library, choice.families, choice.on);
  log.appendLine(`${group.name}: ${choice.on ? `on (${choice.families.map((f) => childName(group, f)).join(", ")})` : "off, every file"}`);
  refresh();
}

// ---- sections ------------------------------------------------------------------------------------

/** Sections folded shut on the mods page, by name. */
const FoldedKey = "edgedeck.foldedSections";
/** The EDGEdeck page's Filter, words and chip, as last left. */
const PageFilterKey = "edgedeck.pageFilter";

/** The Mods view's eye: true while it leaves out the mods that are off. */
const HideOffKey = "edgedeck.hideOff";

function hideOff(): boolean {
  return globalState.get<boolean>(HideOffKey, false);
}

/** The eye in the view's title bar: Hide mods that are off, or Show all mods. */
async function setHideOff(on: boolean): Promise<void> {
  await globalState.update(HideOffKey, on);
  void vscode.commands.executeCommand("setContext", HideOffKey, on);
  updateTreeMessage();
  view.refresh();
}

/** The Mods view's Filter (viewFilter.ts): the words typed, kept until cleared, as the eye is. */
const FilterKey = "edgedeck.viewFilter";

function viewFilter(): string {
  return globalState.get<string>(FilterKey, "");
}

async function setViewFilter(text: string): Promise<void> {
  const t = text.trim();
  // A new Filter opens its matches afresh; the folds made under the old one stay on the rows themselves.
  if (!t) view.forgetFilterRows();
  await globalState.update(FilterKey, t || undefined);
  void vscode.commands.executeCommand("setContext", "edgedeck.filterOn", !!t);
  updateTreeMessage();
  view.refresh();
}

/** Filter...: narrows the Mods view as you type; Enter keeps it, Escape puts back the one before. */
async function filterCommand(): Promise<void> {
  const before = viewFilter();
  const box = vscode.window.createInputBox();
  box.title = "Filter the Mods view";
  box.placeholder = "Words in a mod's name or a file's path";
  box.prompt = "Every word must match, in any order. Empty clears the Filter.";
  box.value = before;
  // Clicking into the narrowed list must not close the box and throw away what was typed.
  box.ignoreFocusOut = true;
  let kept = false;
  box.onDidChangeValue((v) => void setViewFilter(v));
  box.onDidAccept(() => {
    kept = true;
    box.hide();
  });
  box.onDidHide(() => {
    if (!kept) void setViewFilter(before);
    box.dispose();
  });
  box.show();
}

/** The mod rows the view shows now (a page group's files each count). */
function shownModRows(): number {
  let n = 0;
  const walk = (nodes: ModNode[]) => {
    for (const node of nodes) {
      if (node.type === "mod") n++;
      else if (node.type === "group" || node.type === "page") walk(view.getChildren(node));
    }
  };
  walk(view.getChildren());
  return n;
}

/**
 * Above the list: the Filter while it is on, with what it left, or which of the two (the Filter, the
 * eye) emptied the list; else how many mods the eye hides, so a short list does not look like lost mods.
 */
function updateTreeMessage(): void {
  const off = library && hideOff() ? families(library).filter((f) => !f.active.enabled).length : 0;
  const filter = viewFilter();
  // An empty library keeps the view's welcome, with its setup buttons: no message over it.
  if (library && library.mods.length && filter) {
    const shown = shownModRows();
    if (shown) {
      tree.message = `Filter: "${filter}", ${shown} mod${shown === 1 ? "" : "s"}${off ? ", off ones hidden by the eye" : ""}. Clear the Filter in the title bar to see ${off ? "every mod that is on" : "them all"}.`;
      return;
    }
    // Matched as the list matches them: a page group's file also by the group's name and its own.
    const all = families(library);
    const groups = pageGroups(all);
    const offMatches = hideOff()
      ? all.filter((f) => {
          if (f.active.enabled) return false;
          const g = groupOfFamily(groups, f.key);
          return view.filterKeeps(f.active, g, g ? childName(g, f) : undefined);
        }).length
      : 0;
    tree.message = offMatches
      ? `No mod that is on matches the Filter "${filter}"; ${offMatches} that ${offMatches === 1 ? "is" : "are"} off ${offMatches === 1 ? "does" : "do"}, hidden by the eye in the title bar.`
      : `No mod matches the Filter "${filter}". Clear the Filter in the title bar.`;
    return;
  }
  tree.message = !off ? undefined : off === families(library!).length ? `All ${off} mods are off and hidden. The eye in the title bar shows them.` : `${off} mod${off === 1 ? " is" : "s are"} off and hidden. The eye in the title bar shows ${off === 1 ? "it" : "them"}.`;
}

/** Asks for a new section's name; returns it once made. */
async function newSectionCommand(): Promise<string | undefined> {
  if (!library) return undefined;
  const lib = library;
  const name = await vscode.window.showInputBox({ title: "New section", prompt: "A group of your own for the mods list, shown between Frameworks and Mods", validateInput: (v) => sectionNameProblem(lib, v) });
  if (!name) return undefined;
  addSection(lib, name);
  refresh();
  return name.trim();
}

async function renameSectionCommand(from: string | undefined): Promise<void> {
  if (!library || !from) return;
  const lib = library;
  const to = await vscode.window.showInputBox({ title: `Rename ${from}`, value: from, validateInput: (v) => (v.trim() === from ? undefined : sectionNameProblem(lib, v, from)) });
  if (!to || to.trim() === from) return;
  renameSection(lib, from, to);
  const folded = globalState.get<string[]>(FoldedKey, []);
  if (folded.includes(from)) await globalState.update(FoldedKey, folded.map((n) => (n === from ? to.trim() : n)));
  refresh();
}

async function deleteSectionCommand(name: string | undefined): Promise<void> {
  if (!library || !name) return;
  const count = sectionsOf(library).find((sec) => sec.name === name)?.families.length ?? 0;
  if (count) {
    const a = await vscode.window.showWarningMessage(`Delete the section ${name}? Its ${count} mod${count === 1 ? "" : "s"} go back to Mods (or Frameworks). Nothing is removed from the library.`, { modal: true }, "Delete section");
    if (a !== "Delete section") return;
  }
  deleteSection(library, name);
  refresh();
}

/** The page's filter and search, in words, for a bulk question: "the 12 mods shown in Mods". */
function shownIn(section: string, shown: number): string {
  const total = library ? sectionsOf(library).find((sec) => sec.name === section)?.families.length ?? shown : shown;
  return shown === total ? `all ${shown} mod${shown === 1 ? "" : "s"} in ${section}` : `the ${shown} mod${shown === 1 ? "" : "s"} shown in ${section} (of ${total}; the search or filter hides the rest)`;
}

/** A section header's Put in section button: the mods it shows go to another section. */
async function sectionMoveModsCommand(from: string | undefined, ids: string[]): Promise<void> {
  if (!library || !from) return;
  const mods = ids.map((id) => library!.mods.find((x) => x.id === id)).filter((x): x is ModInfo => !!x);
  if (!mods.length) return;
  const New = "$(add) New section...";
  const names = sectionsOf(library).map((sec) => sec.name).filter((n) => n !== from);
  if (!names.includes("Frameworks") && from !== "Frameworks") names.unshift("Frameworks");
  const pick = await vscode.window.showQuickPick([...names.map((n) => ({ label: n })), { label: New }], { title: `Put ${shownIn(from, mods.length)} in which section?` });
  if (!pick) return;
  const to = pick.label === New ? await newSectionCommand() : pick.label;
  if (!to) return;
  for (const mod of mods) putInSection(library, mod, to);
  log.appendLine(`${mods.length} mod${mods.length === 1 ? "" : "s"} from ${from} put in ${to}`);
  refresh();
}

/** A section header's Remove button: the mods it shows leave the library, every version of each, after one question. */
async function sectionRemoveModsCommand(section: string | undefined, ids: string[]): Promise<void> {
  if (!library || !section) return;
  const rows = ids.map((id) => library!.mods.find((x) => x.id === id)).filter((x): x is ModInfo => !!x);
  if (!rows.length) return;
  const mods = [...new Map(rows.flatMap((r) => familyOf(library!, r).mods).map((m) => [m.id, m])).values()];
  const deployed = rows.filter((r) => familyOf(library!, r).mods.some((m) => m.enabled)).length;
  const detail = [
    rows.slice(0, 12).map((r) => r.name).join("\n") + (rows.length > 12 ? `\n...and ${rows.length - 12} more` : ""),
    mods.length > rows.length ? `\n\nEvery version of each is removed: ${mods.length} library entries.` : "",
    deployed ? `\n\n${deployed} of them ${deployed === 1 ? "is" : "are"} on; ${deployed === 1 ? "its" : "their"} files leave the game on the next deploy.` : "",
  ].join("");
  const a = await vscode.window.showWarningMessage(`Remove ${shownIn(section, rows.length)} from the library?`, { modal: true, detail }, `Remove ${rows.length}`);
  if (a !== `Remove ${rows.length}`) return;
  log.appendLine(`Removing ${rows.length} mod${rows.length === 1 ? "" : "s"} (${mods.length} library entries) from ${section}: ${rows.map((r) => r.name).join(", ")}`);
  await removeEntries(`${rows.length} mod${rows.length === 1 ? "" : "s"} from ${section}`, mods);
}

/** Quick pick of the sections, to put a mod in one; "New section..." makes one first. */
async function pickSectionCommand(mod: ModInfo | undefined): Promise<void> {
  if (!mod || !library) return;
  const fam = familyOf(library, mod);
  const current = sectionNameOf(library, fam);
  const New = "$(add) New section...";
  const names = sectionsOf(library).map((sec) => sec.name);
  if (!names.includes("Frameworks") && mod.kinds.includes("framework")) names.unshift("Frameworks");
  const pick = await vscode.window.showQuickPick(
    [...names.map((n) => ({ label: n, description: n === current ? "here now" : "" })), { label: New, description: "" }],
    { title: `${fam.name}: which section?`, placeHolder: "Sections only group the list; the order still decides who wins a conflict" },
  );
  if (!pick || pick.label === current) return;
  const name = pick.label === New ? await newSectionCommand() : pick.label;
  if (!name) return;
  putInSection(library, mod, name);
  log.appendLine(`${fam.name}: in section ${name}`);
  refresh();
}

/** Makes this version the one the mod's row stands for. */
function switchVersion(chosen: ModInfo): void {
  if (!library) return;
  const r = activateVersion(library, chosen);
  if (r.previous.id === chosen.id) return;
  log.appendLine(`${chosen.name}: version ${chosen.version} active (was ${r.previous.version})`);
  refresh();
  offerDeploy(`${chosen.name} ${chosen.version} is now the active version${r.on ? "" : " (still off)"}.`);
}

/** Quick pick of a mod's versions, from the Mods view. */
async function switchVersionCommand(mod: ModInfo | undefined): Promise<void> {
  if (!mod || !library) return;
  const fam = familyOf(library, mod);
  const items = [
    ...fam.mods.map((m) => ({ label: m.version || "(no version)", description: m.id === fam.active.id ? "active" : "", detail: `added ${localDay(m.added)}, ${filesText(m.files.length)}`, mod: m })),
    ...(fam.update ? [{ label: `$(cloud-download) Get ${fam.update.version} from Nexus`, description: "", detail: "Downloads it into the library and makes it active", mod: undefined }] : []),
  ];
  if (items.length === 1) {
    void vscode.window.showInformationMessage(`${fam.name} has one version in the library, ${fam.active.version || "unversioned"}.${fam.nexusId ? "" : " Versions are tracked for mods that come from Nexus."}`);
    return;
  }
  const pick = await vscode.window.showQuickPick(items, { title: `${fam.name}: which version?`, placeHolder: "The chosen version takes this mod's place; the others go off" });
  if (!pick) return;
  if (pick.mod) switchVersion(pick.mod);
  else await updateModCommand(fam.active);
}

// ---- the game folder -----------------------------------------------------------------------------

/** Asks for the game folder and keeps it in the user settings. */
async function pickGameCommand(): Promise<void> {
  const picked = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, openLabel: "This is the Cyberpunk 2077 folder", title: "Pick the Cyberpunk 2077 install folder (it contains bin, archive and r6)" });
  if (!picked?.length) return;
  let folder = picked[0].fsPath;
  // Forgive picking bin or bin\x64.
  for (const up of [folder, path.dirname(folder), path.dirname(path.dirname(folder))]) {
    if (isGameFolder(up)) {
      folder = up;
      break;
    }
  }
  if (!isGameFolder(folder)) throw new Error(`${folder} does not contain bin\\x64\\Cyberpunk2077.exe.`);
  await vscode.workspace.getConfiguration("edgedeck").update("gamePath", folder, vscode.ConfigurationTarget.Global);
  log.appendLine(`Game folder set to ${folder}`);
  reload();
}

// ---- REDbridge -----------------------------------------------------------------------------------

/** getBridgeCommand, one at a time (`single`): a second start while it runs gets a short notice instead. */
const getBridgeCommand = single("bridge", "REDbridge is already being fetched.", getBridgeCommandWork);

/**
 * Fetches the latest REDbridge release into EDGEdeck's storage folder, and the .NET 10 runtime
 * per user if the machine has none. One question, then it is done.
 */
async function getBridgeCommandWork(): Promise<void> {
  const release = await latestBridgeRelease();
  const already = installedBridge(storageDir);
  const have = already ? path.basename(path.dirname(already)).replace(/^v/, "") : undefined;
  if (already && already.includes(`${path.sep}${release.tag}${path.sep}`) && dotnet10Root()) {
    state.bridgeUpdate = undefined;
    void vscode.window.showInformationMessage(`REDbridge ${release.version} is installed and is the latest.`);
    return;
  }
  const needRuntime = !dotnet10Root();
  const mb = Math.round(release.size / 1048576);
  const detail = `REDbridge ${release.version} (${mb} MB) downloads from ${release.page} into EDGEdeck's own folder.${have ? ` The ${have} you have is removed afterwards.` : ""}${needRuntime ? " The .NET 10 runtime is not installed, so Microsoft's installer puts it in your user profile too (about 70 MB, no admin rights)." : ""} Nothing outside those folders changes.`;
  const a = await vscode.window.showInformationMessage(have ? `Update REDbridge ${have} to ${release.version}?` : `Get REDbridge ${release.version}?`, { modal: true, detail }, have ? "Update" : "Get it");
  if (!a) return;
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Getting REDbridge", cancellable: false }, async (progress) => {
    if (needRuntime) {
      progress.report({ message: "installing the .NET 10 runtime" });
      await installDotnetRuntime((l) => log.appendLine(l));
    }
    let last = 0;
    let shown = 0;
    const meter = new SpeedMeter();
    const exe = await installBridge(release, storageDir, sevenZa, (r, t) => {
      meter.add(r);
      const now = Date.now();
      if (now - shown < 500 && (!t || r < t)) return;
      shown = now;
      const pct = t ? Math.floor((r / t) * 100) : 0;
      progress.report({ increment: pct - last, message: `downloading ${progressText(r, t, meter.bytesPerSecond)}` });
      last = pct;
    }, (l) => log.appendLine(l));
    bridgeExe = exe;
    await bridge?.stop();
    bridge = undefined;
    const gone = removeOlderBridges(storageDir, release.tag);
    if (gone.length) log.appendLine(`Removed the older REDbridge ${gone.join(", ")}`);
  });
  state.bridgeUpdate = undefined;
  state.bridgeInfo = undefined;
  state.archive = undefined;
  refresh();
  void vscode.window.showInformationMessage(`REDbridge ${release.version} is ready. Conflicts inside archives show up on the next scan.`, "Show conflicts").then((x) => {
    if (x) void run(showConflicts);
  });
  await scanArchives(false);
}

// ---- pending changes -----------------------------------------------------------------------------

let changesPanel: ChangesPanel;

function nameOf(id: string): string {
  if (id === "edgedeck") return "EDGEdeck";
  return library?.mods.find((m) => m.id === id)?.name ?? id;
}

function changesData(filterMod?: string) {
  const rows: (PendingChange & { modName: string; prevName?: string })[] = library && state.plan ? pendingChanges(library, settings().gamePath, state.plan).map((c) => ({ ...c, modName: nameOf(c.mod), prevName: c.prevMod ? nameOf(c.prevMod) : undefined })) : [];
  return { rows, filterMod, method: state.plan?.method ?? ("link" as const) };
}

/** The full panel; with a mod id, a quick pick of that mod's changes first. */
async function showChanges(modId?: string): Promise<void> {
  if (!modId) {
    changesPanel.show(changesData());
    return;
  }
  const all = changesData().rows;
  const mine = all.filter((r) => r.mod === modId || r.prevMod === modId);
  const name = nameOf(modId);
  const label: Record<PendingChange["kind"], string> = { add: "$(add) add", replace: "$(arrow-swap) replace", restore: "$(history) put back", relink: "$(link) relink", remove: "$(trash) remove" };
  const items = [
    ...mine.map((r) => ({ label: `${label[r.kind]}  ${r.path}`, description: r.prevName ? `${r.detail} ${r.prevName}` : r.detail, action: "" })),
    { label: "", kind: vscode.QuickPickItemKind.Separator, action: "" },
    ...(all.length ? [{ label: "$(rocket) Deploy now", description: `${all.length} change${all.length === 1 ? "" : "s"} in all`, action: "deploy" }] : []),
    { label: "$(list-unordered) See all pending changes", description: "opens the Pending changes panel", action: "panel" },
  ];
  const pick = await vscode.window.showQuickPick(items, { title: mine.length ? `${name}: ${mine.length} change${mine.length === 1 ? "" : "s"} on the next deploy` : `${name}: nothing to change on the next deploy`, placeHolder: "What the next deploy does for this mod" });
  if (pick?.action === "deploy") await deployCommand();
  else if (pick?.action === "panel") changesPanel.show(changesData(modId));
}

function updateChanges(): void {
  if (changesPanel?.open) changesPanel.update(changesData());
}

async function changesAction(m: ChangesMessage): Promise<void> {
  if (m.action === "deploy") return deployCommand();
  if (m.action === "details") showDetails(library?.mods.find((x) => x.id === m.id));
}

// ---- conflicts panel ---------------------------------------------------------------------------

let conflictsPanel: ConflictsPanel;
let scanning = false;

/** What the last choice on the conflicts page did, shown on it until the next one. */
let conflictsNote: string | undefined;

function conflictsData() {
  return {
    fileConflicts: state.plan?.conflicts ?? [],
    archive: state.archive,
    names: new Map((library?.mods ?? []).map((m) => [m.id, m.name])),
    family: new Map((library?.mods ?? []).map((m) => [m.id, familyKey(m)])),
    versions: new Map((library?.mods ?? []).map((m) => [m.id, m.version])),
    note: conflictsNote,
    bridge: !!bridgeExe,
    bridgeInfo: state.bridgeInfo,
    scanning,
    pending: pendingCount(),
  };
}

/** Opens the conflicts panel and runs the archive scan so its second half fills in. */
async function showConflicts(): Promise<void> {
  conflictsPanel.show(conflictsData());
  if (!state.archive && bridgeExe) await scanArchives(true);
}

function updateConflicts(): void {
  if (conflictsPanel?.open) conflictsPanel.update(conflictsData());
}

/** A toast after a resolve, with the deploy one press away. */
function offerDeploy(text: string): void {
  void vscode.window.showInformationMessage(`${text} Deploy to make it real.`, "Deploy now").then((a) => {
    if (a) void run(deployCommand);
  });
}

async function conflictsAction(m: ConflictsMessage): Promise<void> {
  if (!library) return;
  if (m.action === "deploy") return deployCommand();
  if (m.action === "getBridge") return getBridgeCommand();
  const mod = library.mods.find((x) => x.id === m.id);
  if (!mod) return;
  switch (m.action) {
    case "letWin": {
      const over = library.mods.find((x) => x.id === m.over);
      if (!over) return;
      placeAbove(library, mod, over);
      log.appendLine(`${mod.name} placed above ${over.name}`);
      conflictsNote = `${mod.name} now wins over ${over.name}, for every file they share. Deploy to make it real.`;
      refresh();
      offerDeploy(`${mod.name} now wins over ${over.name}.`);
      break;
    }
    case "toggle":
      mod.enabled = !mod.enabled;
      saveMod(library, mod);
      log.appendLine(`${mod.name}: ${mod.enabled ? "on" : "off"}`);
      conflictsNote = `${mod.name} is ${mod.enabled ? "on" : "off"} now. Deploy to make it real.`;
      refresh();
      offerDeploy(`${mod.name} is ${mod.enabled ? "on" : "off"}.`);
      break;
    case "useOnly": {
      // Two versions of one mod were on: keep this one and turn the rest off.
      for (const m of familyOf(library, mod).mods) {
        if (m.id !== mod.id && m.enabled) {
          m.enabled = false;
          saveMod(library, m);
        }
      }
      if (!mod.enabled) {
        mod.enabled = true;
        saveMod(library, mod);
      }
      log.appendLine(`${mod.name} ${mod.version}: the only version on`);
      conflictsNote = `${mod.name} ${mod.version} is the only version on now. Deploy to make it real.`;
      refresh();
      offerDeploy(`${mod.name} ${mod.version} is the only version on.`);
      break;
    }
    case "details":
      showDetails(mod);
      break;
  }
}

function updateDetail(): void {
  const id = detail.modId;
  const mod = id ? library?.mods.find((m) => m.id === id) : undefined;
  if (mod) detail.update(detailData(mod));
}

async function detailAction(action: string, id: string): Promise<void> {
  const mod = library?.mods.find((m) => m.id === id);
  if (!mod || !library) return;
  switch (action) {
    case "toggle":
      mod.enabled = !mod.enabled;
      saveMod(library, mod);
      log.appendLine(`${mod.name}: ${mod.enabled ? "on" : "off"}`);
      refresh();
      break;
    case "moveUp":
      move(mod, -1);
      break;
    case "moveDown":
      move(mod, 1);
      break;
    case "open":
      void vscode.env.openExternal(vscode.Uri.file(modFolder(library, mod)));
      break;
    case "remove":
      await removeCommand(mod);
      break;
    case "rename":
      await renameCommand(mod);
      break;
    case "switchVersion":
      await switchVersionCommand(mod);
      break;
    case "takeOut":
      await takeOutCommand({ mod });
      break;
    case "nexus":
      await nexusOpenCommand(mod);
      break;
    case "update":
      await updateModCommand(mod);
      break;
    case "deployOne":
      await deployOrUndeployCommand(mod);
      break;
    case "reviewFomod":
      await reviewFomodCommand(mod.id);
      break;
    case "requirements":
      await checkRequirementsCommand(mod);
      break;
    // A requirement's name in the Needs table: that mod's own page (id is the mod to show).
    case "details":
      showDetails(mod);
      break;
  }
}

// ---- the verbs ---------------------------------------------------------------------------------

async function addModCommand(): Promise<void> {
  if (!library) return;
  const choice = await vscode.window.showQuickPick(
    [
      { label: "$(file-zip) A file", detail: "A zip, 7z or rar from Nexus Mods, or a single mod file such as an .archive or .reds", source: "file" as const },
      { label: "$(folder) A folder", detail: "A folder laid out like the game folder, or a loose set of mod files", source: "folder" as const },
      { label: "$(cloud-download) Import from Vortex", detail: "Copy the mods Vortex has for Cyberpunk 2077 into the library", source: "vortex" as const },
      { label: "$(tools) A REDcode or WolvenKit project", detail: "The packed output of a .cpmodproj; re-synced every time you pack again", source: "project" as const },
    ],
    { placeHolder: "Add a mod from" },
  );
  if (!choice) return;
  if (choice.source === "vortex") return importVortexCommand();
  if (choice.source === "project") return addProjectCommand(undefined);
  const picked = await vscode.window.showOpenDialog(
    choice.source === "file"
      ? { canSelectFiles: true, canSelectMany: true, openLabel: "Add", filters: { "Mods": ["zip", "7z", "rar", "archive", "xl", "reds", "lua", "yaml", "yml", "tweak", "dll", "asi"], "All files": ["*"] }, title: "Add mod" }
      : { canSelectFolders: true, canSelectMany: false, openLabel: "Add this folder", title: "Add mod from a folder" },
  );
  if (!picked?.length) return;
  for (const uri of picked) await addFrom(uri.fsPath);
}

/** What a caller knows of a file it adds: a Nexus download's name, version, ids and line, a framework release's. */
type AddPreset = { name: string; version: string; source: ModSource; quiet?: boolean; family?: string };

/** addFrom, one at a time (`single`): a second start while it runs gets a short notice instead. */
const addFrom = single((source: string) => `add:${path.resolve(source).toLowerCase()}`, (source: string) => `${path.basename(source)} is already being added.`, addFromWork);

/** Adds one file or folder: extract if needed, classify, ask about options, copy into the library. */
async function addFromWork(source: string, preset?: AddPreset): Promise<ModInfo | undefined> {
  if (!library) return;
  const isFile = fs.statSync(source).isFile();
  // A project folder deploys its packed output, not its sources and test builds (#18).
  const projectFile = isFile || preset ? undefined : findProjectFile(source);
  if (projectFile) {
    log.appendLine(`${source} holds ${path.basename(projectFile)}: added as a project`);
    await addProjectCommand(projectFile);
    return library.mods.find((m) => m.source.type === "project" && m.source.path?.toLowerCase() === projectFile.toLowerCase());
  }
  let name = preset?.name ?? cleanName(path.basename(source, isFile ? path.extname(source) : ""));

  let folder = source;
  let temp: string | undefined;
  try {
    if (isFile) {
      temp = fs.mkdtempSync(path.join(os.tmpdir(), "edgedeck-"));
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Opening ${path.basename(source)}` }, () => unpackOrCopy(source, temp!, sevenZa));
      folder = temp;
    }
    // A FOMOD installer says which files go where; the window asks only when the saved choices do not fit.
    if (findFomodRoot(folder)) return await addFomodFrom(source, isFile, folder, preset);
    let c = classify(folder, name.trim());
    if (c.options) {
      const pick = await vscode.window.showQuickPick(
        c.options.map((o) => ({ label: o.label, folder: o.folder })),
        { placeHolder: `${name} comes with a choice. Which one?`, title: "Choose an option" },
      );
      if (!pick) return;
      c = classify(pick.folder, name.trim());
    }
    if (!c.placements.length) {
      throw new Error(`Nothing in ${path.basename(source)} looks like a Cyberpunk mod file.${c.unplaced.length ? ` Unplaced: ${c.unplaced.slice(0, 5).join(", ")}` : ""}`);
    }
    // A REDnode package names itself and says its version in its manifest; that beats the file name.
    const manifest = rednodeManifest(c.placements);
    if (!preset) {
      const typed = await vscode.window.showInputBox({ prompt: "Name for this mod", value: manifest?.name ?? name, validateInput: (v) => (v.trim() ? undefined : "A name is needed") });
      if (!typed) return;
      name = typed;
    }
    const sourceInfo: ModSource = preset?.source ?? (isFile ? { type: "file", path: keepDownload(library, source) } : { type: "folder", path: source });
    const mod = addMod(library, c.placements, { name: name.trim(), version: preset?.version ?? manifest?.version ?? versionFrom(path.basename(source)), source: sourceInfo });
    log.appendLine(`Added ${mod.name} (${filesText(mod.files.length)}, ${mod.kinds.join(", ")}) from ${source}`);
    if (preset?.family && familyKey(mod) !== preset.family) {
      mod.family = preset.family;
      saveMod(library, mod);
    }
    const settled = settleNewVersion(library, mod);
    if (settled.replaced) {
      log.appendLine(`  a new version of ${settled.replaced.name}: takes the place of ${settled.replaced.version || "the earlier one"}, which is off now`);
      const dropped = droppedAppHalves(settled.replaced, mod);
      if (dropped.length) log.appendLine(`  it has no ${dropped.join(" and no ")}, which ${settled.replaced.version || "the earlier one"} had`);
      const droppedNote = dropped.length ? ` It has no ${dropped.join(" and no ")}, which ${settled.replaced.version || "the earlier one"} had, so that part leaves the game at the next deploy.` : "";
      const text = `${mod.name} ${mod.version} is a new version of ${settled.replaced.name} ${settled.replaced.version}. It takes its place${mod.enabled ? " and is on" : ""}; ${settled.replaced.version || "the earlier one"} stays in the library, off.${droppedNote} Switch version... (in the mod's details or right-click menu) goes back to it.`;
      if (!preset?.quiet) void (dropped.length ? vscode.window.showWarningMessage(text) : vscode.window.showInformationMessage(text));
    } else if (settled.older && !preset?.quiet) {
      void vscode.window.showInformationMessage(`${mod.name} ${mod.version} is older than ${settled.older.version}, so it was added switched off. Switch version... (in the mod's details or right-click menu) puts it in use.`);
    }
    if (c.unplaced.length) {
      log.appendLine(`  not placed: ${c.unplaced.join(", ")}`);
      void vscode.window.showWarningMessage(`${mod.name} added. ${c.unplaced.length} file${c.unplaced.length === 1 ? "" : "s"} EDGEdeck did not know where to put ${c.unplaced.length === 1 ? "was" : "were"} left out. See the log.`);
    }
    refresh();
    return mod;
  } finally {
    if (temp) logTempLeft(temp);
  }
}

/** The installer window's header line: what is installed over what, and how much the author changed. */
function installerSubtitle(p: PreparedFomod): string {
  const lines: string[] = [];
  if (p.target) lines.push(`Reinstall of ${p.version || "this version"}: change the options and install again.`);
  else if (p.active) lines.push(`Update from ${p.active.version || "?"} to ${p.version || "?"}.`);
  const changed = p.applied.warnings.filter((w) => w.kind !== "required").length;
  if (p.inferred) lines.push("EDGEdeck worked out your earlier options from the installed files. Check them before you install.");
  else if (p.record && changed) lines.push(`The author changed the installer: ${changed} thing${changed === 1 ? "" : "s"} new or gone (marked \u26a0). The rest keeps what you had.`);
  else if (!p.record) lines.push("The author's suggested options are picked.");
  return lines.join("\n");
}

/** Keeps a downloaded update of a FOMOD waiting for its options to be reviewed; the version in use stays. */
function holdForReview(p: PreparedFomod, holder: ModInfo): void {
  if (!library) return;
  const download = p.isFile ? keepDownload(library, p.sourcePath) : p.sourcePath;
  holder.fomod = { ...(holder.fomod ?? { choices: p.applied.choices, configHash: "", from: "inferred" as const }), pending: { download, version: p.version, fileId: p.source.fileId, fileTitle: p.source.fileTitle } };
  saveMod(library, holder);
  log.appendLine(`${holder.name} ${p.version}: options to review before it installs; ${holder.version} stays in use. Download kept at ${download}`);
  refresh();
}

/**
 * Adds a FOMOD: without a window when the saved choices still fit, else through the installer.
 * Cancel on a download (or a quiet Update all) keeps the update waiting for review.
 */
async function addFomodFrom(source: string, isFile: boolean, folder: string, preset?: AddPreset): Promise<ModInfo | undefined> {
  const lib = library!;
  let p = prepareFomodAdd(lib, { source, folder, isFile, name: preset?.name, preset: preset && { version: preset.version, source: preset.source, family: preset.family } });
  const step = fomodAddStep(p, preset);
  const saved = step.action === "install";
  let choices = p.applied.choices;
  let from = p.record?.from ?? "edgedeck";
  if (step.action === "hold") {
    // A quiet add (Update all) never waits on a window: the update waits for review instead.
    if (step.holder) holdForReview(p, step.holder);
    else log.appendLine(`${p.name} ${p.version}: its installer needs a look and there is no mod of it in the library to keep it on; add the file again to choose its options`);
    return undefined;
  }
  if (step.action === "window") {
    const title = `${p.target?.name ?? p.active?.name ?? preset?.name ?? p.name}${p.version ? ` ${p.version}` : ""}`;
    const picked = await openFomodInstaller({ title, subtitle: installerSubtitle(p), cfg: p.cfg, root: p.root, choices, warnings: p.applied.warnings, ctx: { activeFiles: activeFiles(lib) } });
    if (!picked) {
      if (step.holder) {
        holdForReview(p, step.holder);
        void vscode.window.showInformationMessage(`${step.holder.name} ${p.version} waits for you to review its options; ${step.holder.version} stays in use. Find it on the EDGEdeck page.`);
      }
      return undefined;
    }
    choices = picked;
    from = "edgedeck";
    // The window may have waited behind others: the family as it is now decides what this replaces.
    p = reprepareFomodAdd(lib, p);
  }
  // A reinstall renames the mod's library folder, which Windows refuses while REDbridge holds an archive in it (#10).
  const r = await withBridgeStopped(async () => finishFomodAdd(lib, p, choices, { from }));
  const mod = r.mod;
  const label = [mod.name, mod.version].filter(Boolean).join(" ");
  log.appendLine(`${p.target ? "Reinstalled" : "Added"} ${label} from its installer (${filesText(mod.files.length)}, ${mod.kinds.join(", ")}) from ${source}${saved ? ", with the saved options" : ""}`);
  if (p.target) {
    if (!preset?.quiet) void vscode.window.showInformationMessage(`${label} is installed again with the options picked. Deploy to put it in the game.`);
  } else if (r.replaced) {
    log.appendLine(`  a new version of ${r.replaced.name}: takes the place of ${r.replaced.version || "the earlier one"}, which is off now`);
    if (!preset?.quiet) void vscode.window.showInformationMessage(`${label} is a new version of ${[r.replaced.name, r.replaced.version].filter(Boolean).join(" ")}${saved ? ", installed with your saved options" : ""}. It takes its place${mod.enabled ? " and is on" : ""}; ${r.replaced.version || "the earlier one"} stays in the library, off. Switch version... (in the mod's details or right-click menu) goes back to it.`);
  } else if (r.older && !preset?.quiet) {
    void vscode.window.showInformationMessage(`${label} is older than ${r.older.version}, so it was added switched off. Switch version... (in the mod's details or right-click menu) puts it in use.`);
  }
  if (r.unplaced.length) {
    log.appendLine(`  not placed: ${r.unplaced.join(", ")}`);
    void vscode.window.showWarningMessage(`${mod.name} added. ${r.unplaced.length} file${r.unplaced.length === 1 ? "" : "s"} EDGEdeck did not know where to put ${r.unplaced.length === 1 ? "was" : "were"} left out. See the log.`);
  }
  refresh();
  return mod;
}

function logTempLeft(temp: string): void {
  const left = removeTemp(temp);
  if (left) log.appendLine(`Note: ${left}`);
}

/**
 * Reveal in File Explorer (Game Folder): where a mod, folder or file sits in the game, in File Explorer. A file is
 * selected in its folder; a folder opens; a mod opens the deepest folder all its files share, or
 * selects its only file. Says so when nothing of it is in the game yet.
 */
async function revealInGameCommand(node: ModNode): Promise<void> {
  const mod = modOf(node);
  if (!mod) return;
  const { gamePath } = settings();
  if (!isGameFolder(gamePath)) throw new Error("EDGEdeck does not know the game folder yet. Use EDGEdeck: Pick the game folder... first.");
  const inGame = (rel: string) => path.join(gamePath, ...rel.split("/").filter(Boolean));
  const notThere = (what: string) => vscode.window.showInformationMessage(`${what} is not in the game folder${mod.enabled ? " yet; deploy to put it there" : ": the mod is off"}.`);
  if (node.type === "file") {
    const target = inGame(node.file);
    if (!fs.existsSync(target)) return void notThere(path.basename(node.file));
    await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(target));
    return;
  }
  if (node.type === "folder") {
    const target = inGame(node.label);
    if (!node.files.some((f) => fs.existsSync(inGame(f)))) return void notThere(node.label || "This folder");
    await vscode.env.openExternal(vscode.Uri.file(target));
    return;
  }
  const deployed = mod.files.filter((f) => fs.existsSync(inGame(f)));
  if (deployed.length === 0) return void notThere(mod.name);
  if (deployed.length === 1) {
    await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(inGame(deployed[0])));
    return;
  }
  // The deepest folder every deployed file shares; the game folder itself when they spread out.
  const split = deployed.map((f) => f.split("/").slice(0, -1));
  const common: string[] = [];
  for (let i = 0; split.every((parts) => i < parts.length && parts[i].toLowerCase() === split[0][i].toLowerCase()); i++) common.push(split[0][i]);
  await vscode.env.openExternal(vscode.Uri.file(inGame(common.join("/"))));
}

/** Adds a project's packed output as a mod that follows the project. */
async function addProjectCommand(target: string | undefined): Promise<void> {
  if (!library) return;
  let projectFile = target ? findProjectFile(target) : undefined;
  if (!projectFile) {
    const picked = await vscode.window.showOpenDialog({ canSelectFiles: true, canSelectMany: false, openLabel: "Add project", filters: { "WolvenKit project": ["cpmodproj"] }, title: "Add a REDcode or WolvenKit project" });
    if (!picked?.length) return;
    projectFile = picked[0].fsPath;
  }
  const existing = library.mods.find((m) => m.source.type === "project" && m.source.path?.toLowerCase() === projectFile!.toLowerCase());
  if (existing) {
    void vscode.window.showInformationMessage(`${existing.name} already follows this project. Pack the project again and EDGEdeck picks up the new files.`);
    return;
  }
  const c = classifyProject(projectFile);
  if (!c.placements.length) throw new Error(`${projectName(projectFile)} has no packed output yet. Pack the project in REDcode or WolvenKit first (packed/ next to the project file).`);
  const r = await installProjectAsking(projectFile, "");
  if (!r) return;
  const what = r.beside?.how === "follow" ? `${r.mod.name} follows this project now` : r.beside ? `${r.mod.name} ${r.mod.version} added from its project, on in place of the other version` : `${r.mod.name} added from its project`;
  void vscode.window.showInformationMessage(`${what}. Deploy to test it; after every pack, deploy again.`);
}

/** Save as new loadout: a copy of the mods' on/off state now, under a new name. The active loadout stays active. */
async function saveLoadoutCommand(): Promise<void> {
  if (!library) return;
  const lib = library;
  const name = await vscode.window.showInputBox({ title: "Save as new loadout", prompt: "A new loadout with the mods on and off as they are now. The active loadout stays active.", validateInput: (v) => loadoutNameProblem(lib.root, v) });
  if (!name?.trim()) return;
  const file = saveLoadout(lib, name.trim(), state.version);
  log.appendLine(`Loadout saved: ${file}`);
  void updatePage();
  void vscode.window.showInformationMessage(`Loadout "${name.trim()}" saved. Switch to it from the Mods view's title bar or the EDGEdeck page.`);
}

/** + New loadout on the page: empty, or a copy of the one the page shows. The page then shows the new one. */
async function newLoadoutCommand(): Promise<void> {
  if (!library) return;
  const lib = library;
  const from = pageLoadout || activeLoadout(lib, state.version);
  const how = await vscode.window.showQuickPick(
    [
      { label: `A copy of ${from}`, copy: true },
      { label: "Every mod off", copy: false },
    ],
    { title: "New loadout", placeHolder: "Start from" },
  );
  if (!how) return;
  const name = await vscode.window.showInputBox({ title: "New loadout", prompt: "Its name", validateInput: (v) => loadoutNameProblem(lib.root, v) });
  if (!name?.trim()) return;
  if (how.copy && from === activeLoadout(lib, state.version)) syncActiveLoadout(lib, state.version);
  newLoadout(lib, name, how.copy ? from : undefined);
  pageLoadout = name.trim();
  log.appendLine(`Loadout ${name.trim()} made${how.copy ? ` from ${from}` : ", every mod off"}`);
  await updatePage();
}

async function renameLoadoutCommand(from: string): Promise<void> {
  if (!library || !from) return;
  const lib = library;
  const to = await vscode.window.showInputBox({ title: `Rename ${from}`, value: from, validateInput: (v) => (v.trim() === from ? undefined : loadoutNameProblem(lib.root, v, from)) });
  if (!to?.trim() || to.trim() === from) return;
  renameLoadout(lib, from, to);
  if (pageLoadout === from) pageLoadout = to.trim();
  refresh();
}

async function deleteLoadoutCommand(name: string): Promise<void> {
  if (!library || !name) return;
  if (name === activeLoadout(library, state.version)) {
    void vscode.window.showInformationMessage(`${name} is the active loadout. Make another one active first.`);
    return;
  }
  const a = await vscode.window.showWarningMessage(`Delete the loadout ${name}? The mods stay in the library; only this list of which are on goes.`, { modal: true }, "Delete loadout");
  if (a !== "Delete loadout") return;
  deleteLoadout(library, name);
  pageLoadout = activeLoadout(library, state.version);
  await updatePage();
}

async function exportLoadoutCommand(name: string): Promise<void> {
  if (!library || !name) return;
  const dest = await vscode.window.showSaveDialog({ title: `Export ${name}`, defaultUri: vscode.Uri.file(path.join(os.homedir(), `${name}.json`)), filters: { Loadout: ["json"] } });
  if (!dest) return;
  exportLoadout(library, name, dest.fsPath, state.version);
  void vscode.window.showInformationMessage(`${name} exported to ${dest.fsPath}.`);
}

async function importLoadoutCommand(): Promise<void> {
  if (!library) return;
  const picked = await vscode.window.showOpenDialog({ canSelectFiles: true, canSelectMany: false, filters: { Loadout: ["json"] }, openLabel: "Import", title: "Import a loadout" });
  if (!picked?.length) return;
  const name = importLoadout(library, picked[0].fsPath);
  pageLoadout = name;
  log.appendLine(`Loadout imported as ${name} from ${picked[0].fsPath}`);
  await updatePage();
  void vscode.window.showInformationMessage(`Imported as the loadout ${name}. It is not active; the EDGEdeck page shows it.`);
}

/** Makes a loadout the active one and offers to deploy it. */
async function switchLoadout(name: string): Promise<void> {
  if (!library || !name) return;
  if (name === activeLoadout(library, state.version)) return;
  const r = makeActive(library, name, state.version);
  pageLoadout = name;
  log.appendLine(`Loadout ${name} active: ${r.on} on, ${r.off} off${r.missing.length ? `, not in the library: ${r.missing.join(", ")}` : ""}`);
  refresh();
  offerDeploy(`Loadout ${name} is active: ${r.on} mod${r.on === 1 ? "" : "s"} on.${r.missing.length ? ` ${r.missing.length} of its mods are not in the library.` : ""}`);
}

/** Switch loadout... from the Mods view's title bar: pick one to make active, or import one. */
async function loadLoadoutCommand(): Promise<void> {
  if (!library) return;
  const active = activeLoadout(library, state.version);
  const items = [
    ...listLoadouts(library.root).map((l) => ({ label: l.name, description: `${l.on} on${l.name === active ? " · active" : ""}`, name: l.name })),
    { label: "$(add) Save as new loadout...", description: "", name: "\u0000new" },
    { label: "$(folder-opened) Import a loadout file...", description: "", name: "\u0000import" },
  ];
  const pick = await vscode.window.showQuickPick(items, { title: `Switch loadout (active: ${active})`, placeHolder: "The one you pick goes into the mods' on/off state; deploy afterwards. Each loadout keeps its own choices." });
  if (!pick) return;
  if (pick.name === "\u0000new") return saveLoadoutCommand();
  if (pick.name === "\u0000import") return importLoadoutCommand();
  await switchLoadout(pick.name);
}

/** More mods than this in one Vortex import asks first. */
const VortexConfirmOver = 20;

/** importVortexCommand, one at a time (`single`): a second start while it runs gets a short notice instead. */
const importVortexCommand = single("vortex", "Already importing from Vortex.", importVortexCommandWork);

async function importVortexCommandWork(): Promise<void> {
  if (!library) return;
  let mods = listVortexMods(settings().gamePath, settings().vortexStaging || undefined);
  if (!mods.length) {
    // Vortex may keep its mods anywhere (Settings > Mods > Mod Staging Folder); ask once and remember.
    const checked = vortexStagingCandidates(settings().gamePath, settings().vortexStaging || undefined);
    log.appendLine(`Vortex mods: none found in\n  ${checked.join("\n  ")}`);
    const a = await vscode.window.showInformationMessage(
      "No Vortex mods for Cyberpunk 2077 were found in the usual places. Where does Vortex keep them? Vortex shows the folder under Settings > Mods > Mod Staging Folder.",
      "Pick the folder",
    );
    if (a !== "Pick the folder") return;
    const picked = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: "Use this folder", title: "Vortex's mod staging folder for Cyberpunk 2077" });
    if (!picked?.length) return;
    const folder = picked[0].fsPath;
    mods = listVortexMods(settings().gamePath, folder);
    if (!mods.length) {
      void vscode.window.showWarningMessage(`${folder} holds no Vortex mods. Pick the folder that has one folder per mod, often ending in cyberpunk2077.`);
      return;
    }
    await vscode.workspace.getConfiguration("edgedeck").update("vortexStagingPath", folder, vscode.ConfigurationTarget.Global);
    log.appendLine(`Vortex staging folder set to ${folder}`);
  }
  // Mods already imported are left out; nothing starts ticked, so a search and a tick import just that one.
  const imported = new Set(library.mods.filter((m) => m.source.type === "vortex").map((m) => m.source.path));
  const fresh = mods.filter((m) => !imported.has(m.folder));
  if (!fresh.length) {
    void vscode.window.showInformationMessage(`Every one of Vortex's ${mods.length} mods is already in the library.`);
    return;
  }
  const already = mods.length - fresh.length;
  // Vortex's own names (its list's name, the Nexus page's), so the pick list reads like Vortex's: the folder is named after the downloaded file.
  const names = readVortexNames(vortexStateDir());
  for (const m of fresh) m.vortexNames = names.get(path.basename(m.folder));
  const picked = await vscode.window.showQuickPick(
    // The search reads the name, the version and the detail line, which holds Vortex's name, the download's own name and the Nexus id.
    fresh.map((m) => {
      const shown = vortexDisplayName(m);
      const inVortex = m.vortexNames?.shown;
      const facts = [inVortex && inVortex !== shown ? `in Vortex: ${inVortex}` : "", shown !== m.name ? m.name : "", m.modId ? `Nexus ${m.modId}` : "", filesText(m.files), m.deployed ? "deployed by Vortex" : "not deployed by Vortex"].filter(Boolean);
      return { label: shown, description: m.version, detail: facts.join(" · "), mod: m };
    }),
    {
      canPickMany: true,
      matchOnDescription: true,
      matchOnDetail: true,
      title: "Import from Vortex",
      placeHolder: `Tick the mods to import (the box at the top ticks all). Vortex is not changed.${already ? ` ${already} already imported, not listed.` : ""}`,
    },
  );
  if (!picked?.length) return;
  // A big import is usually a slip (ticks hidden by the search): ask before copying that many.
  if (picked.length > VortexConfirmOver) {
    const go = `Import ${picked.length}`;
    const a = await vscode.window.showWarningMessage(
      `Import ${picked.length} mods from Vortex?`,
      { modal: true, detail: `${picked.slice(0, 10).map((p) => p.mod.name).join("\n")}${picked.length > 10 ? `\n...and ${picked.length - 10} more` : ""}\n\nTicks stay on mods a search hides; if you meant fewer, choose Cancel and pick again.` },
      go,
    );
    if (a !== go) return;
  }
  const added: ModInfo[] = [];
  const skipped: { name: string; reason: string }[] = [];
  let stopped = false;
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Importing from Vortex", cancellable: true }, async (progress, token) => {
    for (const [i, p] of picked.entries()) {
      if (token.isCancellationRequested) {
        stopped = true;
        break;
      }
      progress.report({ message: `${i + 1} of ${picked.length}: ${p.mod.name}`, increment: 100 / picked.length });
      // Let the toast draw before the copy, which blocks while it runs.
      await new Promise((r) => setTimeout(r, 15));
      const r = importFromVortex(library!, [p.mod]);
      added.push(...r.added);
      skipped.push(...r.skipped);
    }
  });
  for (const s of skipped) log.appendLine(`Skipped ${s.name}: ${s.reason}`);
  for (const m of added) log.appendLine(`Imported ${m.name} ${m.version} (${filesText(m.files.length)}, ${m.kinds.join(", ")})`);
  // The installer options Vortex kept come along, so the mods' next update installs with them (owner's
  // test 33, 2026-12-04: a second command was easy to miss). Only the mods just imported; best effort.
  let withChoices = 0;
  if (added.length) {
    try {
      const r = importVortexChoices({ ...library!, mods: added }, readVortexChoices(vortexStateDir()));
      withChoices = r.matched.length;
      for (const m of r.matched) log.appendLine(`FOMOD choices from Vortex: ${m.id} (${m.vortexId})`);
    } catch (e) {
      log.appendLine(`FOMOD choices from Vortex not read: ${(e as Error).message}`);
    }
  }
  refresh();
  const note = skipped.length ? ` ${skipped.length} skipped, see the log.` : "";
  const options = withChoices ? ` ${withChoices === 1 ? (added.length === 1 ? "It" : "1 of them") : `${withChoices} of them`} came with the installer options picked in Vortex.` : "";
  void vscode.window.showInformationMessage(`Imported ${added.length} mod${added.length === 1 ? "" : "s"} from Vortex${stopped ? ` before you stopped it (${picked.length - added.length - skipped.length} not imported)` : ""}.${options}${note}`);
}

async function deployCommand(): Promise<void> {
  await deployNow();
}

/**
 * EDGEdeck: Run game, with -modded: through Steam for a Steam install, else the exe. Changes
 * waiting are deployed first, so the game gets what the list shows.
 */
// ---- Get the frameworks: the six, from their authors' GitHub releases --------------------------------

/** Downloads a framework's GitHub release into `temp` and adds it, quietly, to its family. */
async function addFrameworkRelease(source: FrameworkSource, release: FrameworkRelease, family: Family | undefined, temp: string): Promise<ModInfo | undefined> {
  const zip = path.join(temp, release.assetName);
  await download(release.url, zip);
  return addFrom(zip, {
    name: family?.name ?? source.name,
    version: release.version,
    source: { type: "github", path: release.page, modId: source.nexusId },
    quiet: true,
    // A framework the library knows by its files only (no Nexus id) keeps its family.
    family: family && family.key !== `nexus:${source.nexusId}` ? family.key : undefined,
  });
}

/** The Set up step while the library lacks any of the six frameworks. */
function frameworksStep(): SetupStep & { done: boolean } {
  const missing = library ? missingFrameworks(library) : [];
  return {
    id: "frameworks",
    label: "Get the frameworks",
    detail: missing.length === 6 ? "RED4ext, CET, redscript, ArchiveXL, TweakXL and Codeware: most mods need them" : `${missing.map((f) => f.name).join(", ")} missing`,
    command: "edgedeck.getFrameworks",
    done: !library || !missing.length,
  };
}

/** getFrameworksCommand, one at a time (`single`): a second start while it runs gets a short notice instead. */
const getFrameworksCommand = single("frameworks", "The frameworks are already being fetched.", getFrameworksCommandWork);

/** "Get the frameworks": one pick, missing and outdated ones ticked, then download and add each. */
async function getFrameworksCommandWork(): Promise<void> {
  if (!library) throw new Error("The library is not open.");
  const states = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "Asking GitHub for the frameworks' newest releases" },
    () => frameworkStates(library!),
  );
  const describe = (s: FrameworkState): string => {
    if (s.build) return `your own build is on${s.release ? `, ${s.release.version} is out` : ""}`;
    const have = s.family ? `${s.family.mods[0]?.version || "a version"} in the library` : "not in the library";
    if (!s.release) return have;
    return s.family ? (s.wanted ? `${have}, ${s.release.version} is out` : `${have}, current`) : `${s.release.version}, ${have}`;
  };
  const items = states.map((s) => ({
    label: s.source.name,
    description: describe(s),
    detail: s.error ? `Cannot get it now: ${s.error}` : undefined,
    picked: s.wanted && !!s.release,
    state: s,
  }));
  const anyWanted = items.some((i) => i.picked);
  const picked = await vscode.window.showQuickPick(items, {
    canPickMany: true,
    title: "Get the frameworks",
    placeHolder: anyWanted ? "From each author's GitHub release, the same files as on Nexus. Ticked: missing, newer than the library's, or in place of your own build (kept, off)." : "All six are in the library and current. Tick one to get it again.",
  });
  if (!picked?.length) return;
  const added: string[] = [];
  const failed: FrameworkState[] = [];
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "edgedeck-frameworks-"));
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Getting the frameworks" }, async (progress) => {
      for (const [i, item] of picked.entries()) {
        const s = item.state;
        if (!s.release) {
          failed.push(s);
          continue;
        }
        progress.report({ message: `${s.source.name} ${s.release.version} (${i + 1} of ${picked.length})`, increment: 100 / picked.length });
        try {
          const mod = await addFrameworkRelease(s.source, s.release, s.into, temp);
          if (mod && s.build) {
            takeOverFromBuild(library!, mod, s.build);
            log.appendLine(`Get the frameworks: ${mod.name} ${mod.version} on in place of ${s.build.name}, now off`);
          }
          if (mod) added.push(`${mod.name} ${mod.version}${s.build ? ` (in place of ${s.build.name})` : ""}`);
        } catch (err) {
          log.appendLine(`Get the frameworks: ${s.source.name}: ${err instanceof Error ? err.message : String(err)}`);
          failed.push({ ...s, error: err instanceof Error ? err.message : String(err) });
        }
      }
    });
  } finally {
    logTempLeft(temp);
  }
  refresh();
  void refreshSetup();
  if (failed.length) {
    const names = failed.map((s) => s.source.name).join(", ");
    void vscode.window.showWarningMessage(`EDGEdeck could not get ${names} from GitHub${failed[0].error ? ` (${failed[0].error})` : ""}. Get ${failed.length === 1 ? "it" : "them"} from Nexus instead?`, "Open on Nexus").then((a) => {
      if (a) for (const s of failed) void vscode.env.openExternal(vscode.Uri.parse(modPageUrl(s.source.nexusId)));
    });
  }
  if (added.length) offerDeploy(`Added ${added.join(", ")}.`);
}

// ---- Move library: anywhere the player likes; the game's drive gives hardlinks ---------------------

function driveOf(p: string): string {
  return path.parse(path.resolve(p)).root.replace(/\\$/, "");
}

/** The Set up step for a library on another drive than the game, where deploy has to copy. */
function libraryDriveStep(): SetupStep & { done: boolean } {
  const { gamePath } = settings();
  const root = library?.root ?? settings().libraryPath;
  const apart = !!library && isGameFolder(gamePath) && !sameDrive(root, gamePath);
  return {
    id: "drive",
    label: "Move the library to the game's drive",
    detail: apart ? `Library on ${driveOf(root)}, game on ${driveOf(gamePath)}: deploy copies every file` : "",
    command: "edgedeck.moveLibrary",
    done: !apart,
  };
}

/** moveLibraryCommand, one at a time (`single`): a second start while it runs gets a short notice instead. */
const moveLibraryCommand = single("moveLibrary", "The library is already moving.", moveLibraryCommandWork);

/** "Move library...": pick a folder, move the library there, point the setting at it. */
async function moveLibraryCommandWork(): Promise<void> {
  if (!library) throw new Error("The library is not open.");
  if (gameRunning()) {
    void vscode.window.showWarningMessage("Close Cyberpunk 2077 first: it keeps the deployed files open, and they are the library's files too.");
    return;
  }
  const from = library.root;
  const { gamePath } = settings();
  const start = isGameFolder(gamePath) && !sameDrive(from, gamePath) ? path.parse(gamePath).root : path.dirname(from);
  const picked = await vscode.window.showOpenDialog({
    canSelectFolders: true,
    canSelectFiles: false,
    canSelectMany: false,
    defaultUri: vscode.Uri.file(start),
    title: isGameFolder(gamePath) ? `Move the library: pick a folder (the game is on ${driveOf(gamePath)})` : "Move the library: pick a folder",
    openLabel: "Move the library here",
  });
  if (!picked?.length) return;
  const folder = picked[0].fsPath;
  const cfg = vscode.workspace.getConfiguration("edgedeck");
  const target = cfg.inspect<string>("libraryPath")?.workspaceValue !== undefined ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;

  // A folder that already holds a library: switch to it, nothing moves.
  if (holdsLibrary(folder) && path.resolve(folder).toLowerCase() !== path.resolve(from).toLowerCase()) {
    const other = loadLibrary(folder, gamePath);
    const use = await vscode.window.showInformationMessage(
      `${folder} already holds a library with ${other.mods.length} mod${other.mods.length === 1 ? "" : "s"}. Use that library instead? Nothing is moved, and this library stays in ${from}.`,
      { modal: true },
      "Use that library",
    );
    if (!use) return;
    await cfg.update("libraryPath", folder, target);
    log.appendLine(`Library: switched to ${folder}; ${from} is left as it was.`);
    return;
  }

  const to = moveTarget(folder);
  const across = !sameDrive(from, to);
  stopWatching();
  await bridge?.stop();
  bridge = undefined;
  let result: Awaited<ReturnType<typeof moveLibrary>>;
  try {
    result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: `Moving the library to ${to}`, cancellable: across },
      async (progress, token) => {
        let shown = 0;
        return moveLibrary(from, to, (p) => {
          const pct = p.totalBytes ? (p.bytes / p.totalBytes) * 100 : (p.files / Math.max(1, p.totalFiles)) * 100;
          progress.report({ increment: pct - shown, message: `${formatBytes(p.bytes)} of ${formatBytes(p.totalBytes)}, ${p.files} of ${p.totalFiles} files` });
          shown = pct;
        }, () => token.isCancellationRequested);
      },
    );
  } catch (err) {
    reload();
    throw err;
  }
  log.appendLine(`Library: moved ${from} to ${to} (${result.how}, ${filesText(result.files)}, ${formatBytes(result.bytes)})${result.leftBehind.length ? `; ${result.leftBehind.length} files could not be removed from the old folder` : ""}`);
  await cfg.update("libraryPath", to, target);
  reload();
  const manifest = readManifest(gamePath);
  const switches = !!manifest && isGameFolder(gamePath) && deployMethod(to, gamePath, manifest.method) !== manifest.method;
  const left = result.leftBehind.length ? ` ${result.leftBehind.length} file${result.leftBehind.length === 1 ? "" : "s"} could not be removed from ${from}; delete ${result.leftBehind.length === 1 ? "it" : "them"} by hand.` : "";
  if (switches) {
    const how = deployMethod(to, gamePath, manifest!.method) === "link" ? "hardlinks instead of copies" : "copies, since hardlinks need the game's drive";
    offerDeploy(`The library is in ${to} now. The game's files become ${how} on the next deploy.${left}`);
  } else {
    void vscode.window.showInformationMessage(`The library is in ${to} now.${left}`);
  }
}

/** runGameCommand, one at a time (`single`): a second start while it runs gets a short notice instead. */
const runGameCommand = single("runGame", "The game is already starting.", runGameCommandWork, { holdMs: 15000 });

async function runGameCommandWork(): Promise<void> {
  const { gamePath } = settings();
  if (!isGameFolder(gamePath)) {
    const a = await vscode.window.showWarningMessage("EDGEdeck does not know where the game is.", "Pick the game folder");
    if (a) await vscode.commands.executeCommand("edgedeck.pickGame");
    return;
  }
  if (gameRunning()) {
    void vscode.window.showInformationMessage("Cyberpunk 2077 is already running.");
    return;
  }
  if (library && pendingCount() > 0 && !vortexManages(gamePath)) {
    if (!(await deployNow())) return;
  }
  if (!(await strayWarning())) return;
  const target = launchTarget(gamePath, vscode.workspace.getConfiguration("edgedeck").get<"auto" | "steam" | "exe">("launch", "auto"));
  if (target.kind === "steam") {
    log.appendLine(`Run game: ${target.url}`);
    await vscode.env.openExternal(vscode.Uri.parse(target.url));
    return;
  }
  log.appendLine(`Run game: ${target.exe} ${target.args.join(" ")}`);
  const child = spawn(target.exe, target.args, { cwd: path.dirname(target.exe), detached: true, stdio: "ignore", env: playerEnv() });
  child.on("error", (e) => {
    log.appendLine(`Could not start the game: ${e.message}`);
    void vscode.window.showErrorMessage(`EDGEdeck: could not start the game. ${e.message}`);
  });
  child.unref();
}

/** EDGEdeck: Deploy, for the command and the API: asks about changed files, deploys, reports. Undefined when refused or cancelled. */
/**
 * Before anything changes the game folder: the running game keeps mod files open, and Windows then
 * refuses to replace or delete them partway through. Returns false when the user leaves it for now.
 */
async function gameClosed(what: string): Promise<boolean> {
  while (gameRunning()) {
    const a = await vscode.window.showWarningMessage(`Cyberpunk 2077 is running. It keeps mod files open, so ${what} would fail partway. Quit the game first.`, { modal: true }, "The game is closed now");
    if (a !== "The game is closed now") return false;
  }
  return true;
}

/** A file Windows would not let go of (in use): said plainly, with what to do. Other errors pass through. */
function lockedFileError(err: unknown): Error {
  const e = err as NodeJS.ErrnoException;
  if (e?.code !== "EPERM" && e?.code !== "EBUSY" && e?.code !== "EACCES") return err as Error;
  const file = (e.path ?? "").replace(/^\\\\\?\\/, "");
  return new Error(`${file ? path.basename(file) : "A file"} in the game folder is in use, so Windows would not change it. Close the game (or the program that has it open) and deploy again. What this deploy finished is kept; the rest is still waiting.${file ? ` (${file})` : ""}`);
}

/** deployNow, one at a time (`single`): a second start while it runs gets a short notice instead. */
const deployNow = single("gameFolder", "A deploy is already under way.", deployNowWork);

/**
 * EDGEdeck: Deploy, for the command and the API: asks about changed files, deploys, reports.
 * With `only`, deploys that one mod's changes (the API's deployMod): its questions are about its own
 * paths, and other mods' changes keep waiting. `turn` switches that mod on or off first, once the game
 * is known to be closed. Undefined when refused or cancelled.
 */
async function deployNowWork(only?: ModInfo, turn?: "on" | "off"): Promise<DeployResult | undefined> {
  if (!library) return;
  // The toast shows at the click. Nothing slow may run before it: the check for a running game alone
  // blocks for 1.4 s on the owner's PC (tasklist), and the rest takes seconds on a large library.
  const title = only ? `${turn === "off" ? "Undeploying" : "Deploying"} ${only.name}` : "Deploying";
  return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: false }, async (progress) => {
    progress.report({ message: "getting ready" });
    await new Promise((res) => setTimeout(res, 20));
    return deployFlow(progress, only, turn);
  });
}

/** deployNowWork's steps, under its progress toast. */
async function deployFlow(progress: vscode.Progress<{ message?: string; increment?: number }>, only?: ModInfo, turn?: "on" | "off"): Promise<DeployResult | undefined> {
  if (!library) return;
  const { gamePath } = settings();
  if (!(await gameClosed(turn === "off" ? "undeploying" : "deploying"))) return;
  // Before the questions about changed files, which would see another process's deploy halfway (EDGEweb's test 70).
  checkGameFree(gamePath);
  if (only && turn && only.enabled !== (turn === "on")) {
    only.enabled = turn === "on";
    saveMod(library, only);
    log.appendLine(`${only.name}: ${turn}`);
    refresh();
  }
  if (vortexManages(gamePath)) {
    const a = await vscode.window.showWarningMessage(
      "Vortex manages this game folder, and two managers cannot share one. In Vortex, choose Mods > Purge, then deploy here. Until then EDGEdeck only reads.",
      "Import from Vortex",
    );
    if (a) await importVortexCommand();
    return;
  }
  // Two versions of one mod on would fight over every file; libraries from before 0.21.1 can have that.
  for (const fam of familiesWithTwoOn(library).filter((f) => !only || f.key === familyKey(only))) {
    const on = fam.mods.filter((m) => m.enabled);
    const keep = on[0]; // families list newest first
    const others = on.slice(1).map((m) => m.version || m.name).join(", ");
    const a = await vscode.window.showWarningMessage(
      `${on.length} versions of ${fam.name} are on (${on.map((m) => m.version || m.name).join(", ")}). They would overwrite each other. Keep ${keep.version || "the newest"} and turn ${others} off?`,
      { modal: true },
      `Keep ${keep.version || "the newest"}`,
    );
    if (!a) return;
    for (const m of on.slice(1)) {
      m.enabled = false;
      saveMod(library, m);
    }
    log.appendLine(`${fam.name}: kept ${keep.version}, turned off ${others}`);
    refresh();
  }
  const decisions = new Map<string, Decision>();
  progress.report({ message: "looking for files changed in the game folder" });
  await new Promise((res) => setTimeout(res, 0));
  const scope = only && modDeployPaths(gamePath, plan(library, gamePath), only.id, library);
  // One question per changed file, and with more than one left, buttons that answer the rest too.
  const changed = detectChanges(gamePath).filter((c) => c.kind === "changed" && (!scope || scope.has(c.entry.path.toLowerCase())));
  for (let i = 0; i < changed.length; i++) {
    const c = changed[i];
    const left = changed.length - i;
    const owner = library.mods.find((m) => m.id === c.entry.mod);
    const mod = owner?.name ?? c.entry.mod;
    // A file of a mod that is off or gone has no file of the mod's to put back: the choice is to leave it or take it out.
    const leaving = !owner || !owner.enabled;
    const putBack = leaving ? "Take it out" : "Put the mod's file back";
    const keepAll = `Keep all ${left} changed files`;
    const restoreAll = `Put all ${left} back or take them out`;
    const a = await vscode.window.showWarningMessage(
      leaving
        ? `${c.entry.path} changed in the game folder since EDGEdeck deployed it from ${mod}, which is ${owner ? "off" : "no longer in the library"}. Keep the changed file in the game (it is then no longer EDGEdeck's), or take it out?`
        : `${c.entry.path} changed in the game folder since EDGEdeck deployed it from ${mod}. Keep the changed file, or put the mod's file back?`,
      { modal: true, detail: changed.length > 1 ? `File ${i + 1} of ${changed.length}.${left > 1 ? ` The "all" buttons answer this one and the ${left - 1} after it.` : ""}` : undefined },
      "Keep the changed file",
      putBack,
      ...(left > 1 ? [keepAll, restoreAll] : []),
    );
    if (!a) return;
    const decision: Decision = a === "Keep the changed file" || a === keepAll ? "keep" : "restore";
    const rest = a === keepAll || a === restoreAll ? changed.slice(i) : [c];
    for (const r of rest) decisions.set(r.entry.path, decision);
    if (rest.length > 1) {
      log.appendLine(`Changed in the game folder: ${decision === "keep" ? "kept" : "put back"} ${rest.length} files at once`);
      break;
    }
  }
  if (bridge?.running) progress.report({ message: "stopping REDbridge" });
  const result = await withBridgeStopped(async () => {
    let last = 0;
    progress.report({ message: "comparing the library with the game folder" });
    try {
      return await deployAsync(
        library!,
        gamePath,
        decisions,
        (done, total) => {
          const pct = Math.floor((done / total) * 100);
          progress.report({ increment: pct - last, message: `${done} of ${total}` });
          last = pct;
        },
        state.version,
        only?.id,
      );
    } catch (err) {
      refresh();
      throw lockedFileError(err);
    }
  });
  log.appendLine(`Deployed${only ? ` ${only.name} only` : ""} (${result.method}): ${result.linked} added, ${result.removed} removed, ${result.kept} unchanged, ${result.backedUp} backed up, ${result.copiesKept} hand copies kept in the library${result.skipped.length ? `, skipped ${result.skipped.join(", ")}` : ""}${result.waiting ? `, ${result.waiting} waiting for other mods` : ""}`);
  let redmodNote = "";
  // REDmod compiles every package in the game at once. One mod's deploy runs it when it changed a
  // REDmod file, over the packages then in the game rather than every one that is on.
  const redmodPackages = only ? (result.changes.some((c) => c.path.toLowerCase().startsWith("mods/")) ? deployedRedmodPackages(library, gamePath) : []) : enabledRedmodPackages(library);
  if (redmodPackages.length) {
    progress.report({ message: "preparing REDmod mods" });
    const r = await deployRedmod(library!, gamePath, (l) => log.appendLine(l), redmodPackages);
    redmodNote = r.ran ? ` ${r.packages.length} REDmod mod${r.packages.length === 1 ? "" : "s"} prepared${only && r.packages.length > 1 ? " (REDmod prepares every REDmod in the game at once)" : ""}; Run game starts the game with -modded.` : ` REDmod mods not prepared: ${r.output}.`;
  }
  let report: string | undefined;
  try {
    report = writeDeployReport(library, gamePath, result);
    log.appendLine(`Deploy report: ${report}`);
  } catch (err) {
    log.appendLine(`Deploy report not written: ${err instanceof Error ? err.message : String(err)}`);
  }
  refresh();
  const n = state.plan?.conflicts.length ?? 0;
  const conflictNote = n ? ` ${n} conflict${n === 1 ? "" : "s"}, resolved by order.` : "";
  const plural = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  const touched = modsTouched(result).length;
  const gone = modsRemoved(result).length;
  const what = result.changes.length
    ? [result.linked ? `${plural(result.linked, "file")} for ${plural(touched, "mod")}` : "", result.removed ? `${plural(result.removed, "file")} removed${gone ? ` for ${plural(gone, "mod")}` : ""}` : ""].filter(Boolean).join(", ")
    : "nothing changed";
  const strayMsg = strayNote();
  const copyNote = result.copiesKept ? ` The older ${result.copiesKept === 1 ? "file placed by hand stays" : `${plural(result.copiesKept, "file")} placed by hand stay`} in the library, out of the game.` : "";
  const buttons = [...(report ? ["View"] : []), ...(n ? ["Show conflicts"] : []), ...(strayMsg ? ["Take out..."] : [])];
  const waitingNote = result.waiting ? ` Changes for other mods (${plural(result.waiting, "file")}) wait for the next Deploy.` : "";
  const unmet = unmetNeeds(result);
  if (unmet.off.length) buttons.push("Turn them on");
  const text = `${only && !only.enabled ? "Undeployed" : "Deployed"}${only ? ` ${only.name}` : ""}: ${what}. ${plural(result.modsInGame, "mod")} in the game now.${unmet.text}${copyNote}${conflictNote}${redmodNote}${waitingNote}${strayMsg}`;
  void (unmet.text ? vscode.window.showWarningMessage(text, ...buttons) : vscode.window.showInformationMessage(text, ...buttons)).then((a) => {
    if (a === "View" && report) void vscode.commands.executeCommand("markdown.showPreview", vscode.Uri.file(report)).then(undefined, () => vscode.window.showTextDocument(vscode.Uri.file(report!)));
    else if (a === "Show conflicts") void showConflicts();
    else if (a === "Turn them on" && library) {
      const keys = new Set(unmet.off);
      const fams = families(library).filter((f) => keys.has(f.key));
      setFamiliesOn(library, fams, true);
      log.appendLine(`Turned on what the deployed mods need: ${fams.map((f) => f.name).join(", ")}`);
      refresh();
      void vscode.window.showInformationMessage(`Turned on ${fams.map((f) => f.name).join(", ")}. Deploy to put ${fams.length === 1 ? "it" : "them"} in the game.`, "Deploy").then((x) => {
        if (x)
          void run(async () => {
            await deployNow();
          });
      });
    }
    else if (a === "Take out...")
      void run(async () => {
        await takeOutCommand({ all: true });
      });
  });
  warnLostProjects(result, only);
  return result;
}

/**
 * What one mod's Deploy/Undeploy button offers: Undeploy while its files are in the game and none of
 * its changes wait, or while it is off with files still in the game; Deploy otherwise.
 */
function oneModAction(mod: ModInfo): "deploy" | "undeploy" {
  const p = state.plan;
  const inGame = (readManifest(settings().gamePath)?.files ?? []).some((e) => e.mod === mod.id);
  const waiting = !!p && (p.add.some((d) => d.mod?.id === mod.id) || p.stale.some((e) => e.mod === mod.id));
  return inGame && (!mod.enabled || !waiting) ? "undeploy" : "deploy";
}

/** The row's button: Deploy or Undeploy, by the mod's state. */
async function deployOrUndeployCommand(mod: ModInfo | undefined): Promise<void> {
  if (!mod) return;
  return oneModAction(mod) === "deploy" ? deployModCommand(mod) : undeployModCommand(mod);
}

/**
 * Deploy this mod only: turned on first (so the next full Deploy agrees), then only its changes go
 * into the game; other mods' changes keep waiting.
 */
async function deployModCommand(mod: ModInfo | undefined): Promise<void> {
  if (!mod || !library) return;
  await deployNow(mod, "on");
}

/** Undeploy: turned off, then only its files leave the game; other mods' changes keep waiting. */
async function undeployModCommand(mod: ModInfo | undefined): Promise<void> {
  if (!mod || !library) return;
  const inGame = (readManifest(settings().gamePath)?.files ?? []).some((e) => e.mod === mod.id);
  if (!inGame) {
    void vscode.window.showInformationMessage(`${mod.name} is not in the game.${mod.enabled ? " It is on, so the next Deploy puts it there; turn it off to keep it out." : ""}`);
    return;
  }
  await deployNow(mod, "off");
}

/**
 * A project whose files lost to another mod: the game is not running the build just packed, which
 * a conflict count alone does not make plain. Said once per pair, with a button to let it win. The
 * same for the one mod a row's Deploy sent, whatever its source.
 */
function warnLostProjects(result: DeployResult, only?: ModInfo): void {
  if (!library) return;
  const lib = library;
  for (const l of result.lost) {
    const mod = lib.mods.find((m) => m.id === l.mod);
    const winner = lib.mods.find((m) => m.id === l.winner);
    if (!mod || !winner || (mod.source.type !== "project" && mod.id !== only?.id)) continue;
    const text = `The game still has ${describeMod(winner)} for ${l.files} file${l.files === 1 ? "" : "s"}, not ${mod.source.type === "project" ? "the project " : ""}${describeMod(mod)}.`;
    log.appendLine(text);
    void vscode.window.showWarningMessage(text, `Let ${mod.name} win`).then((a) => {
      if (!a) return;
      placeAbove(lib, mod, winner);
      log.appendLine(`${mod.name} placed above ${winner.name}`);
      refresh();
      offerDeploy(`${mod.name} now wins over ${winner.name}.`);
    });
  }
}

/** undoCommand, one at a time (`single`): a second start while it runs gets a short notice instead. */
const undoCommand = single("gameFolder", "A deploy is already under way.", undoCommandWork);

async function undoCommandWork(): Promise<void> {
  if (!library) return;
  const { gamePath } = settings();
  if (!(await gameClosed("undoing the deploy"))) return;
  // Before the question: its counts would be read halfway through another process's deploy (EDGEweb's test 70).
  checkGameFree(gamePath);
  const manifest = readManifest(gamePath);
  if (!manifest) {
    void vscode.window.showInformationMessage("Nothing is deployed.");
    return;
  }
  const back = manifest.files.filter((e) => e.backup).length + (manifest.keptBackups?.length ?? 0);
  const a = await vscode.window.showWarningMessage(
    manifest.files.length || !back ? `Remove ${plural(manifest.files.length, "deployed file")} from the game folder? Your mods stay in the library.` : "No mod is in the game. Put back the files EDGEdeck had replaced?",
    { modal: true, detail: back ? `${plural(back, "file")} that EDGEdeck had replaced or kept in the library ${back === 1 ? "goes" : "go"} back into the game, hand copies of mods included.` : undefined },
    "Undo deploy",
  );
  if (a !== "Undo deploy") return;
  const result = await withBridgeStopped(async () => undo(library!, gamePath));
  log.appendLine(`Undo: ${result.removed} removed, ${result.putBack} put back${result.skipped.length ? `, left alone because they changed: ${result.skipped.join(", ")}` : ""}`);
  refresh();
  void vscode.window.showInformationMessage(`Undo: ${plural(result.removed, "file")} removed${result.putBack ? `, ${result.putBack.toLocaleString()} put back` : ""}.${result.skipped.length ? ` ${result.skipped.length} changed files were left in place; see the log.` : ""}`);
}

/** Rename...: a new name in EDGEdeck for a mod and all its versions. Files and the game stay as they are. */
async function renameCommand(mod: ModInfo | undefined): Promise<void> {
  if (!mod || !library) return;
  const lib = library;
  const fam = familyOf(lib, mod);
  const first = fam.active.renamedFrom;
  const versions = fam.mods.length > 1 ? `, for all ${fam.mods.length} of its versions` : "";
  const name = await vscode.window.showInputBox({
    title: `Rename ${fam.name}`,
    value: fam.name,
    valueSelection: [0, fam.name.length],
    prompt: `A new name for this mod in EDGEdeck${versions}. Its files and the game do not change.${first !== undefined ? ` Leave it empty to go back to "${first}".` : ""}`,
    validateInput: (v) => (v.trim() || first !== undefined ? undefined : "Type a name"),
  });
  if (name === undefined || name.trim() === fam.name) return;
  const renamed = renameFamily(lib, mod, name);
  log.appendLine(`Renamed ${fam.name} to ${renamed.name}${fam.mods.length > 1 ? ` (${fam.mods.length} versions)` : ""}`);
  refresh();
}

async function removeCommand(mod: ModInfo | undefined): Promise<void> {
  if (!mod || !library) return;
  // One version of several: name it (and its project folder), so the version going is plain.
  const others = familyOf(library, mod).mods.length - 1;
  const where = mod.source.type === "project" && mod.source.path ? ` (${path.dirname(mod.source.path)})` : "";
  const what = others > 0 ? `version ${mod.version || "without a number"}${where} of ${mod.name}` : mod.name;
  const keep = others > 0 ? ` The other version${others === 1 ? "" : "s"} stay${others === 1 ? "s" : ""}.` : "";
  const a = await vscode.window.showWarningMessage(`Remove ${what} from the library?${keep} Its files leave the game on the next deploy.`, { modal: true }, "Remove");
  if (a !== "Remove") return;
  // The row stays while other versions of the mod are left; the next render shows the one that takes over.
  await removeEntries(what, [mod], others > 0 ? [] : [mod.id]);
}

/** Moves a mod past its neighbour in its section, the row above or below it on the page and in the tree. */
function move(mod: ModInfo | undefined, delta: -1 | 1): void {
  if (!mod || !library) return;
  if (moveInSection(library, mod, delta)) refresh();
}

// ---- Nexus Mods ----------------------------------------------------------------------------------

/** A pasted personal API key. */
const NexusKeySecret = "edgedeck.nexusApiKey";
/** The tokens of an OAuth sign-in, as JSON. One or the other is kept, never both. */
const NexusTokensSecret = "edgedeck.nexusTokens";

function nexusClientId(): string {
  return vscode.workspace.getConfiguration("edgedeck").get<string>("nexusClientId", "").trim();
}

async function nexusTokens(): Promise<OAuthTokens | undefined> {
  const raw = await secrets.get(NexusTokensSecret);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as OAuthTokens;
  } catch {
    await secrets.delete(NexusTokensSecret);
    return undefined;
  }
}

async function nexusSignedIn(): Promise<boolean> {
  return !!(await secrets.get(NexusTokensSecret)) || !!(await secrets.get(NexusKeySecret));
}

/** A new token pair from the refresh token, kept in place of the old; nothing when Nexus refuses. */
async function renewNexusTokens(tokens: OAuthTokens): Promise<string | undefined> {
  try {
    const fresh = await refreshTokens({ clientId: nexusClientId(), refreshToken: tokens.refreshToken });
    await secrets.store(NexusTokensSecret, JSON.stringify(fresh));
    log.appendLine("Nexus: sign-in renewed");
    return fresh.accessToken;
  } catch (err) {
    log.appendLine(`Nexus: the sign-in could not be renewed (${err instanceof Error ? err.message : String(err)}); sign in again`);
    await secrets.delete(NexusTokensSecret);
    void vscode.window.showWarningMessage("The Nexus sign-in ran out and could not be renewed. Sign in again.", "Sign in").then((a) => {
      if (a === "Sign in") void run(() => nexusSignInCommand().then(() => undefined));
    });
    return undefined;
  }
}

/** The access token, renewed when it is about to run out. */
async function nexusAccessToken(): Promise<string | undefined> {
  const tokens = await nexusTokens();
  if (!tokens) return undefined;
  return needsRefresh(tokens) ? renewNexusTokens(tokens) : tokens.accessToken;
}

async function nexusClient(ask: boolean): Promise<NexusClient | undefined> {
  const token = await nexusAccessToken();
  if (token) {
    return new NexusClient({ bearer: token }, extensionVersion, {
      refresh: async () => {
        const tokens = await nexusTokens();
        return tokens ? renewNexusTokens(tokens) : undefined;
      },
    });
  }
  let key = await secrets.get(NexusKeySecret);
  if (!key && ask && (await nexusSignInCommand())) {
    // Signed in just now, by whichever path.
    return nexusClient(false);
  }
  key = key ?? (await secrets.get(NexusKeySecret));
  return key ? new NexusClient(key, extensionVersion) : undefined;
}

function signedInToast(name: string, premium: boolean): void {
  void globalState.update(NexusPremiumKey, premium);
  log.appendLine(`Nexus: signed in as ${name}${premium ? " (Premium)" : ""}`);
  void vscode.window.showInformationMessage(`Nexus: signed in as ${name}${premium ? " (Premium)" : ""}.`);
}

/** Checks a key with Nexus and keeps it, in place of any OAuth sign-in. */
async function storeNexusKey(key: string): Promise<string> {
  const client = new NexusClient(key, extensionVersion);
  const user = await client.validate();
  await secrets.store(NexusKeySecret, key);
  await secrets.delete(NexusTokensSecret);
  signedInToast(user.name, user.is_premium);
  return key;
}

/** Keeps the tokens of an OAuth sign-in, in place of any pasted key. */
async function storeNexusTokens(tokens: OAuthTokens): Promise<void> {
  const user = tokenUser(tokens.accessToken) ?? (await fetchUser(tokens.accessToken));
  await secrets.store(NexusTokensSecret, JSON.stringify(tokens));
  await secrets.delete(NexusKeySecret);
  signedInToast(user.name, user.premium);
}

/** Runs a browser sign-in with a cancellable progress toast; undefined when the user cancels. */
async function browserSignIn<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> {
  try {
    return await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "Signing in to Nexus Mods", cancellable: true },
      async (progress, cancel) => {
        const controller = new AbortController();
        cancel.onCancellationRequested(() => controller.abort());
        progress.report({ message: "approve EDGEdeck in the browser tab that opened" });
        return fn(controller.signal);
      },
    );
  } catch (err) {
    if (err instanceof Error && /cancelled/.test(err.message)) return undefined;
    throw err;
  }
}

/**
 * Sign in, by the best path there is: OAuth in the browser when Nexus has given EDGEdeck a client
 * id, the older single sign-on when it has an application slug, else the API Access page and a
 * pasted key. A pasted key is always a choice (Nexus: set API key), including when the browser
 * path fails. True when signed in afterwards.
 */
async function nexusSignInCommand(): Promise<boolean> {
  const cfg = vscode.workspace.getConfiguration("edgedeck");
  const clientId = nexusClientId();
  const application = cfg.get<string>("nexusApplication", "").trim();
  const openPage = (url: string) => vscode.env.openExternal(vscode.Uri.parse(url));
  const logLine = (line: string) => log.appendLine(line);
  if (clientId || (application && hasWebSocket())) {
    try {
      if (clientId) {
        const tokens = await browserSignIn((signal) => signInWithOAuth({ clientId, open: openPage, signal, log: logLine }));
        if (!tokens) return false;
        await storeNexusTokens(tokens);
      } else {
        const key = await browserSignIn((signal) => signIn({ application, open: openPage, signal, log: logLine }));
        if (!key) return false;
        await storeNexusKey(key);
      }
      return true;
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      log.appendLine(`Nexus sign-in failed: ${why}`);
      const a = await vscode.window.showErrorMessage(`Nexus sign-in failed: ${why}`, "Paste a key instead", "Try again");
      if (a === "Paste a key instead") return !!(await nexusPasteKey(true));
      if (a === "Try again") return nexusSignInCommand();
      return false;
    }
  }
  return !!(await nexusPasteKey(true));
}

/** The API Access page and an input box for the key on it. */
async function nexusPasteKey(openPage: boolean): Promise<string | undefined> {
  if (openPage) void vscode.env.openExternal(vscode.Uri.parse(ApiKeysPage));
  const key = await vscode.window.showInputBox({
    title: openPage ? "Sign in to Nexus Mods" : "Nexus Mods API key",
    prompt: openPage
      ? "The API Access page just opened in your browser. Copy the Personal API Key at the bottom of it and paste it here. It stays in VS Code's secret storage."
      : "Your personal API key from nexusmods.com > Settings > API Access. It stays in VS Code's secret storage.",
    password: true,
    ignoreFocusOut: true,
  });
  if (!key?.trim()) return undefined;
  return storeNexusKey(key.trim());
}

function nexusSetKeyCommand(): Promise<string | undefined> {
  return nexusPasteKey(false);
}

async function nexusSignOutCommand(): Promise<void> {
  const hadTokens = !!(await secrets.get(NexusTokensSecret));
  const hadKey = !!(await secrets.get(NexusKeySecret));
  if (!hadTokens && !hadKey) {
    void vscode.window.showInformationMessage("Not signed in to Nexus Mods.");
    return;
  }
  await secrets.delete(NexusTokensSecret);
  await secrets.delete(NexusKeySecret);
  await globalState.update(NexusPremiumKey, undefined);
  log.appendLine("Nexus: signed out");
  void vscode.window.showInformationMessage(hadKey ? "Signed out of Nexus Mods. The key is gone from secret storage; revoke it on the API Access page if you want it dead." : "Signed out of Nexus Mods. The sign-in is gone from secret storage.");
}

async function nexusOpenCommand(mod: ModInfo | undefined): Promise<void> {
  if (!mod) return;
  if (!mod.source.modId) {
    void vscode.window.showInformationMessage(`${mod.name} has no Nexus id. Mods added from a Nexus link or imported from Vortex have one.`);
    return;
  }
  await vscode.env.openExternal(vscode.Uri.parse(modPageUrl(mod.source.modId)));
}

/** The Frameworks check for the current game version and manifest. */
function frameworkCheck(): FrameworkCheck | undefined {
  return library ? checkFrameworks(library, state.version, readManifest(settings().gamePath)) : undefined;
}

/**
 * When the game's version differs from the one at the last deploy: check the frameworks on Nexus
 * once for this version and say what was found, or ask to sign in when there is no key yet.
 */
async function gameChanged(version: string | undefined): Promise<void> {
  const check = frameworkCheck();
  if (!version || !check?.changed || !check.frameworks.length) return;
  if (globalState.get<string>("edgedeck.checkedForGame") === version) return;
  await globalState.update("edgedeck.checkedForGame", version);
  log.appendLine(`Game updated: ${check.deployed} at the last deploy, ${version} now. Checking ${check.frameworks.length} frameworks on Nexus.`);
  if (!(await nexusSignedIn())) {
    void vscode.window.showWarningMessage(`The game updated to ${version} since the last deploy. Sign in to Nexus to check the frameworks for newer files.`, "Sign in", "Not now").then((a) => {
      if (a === "Sign in") void run(() => nexusSignInCommand().then(() => undefined));
    });
    return;
  }
  await checkUpdatesCommand(true, check.frameworks);
  const after = frameworkCheck();
  if (!after?.updates.length) {
    void vscode.window.showInformationMessage(`The game updated to ${version} since the last deploy. No framework that is on has a newer file on Nexus yet.`);
    return;
  }
  const names = after.updates.map((u) => `${u.mod.name} ${u.version}`).join(", ");
  void vscode.window.showWarningMessage(`The game updated to ${version}. Newer on Nexus: ${names}.`, "Show").then((a) => {
    if (a === "Show") void run(showPage);
  });
}

/** Once a day, when a key is stored and the setting allows. Never prompts. */
async function maybeCheckUpdates(): Promise<void> {
  if (!settings().checkUpdates || !library?.mods.some((m) => m.source.modId)) return;
  const last = globalState.get<number>("edgedeck.lastUpdateCheck", 0);
  if (Date.now() - last < 24 * 3600 * 1000) return;
  if (!(await nexusSignedIn())) return;
  await checkUpdatesCommand(true);
}

/** checkUpdatesCommand, one at a time (`single`): a second start while it runs gets a short notice instead. */
const checkUpdatesCommand = single((_quiet: boolean, only?: ModInfo[]) => (only ? `check:${only.map((m) => m.id).join(",")}` : "check"), "Already checking for updates.", checkUpdatesCommandWork, { silent: (quiet: boolean) => quiet });

async function checkUpdatesCommandWork(quiet: boolean, only?: ModInfo[]): Promise<void> {
  if (!library) return;
  const client = await nexusClient(!quiet);
  if (!client) return;
  const mods = (only ?? library.mods).filter((m) => m.source.modId);
  if (!mods.length) {
    if (!quiet) void vscode.window.showInformationMessage("No mod in the library has a Nexus id yet. Mods added from a Nexus link, or imported from Vortex, have one.");
    return;
  }
  let updates = 0;
  let failed = 0;
  // One request per page, however many versions and files of it the library has. The first time a
  // page is seen, files an older EDGEdeck put together as versions of one mod are split apart.
  const pages = new Map<number, Promise<NexusFiles>>();
  const split: string[] = [];
  const pageFiles = (mod: ModInfo): Promise<NexusFiles> => {
    const id = mod.source.modId!;
    let p = pages.get(id);
    if (!p) {
      p = client.files(id).then((files) => {
        const names = splitPage(library!, id, files, mod.nexus?.name ?? mod.name);
        if (names.length) log.appendLine(`Nexus mod ${id} has files that are mods of their own; now separate: ${names.join(", ")}`);
        split.push(...names);
        return files;
      });
      pages.set(id, p);
    }
    return p;
  };
  await vscode.window.withProgress({ location: quiet ? vscode.ProgressLocation.Window : vscode.ProgressLocation.Notification, title: "Checking Nexus for updates" }, async (progress) => {
    for (const [i, mod] of mods.entries()) {
      progress.report({ message: `${i + 1} of ${mods.length}: ${mod.name}` });
      try {
        const files = await pageFiles(mod);
        const newest = newestOnPage(library!, mod, files);
        const info = mod.nexus?.name ? undefined : await client.mod(mod.source.modId!);
        mod.nexus = {
          name: info?.name ?? mod.nexus?.name ?? mod.name,
          version: info?.version ?? mod.nexus?.version ?? "",
          latestVersion: newest?.version ?? "",
          latestFileId: newest?.file_id ?? 0,
          latestFileName: newest?.file_name ?? "",
          checked: new Date().toISOString(),
          author: info?.author ?? mod.nexus?.author,
          summary: info?.summary ?? mod.nexus?.summary,
        };
        saveMod(library!, mod);
      } catch (err) {
        failed++;
        log.appendLine(`Nexus check failed for ${mod.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  });
  // Checking a few mods does not put off the daily check of all of them.
  if (!only) await globalState.update("edgedeck.lastUpdateCheck", Date.now());
  refresh();
  if (split.length) {
    void vscode.window.showInformationMessage(`${split.length === 1 ? `${split[0]} is` : `${split.join(", ")} are`} now ${split.length === 1 ? "a mod" : "mods"} of ${split.length === 1 ? "its" : "their"} own. An earlier EDGEdeck took ${split.length === 1 ? "it" : "them"} for a version of another file from the same Nexus page. Check which ones you want on.`);
  }
  // Counted per mod as the table shows it, not per library entry: an older version kept off beside
  // the newest is not an update waiting. A check of every mod, or a quiet one, counts mods that are on;
  // one that is off would change nothing in the game (the owner's report, 2026-12-20), so it is only
  // mentioned, and the page shows it. Mods the player asked about (a row's or a page group's check)
  // are said as they are, on or off, and the notice's Update all updates exactly those.
  const named = !!only && !quiet;
  const checked = new Set(mods.map((m) => familyKey(m)));
  const checkedFams = families(library).filter((f) => checked.has(f.key));
  const waitingAll = checkedFams.filter((f) => f.update);
  const waiting = named ? waitingAll : waitingAll.filter((f) => f.on);
  const offWaiting = waitingAll.length - waiting.length;
  updates = waiting.length;
  const rate = client.rate ? ` (${client.rate.dailyRemaining} Nexus requests left today)` : "";
  log.appendLine(`Nexus: ${checkedFams.length} mods checked, ${waitingAll.length} updates${waitingAll.length ? ` (${waitingAll.map((f) => `${f.name} ${f.update!.version}${f.on ? "" : ", off"}`).join(", ")})` : ""}, ${failed} failed${rate}`);
  const offNote = offWaiting ? ` ${offWaiting === 1 ? "1 mod that is off has one too" : `${offWaiting} mods that are off have one too`}; the page's Update available filter shows ${offWaiting === 1 ? "it" : "them"}.` : "";
  if (mods.length === 1 && !quiet) {
    // One mod, from its row: say what Nexus has for it, and offer the update.
    const mod = mods[0];
    const latest = mod.nexus?.latestVersion;
    if (failed) void vscode.window.showWarningMessage(`${mod.name} could not be checked; see the log.`);
    else if (updates) void vscode.window.showInformationMessage(`${mod.name} ${waiting[0].update!.version} is on Nexus; the library has ${waiting[0].mods[0].version || "no version"}.`, "Update").then((a) => a && run(() => updateModCommand(mod)));
    else void vscode.window.showInformationMessage(`${mod.name} is up to date${latest ? ` (${latest} on Nexus)` : ""}.`);
  } else if (updates) {
    const names = waiting.map((f) => `${f.name} ${f.update!.version}`);
    void vscode.window
      .showInformationMessage(`${named ? (updates === 1 ? "1 of them has" : `${updates} of them have`) : updates === 1 ? "1 mod that is on has" : `${updates} mods that are on have`} a newer file on Nexus: ${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}.${offNote || " The page's Update available filter shows them."}`, "Update all")
      .then((a) => a && run(() => updateAllCommand(named ? waiting.flatMap((f) => f.mods.map((m) => m.id)) : undefined)));
  } else if (!quiet) {
    const onChecked = checkedFams.filter((f) => f.on).length;
    void vscode.window.showInformationMessage(
      offWaiting
        ? `${onChecked === 1 ? "The 1 mod that is on is" : `All ${onChecked} mods that are on are`} up to date.${offNote}${failed ? ` ${failed} could not be checked, see the log.` : ""}`
        : `All ${checkedFams.length} Nexus mods are up to date.${failed ? ` ${failed} could not be checked, see the log.` : ""}`,
    );
  }
}

// ---- requirements: what a Nexus mod needs, walked and got for you (requirements.ts) ----------------

/** What Nexus said each mod needs (requirements.json), read again before each walk: the CLI writes it too. */
let requirementsCache: RequirementsCache = { version: 1, mods: {} };
/** Nexus ids being got as requirements: their arrival starts no walk of its own (the walk covered them). */
const requirementsUnderWay = new Set<number>();
/** Told the Nexus id each time a file of that page comes into the library, or was there already. */
const nexusArrivals = new Set<(modId: number) => void>();

function requirementsOn(): boolean {
  return vscode.workspace.getConfiguration("edgedeck").get<boolean>("checkRequirements", true);
}

function reloadRequirements(): void {
  requirementsCache = library ? loadRequirements(library.root) : { version: 1, mods: {} };
}

function saveRequirementsCache(): void {
  if (!library) return;
  try {
    saveRequirements(library.root, requirementsCache);
  } catch (err) {
    log.appendLine(`Could not write requirements.json: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * The mods a deploy put in the game (and on) that need something the library lacks or has off (#25): a note for the
 * deploy message, and the families that are off, for its Turn them on button. Both kinds of need count: a Nexus mod's
 * requirements (from the cache) and what an EDGEmods release declares.
 */
function unmetNeeds(result: DeployResult): { text: string; off: string[] } {
  if (!library) return { text: "", off: [] };
  const all = families(library);
  const lines: string[] = [];
  const off = new Set<string>();
  // A deploy that changed nothing answers "is it all set?": then every mod that is on is looked at, so a warning missed
  // the first time (it hides by itself) comes again (EDGEweb's test 77, 2027-01-02).
  // A mod that stays in the game is looked at too when this deploy took out what it needs (EDGEweb, 2027-01-02:
  // Cyber Engine Tweaks turned off and deployed, the mod needing it kept, and nothing said).
  const touched = new Set(result.changes.length ? modsTouched(result) : library.mods.filter((m) => m.enabled).map((m) => m.id));
  const takenOut = new Set(
    modsRemoved(result)
      .map((id) => library!.mods.find((m) => m.id === id))
      .filter((m): m is ModInfo => !!m)
      .map((m) => familyKey(m)),
  );
  for (const mod of library.mods) {
    if (!mod.enabled) continue;
    const unmet = (modNeeds(library, requirementsCache, mod, settings().gamePath, all)?.needs ?? []).filter((n) => n.state === "off" || n.state === "missing");
    if (!unmet.length || !(touched.has(mod.id) || unmet.some((n) => n.family && takenOut.has(n.family)))) continue;
    for (const n of unmet) if (n.state === "off" && n.family) off.add(n.family);
    lines.push(`${mod.name} needs ${unmet.map((n) => `${n.name} (${n.state === "off" ? "off" : "not in the library"})`).join(", ")}`);
  }
  if (!lines.length) return { text: "", off: [] };
  for (const l of lines) log.appendLine(`Deployed, but ${l}`);
  return { text: ` ${lines.join("; ")}.`, off: [...off] };
}

/** "needs 2 mods": the mod's own Nexus requirements that are missing from the library or off, while it is on. */
function needsFor(mod: ModInfo, on = mod.enabled): number {
  return library && on && (mod.source.modId || mod.source.needs?.length) ? needsCount(library, requirementsCache, mod, settings().gamePath) : 0;
}

function nexusArrived(modId: number): void {
  for (const f of [...nexusArrivals]) f(modId);
}

/** Resolves true when a file of this Nexus page comes into the library, false on Cancel. */
function arrival(modId: number, token: vscode.CancellationToken): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean): void => {
      nexusArrivals.delete(listener);
      sub.dispose();
      resolve(ok);
    };
    const listener = (id: number): void => {
      if (id === modId) done(true);
    };
    nexusArrivals.add(listener);
    const sub = token.onCancellationRequested(() => done(false));
  });
}

/** After a Nexus mod came in from a link or an update: what it needs, quietly unless something is missing. */
async function requirementsAfterAdd(mod: ModInfo): Promise<void> {
  if (!requirementsOn() || !mod.source.modId || requirementsUnderWay.has(mod.source.modId)) return;
  await checkRequirementsCommand(mod, false);
}

/** Once per reload: Nexus is asked about the mods that are on and whose requirements are a day old or unknown. */
async function maybeCheckRequirements(): Promise<void> {
  if (!requirementsOn() || !library) return;
  const ids = families(library).filter((f) => f.on && f.nexusId).map((f) => f.nexusId!);
  if (!ids.length) return;
  reloadRequirements();
  try {
    const asked = await refreshRequirements(requirementsCache, ids, { version: extensionVersion });
    if (!asked) return;
    saveRequirementsCache();
    log.appendLine(`Requirements: asked Nexus about ${asked} mod${asked === 1 ? "" : "s"}`);
    refresh();
  } catch (err) {
    log.appendLine(`Requirements: Nexus could not be asked (${err instanceof Error ? err.message : String(err)}); trying again on the next start`);
  }
}

/**
 * Check requirements: walks what a mod needs down every level (fresh from Nexus when `explicit`) and,
 * when anything is missing or off, offers to get it. Quiet when nothing is, unless asked.
 */
async function checkRequirementsCommand(mod: ModInfo | undefined, explicit = true): Promise<void> {
  if (!mod || !library) return;
  const modId = mod.source.modId;
  const name = familyOf(library, mod).name;
  if (!modId) {
    if (explicit) void vscode.window.showInformationMessage(`${name} has no Nexus id, so Nexus cannot say what it needs. Mods added from a Nexus link, or imported from Vortex, have one.`);
    return;
  }
  reloadRequirements();
  let walk: Walk;
  try {
    walk = await vscode.window.withProgress({ location: explicit ? vscode.ProgressLocation.Notification : vscode.ProgressLocation.Window, title: `Asking Nexus what ${name} needs` }, () =>
      walkRequirements(library!, requirementsCache, [modId], settings().gamePath, { force: explicit, version: extensionVersion }),
    );
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    log.appendLine(`Requirements of ${name}: Nexus could not be asked (${why})`);
    if (explicit) throw new Error(`Nexus could not say what ${name} needs: ${why}`);
    return;
  }
  saveRequirementsCache();
  const summary = walkSummary(name, walk);
  log.appendLine(`Requirements of ${name} (Nexus ${modId}): ${walk.asked} asked of Nexus; ${summary || "nothing missing"}`);
  refresh();
  if (walk.unknown.includes(modId)) {
    if (explicit) void vscode.window.showInformationMessage(`Nexus does not know ${name} (Nexus mod ${modId}): its page may be hidden or removed.`);
    return;
  }
  if (!summary) {
    if (explicit) void vscode.window.showInformationMessage(`${name} has everything it needs.`);
    return;
  }
  await offerRequirements(name, walk);
}

/** The one message: what is missing or off, and Get them, Choose..., Not now. */
async function offerRequirements(name: string, walk: Walk): Promise<void> {
  const summary = walkSummary(name, walk);
  const items = walk.items;
  if (!items.length) {
    // Only things to get by hand, or an expansion the game lacks.
    const url = walk.outside.find((o) => o.url)?.url;
    const a = await vscode.window.showWarningMessage(summary, ...(url ? ["Open the link"] : []));
    if (a && url) void vscode.env.openExternal(vscode.Uri.parse(url));
    return;
  }
  const missing = items.filter((i) => i.state === "missing").length;
  const get = missing ? (items.length === 1 ? "Get it" : "Get them") : items.length === 1 ? "Turn it on" : "Turn them on";
  const a = await vscode.window.showWarningMessage(summary, get, ...(items.length > 1 ? ["Choose..."] : []), "Not now");
  if (!a || a === "Not now") return;
  let chosen = items;
  if (a === "Choose...") {
    const nameOfId = (id: number): string => walk.tree.get(id)?.name ?? `Nexus mod ${id}`;
    const picked = await vscode.window.showQuickPick(
      items.map((i) => ({
        label: i.name,
        description: i.state === "off" ? "in the library, off: turned on" : FrameworkSources.some((f) => f.nexusId === i.modId) ? "framework, from GitHub" : "from Nexus",
        detail: `Needed by ${nameOfId(i.neededBy)}${i.notes ? `: ${i.notes}` : ""}`,
        picked: true,
        item: i,
      })),
      { canPickMany: true, title: `What ${name} needs`, placeHolder: "Ticked ones come into the library, on. Nothing reaches the game until you deploy." },
    );
    if (!picked?.length) return;
    chosen = picked.map((p) => p.item);
  }
  await getRequirements(name, chosen);
}

/** getRequirements, one at a time (`single`): a second start while it runs gets a short notice instead. */
const getRequirements = single("requirements", "Requirements are already being fetched.", getRequirementsWork);

/**
 * Brings the chosen requirements in, on: one that is off is turned on, a framework comes from its
 * GitHub release, anything else from Nexus (requirementsFromNexus). Nothing is deployed.
 */
async function getRequirementsWork(forName: string, items: WalkItem[]): Promise<void> {
  if (!library) return;
  const added: string[] = [];
  let left: WalkItem[] = [];
  for (const i of items) requirementsUnderWay.add(i.modId);
  try {
    for (const i of items.filter((x) => x.state === "off")) {
      const fam = families(library).find((f) => f.key === i.family);
      if (!fam || fam.on) continue;
      fam.active.enabled = true;
      saveMod(library, fam.active);
      log.appendLine(`${fam.name}: on (${forName} needs it)`);
      added.push(`${fam.name} (turned on)`);
    }
    const nexus: WalkItem[] = [];
    const frameworks = items.filter((x) => x.state === "missing" && FrameworkSources.some((f) => f.nexusId === x.modId));
    if (frameworks.length) {
      const temp = fs.mkdtempSync(path.join(os.tmpdir(), "edgedeck-requirements-"));
      try {
        await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Getting the frameworks from GitHub" }, async (progress) => {
          for (const i of frameworks) {
            const fw = FrameworkSources.find((f) => f.nexusId === i.modId)!;
            progress.report({ message: fw.name });
            try {
              const release = await latestFrameworkRelease(fw);
              const mod = await addFrameworkRelease(fw, release, frameworkFamily(library!, fw), temp);
              if (mod) added.push(`${mod.name} ${mod.version}`);
            } catch (err) {
              if (err instanceof ExtensionReplacedError) throw err;
              log.appendLine(`Requirements: ${fw.name} from GitHub did not work (${err instanceof Error ? err.message : String(err)}); trying Nexus`);
              nexus.push(i);
            }
          }
        });
      } finally {
        logTempLeft(temp);
      }
    }
    nexus.push(...items.filter((x) => x.state === "missing" && !frameworks.includes(x)));
    if (nexus.length) left = await requirementsFromNexus(nexus, added);
  } finally {
    for (const i of items) requirementsUnderWay.delete(i.modId);
    refresh();
    void refreshSetup();
  }
  const notYet = left.length ? ` Not in the library yet: ${left.map((i) => i.name).join(", ")}.` : "";
  if (added.length) offerDeploy(`${forName}'s requirements: ${added.join(", ")}.${notYet}`);
  else if (left.length) void vscode.window.showWarningMessage(`None of ${forName}'s requirements came in.${notYet} Check requirements on ${forName} tries again.`, "Show log").then((a) => a && log.show(true));
}

/**
 * Requirements from Nexus: each mod's newest main file (asked when it has several). A Premium account
 * downloads them straight away; a free one goes through the site's Mod manager download button, one
 * page at a time (requirementsByPage). Returns the ones that did not come in.
 */
async function requirementsFromNexus(items: WalkItem[], added: string[]): Promise<WalkItem[]> {
  const client = await nexusClient(true);
  if (!client) return items;
  const left: WalkItem[] = [];
  const targets: { item: WalkItem; fileId: number }[] = [];
  for (const i of items) {
    try {
      const files = await client.files(i.modId);
      const mains = files.files.filter((f) => f.category_name === "MAIN").sort((a, b) => b.uploaded_timestamp - a.uploaded_timestamp);
      let file = mains.length === 1 ? mains[0] : undefined;
      if (mains.length > 1) {
        const pick = await vscode.window.showQuickPick(
          mains.map((f) => ({ label: f.name, description: f.version, detail: `${formatBytes(f.size_kb * 1024)}, ${new Date(f.uploaded_timestamp * 1000).toLocaleDateString()}`, file: f })),
          { title: `${i.name} has ${mains.length} main files on Nexus`, placeHolder: `Which one does ${i.name} come as? Escape skips it.`, ignoreFocusOut: true },
        );
        if (!pick) {
          left.push(i);
          continue;
        }
        file = pick.file;
      }
      file ??= newestFile(files);
      if (!file) throw new Error("Nexus lists no file for it");
      targets.push({ item: i, fileId: file.file_id });
    } catch (err) {
      log.appendLine(`Requirements: ${i.name} (Nexus ${i.modId}): ${err instanceof Error ? err.message : String(err)}`);
      left.push(i);
    }
  }
  if (!targets.length) return left;
  await knowPremium(client);
  const byPage: typeof targets = [];
  if (globalState.get<boolean>(NexusPremiumKey) === true) {
    for (const t of targets) {
      if (byPage.length) {
        byPage.push(t);
        continue;
      }
      try {
        await fetchFromNexus(t.item.modId, t.fileId, undefined, undefined, true);
        added.push(t.item.name);
      } catch (err) {
        if (err instanceof PremiumError) byPage.push(t);
        else if (err instanceof ExtensionReplacedError) throw err;
        else {
          if (!(err instanceof DownloadCancelled || err instanceof AlreadyUnderWay)) log.appendLine(`Requirements: ${t.item.name}: ${err instanceof Error ? err.message : String(err)}`);
          left.push(t.item);
        }
      }
    }
  } else byPage.push(...targets);
  if (byPage.length) left.push(...(await requirementsByPage(byPage, added)));
  return left;
}

/**
 * For a free Nexus account: opens each file's Mod manager download page in turn and waits for its
 * link to bring the file in, then moves on. Cancel stops the rest; what came in stays.
 */
async function requirementsByPage(targets: { item: WalkItem; fileId: number }[], added: string[]): Promise<WalkItem[]> {
  const handler = describeHandler(await currentNxmHandler());
  if (!/edgedeck/i.test(handler)) {
    void vscode.window
      .showWarningMessage(`Nexus gives direct downloads to Premium members only, so each requirement comes through the "Mod manager download" button on its page. ${handler} handles those links right now; let EDGEdeck handle them, then Check requirements again.`, "Handle download links")
      .then((a) => a && run(nexusHandleLinksCommand).then(() => refreshSetup(true)));
    return targets.map((t) => t.item);
  }
  const left: WalkItem[] = [];
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Requirements", cancellable: true }, async (progress, token) => {
    for (const [n, t] of targets.entries()) {
      progress.report({ message: `${n + 1} of ${targets.length}: ${t.item.name}. Press "Mod manager download" on the page that opened.` });
      void vscode.env.openExternal(vscode.Uri.parse(`${modPageUrl(t.item.modId)}?tab=files&file_id=${t.fileId}&nmm=1`));
      if (!(await arrival(t.item.modId, token))) {
        left.push(...targets.slice(n).map((x) => x.item));
        log.appendLine(`Requirements: cancelled; not got: ${targets.slice(n).map((x) => x.item.name).join(", ")}`);
        return;
      }
      added.push(t.item.name);
    }
  });
  return left;
}

async function nexusAddLinkCommand(): Promise<void> {
  const link = await vscode.window.showInputBox({ title: "Add from a Nexus link", prompt: "Paste an nxm:// link (from the Mod manager download button) or a mod page link", ignoreFocusOut: true });
  if (!link?.trim()) return;
  await addFromLink(link.trim());
}

async function handleUri(uri: vscode.Uri): Promise<void> {
  if (uri.path === "/edgemods") return openEdgemodsLink(linkFromQuery(uri.query, EdgemodsScheme));
  if (uri.path !== "/nxm") return;
  const url = nxmFromQuery(uri.query);
  if (!url) throw new Error("The link EDGEdeck received had no nxm URL in it.");
  log.appendLine(`Nexus link received: ${url.replace(/key=[^&]*/, "key=...")}`);
  await addFromLink(url);
}

async function addFromLink(link: string): Promise<void> {
  if (!library) throw new Error("EDGEdeck has no library open, so it could not add the file from Nexus. The EDGEdeck log says why.");
  const page = /nexusmods\.com\/cyberpunk2077\/mods\/(\d+)/i.exec(link);
  if (page) {
    void vscode.window
      .showInformationMessage(`That is a mod page. On it, pick a file and press "Mod manager download"; the link comes here when EDGEdeck handles them (EDGEdeck: Nexus: handle download links).`, "Open the page")
      .then((a) => a && vscode.env.openExternal(vscode.Uri.parse(link)));
    return;
  }
  const nxm = parseNxm(link);
  if (nxm.game !== "cyberpunk2077") throw new Error(`That link is for ${nxm.game}, not Cyberpunk 2077.`);
  await fetchFromNexus(nxm.modId, nxm.fileId, nxm.key, nxm.expires);
}

/** fetchFromNexus, one at a time (`single`): a second start while it runs gets a short notice instead. */
const fetchFromNexus = single((modId: number, fileId: number) => `nexus:${modId}:${fileId}`, "That file is already downloading.", fetchFromNexusWork);

/**
 * Downloads one Nexus file into the library and adds it. When the library has an older version of
 * the same file (its line, nexusLines.ts), the new one takes its place in the order and the old
 * one is turned off. Another file of the same page (a second main file, an optional one) is a mod
 * of its own.
 */
async function fetchFromNexusWork(modId: number, fileId: number, key?: string, expires?: number, quiet = false): Promise<void> {
  if (!library) return;
  const client = await nexusClient(true);
  if (!client) return;
  const [info, files] = await Promise.all([client.mod(modId), client.files(modId)]);
  const file = files.files.find((f) => f.file_id === fileId);
  const split = splitPage(library, modId, files, info.name);
  if (split.length) {
    log.appendLine(`Nexus mod ${modId} has files that are mods of their own; now separate: ${split.join(", ")}`);
    refresh();
  }
  const line = lineOfFile(library, modId, fileId, files);
  const same = findSameVersion(library, modId, fileId, file?.version, line.key);
  // A FOMOD already in the library installs again through its window, with the options it has now,
  // when the user pressed the link and its kept download of this very file is there; else as before.
  const kept = same?.fomod && same.source.fileId === fileId && same.source.path && fs.existsSync(same.source.path) && fs.statSync(same.source.path).isFile() ? same.source.path : undefined;
  if (same && kept && sameVersionStep({ fomod: !!same.fomod, keptFile: true, key, quiet }) === "reinstall") {
    const again = await addFrom(kept, { name: same.name, version: same.version, source: { ...same.source, type: "nexus" }, quiet, family: familyKey(same) });
    if (again) {
      activateVersion(library, again);
      refresh();
      nexusArrived(modId);
    }
    return;
  }
  if (same) {
    const r = activateVersion(library, same);
    log.appendLine(`${same.name} ${same.version} is already in the library (${same.id}); made it the active version`);
    refresh();
    nexusArrived(modId);
    if (!quiet) void vscode.window.showInformationMessage(`${info.name} ${same.version} is already in the library${r.previous.id === same.id ? "." : " and is now the active version."}`);
    return;
  }
  const nxm = { modId, fileId };
  const fileName = file?.file_name ?? `${info.name}-${nxm.modId}-${nxm.fileId}.zip`;
  const dest = path.join(library.root, "downloads", fileName);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const have = fs.existsSync(dest) && !!file && Math.abs(fs.statSync(dest).size - file.size_kb * 1024) < 2048;
  let md5 = "";
  if (have) log.appendLine(`${fileName} is already in downloads, not downloading again`);
  else {
    await knowPremium(client);
    try {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Downloading ${info.name}`, cancellable: true }, (progress, token) => {
        // Cancel: a waiting file leaves the queue, a running one stops and its part is deleted.
        const stop = new AbortController();
        token.onCancellationRequested(() => stop.abort());
        return downloadQueue.run(
          async () => {
            // The link is asked for when the file's turn comes, so it cannot go stale in the queue.
            progress.report({ message: "starting" });
            if (linkExpired(key, expires)) throw new ExpiredLinkError();
            const links = await client.downloadLinks(modId, fileId, key, expires).catch((err: Error) => {
              if (/403|forbidden|premium/i.test(err.message)) throw key ? new ExpiredLinkError() : new PremiumError();
              throw err;
            });
            if (!links.length) throw new Error("Nexus returned no download link.");
            const meter = new SpeedMeter();
            let last = 0;
            let shown = 0;
            if (stop.signal.aborted) throw new DownloadCancelled();
            md5 = await download(links[0].URI, dest, (received, total) => {
              meter.add(received);
              const now = Date.now();
              if (now - shown < 500 && (!total || received < total)) return;
              shown = now;
              const pct = total ? Math.floor((received / total) * 100) : 0;
              progress.report({ increment: pct - last, message: progressText(received, total, meter.bytesPerSecond) });
              last = pct;
            }, stop.signal);
          },
          (ahead) => progress.report({ message: `waiting: ${ahead} ${ahead === 1 ? "download" : "downloads"} ahead` }),
          stop.signal,
        );
      });
    } catch (err) {
      if (err instanceof DownloadCancelled) log.appendLine(`Download cancelled: ${fileName} (${info.name})`);
      throw err;
    }
  }
  if (!md5) md5 = await md5OfFile(dest);
  log.appendLine(`Downloaded ${fileName} (${info.name} ${file?.version ?? ""}) from Nexus mod ${nxm.modId}, md5 ${md5}`);
  const existing = line.entries[0];
  const name = existing?.name ?? (line.newLine ? lineName(info.name, file?.name) : info.name);
  if (line.newLine) log.appendLine(`${file?.name ?? fileId} is another file of ${info.name} on Nexus, so it is a mod of its own: ${name}`);
  const added = await addFrom(dest, { name, version: file?.version ?? info.version, source: { type: "nexus", modId: nxm.modId, fileId: nxm.fileId, path: dest, fileTitle: file?.name }, quiet, family: line.key });
  // Nothing added: the option pick or the installer was cancelled.
  if (!added) return;
  if (added.source.modId === nxm.modId && added.source.fileId === nxm.fileId) {
    added.nexus = { name: info.name, version: info.version, latestVersion: file?.version ?? info.version, latestFileId: nxm.fileId, latestFileName: fileName, checked: new Date().toISOString(), author: info.author, summary: info.summary };
    saveMod(library, added);
  }
  if (existing && added.id !== existing.id) {
    const r = activateVersion(library, added);
    log.appendLine(`${added.name} ${added.version} takes the place of ${r.previous.version}, which is now off`);
    refresh();
    if (!quiet) offerDeploy(`${added.name} ${added.version} added in place of ${r.previous.version}${r.on ? "" : " (the mod is off)"}.`);
  }
  nexusArrived(modId);
  // From a link or one mod's Update: what it needs. Update all and requirements being got stay quiet.
  if (!quiet) void run(() => requirementsAfterAdd(added));
}

/**
 * The newest file Nexus has of a mod: of its own file on the page (nexusLines.ts). Knowing nothing
 * of its file, on a page with no other file in the library, the page's newest main file, and only
 * when the page offers no other mod: an optional file must not be "updated" to the main one.
 */
function newestOnPage(lib: Library, mod: ModInfo, files: NexusFiles) {
  const others = otherLineFiles(lib, mod);
  return mod.source.fileId !== undefined || mod.source.fileTitle || others.length ? newestInLine(files, lineFile(mod), others) : onlyLine(files, newestFile(files));
}

/** Whether a download key from an nxm link is past its time (Nexus gives about two days). */
function linkExpired(key: string | undefined, expires: number | undefined): boolean {
  return !!key && !!expires && expires * 1000 <= Date.now();
}

/** Nexus refused a link's key: it expired (in the queue, or a link pressed long ago) or was used up. */
class ExpiredLinkError extends Error {
  constructor() {
    super("The download link from Nexus no longer works; links expire after a while. Press Mod manager download on the mod's page again.");
  }
}

/**
 * Finds out once whether the account has Premium, for an account signed in before EDGEdeck kept it
 * (it is kept at sign-in). Left unknown, which counts as free, when Nexus cannot say.
 */
async function knowPremium(client: NexusClient): Promise<void> {
  if (globalState.get<boolean>(NexusPremiumKey) !== undefined) return;
  try {
    const token = await nexusAccessToken();
    const premium = token ? (tokenUser(token) ?? (await fetchUser(token))).premium : (await client.validate()).is_premium;
    await globalState.update(NexusPremiumKey, premium);
  } catch (err) {
    log.appendLine(`Nexus: could not tell whether the account has Premium (${err instanceof Error ? err.message : String(err)}); downloads run one at a time`);
  }
}

class PremiumError extends Error {
  constructor() {
    super("Nexus gives direct downloads to Premium members only. Use the Mod manager download button on the site, which sends a link with a key.");
  }
}

/** The Mods view's Update: asks Nexus first, so the row shows what it has, then updates when it has a newer file. */
async function checkAndUpdateCommand(mod: ModInfo | undefined): Promise<void> {
  if (!mod?.source.modId) return;
  await checkUpdatesCommand(true, [mod]);
  await updateModCommand(mod);
}

/** Updates a mod to the newest file Nexus has, with one confirmation. */
async function updateModCommand(mod: ModInfo | undefined): Promise<void> {
  if (!mod || !library || !mod.source.modId) return;
  const client = await nexusClient(true);
  if (!client) return;
  const fam = familyOf(library, mod);
  const newestHere = fam.mods[0].version;
  let fileId = fam.update?.fileId;
  let latest = fam.update?.version;
  if (!fileId || !latest) {
    const newest = newestOnPage(library, fam.mods[0], await client.files(mod.source.modId));
    fileId = newest?.file_id;
    latest = newest?.version;
  }
  if (!fileId || !latest || !versionNewer(latest, newestHere)) {
    void vscode.window.showInformationMessage(`${fam.name} ${newestHere} is the newest file on Nexus${fam.active.version !== newestHere ? `, and it is in the library: Switch version... (in the mod's details or right-click menu) puts it in use` : ""}.`);
    return;
  }
  const a = await vscode.window.showInformationMessage(`Update ${fam.name} from ${fam.active.version} to ${latest}?`, { modal: true, detail: "EDGEdeck downloads the newest file into the library, puts it in this mod's place and turns this version off. The game folder changes when you deploy." }, "Update");
  if (a !== "Update") return;
  if ((await applyUpdate(fam, { fileId, version: latest }, false)) === "premium") await premiumPages([{ modId: mod.source.modId, fileId }]);
}

/**
 * Puts a newer version of a family in its place. A framework comes from its author's GitHub release
 * when that has the version (no Premium needed); anything else from Nexus. "premium": Nexus wants a
 * click on its site for this one.
 */
async function applyUpdate(fam: Family, target: { fileId: number; version: string }, quiet: boolean): Promise<"done" | "premium"> {
  const fw = FrameworkSources.find((f) => f.nexusId === fam.nexusId);
  if (fw) {
    try {
      const release = await latestFrameworkRelease(fw);
      if (!versionNewer(target.version, release.version)) {
        const temp = fs.mkdtempSync(path.join(os.tmpdir(), "edgedeck-update-"));
        try {
          const mod = await addFrameworkRelease(fw, release, fam, temp);
          if (mod && !quiet) offerDeploy(`${mod.name} ${mod.version} is in the library in place of ${fam.active.version}.`);
          return "done";
        } finally {
          logTempLeft(temp);
        }
      }
    } catch (err) {
      log.appendLine(`Update ${fam.name}: GitHub did not work (${err instanceof Error ? err.message : String(err)}); trying Nexus`);
    }
  }
  try {
    await fetchFromNexus(fam.nexusId!, target.fileId, undefined, undefined, quiet);
    return "done";
  } catch (err) {
    if (err instanceof PremiumError) return "premium";
    throw err;
  }
}

/**
 * For free Nexus members: opens each file's Mod manager download page. `&nmm=1` is what Nexus's own
 * "Mod manager download" button links to; without it the page is the manual download, whose file
 * goes to the browser's downloads instead of to EDGEdeck.
 */
async function premiumPages(files: { modId: number; fileId: number }[]): Promise<void> {
  for (const f of files) void vscode.env.openExternal(vscode.Uri.parse(`${modPageUrl(f.modId)}?tab=files&file_id=${f.fileId}&nmm=1`));
  const handler = describeHandler(await currentNxmHandler());
  const pages = files.length === 1 ? "The file page is open" : `${files.length} file pages are open`;
  void vscode.window.showInformationMessage(
    /edgedeck/i.test(handler)
      ? `Nexus gives direct downloads to Premium members only. ${pages}: press "Mod manager download" on ${files.length === 1 ? "it" : "each"} and EDGEdeck takes it from there.`
      : `Nexus gives direct downloads to Premium members only. ${pages}: press "Mod manager download". ${handler} handles those links right now; run "EDGEdeck: Nexus: handle download links" so they land here.`,
  );
}

/**
 * The families with a newer version waiting on Nexus, as the last update check found: those that are
 * on, unless `withOff`. Updating a mod that is off and then deploying changes nothing in the game, so
 * nothing offers that in one go (the owner's report, 2026-12-20); the page shows those mods' updates,
 * and each can be updated from its own row.
 */
function familiesWithUpdates(withOff = false): Family[] {
  return library ? families(library).filter((f) => f.update && f.nexusId && (withOff || f.on)) : [];
}

/** updateAllCommand, one at a time (`single`): a second start while it runs gets a short notice instead. */
const updateAllCommand = single("updateAll", "Update all is already under way.", updateAllCommandWork);

/**
 * "Update all": every mod that is on with an update waiting, after one question, with one summary.
 * From the page, `ids` are the rows its search and filter leave showing, and exactly those are
 * updated, off ones included: the player picked them.
 */
async function updateAllCommandWork(ids?: string[]): Promise<void> {
  if (!library) return;
  const shown = ids && new Set(ids);
  const fams = familiesWithUpdates(!!shown).filter((f) => !shown || f.mods.some((m) => shown.has(m.id)));
  if (!fams.length) {
    const off = shown ? 0 : familiesWithUpdates(true).length;
    void vscode.window.showInformationMessage(
      shown
        ? "None of the mods shown has an update waiting."
        : off
          ? `No mod that is on has an update waiting. ${off === 1 ? "1 mod that is off has one" : `${off} mods that are off have one`}: the page's Update available filter shows ${off === 1 ? "it" : "them"}, and each row's Update button gets it.`
          : "No updates are waiting. Check updates asks Nexus for newer files.",
    );
    return;
  }
  const list = fams.map((f) => `${f.name} ${f.active.version || "?"} to ${f.update!.version}`);
  const a = await vscode.window.showInformationMessage(
    `Update ${fams.length === 1 ? fams[0].name : `${fams.length} mods`}?`,
    { modal: true, detail: `${list.join("\n")}\n\nEDGEdeck downloads each newest file into the library and puts it in its mod's place; the older versions stay, off. The game folder changes when you deploy.` },
    "Update all",
  );
  if (a !== "Update all") return;
  const updated: string[] = [];
  const review: { id: string; text: string; inUse: string }[] = [];
  const premium: { modId: number; fileId: number }[] = [];
  const failed: string[] = [];
  let client: NexusClient | undefined;
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Updating mods" }, async (progress) => {
    for (const [i, fam] of fams.entries()) {
      progress.report({ message: `${fam.name} ${fam.update!.version} (${i + 1} of ${fams.length})`, increment: 100 / fams.length });
      try {
        let fileId = fam.update!.fileId;
        if (!fileId) {
          client ??= await nexusClient(true);
          if (!client) throw new Error("not signed in to Nexus");
          fileId = newestFile(await client.files(fam.nexusId!))?.file_id;
          if (!fileId) throw new Error("Nexus lists no file for it");
        }
        if ((await applyUpdate(fam, { fileId, version: fam.update!.version }, true)) === "premium") {
          premium.push({ modId: fam.nexusId!, fileId });
          continue;
        }
        const now = families(library!).find((f) => f.key === fam.key)?.active;
        // A FOMOD whose saved options no longer fit waits for review; the version in use stays.
        if (now?.fomod?.pending) {
          review.push({ id: now.id, text: `${fam.name} ${now.fomod.pending.version}`, inUse: now.version });
          continue;
        }
        updated.push(`${fam.name} ${now?.version ?? fam.update!.version}`);
      } catch (err) {
        if (err instanceof DownloadCancelled || err instanceof AlreadyUnderWay) continue; // Cancelled, or already downloading: the others go on.
        // The rest would fail the same way; run() offers the reload. Files downloaded so far stay in downloads.
        if (err instanceof ExtensionReplacedError) throw err;
        log.appendLine(`Update all: ${fam.name}: ${err instanceof Error ? err.message : String(err)}`);
        failed.push(fam.name);
      }
    }
  });
  refresh();
  if (premium.length) await premiumPages(premium);
  if (failed.length) void vscode.window.showWarningMessage(`EDGEdeck could not update ${failed.join(", ")}. See the log.`, "Show log").then((x) => x && log.show(true));
  if (updated.length) offerDeploy(`Updated ${updated.join(", ")}.`);
  for (const r of review) {
    log.appendLine(`Update all: ${r.text}: options to review`);
    void vscode.window.showInformationMessage(`${r.text} is downloaded, and its installer options need a look before it installs. ${r.inUse || "The version you have"} stays in use until then.`, "Review options").then((a) => {
      if (a) void run(() => reviewFomodCommand(r.id));
    });
  }
}

/** On opening a mod with an update waiting for its options: one press away. */
function offerReview(mod: ModInfo): void {
  const holder = library ? familyOf(library, mod).mods.find((m) => m.fomod?.pending) : undefined;
  if (!holder?.fomod?.pending) return;
  void vscode.window.showInformationMessage(`${holder.name} ${holder.fomod.pending.version} is downloaded and waits for you to review its installer options.`, "Review options").then((a) => {
    if (a) void run(() => reviewFomodCommand(mod.id));
  });
}

/** One-time: gives mods brought over from Vortex the installer choices Vortex kept. Reads Vortex, writes only the library. */
async function importFomodChoicesCommand(): Promise<void> {
  if (!library) return;
  const dir = vortexStateDir();
  if (!fs.existsSync(dir)) {
    void vscode.window.showInformationMessage(`Vortex’s data was not found (${dir}), so there are no installer choices to import.`);
    return;
  }
  let list: VortexChoices[];
  try {
    list = readVortexChoices(dir);
  } catch (e) {
    log.appendLine(`Import FOMOD choices: ${(e as Error).message}`);
    void vscode.window.showErrorMessage((e as Error).message);
    return;
  }
  const r = importVortexChoices(library, list);
  for (const m of r.matched) log.appendLine(`FOMOD choices from Vortex: ${m.id} (${m.vortexId})`);
  for (const id of r.skipped) log.appendLine(`FOMOD choices kept: ${id} already has EDGEdeck choices`);
  for (const v of r.unmatched) log.appendLine(`FOMOD choices unused: ${v} has no mod here`);
  refresh();
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const said = [
    r.matched.length ? `${n(r.matched.length, "mod brought over from Vortex has", "mods brought over from Vortex have")} Vortex's installer choices now; ${r.matched.length === 1 ? "its" : "their"} next update installs with them, without the installer window.` : "",
    r.skipped.length ? `${n(r.skipped.length, "mod keeps the options", "mods keep the options")} picked in EDGEdeck.` : "",
    r.unmatched.length ? `${n(r.unmatched.length, "mod Vortex installed is", "mods Vortex installed are")} not in the library; use Import from Vortex to bring ${r.unmatched.length === 1 ? "it" : "them"} over first.` : "",
  ].filter(Boolean);
  void vscode.window.showInformationMessage(
    `${said.length ? said.join(" ") : "Vortex keeps no installer choices for Cyberpunk 2077 mods."} The files in the library do not change.`,
    { modal: true },
  );
}

/** Opens the installer again for an update kept waiting for review (fomod.pending on the family's active mod). */
async function reviewFomodCommand(arg?: string | ModNode): Promise<void> {
  if (!library) return;
  let picked = typeof arg === "string" ? library.mods.find((m) => m.id === arg) : modOf(arg ?? tree.selection[0]);
  if (!arg && !(picked && familyOf(library, picked).mods.some((m) => m.fomod?.pending))) {
    // From the command palette: the mods with options to review.
    const waiting = library.mods.filter((m) => m.fomod?.pending);
    const pick = waiting.length > 1
      ? await vscode.window.showQuickPick(waiting.map((m) => ({ label: m.name, description: `${m.version} to ${m.fomod!.pending!.version}`, mod: m })), { placeHolder: "Which update's options?" })
      : waiting[0] ? { mod: waiting[0] } : undefined;
    if (waiting.length > 1 && !pick) return;
    picked = pick?.mod ?? picked;
  }
  const fam = picked ? familyOf(library, picked) : undefined;
  const holder = fam?.mods.find((m) => m.fomod?.pending);
  const pending = holder?.fomod?.pending;
  if (!fam || !holder || !pending) {
    void vscode.window.showInformationMessage(picked ? `${picked.name} has no update waiting for its options.` : "No update waits for its options to be reviewed.");
    return;
  }
  if (!fs.existsSync(pending.download)) {
    delete holder.fomod!.pending;
    saveMod(library, holder);
    refresh();
    void vscode.window.showWarningMessage(`The download of ${fam.name} ${pending.version} is gone from the library's downloads. Get it again from Nexus.`);
    return;
  }
  const source: ModSource = { ...holder.source, type: holder.source.modId ? "nexus" : holder.source.type, path: pending.download, fileId: pending.fileId, fileTitle: pending.fileTitle };
  const added = await addFrom(pending.download, { name: fam.name, version: pending.version, source, family: fam.key });
  if (added && holder.fomod?.pending) {
    delete holder.fomod.pending;
    saveMod(library, holder);
    refresh();
  }
}

/**
 * Where the nxm forwarder sends links: this editor's own exe (the extension host runs as it on the
 * desktop) and its link scheme. Without a usable exe, the scheme's protocol entry is used.
 */
function linkTarget(): LinkTarget {
  const exe = process.execPath;
  const usable = /\.exe$/i.test(exe) && !/^node\.exe$/i.test(path.basename(exe)) && fs.existsSync(exe);
  return { scheme: vscode.env.uriScheme, ...(usable ? { exe } : {}) };
}

async function nexusHandleLinksCommand(): Promise<void> {
  const before = await currentNxmHandler();
  const who = describeHandler(before);
  if (who !== "nobody" && who !== "EDGEdeck") {
    const a = await vscode.window.showWarningMessage(`${who} handles Nexus download links right now. Hand them to EDGEdeck? ${who} can take them back from its own settings.`, { modal: true }, "Hand them to EDGEdeck");
    if (!a) return;
  }
  if (!linkTarget().exe) throw new Error("EDGEdeck could not find this editor's program, so it cannot take Nexus download links here.");
  await registerNxmHandler(linkTarget());
  state.nxmHandler = forwarderCommand(linkTarget());
  void run(() => refreshSetup());
  log.appendLine(`nxm links: now handled by EDGEdeck (before: ${who}), through ${linkTarget().exe ?? `${vscode.env.uriScheme}://`}`);
  void vscode.window.showInformationMessage("EDGEdeck now handles Nexus download links. On a mod page, press Mod manager download and the file lands in the library.");
}

// ---- edgemods links (EDGEdeck#16): EDGEdeck holds them, the EDGEmods extension acts on them ----

/** Set when the player gave edgemods links away, so EDGEdeck does not take them back quietly. */
const EdgemodsReleasedKey = "edgedeck.edgemodsReleased";
const EdgemodsExtension = "edgemodders.edgemods";

/**
 * No other mod manager claims edgemods links, so EDGEdeck registers for them quietly when nobody
 * holds them, and rewrites its own entry for this editor when it is stale. Another program's entry,
 * another installed editor's, and links the player gave away are left alone. Never from a test run.
 */
async function refreshEdgemodsLinks(target: LinkTarget): Promise<void> {
  const handler = await currentEdgemodsHandler();
  state.edgemodsHandler = handler;
  if (testRun || !target.exe || globalState.get<boolean>(EdgemodsReleasedKey)) return;
  const exe = handler ? readForwarder(handler)?.exe : undefined;
  const elsewhere = !!exe && fs.existsSync(exe) && exe.toLowerCase() !== target.exe.toLowerCase();
  const wanted = edgemodsCommand(target);
  if (handler && (!handler.includes(UriAuthority) || elsewhere || handler === wanted)) return;
  try {
    await registerEdgemodsHandler(target);
    state.edgemodsHandler = wanted;
    log.appendLine(`EDGEmods links: ${handler ? "updated EDGEdeck's handler" : "now handled by EDGEdeck"}, through ${target.exe}`);
  } catch (err) {
    log.appendLine(`EDGEmods links: could not register: ${(err as Error).message}`);
  }
}

/** Shown only while another program holds edgemods links (EDGEdeck takes them quietly otherwise). */
function edgemodsLinksStep(): SetupStep & { done: boolean } {
  const who = describeHandler(state.edgemodsHandler);
  const other = who !== "nobody" && who !== "EDGEdeck" && !globalState.get<boolean>(EdgemodsReleasedKey);
  return { id: "edgemodsLinks", label: "Handle EDGEmods links", detail: `Mod manager buttons on EDGEmods go to ${who} now`, command: "edgedeck.edgemodsHandleLinks", done: !other };
}

async function edgemodsHandleLinksCommand(): Promise<void> {
  const target = linkTarget();
  if (!target.exe) throw new Error("EDGEdeck could not find this editor's program, so it cannot take EDGEmods links here.");
  const who = describeHandler(await currentEdgemodsHandler());
  if (who !== "nobody" && who !== "EDGEdeck") {
    const a = await vscode.window.showWarningMessage(`${who} handles EDGEmods links right now. Hand them to EDGEdeck?`, { modal: true }, "Hand them to EDGEdeck");
    if (!a) return;
  }
  await globalState.update(EdgemodsReleasedKey, undefined);
  await registerEdgemodsHandler(target);
  state.edgemodsHandler = edgemodsCommand(target);
  log.appendLine(`EDGEmods links: now handled by EDGEdeck (before: ${who}), through ${target.exe}`);
  void vscode.window.showInformationMessage("EDGEdeck now handles EDGEmods links: the Mod manager button on a mod's page opens here.");
}

async function edgemodsReleaseLinksCommand(): Promise<void> {
  const who = describeHandler(await currentEdgemodsHandler());
  await globalState.update(EdgemodsReleasedKey, true);
  if (who !== "EDGEdeck") {
    void vscode.window.showInformationMessage(`EDGEmods links are handled by ${who}, not EDGEdeck. EDGEdeck will leave them alone.`);
    return;
  }
  await unregisterEdgemodsHandler();
  log.appendLine("EDGEmods links: EDGEdeck no longer handles them");
  void vscode.window.showInformationMessage('EDGEdeck no longer handles EDGEmods links. "EDGEdeck: EDGEmods: handle links" takes them back.');
}

/**
 * An edgemods link from the registry. EDGEdeck reads only the scheme; the EDGEmods extension asks
 * the player, signs in, downloads and then hands the files back to EDGEdeck. Without it, says so.
 */
async function openEdgemodsLink(url: string | undefined): Promise<void> {
  if (!url || !/^edgemods:/i.test(url)) throw new Error("The link EDGEdeck received had no EDGEmods link in it.");
  log.appendLine(`EDGEmods link received: ${url}`);
  const ext = vscode.extensions.getExtension<{ openLink?: (url: string) => Promise<void> } | undefined>(EdgemodsExtension);
  const show = () => vscode.commands.executeCommand("workbench.extensions.search", EdgemodsExtension);
  if (!ext) {
    const a = await vscode.window.showInformationMessage("EDGEmods links need the EDGEmods extension, which fetches the mod and what it needs.", "Show the extension");
    if (a) await show();
    return;
  }
  const api = await ext.activate();
  if (typeof api?.openLink !== "function") {
    const a = await vscode.window.showWarningMessage("This EDGEmods extension cannot open links yet. Update it, then press Mod manager again.", "Show the extension");
    if (a) await show();
    return;
  }
  await api.openLink(url);
}

async function nexusReleaseLinksCommand(): Promise<void> {
  const who = describeHandler(await currentNxmHandler());
  if (who !== "EDGEdeck") {
    void vscode.window.showInformationMessage(`Nexus download links are handled by ${who}, not EDGEdeck.`);
    return;
  }
  await unregisterNxmHandler();
  log.appendLine("nxm links: EDGEdeck no longer handles them");
  void vscode.window.showInformationMessage("EDGEdeck no longer handles Nexus download links. Start Vortex once to give them back to it.");
}
