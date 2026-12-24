'use strict';
// node --test test/   with CMOGP_DIR = a folder that holds cm3.exe, cm9900.exe, cm0001.exe (the originals)
// and optionally the community exes (CMOGP_TRUTH = folder with the files named in TRUTH below)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const core = require('../src/patcher-core');

const dir = process.env.CMOGP_DIR;
const truthDir = process.env.CMOGP_TRUTH;
const load = (n) => new Uint8Array(fs.readFileSync(path.join(dir, n)));
const skip = !dir || !fs.existsSync(path.join(dir, 'cm3.exe'));

test('the three originals are recognised', { skip }, () => {
  for (const [n, id] of [['cm3.exe', '9899'], ['cm9900.exe', '9900'], ['cm0001.exe', '0001']]) {
    const st = core.status(load(n));
    assert.strictEqual(st.game.id, id); assert.ok(st.original && st.build);
    assert.strictEqual(st.features.nocd.state, 'off'); assert.strictEqual(st.features.colours.state, 'off');
  }
});

// community exes: every byte must be the same (the listed offsets are known differences of the community exe)
const TRUTH = [
  ['cm3.exe', '98_cm3NoCD_Coloured_2xSpeed.exe', { speed: 5000, nocd: true, colours: true, registry: true }, [0x377e70]],
  ['cm9900.exe', '99_cm9900NoCD.exe', { nocd: true, registry: true }, []],
  ['cm0001.exe', '01_389_NoCD_ColorAttribs.exe', { nocd: true, colours: true }, [0x4ecf8e]],
  ['cm3.exe', '98_nick_idle_colors_nocd_noworkpermits.exe', { nocd: true, colours: true, idle: true, workPermits: true, registry: true },
    [0x377e70, 0x2a3830, 0x2a3831, 0x2a3832, 0x2a3833, 0x2a3834, 0x2a5a8f, 0x2a5a90, 0x2a5a91, 0x2a5a92, 0x2a5a93]],
];
for (const [orig, truth, want, allowed] of TRUTH) {
  test('same bytes as ' + truth, { skip: skip || !truthDir || !fs.existsSync(path.join(truthDir, truth)) }, () => {
    const r = core.build(load(orig), want);
    assert.deepStrictEqual(r.notes, []);
    const t = fs.readFileSync(path.join(truthDir, truth));
    assert.strictEqual(r.buf.length, t.length);
    const diff = []; for (let i = 0; i < t.length; i++) if (r.buf[i] !== t[i]) diff.push(i);
    assert.deepStrictEqual(diff.filter(i => !allowed.includes(i)), []);
  });
}

test('every feature can be built from the original and reads back as on', { skip }, () => {
  for (const n of ['cm3.exe', 'cm9900.exe', 'cm0001.exe']) {
    const all = { speed: 2500, nocd: true, colours: true, idle: true, registry: true, workPermits: true, foreignLimit: true };
    const r = core.build(load(n), all);
    const st = core.status(new Uint8Array(r.buf));
    assert.strictEqual(st.features.speed.value, 2500);
    for (const f of ['nocd', 'colours', 'registry']) assert.strictEqual(st.features[f].state, 'on', n + ' ' + f);
    for (const f of ['idle', 'workPermits', 'foreignLimit']) assert.strictEqual(st.features[f].state, (n === "cm3.exe" || f === "foreignLimit" || f === "idle") ? 'on' : 'unsupported', n + ' ' + f);
    // applying again on the patched exe changes nothing
    const again = core.build(new Uint8Array(r.buf), { nocd: false, colours: true, registry: true });
    assert.ok(Buffer.from(r.buf).equals(again.buf));
  }
});

test('only the stub bytes are new: no edit touches the code outside its site', { skip }, () => {
  const r = core.build(load('cm9900.exe'), { colours: true });
  assert.strictEqual(r.edits.length, 2);
  assert.ok(r.edits.every(e => e.off === 0x362f7d || e.off >= 0x42e4b5));
});

test('00/01 idle plan reproduces Nick+Co build 381 idle exe byte for byte', { skip: !process.env.CMOGP_NICK }, () => {
  const fs = require('fs'), path = require('path');
  const base = fs.readFileSync(path.join(process.env.CMOGP_NICK, 'cm0001_381_NoCD_ColorAttribs', 'cm0001.exe'));
  const truth = fs.readFileSync(path.join(process.env.CMOGP_NICK, 'cm0001_381_NoCD_ColorAttribs_IdleSensitivity', 'cm0001.exe'));
  const r = require('../src/patcher-core/idle01').plan(base, { cave: 0x4e6b20, counter: 0x961f41, cache: 0xa36701, kernelVa: 0x8f098c });
  const out = Buffer.from(base);
  for (const e of r.edits) e.nw.copy(out, e.off);
  assert.ok(out.equals(truth));
});

