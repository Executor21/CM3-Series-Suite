'use strict';
// CMOGP_DIR = a folder that holds cm3.exe, cm9900.exe, cm0001.exe (the originals); CM3SUITE_SAVES = a folder with 98-99/Data ... for the fonts
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const core = require('../src/patcher-core');
const res = require('../src/patcher-core/resolution');
const fonts = require('../src/patcher-core/fonts');
const dir = process.env.CMOGP_DIR;
const skip = !dir || !fs.existsSync(path.join(dir, 'cm3.exe'));
const EXES = ['cm3.exe', 'cm9900.exe', 'cm0001.exe'];

test('every hook place is found exactly once in the three games', { skip }, () => {
  for (const n of EXES) {
    const l = res.locate(fs.readFileSync(path.join(dir, n)));
    assert.ok(!l.error, n + ': ' + l.error);
    assert.strictEqual(Object.keys(l.at).length, 9);
  }
});

test('resolution: the patch is read back, all other patches keep their state, the game is still recognised', { skip }, () => {
  for (const [n, want] of [['cm3.exe', { nocd: true, idle: true, colours: true, closeX: true }], ['cm9900.exe', { nocd: true, idle: true, foreignLimit: true }], ['cm0001.exe', { nocd: true, idle: true, colours: true }]]) {
    const src = new Uint8Array(fs.readFileSync(path.join(dir, n)));
    const plain = core.build(src, want), withRes = core.build(src, { ...want, resolution: { width: 1280, height: 960 } });
    assert.deepStrictEqual(withRes.notes, []);
    const a = core.status(plain.buf), b = core.status(withRes.buf);
    assert.deepStrictEqual({ w: b.features.resolution.width, h: b.features.resolution.height, s: b.features.resolution.state }, { w: 1280, h: 960, s: 'on' });
    assert.strictEqual(b.game.id, a.game.id); assert.ok(b.build);
    for (const f of Object.keys(a.features)) if (f !== 'resolution') assert.strictEqual(b.features[f].state, a.features[f].state, n + ' ' + f);
    // starting from the untouched original again gives the same bytes (nothing depends on an earlier state)
    assert.ok(core.build(src, { ...want, resolution: { width: 1280, height: 960 } }).buf.equals(withRes.buf));
    // a second resolution on top of a patched exe is refused
    assert.ok(core.build(withRes.buf, { resolution: { width: 1024, height: 768 } }).notes.length === 1);
  }
});

test('resolution: the section is valid and the sizes are checked', { skip }, () => {
  const src = fs.readFileSync(path.join(dir, 'cm9900.exe'));
  const o = res.apply(src, 1920, 1080);
  const pe = o.buf.readUInt32LE(0x3c);
  assert.strictEqual(o.buf.readUInt16LE(pe + 6), 5);
  assert.strictEqual(o.buf.length % 0x1000, 0);
  assert.throws(() => res.apply(src, 320, 200)); assert.throws(() => res.apply(src, 8000, 6000));
  const p = res.plan(1920, 1080);
  assert.strictEqual(p.S, Math.floor(1.8 * 65536)); assert.strictEqual(p.OX, Math.floor((1920 - 1440) / 2)); assert.strictEqual(p.OY, 0);
});

test('button repeat fix in 99/00 goes in and out', { skip }, () => {
  const src = new Uint8Array(fs.readFileSync(path.join(dir, 'cm9900.exe')));
  assert.strictEqual(core.status(src).features.idle.state, 'off');
  const r = core.build(src, { idle: true });
  assert.strictEqual(core.status(r.buf).features.idle.state, 'on');
  assert.ok(core.build(src, {}).buf.equals(Buffer.from(src)));
});

const savesDir = process.env.CM3SUITE_SAVES;
test('fonts: all seven fonts of all three games convert and keep their size', { skip: !savesDir }, () => {
  for (const g of ['98-99', '99-00', '00-01']) for (const f of fonts.FILES) {
    const b = fs.readFileSync(path.join(savesDir, g, 'Data', f));
    for (const s of ['medium', 'strong']) assert.strictEqual(fonts.convert(b, s).length, b.length);
  }
});
test('fonts: apply and take out again', { skip: !savesDir }, () => {
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fonts-'));
  fs.mkdirSync(path.join(tmp, 'Data'));
  for (const f of fonts.FILES) fs.copyFileSync(path.join(savesDir, '99-00', 'Data', f), path.join(tmp, 'Data', f));
  const exe = path.join(tmp, 'cm9900.exe');
  fonts.apply(exe, 'medium'); assert.ok(fonts.status(exe).sharpened);
  assert.ok(!fs.readFileSync(path.join(tmp, 'Data', 'arial_14.fnt')).equals(fs.readFileSync(path.join(savesDir, '99-00', 'Data', 'arial_14.fnt'))));
  fonts.apply(exe, 'strong'); fonts.apply(exe, 'off');
  assert.ok(!fonts.status(exe).sharpened);
  for (const f of fonts.FILES) assert.ok(fs.readFileSync(path.join(tmp, 'Data', f)).equals(fs.readFileSync(path.join(savesDir, '99-00', 'Data', f))));
});
