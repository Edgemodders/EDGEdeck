// Starts a real VS Code (downloaded once by @vscode/test-electron) with EDGEdeck loaded from this
// folder, a scratch library and a fake game folder, and runs src/uiTest.ts inside it.
//   npm run test:ui            after npm run build
import { runTests } from "@vscode/test-electron";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
// Set when this runs under a VS Code extension (an assistant in VS Code, say); the test VS Code would start as plain Node.
delete process.env.ELECTRON_RUN_AS_NODE;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "edgedeck-ui-"));
const game = path.join(tmp, "game");
const lib = path.join(tmp, "lib");
fs.mkdirSync(path.join(game, "bin", "x64"), { recursive: true });
fs.writeFileSync(path.join(game, "bin", "x64", "Cyberpunk2077.exe"), "not really");
fs.mkdirSync(path.join(tmp, "workspace"), { recursive: true });

// A downloaded VS Code registers itself for vscode:// links when it starts, and the links (Nexus
// downloads through EDGEdeck among them) would go to the test copy from then on: put it back after.
const protocolKey = "HKCU\\Software\\Classes\\vscode\\shell\\open\\command";
const readProtocol = () => /REG_SZ\s+(.+)$/m.exec(spawnSync("reg", ["query", protocolKey, "/ve"], { encoding: "utf8" }).stdout ?? "")?.[1].trim();
// What is found at the start may be a test copy itself: left by a run that was killed, or by another
// repo's test that was running (2026-12-15: two tests each put back the other's copy). Never give the
// links back to one: use the last real editor seen, kept in a file, else the installed VS Code.
const isTestCopy = (command) => /[\\/]\.vscode-test[\\/]|[\\/]te?mp[\\/]/i.test(command);
const protocolNote = path.join(root, ".vscode-test", "vscode-links.txt");
const installed = path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code", "Code.exe");
const found = readProtocol();
let protocolBefore;
if (found && !isTestCopy(found)) {
  protocolBefore = found;
  fs.mkdirSync(path.dirname(protocolNote), { recursive: true });
  fs.writeFileSync(protocolNote, found);
} else if (found && fs.existsSync(protocolNote)) protocolBefore = fs.readFileSync(protocolNote, "utf8");
else if (found && fs.existsSync(installed)) protocolBefore = `"${installed}" --open-url -- "%1"`;
// On every way out that runs code: the end, a failure, Ctrl+C, a closed terminal.
process.on("exit", () => {
  if (!protocolBefore || readProtocol() === protocolBefore) return;
  const r = spawnSync("reg", ["add", protocolKey, "/ve", "/d", protocolBefore, "/f"]);
  if (r.status === 0) console.log("ui test: gave vscode:// links back to " + protocolBefore);
  else console.error("ui test: could not give vscode:// links back to " + protocolBefore);
});
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit(1));

try {
  await runTests({
    extensionDevelopmentPath: root,
    extensionTestsPath: path.join(root, "dist", "uiTest.js"),
    launchArgs: [path.join(tmp, "workspace"), "--disable-extensions", "--disable-workspace-trust", "--disable-gpu"],
    extensionTestsEnv: { EDGEDECK_TEST_LIB: lib, EDGEDECK_TEST_GAME: game },
  });
  console.log("ui test: passed");
} catch (err) {
  console.error("ui test: failed", err);
  process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
