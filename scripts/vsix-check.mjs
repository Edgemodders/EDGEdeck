// Checks what `vsce` would pack into the VSIX against the list of files the extension needs, so nothing
// from a developer's checkout (a .claude folder, a stray file) goes out to players. Run by Checks and Release
// after the build; `npm run check:vsix` by hand. A new file the package needs goes into Expected.
import { execFileSync } from "node:child_process";

const Expected = [
  "CHANGELOG.md",
  "LICENSE",
  "package.json",
  "README.md",
  "ThirdPartyNotices.txt",
  "bin/7za.exe",
  "bin/edgedeck-mcp.mjs",
  "bin/edgedeck.mjs",
  "images/activity.svg",
  "images/icon.png",
  "dist/extension.js",
  "dist/mcp.js",
];

const out = execFileSync(process.execPath, ["node_modules/@vscode/vsce/vsce", "ls", "--no-dependencies"], { encoding: "utf8" });
const packed = out.split(/\r?\n/).map((l) => l.trim().replace(/\\/g, "/")).filter(Boolean);
const extra = packed.filter((f) => !Expected.includes(f));
const missing = Expected.filter((f) => !packed.includes(f));
for (const f of extra) console.log(`not expected in the VSIX: ${f}`);
for (const f of missing) console.log(`missing from the VSIX: ${f}`);
if (extra.length || missing.length) {
  console.log("vsix check: failed (add a file the package needs to Expected in scripts/vsix-check.mjs, or keep it out with .vscodeignore)");
  process.exit(1);
}
console.log(`vsix check: ok (${packed.length} files)`);
