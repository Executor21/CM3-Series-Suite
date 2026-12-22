'use strict';
/*
 * Modern Text (own code, written from scratch; the idea of drawing the game's text again with a TrueType font at the real
 * resolution was first used by Scottapotamus in CM3 Utils, https://github.com/scottapotamus/CM3_Patcher).
 *
 * The exe gets a new section ".cm3txt". The first instructions of the game's DrawString routine jump into it: the
 * first time the routine runs, the code loads cm3text.dll from the game's folder (LoadLibraryA / GetProcAddress of the
 * exe's own import table) and hands it the addresses it needs (the font table, the surfaces, the kerning routine). From then
 * on every DrawString call goes through the DLL (before and after the game draws), see tools/text/cm3text.c.
 * If the DLL is missing or cannot be loaded, the game goes on with its own text.
 *
 * The places are found by their bytes, the same way for all three games.
 */
const caves = require('./modernTextCaves.json');
const resolution = require('./resolution');

const SECTION = '.cm3txt';
const MAGIC = 0x54334d43; // 'CM3T'
const DLL_NAME = 'cm3text.dll', INI_NAME = 'cm3text.ini', INIT_NAME = 'Cm3TextInit';
const STOLEN = 6; // bytes of the routine's first instructions that are replaced by the jump

const rx = (h) => { let s = ''; for (let i = 0; i < h.length; i += 2) { const b = h.substr(i, 2); s += b === '??' ? '[\\s\\S]' : '\\x' + b; } return new RegExp(s, 'g'); };
function findAll(txt, re) { re.lastIndex = 0; const hits = []; let m; while ((m = re.exec(txt)) !== null) { hits.push(m.index); re.lastIndex = m.index + 1; } return hits; }
const one = (txt, hex) => { const h = findAll(txt, rx(hex)); return h.length === 1 ? h[0] : (h.length ? -2 : -1); };

// ---- the PE file
const align = (v, a) => Math.ceil(v / a) * a;
function peInfo(buf) {
  if (buf.readUInt16LE(0) !== 0x5a4d) throw new Error('Not an exe file.');
  const pe = buf.readUInt32LE(0x3c);
  if (buf.readUInt32LE(pe) !== 0x4550) throw new Error('Not a PE file.');
  const n = buf.readUInt16LE(pe + 6), opt = pe + 24, optSize = buf.readUInt16LE(pe + 20);
  const secTable = opt + optSize, sections = [];
  for (let i = 0; i < n; i++) {
    const o = secTable + i * 40;
    sections.push({ name: buf.toString('latin1', o, o + 8).replace(/\0.*$/, ''), vsize: buf.readUInt32LE(o + 8), va: buf.readUInt32LE(o + 12), rawSize: buf.readUInt32LE(o + 16), rawPtr: buf.readUInt32LE(o + 20) });
  }
  return { pe, n, opt, secTable, sections, imageBase: buf.readUInt32LE(opt + 28), secAlign: buf.readUInt32LE(opt + 32), fileAlign: buf.readUInt32LE(opt + 36) };
}
const rvaToOff = (info, rva) => { const s = info.sections.find((x) => rva >= x.va && rva < x.va + Math.max(x.vsize, x.rawSize)); return s ? rva - s.va + s.rawPtr : -1; };

// the address of the import slot (IAT) of a function of kernel32.dll
function importSlots(buf, info, names) {
  const dirRva = buf.readUInt32LE(info.opt + 96 + 8), res = {};
  let o = rvaToOff(info, dirRva);
  if (o < 0) return res;
  for (; o + 20 <= buf.length; o += 20) {
    const oft = buf.readUInt32LE(o), nameRva = buf.readUInt32LE(o + 12), ft = buf.readUInt32LE(o + 16);
    if (!nameRva) break;
    const no = rvaToOff(info, nameRva);
    if (no < 0 || buf.toString('latin1', no, no + 12).toLowerCase() !== 'kernel32.dll') continue;
    const lookup = rvaToOff(info, oft || ft);
    for (let i = 0; lookup >= 0; i++) {
      const th = buf.readUInt32LE(lookup + i * 4);
      if (!th) break;
      if (th & 0x80000000) continue;
      const ho = rvaToOff(info, th);
      if (ho < 0) continue;
      let e = ho + 2; while (buf[e]) e++;
      const nm = buf.toString('latin1', ho + 2, e);
      if (names.includes(nm)) res[nm] = info.imageBase + ft + i * 4;
    }
  }
  return res;
}

