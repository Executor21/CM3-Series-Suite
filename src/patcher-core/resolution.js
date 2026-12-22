'use strict';
/*
 * Resolution (own code, written from scratch; the idea of stretching the game's 800x600 picture and the places in
 * cm3.exe that have to change were first described by Scottapotamus in CM3 Utils, https://github.com/scottapotamus/CM3_Patcher).
 *
 * The three games draw into an 800x600 DirectDraw surface and show it with BltFast (full screen) or Blt (window). This patch
 *  - makes the window (or the display mode) the chosen size,
 *  - stretches the picture to it with DirectDraw's own Blt (aspect ratio kept, black bars when the shape is different),
 *  - and maps the mouse position back to 800x600.
 * The new code lives in an extra section ".cm3res" that is added to the exe; eight places in the game's code jump to it.
 * The places are found by their bytes (the window code of all three games is the same, only the addresses differ).
 */
const caves = require('./resolutionCaves.json');

const SECTION = '.cm3res';
const MAGIC = 0x53334d43; // 'CM3S'
// header of the section: magic, width, height, version, size of the exe before the patch (the games are told apart by their size)
const SRC_W = 800, SRC_H = 600;
const MIN = [640, 480], MAX = 7680;

const hexRe = (h) => new RegExp(h.replace(/\?\?/g, '[\\s\\S]').replace(/[0-9a-f]{2}/gi, (b) => (/^[0-9a-f]{2}$/i.test(b) ? '\\x' + b : b)), 'g');
const rx = (h) => { // hex with ?? wildcards -> regexp over a latin1 string
  let s = ''; for (let i = 0; i < h.length; i += 2) { const b = h.substr(i, 2); s += b === '??' ? '[\\s\\S]' : '\\x' + b; }
  return new RegExp(s, 'g');
};

// name: [pattern, length of the code that is replaced]
const SITES = {
  win1: ['8b15????????8b35????????6a008d0c128b15????????52', 6],
  win2: ['68????????6a00ff15????????85c0a3????????', 7, 13],
  toggle: ['8bac24c00000008b9c24bc0000003bc7893d', 14],
  togend: ['8b15????????6a0552ff15????????eb0233ff', 6],
  fsmode: ['6a1055538b0850ff5154', 6],
  blt: ['ff52148b7c24408b5c2434a1', 11],
  bltfast: ['ff511ce98b000000', 8],
  brush: ['897c2434897c2438c744243c????????ff15', 8],
};
const MOUSE = /\x8b\x84\x24[\s\S]{4}\x8b[\xc8\xd0]\x81[\xe1\xe2]\xff\xff\x00\x00\xc1\xe8\x10\x89[\x0d\x15][\s\S]{4}\xa3[\s\S]{4}\xe8/g;

function findOne(txt, re) {
  re.lastIndex = 0; const hits = []; let m;
  while ((m = re.exec(txt)) !== null) { hits.push(m.index); re.lastIndex = m.index + 1; }
  return hits.length === 1 ? hits[0] : (hits.length ? -2 : -1);
}

/** The offsets of all hook places, or { error } */
function locate(buf) {
  const txt = buf.toString('latin1'), at = {};
  for (const [name, [pat, , skip]] of Object.entries(SITES)) {
    const p = findOne(txt, rx(pat));
    if (p < 0) return { error: `The code for "${name}" was ${p === -2 ? 'found more than once' : 'not found'} in this exe.` };
    at[name] = p + (skip || 0);
  }
  const m = findOne(txt, MOUSE);
  if (m < 0) return { error: `The mouse code was ${m === -2 ? 'found more than once' : 'not found'} in this exe.` };
  at.mouse = m;
  return { at };
}

// ------------------------------------------------------------ the PE file
const align = (v, a) => Math.ceil(v / a) * a;
function peInfo(buf) {
  if (buf.readUInt16LE(0) !== 0x5a4d) throw new Error('Not an exe file.');
  const pe = buf.readUInt32LE(0x3c);
  if (buf.readUInt32LE(pe) !== 0x4550) throw new Error('Not a PE file.');
  const n = buf.readUInt16LE(pe + 6), opt = pe + 24, optSize = buf.readUInt16LE(pe + 20);
  const secTable = opt + optSize;
  const sections = [];
  for (let i = 0; i < n; i++) {
    const o = secTable + i * 40;
    sections.push({ name: buf.toString('latin1', o, o + 8).replace(/\0.*$/, ''), vsize: buf.readUInt32LE(o + 8), va: buf.readUInt32LE(o + 12), rawSize: buf.readUInt32LE(o + 16), rawPtr: buf.readUInt32LE(o + 20), at: o });
  }
  return { pe, n, opt, secTable, sections, imageBase: buf.readUInt32LE(opt + 28), secAlign: buf.readUInt32LE(opt + 32), fileAlign: buf.readUInt32LE(opt + 36), sizeOfImage: buf.readUInt32LE(opt + 56) };
}