test('tactics: 01/02 -> 99/00 -> 01/02 and the structure of a real 99/00 tactic', { skip: !process.env.CMOGP_TCT }, () => {
  const fs = require('fs'), path = require('path'), tct = require('../src/patcher-core/tct');
  const d = process.env.CMOGP_TCT;
  const a = fs.readFileSync(path.join(d, '31962baf-4-1-2-1-2.tct')), b = fs.readFileSync(path.join(d, 'dfc94427-IodineCF.tct'));
  const down = tct.convert(b, '9900');
  assert.strictEqual(down.buf.length, a.length);
  assert.strictEqual(down.buf.readUInt32LE(0), a.readUInt32LE(0));
  assert.ok(down.buf.subarray(0x139, 0x139 + 200).equals(b.subarray(0x139, 0x139 + 200)));
  assert.ok(tct.convert(a, '0102').buf.length === 1476 && tct.convert(tct.convert(a, '0102').buf, '9900').buf.equals(a));
  assert.ok(tct.convert(Buffer.alloc(10), '9900').error);
});

test('tactics: a file saved by 98/99 has no end marker and is converted like the others', () => {
  const tct = require('../src/patcher-core/tct');
  const whole = Buffer.alloc(1432); for (let i = 4; i < 1428; i++) whole[i] = i * 7 & 0xff;
  whole.writeUInt32LE(tct.V5C, 0); Buffer.from([0xf2, 0xff, 0xff, 0xf2]).copy(whole, 1428);
  const short = whole.subarray(0, 1428);
  const to99 = tct.convert(short, '9900');
  assert.ok(to99.buf.equals(whole) && !to99.same);
  assert.ok(tct.convert(short, '9899').same && tct.convert(short, '9899').buf.equals(short));
  assert.ok(tct.convert(short, '0102').buf.equals(tct.convert(whole, '0102').buf));
  assert.strictEqual(tct.convert(short, '0102').buf.length, 1476);
  assert.ok(tct.convert(whole.subarray(0, 1427), '0102').error);
});

// ---- Close With The X Button
{
  const test2 = require('node:test'), assert2 = require('node:assert/strict'), fs2 = require('node:fs'), path2 = require('node:path');
  const P2 = require('../src/patcher-core'), dir2 = process.env.CMOGP_DIR;
  test2('close with the X button: 8 bytes of the window procedure become push 0 + call ExitProcess, and it can be built again', { skip: !dir2 }, () => {
    for (const [f, off, slot] of [['cm3.exe', 0x1a2008, 0x778158], ['cm9900.exe', 0x1ec758, 0x82f158], ['cm0001.exe', 0x23c57b, 0x8ed160]]) {
      const src = fs2.readFileSync(path2.join(dir2, f));
      const r = P2.build(src, { closeX: true });
      assert2.equal(r.edits.length, 1);
      assert2.equal(r.edits[0].off, off);
      assert2.equal(r.buf.subarray(off, off + 4).toString('hex'), '6a00ff15');
      assert2.equal(r.buf.readUInt32LE(off + 4), slot);
      let diff = 0; for (let i = 0; i < src.length; i++) if (src[i] !== r.buf[i]) diff++;
      assert2.ok(diff <= 8);
      assert2.equal(P2.status(r.buf).features.closeX.state, 'on');
      assert2.equal(P2.build(r.buf, { closeX: true }).edits.length, 0);
      // together with the other patches
      const all = P2.build(src, { closeX: true, nocd: true, speed: 5000, registry: true });
      assert2.equal(all.notes.length, 0);
      assert2.equal(P2.status(all.buf).features.closeX.state, 'on');
    }
  });
}

test('foreign player limit: the rule function is found and patched in all three games', { skip }, () => {
  for (const n of ['cm3.exe', 'cm9900.exe', 'cm0001.exe']) {
    const u = load(n);
    assert.strictEqual(core.status(u).features.foreignLimit.state, 'off', n);
    const r = core.build(u, { foreignLimit: true });
    assert.strictEqual(r.edits.filter(e => e.feature === 'foreignLimit').length, 1, n);
    assert.strictEqual(core.status(r.buf).features.foreignLimit.state, 'on', n);
    assert.ok(r.buf.includes(Buffer.from('595e83c42cc20800', 'hex')), n);
  }
});
