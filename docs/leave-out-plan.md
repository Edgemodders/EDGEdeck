---
title: Leave out parts of a mod (plan for #22)
---

# Leave out parts of a mod: the plan for #22

The plan, agreed by the owner on 2026-12-31 as written (see The owner's decisions). Issue: https://github.com/Edgemodders/EDGEdeck/issues/22 (filed by EDGEnpc on the owner's go, 2026-12-29; many mods at once and drag and drop added 2026-12-30). Written 2026-12-31.

## What the player gets

- On a clothing mod's row: **Parts...** opens a window with three lists side by side, after CyberTrim (by ratstick, ported with his permission):
  - **Pieces to keep:** each piece with its slot, size and colors.
  - **Body refits to keep:** each body the mod is refitted to. A body that no ticked piece has is dimmed.
  - **What's in the mod:** kept of total, by kind of file.
- Under the lists: the size before and after, and the percent saved. Every tick updates them at once. One line explains why the sizes don't add up: pieces share files, so unticking one frees less than its own size.
- **Save** keeps the choice. Nothing changes in the game until **Deploy**, as with everything else in EDGEdeck. The row then says, for example, `2 of 5 pieces`. **Parts...** again changes the choice, and ticking everything brings the whole mod back.
- The mod in the library stays whole. The game gets a smaller copy.

## Which mods

| Kind | Offered | How |
|---|---|---|
| ArchiveXL clothing (first) | Yes | Its TweakXL yaml, factory and entity files say which files each piece, color and refit needs (EDGEnpc's reader) |
| Texture and model replacers (second) | Later | Without a file the game uses its own again. A mesh and the materials and textures made for it go as one group |
| Several separate archives | Later | One archive at a time, each with its `.xl` and `.yaml` |
| redscript, CET, RED4ext | Never | One missing script can stop every script mod from compiling. **Parts...** isn't shown for them |

## How it works

| Part | Plan |
|---|---|
| Reading a mod | Copy EDGEnpc's `clothingMod.ts` (MIT, no VS Code; keep its head's credit to CyberTrim, whose color rule it ports), from EDGEnpc b23435f or later. It needs REDbridge for the files' structure and the game's TweakDB (which slot an item is worn in): the first read waits for REDbridge to load TweakDB (51 s on a busy PC), later ones take seconds (3 s for a 261 MB mod). Without REDbridge, **Parts...** says so and offers **Get REDbridge**. `readClothingMod(call, sources, { files: true })` gives the file lists (decimal hashes, as `archiveSizes`): `ModPiece.fileHashes`, `otherBodyHashes` (what it needs on a body it has no refit for), `unsure`; `ModColor.fileHashes` (every body's); `ModRefit.fileHashes` (every color's); `ClothingMod.lists` with `paths`, `always` and `unplaced` |
| Which files stay | Not a union of the kept parts (a color's list holds every body's files and a body's every color's). EDGEnpc's rule (`ModFileLists`, and `needed` in its `scripts/mod-check.mjs`): keep = `always` + `unplaced` + for each kept piece, for each kept color, the color's files that are also in the list of at least one kept body (a kept body the piece has no refit for: its `otherBodyHashes`); worked out per piece, then joined. A body's list holds base_body's file wherever it has none of its own, so keeping only one body can keep some base_body files: they are needed. While any kept piece is marked `unsure` (it may need a file of the mod outside its own lists, perhaps listed only under a piece left out), nothing of that mod is left out, and the window says which piece and why (EDGEnpc's correction, 2026-12-31: keeping only the piece's own files would not cover it) |
| The choice | Kept in the mod's `mod.json` by name: the pieces, colors and bodies left out, never file paths. A new version of the mod gets the same choice. The window says which parts are new or gone, as the FOMOD installer does for its options |
| The smaller copy | Made at deploy, into `<library>/trimmed/<mod id>/`. The `.archive` is written again with only the kept files. Each kept file's bytes are copied as they are, not packed again, under a new index. The yaml loses the left-out colors' and pieces' records. A file of the mod that nothing reads is copied as it is. The plan deploys these files in place of the library's, by hardlink as usual |
| The archive writer | EDGEdeck's own, in JavaScript (the layout from CyberTrim's ported part and EDGEnpc's `archiveSizes`): it needs no REDbridge, works offline and on Linux, and keeps bytes the same. The other way is a new REDbridge call (copy entries without packing again); I recommend our own |
| The manifest | The game's copy is recorded as EDGEdeck's, from the trimmed file. So it is never "changed in game folder", and Undo, Take out and conflicts work as for any file |
| Conflicts | Conflicts use what is kept, so a left-out piece no longer loses or wins against another mod |

## What makes it safe

These are the issue's seven points, and where each is handled:

1. **The effect first:** the window shows what goes and the size before and after. The deploy toast counts the mod as changed.
2. **Across the library:** a file no piece of this mod uses, but another mod's yaml or entity names, is kept, and the window names that mod.
3. **When it can't tell, keep:** a file the reader can't place (no readable path, a `body=` condition it doesn't understand) stays in, and the window lists it under "kept, not sure".
4. **By name, again at an update:** see The choice above.
5. **A save:** the window says that a piece V owns or wears that is left out won't show in the game, and comes back when ticked again.
6. **Not "changed":** see The manifest above.
7. **The command line and the MCP server:** `edgedeck parts <mod>` lists the parts, and `edgedeck parts <mod> --leave-out ...` sets them. The assistant gets `edgedeck_parts`. Both only change the library, like turning a mod off. Deploy writes the game.

## Many mods at once

**Pick your bodies...** (the Mods view's `...` menu, and the page): tick the bodies you use. One list follows before anything changes: each clothing mod, the refits that go, its size before and after, and a total. A mod can be unticked there. A mod that has none of the chosen bodies is left as it is, and the list says so. Every piece and color stays. If one mod can't be read or trimmed, the others still go on, and that one is named.

## Drag and drop

Drop a download (or its separate refit download) on the EDGEdeck page to add it. A clothing mod then offers **Parts...**. **Add mod** stays the button for the same thing. Unverified: whether VS Code passes a file dropped from Windows Explorer into a webview page with its path. It may need Shift held, as editor tabs do. I'll try that first, and if it can't, the page says to use Add mod.

## Steps

| Step | What | Who tests |
|---|---|---|
| P1 | The reader copied from EDGEnpc, with the per-piece file lists (asked of EDGEnpc's session). `edgedeck parts <mod>` lists what it found | Smoke, on made-up mods. EDGEweb's script, on the two published mods EDGEnpc compared with CyberTrim |
| P2 | The archive writer: a kept-files copy of an `.archive`, read back by REDbridge with the same bytes for every kept file | Smoke. Then the game: a trimmed mod loads, and its kept pieces show (the owner's hands) |
| P3 | The Parts window, `mod.json`'s choice, the row's `2 of 5 pieces` | EDGEweb's script, and one Look for the owner |
| P4 | Deploy with the trimmed copy, the manifest, conflicts and Undo | Smoke, EDGEweb's script |
| P5 | Updates keep the choice and say what's new or gone | Smoke, EDGEweb's script |
| P6 | Pick your bodies, over many mods | EDGEweb's script |
| P7 | Drag and drop on the page | EDGEweb's script |
| P8 | Replacers and separate archives (the issue's second kind) | After P1 to P7 have been used for a while |

The Linux work (#21, step 1) goes first. This starts after it (the owner's decision, 2026-12-31).

## The owner's decisions

Agreed on 2026-12-31 in EDGEdeck's chat ("Go with your recommendations on the #22 plan"): every row as recommended.

| Question | Decided |
|---|---|
| Our own archive writer, or a REDbridge call? | Our own: EDGEdeck then needs REDbridge only to read a mod's parts, never to deploy, and the copy is byte for byte |
| Where the trimmed copies live | `<library>/trimmed/`: inside the library, so Move library takes them along; made again at deploy whenever they are missing |
| Linux first, or this first? | Linux first: its step 1 is already under way and the owner's laptop test waits on it |
| The button's name | **Parts...** (2 to 5 words, plain). "Trim" is CyberTrim's word; "Parts" says what you pick |

## Not checked

- The reader's known limits (EDGEnpc, 2026-12-31): a mesh whose colors come from ArchiveXL's material templates (`@` names, `{material}` paths) counts whole for every color, as does a mesh asked for a color it lacks; an override left at "default" is taken to keep the component's own color (read from a published mod, not tried in the game). The yaml is EDGEdeck's: a kept record can take values from a left-out one through `$base`, so such a record is kept.
- EDGEnpc checked the lists on a mod its script makes and on two published ones (with everything kept, only unplaced files are left over). No trimmed archive has been packed or tried in the game: that is P2's test.

- CyberTrim's code was read by EDGEnpc's session (at `d071195`), not run here.
- Whether the game loads an archive whose index was written again with fewer files. CyberTrim saves such copies; none was tried in the game by us.
- Whether a webview gets a dropped file's path (see Drag and drop).
- The owner's library has one clothing mod, so a few published ones are needed as samples. EDGEnpc's session used two the owner downloaded (Nexus 18199 and 15453, in its `docs/testing.md`).