/** { width, height }-like info when this exe has the patch, else null */
function read(buf) {
  let info; try { info = peInfo(buf); } catch (e) { return null; }
  const s = info.sections.find((x) => x.name === SECTION);
  if (!s || s.rawPtr + 24 > buf.length || buf.readUInt32LE(s.rawPtr) !== MAGIC) return null;
  return { originalSize: buf.readUInt32LE(s.rawPtr + 8) };
}

/**
 * The places that are needed, found in an exe without the Modern Text patch (the resolution patch may come later):
 * { at: { entry, kern, fontTable, surfaceVar, primaryVar } } (entry is a file offset, the others are addresses) or { error }
 */
function locate(buf) {
  const txt = buf.toString('latin1');
  // DrawString: CM 98/99 has a plain function, the other two start with an exception frame
  let entry = one(txt, '81ecd0000000a1????????535583c9ff565785c0');
  let bodyAt;
  if (entry >= 0) bodyAt = entry + 6;
  else {
    entry = one(txt, '64a1000000006aff68????????50a1????????64892500000000' + '81ec5c010000');
    if (entry >= 0) bodyAt = entry + 0x20; // after the `sub esp, 15c`
  }
  if (entry < 0) return { error: 'The routine that draws the text was ' + (entry === -2 ? 'found more than once' : 'not found') + ' in this exe.' };
  const first = buf.subarray(entry, entry + STOLEN).toString('hex');
  if (first !== '81ecd0000000' && first !== '64a100000000') return { error: 'The routine that draws the text starts in an unexpected way.' };

  const kern = one(txt, '668b4c240433c06683f9ff56');
  if (kern < 0) return { error: 'The routine for the gap between two letters was ' + (kern === -2 ? 'found more than once' : 'not found') + '.' };
  const lea = /\x8d[\x04\x0c\x14\x1c\x24\x2c\x34\x3c]\x95([\s\S]{4})/.exec(buf.toString('latin1', kern, kern + 0x40));
  if (!lea) return { error: 'The font table was not found.' };
  const fontTable = Buffer.from(lea[1], 'latin1').readUInt32LE(0);

  const body = buf.toString('latin1', bodyAt, bodyAt + 0x200);
  const globals = []; const g = /\xa1([\s\S]{4})/g; let m;
  while ((m = g.exec(body)) !== null && globals.length < 2) { globals.push(Buffer.from(m[1], 'latin1').readUInt32LE(0)); g.lastIndex = m.index + 5; }
  if (globals.length < 2) return { error: 'The game surface was not found.' };
  const surfaceVar = globals[1];

  // the primary surface: loaded just before the stretch (Blt)
  const loc = resolution.locate(buf);
  if (loc.error) return { error: loc.error };
  const before = buf.toString('latin1', loc.at.blt - 90, loc.at.blt);
  const a = [...before.matchAll(/\xa1([\s\S]{4})/g)];
  if (!a.length) return { error: 'The primary surface was not found.' };
  const primaryVar = Buffer.from(a[a.length - 1][1], 'latin1').readUInt32LE(0);
  return { at: { entry, kern: 0x400000 + kern, fontTable, surfaceVar, primaryVar } };
}

const hx = (h) => Buffer.from(h, 'hex');
function fill(buf, params, values) { for (const [name, offs] of Object.entries(params || {})) for (const o of offs) buf.writeUInt32LE(values[name] >>> 0, o); }

