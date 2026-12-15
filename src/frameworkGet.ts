// Get the frameworks: RED4ext, CET, redscript, ArchiveXL, TweakXL and Codeware, from their authors'
// GitHub releases. Each author publishes every release there as well as on Nexus, at the same version,
// and GitHub needs no account, so this works for every player. Each mod keeps its Nexus id, so it joins
// the same family as a Nexus download of that framework and the Nexus update check still sees it.

import { families, familyOf, type Family } from "./families";
import { placeAbove, saveMod, type Library, type ModInfo } from "./library";
import { versionNewer } from "./nexus";

export interface FrameworkSource {
  name: string;
  nexusId: number;
  repo: string;
  /** The release asset to take (not the debug symbols). */
  asset: RegExp;
  /** A file only this framework deploys, to recognise it in a mod that has no Nexus id. */
  signature: string;
}

/** The six, in the order a player would read them. Asset names checked against the releases of 2026-10-22. */
export const FrameworkSources: FrameworkSource[] = [
  { name: "RED4ext", nexusId: 2380, repo: "WopsS/RED4ext", asset: /^red4ext-[\d.]+\.zip$/i, signature: "red4ext/RED4ext.dll" },
  { name: "Cyber Engine Tweaks", nexusId: 107, repo: "maximegmd/CyberEngineTweaks", asset: /^cet_[\d_]+\.zip$/i, signature: "bin/x64/plugins/cyber_engine_tweaks.asi" },
  { name: "redscript", nexusId: 1511, repo: "jac3km4/redscript", asset: /^redscript-v?[\d.]+-windows\.zip$/i, signature: "engine/tools/scc.exe" },
  { name: "ArchiveXL", nexusId: 4198, repo: "psiberx/cp2077-archive-xl", asset: /^ArchiveXL-[\d.]+\.zip$/i, signature: "red4ext/plugins/ArchiveXL/ArchiveXL.dll" },
  { name: "TweakXL", nexusId: 4197, repo: "psiberx/cp2077-tweak-xl", asset: /^TweakXL-[\d.]+\.zip$/i, signature: "red4ext/plugins/TweakXL/TweakXL.dll" },
  { name: "Codeware", nexusId: 7780, repo: "psiberx/cp2077-codeware", asset: /^Codeware-[\d.]+\.zip$/i, signature: "red4ext/plugins/Codeware/Codeware.dll" },
];

export interface FrameworkRelease {
  version: string;
  tag: string;
  assetName: string;
  url: string;
  size: number;
  page: string;
}

export interface FrameworkState {
  source: FrameworkSource;
  /** The family in the library, when it has this framework. */
  family?: Family;
  /**
   * The family is a build of the player's own (on, from outside Nexus, no version): the release goes
   * into `into` instead, the framework's Nexus family when the library has one, and takes its place.
   */
  build?: Family;
  into?: Family;
  /** The newest release on GitHub, when the lookup worked. */
  release?: FrameworkRelease;
  /** Why the lookup did not work. */
  error?: string;
  /** Missing from the library, or the library's newest version is older than the release. */
  wanted: boolean;
}

/**
 * The library's family for a framework: by its Nexus id or its signature file. When several match
 * (a Nexus download kept off beside a build of the player's own), the one on wins.
 */
export function frameworkFamily(lib: Library, f: FrameworkSource, all: Family[] = families(lib)): Family | undefined {
  const sig = f.signature.toLowerCase();
  const matches = all.filter((fam) => fam.nexusId === f.nexusId || fam.mods.some((m) => m.files.some((x) => x.toLowerCase() === sig)));
  return matches.find((fam) => fam.on) ?? matches[0];
}

/** A build of the player's own: on, not a Nexus download, and no version to compare with a release. */
export function isOwnBuild(f: FrameworkSource, fam: Family): boolean {
  return fam.on && !fam.active.version && fam.active.source.modId !== f.nexusId;
}

/** Where a release goes in place of a build: the framework's family from Nexus or GitHub, if any. */
export function releaseFamily(f: FrameworkSource, build: Family, all: Family[]): Family | undefined {
  return all.find((fam) => fam !== build && fam.nexusId === f.nexusId);
}

/**
 * A release added in place of a build of the player's own: it takes the build's place in the order
 * and goes on, and the build goes off (kept, to go back to). Returns the mods whose state changed.
 */
export function takeOverFromBuild(lib: Library, added: ModInfo, build: Family): ModInfo[] {
  const changed: ModInfo[] = [];
  placeAbove(lib, added, build.active);
  for (const m of build.mods) {
    if (m.enabled) {
      m.enabled = false;
      changed.push(m);
    }
  }
  for (const m of familyOf(lib, added).mods) {
    const want = m.id === added.id;
    if (m.enabled !== want) {
      m.enabled = want;
      changed.push(m);
    }
  }
  for (const m of changed) saveMod(lib, m);
  return changed;
}

/** The frameworks the library has none of. */
export function missingFrameworks(lib: Library): FrameworkSource[] {
  return FrameworkSources.filter((f) => !frameworkFamily(lib, f));
}

type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** The newest GitHub release of a framework and its zip. `api` and `fetchImpl` are for tests. */
export async function latestFrameworkRelease(f: FrameworkSource, fetchImpl: Fetch = fetch as unknown as Fetch, api = "https://api.github.com"): Promise<FrameworkRelease> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "EDGEdeck" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetchImpl(`${api}/repos/${f.repo}/releases/latest`, { headers });
  if (!res.ok) throw new Error(res.status === 403 ? "GitHub's limit for calls without an account was reached; try again within the hour." : `GitHub answered ${res.status}.`);
  const rel = (await res.json()) as { tag_name: string; html_url: string; assets: { name: string; browser_download_url: string; size: number }[] };
  const asset = rel.assets.find((a) => f.asset.test(a.name));
  if (!asset) throw new Error(`release ${rel.tag_name} has no file named like ${f.asset.source}.`);
  return { version: rel.tag_name.replace(/^v/i, ""), tag: rel.tag_name, assetName: asset.name, url: asset.browser_download_url, size: asset.size, page: rel.html_url };
}

/** Every framework with what the library has and what GitHub has. Lookups run side by side. */
export async function frameworkStates(lib: Library, fetchImpl?: Fetch, api?: string): Promise<FrameworkState[]> {
  const all = families(lib);
  return Promise.all(
    FrameworkSources.map(async (source) => {
      const family = frameworkFamily(lib, source, all);
      const build = family && isOwnBuild(source, family) ? family : undefined;
      const into = build ? releaseFamily(source, build, all) : family;
      try {
        const release = await latestFrameworkRelease(source, fetchImpl, api);
        const newest = family?.mods[0]?.version ?? "";
        // A build of the player's own is offered the release; another version the library does not
        // know (an import without one) is not called outdated.
        return { source, family, build, into, release, wanted: !family || !!build || (!!newest && versionNewer(release.version, newest)) };
      } catch (err) {
        return { source, family, build, into, error: err instanceof Error ? err.message : String(err), wanted: !family };
      }
    }),
  );
}
