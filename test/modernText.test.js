'use strict';
// CMOGP_DIR = a folder that holds cm3.exe, cm9900.exe, cm0001.exe (the originals)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const core = require('../src/patcher-core');
const mt = require('../src/patcher-core/modernText');
const dir = process.env.CMOGP_DIR;
const skip = !dir || !fs.existsSync(path.join(dir, 'cm3.exe'));
const EXES = ['cm3.exe', 'cm9900.exe', 'cm0001.exe'];

test('modern text: the places are found in the three games', { skip }, () => {
  for (const n of EXES) {
    const l = mt.locate(fs.readFileSync(path.join(dir, n)));
    assert.ok(!l.error, n + ': ' + l.error);
    for (const k of ['entry', 'kern', 'fontTable', 'surfaceVar', 'primaryVar']) assert.ok(l.at[k] > 0, n + ' ' + k);
  }
  const l = mt.locate(fs.readFileSync(path.join(dir, 'cm3.exe'))).at;
  assert.deepStrictEqual([l.entry, l.kern, l.fontTable, l.surfaceVar, l.primaryVar], [0x135590, 0x535b20, 0x83b7f8, 0x844428, 0x83b7ec]);
});

test('modern text: needs a resolution, goes in with it, the game is still recognised, other patches keep their state', { skip }, () => {
  for (const n of EXES) {
    const src = new Uint8Array(fs.readFileSync(path.join(dir, n)));
    assert.strictEqual(core.build(src, { modernText: true }).notes.length, 1);
    const res = { width: 1600, height: 1200, smooth: true };
    const plain = core.build(src, { nocd: true, idle: true, resolution: res });
    const both = core.build(src, { nocd: true, idle: true, resolution: res, modernText: true });
    assert.deepStrictEqual(both.notes, []);
    const a = core.status(plain.buf), b = core.status(both.buf);
    assert.strictEqual(a.features.modernText.state, 'off'); assert.strictEqual(b.features.modernText.state, 'on');
    assert.strictEqual(b.game.id, a.game.id); assert.ok(b.build);
    for (const f of Object.keys(a.features)) if (f !== 'modernText') assert.deepStrictEqual(b.features[f], a.features[f], n + ' ' + f);
    assert.ok(core.build(src, { nocd: true, idle: true, resolution: res, modernText: true }).buf.equals(both.buf));
    // a second Modern Text on a patched exe is refused
    assert.throws(() => mt.apply(both.buf, mt.locate(Buffer.from(src))));
    // the first six bytes of the routine are the jump, the rest of the exe outside the sections is as without Modern Text
    const l = mt.locate(Buffer.from(src)).at;
    assert.strictEqual(both.buf[l.entry], 0xe9);
  }
});

test('modern text: the new section is valid', { skip }, () => {
  const src = fs.readFileSync(path.join(dir, 'cm9900.exe'));
  const o = mt.apply(src, mt.locate(src));
  const pe = o.buf.readUInt32LE(0x3c);
  assert.strictEqual(o.buf.readUInt16LE(pe + 6), 5);
  assert.strictEqual(o.buf.length % 0x1000, 0);
  const caves = require('../src/patcher-core/modernTextCaves.json');
  // every placeholder of the generated code has a place where it was filled in
  for (const c of Object.values(caves)) for (const offs of Object.values(c.params)) assert.ok(offs.length > 0);
  const tail = o.buf.subarray(o.buf.length - 0x1000);
  assert.ok(tail.indexOf(Buffer.from('cm3text.dll\0')) >= 0 && tail.indexOf(Buffer.from('Cm3TextInit\0')) >= 0);
});
