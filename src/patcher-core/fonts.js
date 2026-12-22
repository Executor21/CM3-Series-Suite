'use strict';
// Sharper text for a scaled picture (own code; the font format and the idea come from Scottapotamus' CM3 Utils).
// The fonts of all three games are the same seven files in the Data folder (arial_14, arial_16, arial_18, arial_narrow_10,
// arial_narrow_11, trade_cond_24_bold, trade_cond_28_bold). Format (little endian): int height; then for each character 0x20..0xFF:
// 4 ints (advance, width in bytes, two more) and width*height bytes with two 4 bit pixels each. The edges of the letters are soft
// (anti-aliased for 800x600) and a stretched picture makes them blurry: a contrast curve on the 4 bit values makes them harder, every
// width and offset stays, so the layout does not change. The originals are kept as <name>.orig and the new files are always made
// from them, so the strength can be changed or taken out again at any time.
const fs = require('fs');
const path = require('path');

const FILES = ['arial_14.fnt', 'arial_16.fnt', 'arial_18.fnt', 'arial_narrow_10.fnt', 'arial_narrow_11.fnt', 'trade_cond_24_bold.fnt', 'trade_cond_28_bold.fnt'];
const STRENGTHS = { medium: [0.20, 0.75], strong: [0.35, 0.65] };

function table(strength) {
  const [lo, hi] = STRENGTHS[strength];
  const t = new Uint8Array(16);
  for (let i = 0; i < 16; i++) t[i] = Math.round(Math.min(1, Math.max(0, (i / 15 - lo) / (hi - lo))) * 15);
  return t;
}

/** the converted bytes of one font file; throws when the file is not in the font format */
function convert(orig, strength) {
  const t = table(strength), out = Buffer.from(orig);
  if (out.length < 4) throw new Error('not a font file');
  const h = out.readInt32LE(0);
  if (h <= 0 || h > 200) throw new Error('not a font file');
  let p = 4;
  for (let c = 0x20; c < 0x100; c++) {
    if (p + 16 > out.length) throw new Error('not a font file');
    const w = out.readInt32LE(p + 4); p += 16;
    if (w < 0 || p + w * h > out.length) throw new Error('not a font file');
    for (let i = p; i < p + w * h; i++) out[i] = (t[out[i] >> 4] << 4) | t[out[i] & 15];
    p += w * h;
  }
  if (p !== out.length) throw new Error('not a font file');
  return out;
}

const dirOf = (exe) => path.join(path.dirname(exe), 'Data');
function status(exe) {
  const dir = dirOf(exe);
  const have = FILES.every((f) => fs.existsSync(path.join(dir, f)));
  return { available: have, sharpened: have && FILES.some((f) => fs.existsSync(path.join(dir, f + '.orig'))) };
}

/** strength: 'off' (puts the originals back), 'medium' or 'strong' */
function apply(exe, strength) {
  const dir = dirOf(exe);
  if (strength === 'off') {
    for (const f of FILES) {
      const p = path.join(dir, f), b = p + '.orig';
      if (!fs.existsSync(b)) continue;
      try { fs.chmodSync(p, 0o666); } catch (e) { /* ignore */ }
      fs.copyFileSync(b, p); fs.unlinkSync(b);
    }
    return;
  }
  if (!STRENGTHS[strength]) throw new Error('Unknown strength');
  const made = FILES.map((f) => { // everything is converted before a file is touched
    const p = path.join(dir, f), b = p + '.orig';
    if (!fs.existsSync(p)) throw new Error('The font file ' + f + ' is missing in ' + dir);
    return [p, b, convert(fs.readFileSync(fs.existsSync(b) ? b : p), strength)];
  });
  for (const [p, b, data] of made) {
    if (!fs.existsSync(b)) fs.copyFileSync(p, b);
    try { fs.chmodSync(p, 0o666); } catch (e) { /* ignore */ }
    fs.writeFileSync(p, data);
  }
}
module.exports = { FILES, status, apply, convert };
