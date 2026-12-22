// The wiki buttons' pages (src/wikiPages.ts): wikiPageForTab over each of EDGEdeck's editor tabs, then every page and
// heading the buttons can open, fetched from the live wiki. Run it when the wiki's EDGEdeck pages change, and before a
// release:
//   npm run check:wiki
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const esbuild = createRequire(path.join(root, "package.json"))("esbuild");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "edgedeck-wiki-"));
const out = path.join(tmp, "wikiPages.mjs");
esbuild.buildSync({ entryPoints: [path.join(root, "src/wikiPages.ts")], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error" });
const w = await import(pathToFileURL(out).href);
fs.rmSync(tmp, { recursive: true, force: true });

let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
const tab = (viewType, want, what) => {
  const got = w.wikiPageForTab(viewType);
  check(got === want, `${what}: ${got}`);
};
tab("edgedeck.page", "edgedeck/mods-view.html#the-edgedeck-page", "the EDGEdeck page");
tab("mainThreadWebview-edgedeck.detail", "edgedeck/mods-view.html#the-detail-panel", "a mod's page, with VS Code's prefix");
tab("edgedeck.changes", "edgedeck/deploying.html#check-before-you-deploy", "pending changes");
tab("edgedeck.conflicts", "edgedeck/conflicts.html#the-conflicts-page", "conflicts");
tab("edgedeck.fomod", "edgedeck/adding-mods.html#mods-with-an-installer-fomod", "the FOMOD installer");
tab("edgedeck.other", "edgedeck/", "a tab with no page of its own");
tab(undefined, "edgedeck/", "no tab");

// The view's header book is EDGEdeck Wiki, the front page.
check(w.WikiHome === "edgedeck/" && JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).contributes.menus["view/title"].some((m) => m.command === "edgedeck.wiki" && m.group?.startsWith("navigation")), "the header's book opens EDGEdeck's front page");

// Every view in package.json has a page and a hidden book command on its title bar.
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
for (const view of Object.values(pkg.contributes.views).flat()) {
  const key = view.id.replace(/^edgedeck\./, "");
  const cmd = `edgedeck.wiki.${key}`;
  const onTitle = pkg.contributes.menus["view/title"].some((m) => m.command === cmd && m.when === `view == ${view.id}`);
  check(!!w.WikiPages[key] && onTitle, `the ${view.name} view has a page and the ${cmd} button`);
}

// Every page and heading the buttons can open, from the source, on the live wiki.
const src = fs.readFileSync(path.join(root, "src/wikiPages.ts"), "utf8");
const pages = [...new Set([w.WikiHome, ...[...src.matchAll(/"(edgedeck\/[a-z-]+\.html(?:#[a-z0-9-]+)?)"/g)].map((m) => m[1])])];
const base = "https://edgemodders.ai/wiki/";
for (const p of pages) {
  const [file, anchor] = p.split("#");
  const r = await fetch(base + file).catch(() => undefined);
  const html = r?.ok ? await r.text() : "";
  const found = !anchor || html.includes(`id="${anchor}"`);
  check(!!r?.ok && found, `${p} ${r ? (r.ok ? (found ? "" : "(no such heading)") : `(${r.status})`) : "(no answer)"}`);
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
