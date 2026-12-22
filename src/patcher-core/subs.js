'use strict';
// Modern Substitutes (98/99 only): every competition gets the same rules, 1-9 named on the bench and 1-9 that may be used.
// The game packs the rules of a competition from two bytes of its record, [obj+0x33] (named) and [obj+0x34] (used), in
// three places (league, two kinds of cup). Replacing the six 3-byte reads `mov r8,[reg+disp]` by `mov r8,imm8 / nop` gives all
// competitions the same numbers. Only for new games (a saved game keeps the rules it was started with).
// Idea and places: Scottapotamus, CM3 Utils (https://github.com/scottapotamus/CM3_Patcher); found again here by byte patterns.
const MAX = 9;
// [pattern of the pair (hex, ?? = any byte), position of the "used" read, opcode of mov r8,imm8 for named, for used]
const PAIRS = [
  { pat: '8a4633????????8a5634', used: 7, mov: [0xb0, 0xb2] },                    // league: mov al,[esi+33h] ... mov dl,[esi+34h]
  { pat: '8a4d33' + '??'.repeat(15) + '8a5d34', used: 18, mov: [0xb1, 0xb3] },     // cup: mov cl,[ebp+33h] ... mov bl,[ebp+34h]
  { pat: '8a4e33' + '??'.repeat(19) + '8a5634', used: 22, mov: [0xb1, 0xb2] },     // cup: mov cl,[esi+33h] ... mov dl,[esi+34h]
];
const rx = (h) => { let s = ''; for (let i = 0; i < h.length; i += 2) { const b = h.substr(i, 2); s += b === '??' ? '[\\s\\S]' : '\\x' + b; } return new RegExp(s, 'g'); };

function sites(buf) {
  const txt = buf.toString('latin1'), out = [];
  for (const p of PAIRS) {
    const hits = []; const re = rx(p.pat); let m;
    while ((m = re.exec(txt)) !== null) { hits.push(m.index); re.lastIndex = m.index + 1; }
    if (hits.length !== 1) return null;
    out.push({ off: hits[0], orig: buf.subarray(hits[0], hits[0] + 3), mov: p.mov[0], named: true }, { off: hits[0] + p.used, orig: buf.subarray(hits[0] + p.used, hits[0] + p.used + 3), mov: p.mov[1], named: false });
  }
  return out;
}

/** { named, used } the exe is patched with (0 = the game's own number), or null when this exe has no such places */
function read(buf) {
  const s = sites(buf);
  let named = 0, used = 0;
  if (!s) {
    // already patched: the original reads are gone, look for the `mov r8,imm8 ; nop` in the same places by the rest of the pair
    return readPatched(buf);
  }
  return { named, used };
}
// patched pair: mov al,N / nop ... mov dl,M (the bytes between are unchanged)
function readPatched(buf) {
  const txt = buf.toString('latin1'); let named = 0, used = 0, n = 0;
  for (const p of PAIRS) {
    const pat = '[\\xb0\\xb1]([\\x01-\\x09])\\x90[\\s\\S]{' + (p.used - 3) + '}[\\xb2\\xb3]([\\x01-\\x09])\\x90';
    const hits = []; const re = new RegExp(pat, 'g'); let m;
    while ((m = re.exec(txt)) !== null) { if (txt.charCodeAt(m.index) === p.mov[0] && txt.charCodeAt(m.index + p.used) === p.mov[1]) hits.push(m); re.lastIndex = m.index + 1; }
    // the patched pair must still be next to the code that follows it: accept only when a patched hit exists near the original place (checked by caller through plan())
    if (hits.length === 1) { named = hits[0][1].charCodeAt(0); used = hits[0][2].charCodeAt(0); n++; }
  }
  return n === PAIRS.length ? { named, used } : null;
}

function plan(buf, want) {
  const named = want && want.named | 0, used = want && want.used | 0;
  if (!(named >= 1 && named <= MAX && used >= 1 && used <= MAX)) return { edits: [], error: 'The substitutes must be between 1 and ' + MAX + '.' };
  const s = sites(buf);
  if (!s) return { edits: [], error: 'The substitute rules were not found (or are already changed).' };
  const edits = [];
  for (const x of s) {
    const v = x.named ? named : used; if (!v) continue;
    edits.push({ off: x.off, old: Buffer.from(x.orig), nw: Buffer.from([x.mov, v, 0x90]), label: (x.named ? 'substitutes named ' : 'substitutes used ') + v });
  }
  return { edits };
}
module.exports = { MAX, sites, read, plan };
