'use strict';
// Idle sensitivity for 00/01 - the way Nick+Co's cm0001_381_NoCD_ColorAttribs_IdleSensitivity.exe does it, with the
// addresses of the code found by byte patterns so that it can be used for the other build of the game too.
//   H1  the loop that waits for the next input: `... 33 db` becomes a call that sleeps 85 ms (and does `xor ebx,ebx`)
//   H2  another wait loop: the `movsx` pair becomes a jump to a stub that sleeps first
//   H3  the clock: the call after the speed code goes through a counter that sleeps 1 ms every 33rd call
// Sleep() is found at run time (GetModuleHandleA + GetProcAddress), so no new import is needed.
const E = (off, old, nw, label) => ({ off, old: Buffer.from(old), nw: Buffer.from(nw), label });
const BASE = 0x400000;
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32LE(n | 0); return b; };

const H1 = /\x66\x85\xc9\x75\x07\x66\x8b\x0d([\s\S]{4})\x0f\xbf\xc9\x83\xc1\xfc\x83\xf9\x1b\x0f\x87([\s\S]{4})\x33\xdb/g;
const H2 = /\x66\x85\xc9\x75\x07\x66\x8b\x0d[\s\S]{4}\x66\x83\xf9\x1c\x74[\s\S]\x66\x83\xff\xff\x74[\s\S]\x0f\xbf\xc8\x0f\xbf\xd7/g;
const SPEED = /\x03\xc1\x57\x13\xd7\x68[\s\S]{4}\x52\x50\xe8([\s\S]{4})/g;

function unique(re, txt) {
  re.lastIndex = 0;
  const all = []; let m;
  while ((m = re.exec(txt)) !== null) all.push(m);
  return all.length === 1 ? all[0] : null;
}

function imports(buf) {
  // IAT slots of GetModuleHandleA / GetProcAddress, from the import table
  const pe = buf.readUInt32LE(0x3c);
  const nsec = buf.readUInt16LE(pe + 6), optSize = buf.readUInt16LE(pe + 20);
  const imp = buf.readUInt32LE(pe + 24 + 104);           // import directory RVA
  const secs = [];
  for (let i = 0; i < nsec; i++) { const s = pe + 24 + optSize + i * 40; secs.push({ va: buf.readUInt32LE(s + 12), raw: buf.readUInt32LE(s + 20), size: buf.readUInt32LE(s + 16) }); }
  const off = (rva) => { for (const s of secs) if (rva >= s.va && rva < s.va + s.size) return rva - s.va + s.raw; return -1; };
  const out = {};
  for (let d = off(imp); buf.readUInt32LE(d + 12) !== 0; d += 20) {
    const first = buf.readUInt32LE(d + 16);              // FirstThunk (the IAT)
    let t = buf.readUInt32LE(d) || first;                // OriginalFirstThunk
    for (let k = 0; ; k++) {
      const e = buf.readUInt32LE(off(t) + k * 4);
      if (!e) break;
      if (e & 0x80000000) continue;
      const o = off(e); const name = buf.toString('latin1', o + 2, buf.indexOf(0, o + 2));
      if (name === 'GetModuleHandleA' || name === 'GetProcAddress') out[name] = BASE + first + k * 4;
    }
  }
  return out;
}

