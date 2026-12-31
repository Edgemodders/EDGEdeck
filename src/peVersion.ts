// The version resource of a Windows executable, read in JavaScript: the game's version without a PowerShell start
// on Windows, and on Linux, where there is no PowerShell (#21, L4). Reads only the headers and the version block,
// never the whole file (Cyberpunk2077.exe is about 100 MB).

import fs from "./fsx";

const RtVersion = 16;

/** The ProductVersion string of an .exe or .dll ("2.51"), else its fixed product version ("2.51.0.0"); undefined when unreadable. */
export function peProductVersion(file: string): string | undefined {
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, "r");
    const at = (pos: number, len: number): Buffer => {
      const b = Buffer.alloc(len);
      const n = fs.readSync(fd!, b, 0, len, pos);
      if (n < len) throw new Error("short read");
      return b;
    };
    const dos = at(0, 64);
    if (dos.toString("latin1", 0, 2) !== "MZ") return undefined;
    const pe = dos.readUInt32LE(0x3c);
    const coff = at(pe, 24);
    if (coff.toString("latin1", 0, 4) !== "PE\0\0") return undefined;
    const sections = coff.readUInt16LE(6);
    const optSize = coff.readUInt16LE(20);
    const opt = at(pe + 24, optSize);
    const magic = opt.readUInt16LE(0);
    const dirs = magic === 0x20b ? 112 : magic === 0x10b ? 96 : -1;
    if (dirs < 0 || optSize < dirs + 3 * 8) return undefined;
    const resRva = opt.readUInt32LE(dirs + 2 * 8);
    if (!resRva) return undefined;
    const table = at(pe + 24 + optSize, sections * 40);
    const toFile = (rva: number): number | undefined => {
      for (let i = 0; i < sections; i++) {
        const s = i * 40;
        const va = table.readUInt32LE(s + 12);
        const size = Math.max(table.readUInt32LE(s + 8), table.readUInt32LE(s + 16));
        if (rva >= va && rva < va + size) return rva - va + table.readUInt32LE(s + 20);
      }
      return undefined;
    };
    const resFile = toFile(resRva);
    if (resFile === undefined) return undefined;
    // The resource tree: type, then name, then language. Take RT_VERSION, then its first name and first language.
    const entry = (dir: number, id?: number): number | undefined => {
      const head = at(resFile + dir, 16);
      const count = head.readUInt16LE(12) + head.readUInt16LE(14);
      const list = at(resFile + dir + 16, count * 8);
      for (let i = 0; i < count; i++) {
        const name = list.readUInt32LE(i * 8);
        if (id === undefined || (!(name & 0x80000000) && name === id)) return list.readUInt32LE(i * 8 + 4);
      }
      return undefined;
    };
    let off = entry(0, RtVersion);
    for (let level = 0; level < 2 && off !== undefined; level++) {
      if (!(off & 0x80000000)) return undefined;
      off = entry(off & 0x7fffffff);
    }
    if (off === undefined || off & 0x80000000) return undefined;
    const data = at(resFile + off, 8);
    const blockFile = toFile(data.readUInt32LE(0));
    const blockSize = data.readUInt32LE(4);
    if (blockFile === undefined || blockSize < 6 || blockSize > 1 << 20) return undefined;
    return versionFromBlock(at(blockFile, blockSize));
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

interface Block {
  key: string;
  value: Buffer;
  /** Text value (wType 1). */
  text: boolean;
  children: Block[];
}

const align4 = (n: number) => (n + 3) & ~3;

function readBlock(buf: Buffer, off: number, end: number): Block | undefined {
  if (off + 6 > end) return undefined;
  const len = buf.readUInt16LE(off);
  const valueLen = buf.readUInt16LE(off + 2);
  const text = buf.readUInt16LE(off + 4) === 1;
  const stop = Math.min(off + len, end);
  if (len < 6 || stop <= off) return undefined;
  let p = off + 6;
  while (p + 1 < stop && buf.readUInt16LE(p) !== 0) p += 2;
  const key = buf.toString("utf16le", off + 6, p);
  p = align4(p + 2);
  const valueBytes = Math.min(text ? valueLen * 2 : valueLen, Math.max(0, stop - p));
  const value = buf.subarray(p, p + valueBytes);
  const children: Block[] = [];
  let c = align4(p + valueBytes);
  while (c < stop) {
    const child = readBlock(buf, c, stop);
    if (!child) break;
    children.push(child);
    c = align4(c + buf.readUInt16LE(c));
  }
  return { key, value, text, children };
}

/** VS_VERSIONINFO: StringFileInfo's ProductVersion, else VS_FIXEDFILEINFO's product version. */
export function versionFromBlock(buf: Buffer): string | undefined {
  const root = readBlock(buf, 0, buf.length);
  if (!root || root.key !== "VS_VERSION_INFO") return undefined;
  for (const info of root.children) {
    if (info.key !== "StringFileInfo") continue;
    for (const table of info.children) {
      const s = table.children.find((x) => x.key === "ProductVersion");
      const v = s ? s.value.toString("utf16le").replace(/\0.*$/s, "").trim() : "";
      if (v) return v;
    }
  }
  const f = root.value;
  if (f.length >= 52 && f.readUInt32LE(0) === 0xfeef04bd) {
    const ms = f.readUInt32LE(16);
    const ls = f.readUInt32LE(20);
    return `${ms >>> 16}.${ms & 0xffff}.${ls >>> 16}.${ls & 0xffff}`;
  }
  return undefined;
}