const DLL_NAME = 'cm3smooth.dll', DLL_FUNC = 'SmoothBlt';
/** the address (VA) of the import slot of a kernel32 function, or 0 */
function importSlot(buf, info, name) {
  const rva2off = (rva) => { const s = info.sections.find((x) => rva >= x.va && rva < x.va + Math.max(x.vsize, x.rawSize)); return s ? rva - s.va + s.rawPtr : -1; };
  const dir = buf.readUInt32LE(info.opt + 96 + 8); // import directory RVA
  let o = rva2off(dir); if (o < 0) return 0;
  for (; buf.readUInt32LE(o + 12) !== 0; o += 20) {
    const dll = buf.toString('latin1', rva2off(buf.readUInt32LE(o + 12)), rva2off(buf.readUInt32LE(o + 12)) + 12).toLowerCase();
    if (!dll.startsWith('kernel32.dll')) continue;
    const thunk = buf.readUInt32LE(o) || buf.readUInt32LE(o + 16), iat = buf.readUInt32LE(o + 16);
    let t = rva2off(thunk);
    for (let i = 0; buf.readUInt32LE(t + i * 4) !== 0; i++) {
      const v = buf.readUInt32LE(t + i * 4); if (v & 0x80000000) continue;
      const n = rva2off(v + 2); if (buf.toString('latin1', n, n + name.length + 1) === name + '\0') return info.imageBase + iat + i * 4;
    }
  }
  return 0;
}

/** { width, height } when this exe has the patch, else null */
function read(buf) {
  let info; try { info = peInfo(buf); } catch (e) { return null; }
  const s = info.sections.find((x) => x.name === SECTION);
  if (!s || s.rawPtr + 16 > buf.length || buf.readUInt32LE(s.rawPtr) !== MAGIC) return null;
  return { width: buf.readUInt32LE(s.rawPtr + 4), height: buf.readUInt32LE(s.rawPtr + 8), smooth: buf.readUInt32LE(s.rawPtr + 12) >= 2, filter: buf.readUInt32LE(s.rawPtr + 12) >= 2 ? buf.readUInt32LE(s.rawPtr + 12) - 2 : -1, originalSize: buf.readUInt32LE(s.rawPtr + 16) };
}

function plan(width, height) {
  width = Math.round(width); height = Math.round(height);
  if (!(width >= MIN[0] && height >= MIN[1] && width <= MAX && height <= MAX)) throw new Error(`The resolution must be at least ${MIN[0]}x${MIN[1]} and at most ${MAX}x${MAX}.`);
  const S = Math.floor(Math.min(width / SRC_W, height / SRC_H) * 65536);
  const sw = Math.floor((SRC_W * S) / 65536), sh = Math.floor((SRC_H * S) / 65536);
  return { width, height, S, INV: Math.floor(4294967296 / S), OX: Math.floor((width - sw) / 2), OY: Math.floor((height - sh) / 2) };
}

const hx = (h) => Buffer.from(h, 'hex');
function fill(buf, params, values) { // params: name -> [offsets]
  for (const [name, offs] of Object.entries(params || {})) for (const o of offs) buf.writeUInt32LE(values[name] >>> 0, o);
}

/**
 * The exe with the resolution patch: the new section is added and the hook places jump into it.
 * `u8` must be an exe without this patch.
 */