// p = { cave: file offset of the block, counter: VA, cache: VA, kernelVa: VA of the text "KERNEL32" or null (then it is put in the block) }
function plan(buf, p) {
  const txt = buf.toString('latin1');
  const h1 = unique(H1, txt), h2 = unique(H2, txt), sp = unique(SPEED, txt);
  if (buf.subarray(p.cave, p.cave + 2).equals(Buffer.from([0x60, 0x68])) && buf.toString('latin1', p.cave + 0x2c, p.cave + 0x31) === 'Sleep') return { edits: [] }; // already in
  if (!h1 || !h2 || !sp) return { edits: [], error: 'The waiting loops of the game were not found in this build.' };
  const iat = imports(buf);
  if (!iat.GetModuleHandleA || !iat.GetProcAddress) return { edits: [], error: 'GetModuleHandleA / GetProcAddress are not imported by this exe.' };
  const va = (o) => BASE + o;
  const A = p.cave, SL = A + 0x2c, C = A + 0x32, D = A + 0x50, B = A + 0x60, EE = A + 0x9b, K = A + 0xb0;
  const kernel = p.kernelVa || va(K);
  const bytes = {};
  const put = (o, parts) => { bytes[o] = Buffer.concat(parts.map(x => (Buffer.isBuffer(x) ? x : Buffer.from(x)))); };
  const rel = (from, to) => i32(to - from);                        // from = the offset after the rel32
  // A: Sleep(arg) through GetProcAddress
  put(A, [[0x60, 0x68], u32(kernel), [0xff, 0x15], u32(iat.GetModuleHandleA), [0x85, 0xc0, 0x74, 0x17, 0x68], u32(va(SL)), [0x50, 0xff, 0x15],
    u32(iat.GetProcAddress), [0x85, 0xc0, 0x74, 0x07, 0xff, 0x74, 0x24, 0x24, 0x90, 0xff, 0xd0, 0x61, 0xc2, 0x04, 0x00, 0x90]]);
  put(SL, [Buffer.from('Sleep\0')]);
  const target = sp.index + 13 + 4 + Buffer.from(sp[1],'latin1').readInt32LE(0);          // the call the clock made before
  // the rel32 of the first call inside C is relative to the end of that call (C + 0x17 + 5 ... computed below)
  const cBytes = Buffer.concat([Buffer.from([0xfe, 0x0d]), u32(p.counter), Buffer.from([0x75, 0x0e, 0xc6, 0x05]), u32(p.counter), Buffer.from([0x21, 0x6a, 0x01, 0xe8]), Buffer.alloc(4), Buffer.from([0xe9]), Buffer.alloc(4), Buffer.from([0x90, 0x90, 0x90])]);
  cBytes.writeInt32LE(B - (C + 0x16), 0x12);                // call B ; the call starts at C+0x11, its rel32 at C+0x12, ends at C+0x16
  cBytes.writeInt32LE(target - (C + 0x1b), 0x17);                    // jmp target ; rel32 at C+0x17, ends at C+0x1b
  bytes[C] = cBytes;
  // D: Sleep(85) ; xor ebx,ebx ; ret
  const dBytes = Buffer.concat([Buffer.from([0x6a, 0x55, 0x90, 0x90, 0x90, 0xe8]), Buffer.alloc(4), Buffer.from([0x33, 0xdb, 0xc3])]);
  dBytes.writeInt32LE(A - (D + 10), 6); bytes[D] = dBytes;
  // B: Sleep(arg) with the address of Sleep kept in a variable
  const bBytes = Buffer.concat([Buffer.from([0x60, 0xa1]), u32(p.cache), Buffer.from([0x85, 0xc0, 0x75, 0x24, 0x68]), u32(kernel), Buffer.from([0xff, 0x15]), u32(iat.GetModuleHandleA),
    Buffer.from([0x85, 0xc0, 0x74, 0x1b, 0x68]), u32(va(SL)), Buffer.from([0x50, 0xff, 0x15]), u32(iat.GetProcAddress), Buffer.from([0x85, 0xc0, 0x74, 0x0b, 0xa3]), u32(p.cache),
    Buffer.from([0xff, 0x74, 0x24, 0x24, 0xff, 0xd0, 0x61, 0xc2, 0x04, 0x00])]);
  bytes[B] = bBytes;
  // E: for H2 : Sleep(85) then the two movsx and back
  const h2End = h2.index + h2[0].length;
  const eBytes = Buffer.concat([Buffer.from([0xe8]), Buffer.alloc(4), Buffer.from([0x0f, 0xbf, 0xc8, 0x0f, 0xbf, 0xd7, 0xe9]), Buffer.alloc(4), Buffer.from([0x90])]);
  eBytes.writeInt32LE(D - (EE + 5), 1); eBytes.writeInt32LE(h2End - (EE + 16), 12); bytes[EE] = eBytes;
  if (!p.kernelVa) bytes[K] = Buffer.from('KERNEL32\0');

  const edits = [];
  // H1
  const h1o = h1.index;
  const h1new = Buffer.concat([Buffer.from([0x85, 0xc9, 0x75, 0x07, 0x66, 0x8b, 0x0d]), Buffer.from(h1[1], 'latin1'), Buffer.from([0x83, 0xc1, 0xfc, 0x83, 0xf9, 0x1b, 0x0f, 0x87]),
    i32(Buffer.from(h1[2], 'latin1').readInt32LE(0) + 4), Buffer.from([0xe8]), Buffer.alloc(4), Buffer.from([0x90])]);
  h1new.writeInt32LE(D - (h1o + 28), 24);                         // call D ; starts at h1o+23 (offset 23 in the new code), ends at +28
  edits.push(E(h1o, buf.subarray(h1o, h1o + 29), h1new, 'idle: input loop sleeps'));
  // H2
  edits.push(E(h2End - 6, buf.subarray(h2End - 6, h2End), Buffer.concat([Buffer.from([0xe9]), i32(EE - (h2End - 6 + 5)), Buffer.from([0x90])]), 'idle: second loop sleeps'));
  // H3
  const callRel = sp.index + 13;
  edits.push(E(callRel, buf.subarray(callRel, callRel + 4), i32(C - (callRel + 4)), 'idle: clock sleeps now and then'));
  for (const o of Object.keys(bytes).map(Number).sort((a, b) => a - b)) edits.push(E(o, buf.subarray(o, o + bytes[o].length), bytes[o], 'idle: code'));
  return { edits };
}

module.exports = { plan, imports };