/** The exe with the Modern Text patch (the DLL is not part of it). `loc` comes from locate() of the same exe before other section patches. */
function apply(buf, loc) {
  if (read(buf)) throw new Error('This exe already has the Modern Text patch: start from the untouched original.');
  if (!loc || loc.error) throw new Error((loc && loc.error) || 'The Modern Text places were not found.');
  const at = loc.at, info = peInfo(buf);
  if (info.n >= 12) throw new Error('No room for a new section.');
  if (info.secTable + (info.n + 1) * 40 > Math.min(...info.sections.map((s) => s.rawPtr).filter((x) => x > 0))) throw new Error('No room for a new section header.');
  const slots = importSlots(buf, info, ['LoadLibraryA', 'GetProcAddress']);
  if (!slots.LoadLibraryA || !slots.GetProcAddress) throw new Error('The exe does not import LoadLibraryA / GetProcAddress.');

  const last = info.sections.reduce((a, s) => (s.va > a.va ? s : a), info.sections[0]);
  const lastRaw = info.sections.reduce((a, s) => Math.max(a, s.rawPtr + s.rawSize), 0);
  const secVA = align(last.va + Math.max(last.vsize, last.rawSize), info.secAlign), base = info.imageBase, V = (o) => base + secVA + o;

  // layout: header, the block for the DLL, the state, texts, then code
  const OFF = { block: 0x20, state: 0x50, dll: 0x60, init: 0x70, code: 0x80 };
  const stolenBytes = Buffer.from(buf.subarray(at.entry, at.entry + STOLEN));
  const parts = [];
  let cur = OFF.code;
  const place = (name, bytes) => { cur = align(cur, 16); parts.push({ name, off: cur, bytes }); cur += bytes.length; };
  // the code is placed first so that every address is known; `enter` = [first part][stolen bytes][back]
  const sizes = { enter: caves.enter.hex.length / 2 + STOLEN + caves.back.hex.length / 2, load: caves.load.hex.length / 2, post: caves.post.hex.length / 2 };
  const addrOf = {}; let c2 = OFF.code;
  for (const n of ['enter', 'load', 'post']) { c2 = align(c2, 16); addrOf[n] = V(c2); c2 += sizes[n]; }
  const vals = {
    STATE: V(OFF.state), PRE: V(OFF.block + 32), POSTFN: V(OFF.block + 36), BLOCK: V(OFF.block), DLL: V(OFF.dll), INIT: V(OFF.init),
    LOADLIB: slots.LoadLibraryA, GETPROC: slots.GetProcAddress, LOAD: addrOf.load, RET: base + at.entry + STOLEN,
  };
  const cave = (name) => { const c = caves[name], b = hx(c.hex); fill(b, c.params, vals); return b; };
  place('enter', Buffer.concat([cave('enter'), stolenBytes, cave('back')]));
  place('load', cave('load'));
  place('post', cave('post'));

  const size = cur, sec = Buffer.alloc(align(size, info.fileAlign));
  sec.writeUInt32LE(MAGIC, 0); sec.writeUInt32LE(1, 4); sec.writeUInt32LE(buf.length, 8);
  // the block (see cm3text.c): version, font table, surface, primary surface, kerning routine, where DrawString returns to
  const b = OFF.block;
  sec.writeUInt32LE(1, b); sec.writeUInt32LE(at.fontTable, b + 4); sec.writeUInt32LE(at.surfaceVar, b + 8); sec.writeUInt32LE(at.primaryVar, b + 12);
  sec.writeUInt32LE(at.kern, b + 16); sec.writeUInt32LE(addrOf.post, b + 20);
  sec.write(DLL_NAME, OFF.dll, 'latin1'); sec.write(INIT_NAME, OFF.init, 'latin1');
  for (const p of parts) p.bytes.copy(sec, p.off);

  const rawPtr = align(Math.max(buf.length, lastRaw), info.fileAlign);
  const out = Buffer.concat([buf, Buffer.alloc(rawPtr - buf.length), sec]);
  const hdr = info.secTable + info.n * 40;
  out.fill(0, hdr, hdr + 40);
  out.write(SECTION, hdr, 'latin1');
  out.writeUInt32LE(size, hdr + 8); out.writeUInt32LE(secVA, hdr + 12);
  out.writeUInt32LE(sec.length, hdr + 16); out.writeUInt32LE(rawPtr, hdr + 20);
  out.writeUInt32LE(0xe0000060, hdr + 36);
  out.writeUInt16LE(info.n + 1, info.pe + 6);
  const sizeOfImage = out.readUInt32LE(info.opt + 56);
  out.writeUInt32LE(Math.max(sizeOfImage, secVA + align(size, info.secAlign)), info.opt + 56);

  // the hook: jmp enter + nop
  const target = addrOf.enter, from = base + at.entry + 5;
  out[at.entry] = 0xe9; out.writeInt32LE(target - from, at.entry + 1); out[at.entry + 5] = 0x90;
  return { buf: out, sectionVA: secVA, sectionSize: size, addresses: { enter: addrOf.enter, load: addrOf.load, post: addrOf.post, state: V(OFF.state), block: V(OFF.block) } };
}

module.exports = { apply, read, locate, SECTION, DLL_NAME, INI_NAME };