function apply(buf, width, height, smoothArg) {
  // smoothArg: false = plain stretch, true = bilinear, a number 0..5 = that scaling filter of cm3smooth.dll
  const filter = smoothArg === true ? 0 : (typeof smoothArg === 'number' && smoothArg >= 0 && smoothArg <= 5 ? smoothArg : -1), smooth = filter >= 0;
  if (read(buf)) throw new Error('This exe already has a resolution patch: start from the untouched original.');
  const loc = locate(buf); if (loc.error) throw new Error(loc.error);
  const at = loc.at, p = plan(width, height);
  const info = peInfo(buf);
  if (info.n >= 12) throw new Error('No room for a new section.');
  const last = info.sections.reduce((a, s) => (s.va > a.va ? s : a), info.sections[0]);
  const lastRaw = info.sections.reduce((a, s) => Math.max(a, s.rawPtr + s.rawSize), 0);
  if (info.secTable + (info.n + 1) * 40 > Math.min(...info.sections.map((s) => s.rawPtr).filter((x) => x > 0))) throw new Error('No room for a new section header.');
  const secVA = align(last.va + Math.max(last.vsize, last.rawSize), info.secAlign);
  const base = info.imageBase;

  // ---- the code, laid out one after the other
  const parts = []; let size = 0x20;
  const place = (name, bytes) => { size = align(size, 16); parts.push({ name, off: size, bytes }); size += bytes.length; };
  const va = (name) => base + secVA + parts.find((x) => x.name === name).off;
  const siteVA = (name) => base + at[name];
  const vals = { OX: p.OX, OY: p.OY, S: p.S, INV: p.INV, W: p.width, H: p.height, W0: SRC_W, H0: SRC_H };

  const orig = (name) => Buffer.from(buf.subarray(at[name], at[name] + SITES[name][1]));
  const split = (name) => {
    const c = caves[name], pre = hx(c.pre), post = hx(c.post);
    fill(pre, c.ppre, vals);
    const b = Buffer.concat([pre, orig(name), post]);
    fill(b.subarray(pre.length + orig(name).length), c.ppost, { RET: siteVA(name) + SITES[name][1] });
    return b;
  };
  const whole = (name, ret, extra) => {
    const c = caves[name], b = hx(c.hex); fill(b, c.params, { ...vals, RET: ret, ...extra }); return b;
  };
  // the mouse: the game's own first instruction (load of lParam), then the scaled coordinates
  const m = at.mouse, mouseLen = 29;
  const xg = buf.readUInt32LE(m + 7 + 2 + 6 + 3 + 2), yg = buf.readUInt32LE(m + 7 + 2 + 6 + 3 + 6 + 1);
  const mouseCave = Buffer.concat([buf.subarray(m, m + 7), whole('mouse', base + m + mouseLen, { X: xg, Y: yg })]);
  // the ret of the BltFast place: the target of the jmp that follows the call
  const bf = at.bltfast, bfRet = base + bf + 8 + buf.readInt32LE(bf + 4);

  place('win1', split('win1'));
  place('win2', split('win2'));
  place('togend', split('togend'));
  place('fsmode', whole('fsmode', siteVA('fsmode') + 6));
  let sm = {};
  if (smooth) {
    const lla = importSlot(buf, info, 'LoadLibraryA'), gpa = importSlot(buf, info, 'GetProcAddress');
    if (!lla || !gpa) throw new Error('This exe does not import LoadLibraryA / GetProcAddress, so Smooth Scaling cannot be added.');
    const data = Buffer.alloc(32); data.write(DLL_NAME + '\0', 4, 'latin1'); data.write(DLL_FUNC + '\0', 4 + DLL_NAME.length + 1, 'latin1');
    place('smdata', data);
    const d = va('smdata');
    sm = { SM: d, N1: d + 4, N2: d + 4 + DLL_NAME.length + 1, LLA: lla, GPA: gpa };
  }
  place('blt', whole(smooth ? 'blt_s' : 'blt', siteVA('blt') + 11, sm));
  place('bltfast', whole(smooth ? 'bltfast_s' : 'bltfast', bfRet, sm));
  place('brush', whole('brush', siteVA('brush') + 8));
  place('mouse', mouseCave);

  const sec = Buffer.alloc(align(size, info.fileAlign));
  sec.writeUInt32LE(MAGIC, 0); sec.writeUInt32LE(p.width, 4); sec.writeUInt32LE(p.height, 8); sec.writeUInt32LE(smooth ? 2 + filter : 1, 12); sec.writeUInt32LE(buf.length, 16);
  for (const x of parts) x.bytes.copy(sec, x.off);

  // ---- the new exe
  const rawPtr = align(Math.max(buf.length, lastRaw), info.fileAlign);
  const out = Buffer.concat([buf, Buffer.alloc(rawPtr - buf.length), sec]);
  const hdr = info.secTable + info.n * 40;
  out.fill(0, hdr, hdr + 40);
  out.write(SECTION, hdr, 'latin1');
  out.writeUInt32LE(size, hdr + 8); out.writeUInt32LE(secVA, hdr + 12);
  out.writeUInt32LE(sec.length, hdr + 16); out.writeUInt32LE(rawPtr, hdr + 20);
  out.writeUInt32LE(0xe0000060, hdr + 36);
  out.writeUInt16LE(info.n + 1, info.pe + 6);
  out.writeUInt32LE(secVA + align(size, info.secAlign), info.opt + 56);

  // ---- the hooks: jmp cave + nops
  const hook = (name, atOff, len) => {
    const target = va(name), from = base + atOff + 5;
    out[atOff] = 0xe9; out.writeInt32LE(target - from, atOff + 1);
    for (let i = 5; i < len; i++) out[atOff + i] = 0x90;
  };
  for (const name of ['win1', 'win2', 'togend', 'fsmode', 'blt', 'bltfast', 'brush']) hook(name, at[name], SITES[name][1]);
  hook('mouse', at.mouse, mouseLen);
  // the second place that loads the window size in ebp/ebx (the switch between window and full screen): inline, no cave
  const t = at.toggle;
  out[t] = 0xbd; out.writeUInt32LE(p.height, t + 1); out[t + 5] = 0xbb; out.writeUInt32LE(p.width, t + 6);
  for (let i = 10; i < 14; i++) out[t + i] = 0x90;
  return { buf: out, plan: p, sectionVA: secVA, sectionSize: size, hooks: { ...at } };
}

module.exports = { DLL_NAME, apply, read, locate, plan, SECTION, MIN, MAX, SRC_W, SRC_H };
