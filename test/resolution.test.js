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

test('fonts: originals of version 1.5 are put back', () => {
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fonts-'));
  fs.mkdirSync(path.join(tmp, 'Data'));
  const exe = path.join(tmp, 'cm9900.exe');
  assert.ok(!fonts.status(exe).sharpened);
  for (const f of fonts.FILES) { fs.writeFileSync(path.join(tmp, 'Data', f), 'new'); fs.writeFileSync(path.join(tmp, 'Data', f + '.orig'), 'old'); }
  assert.ok(fonts.status(exe).sharpened);
  fonts.restore(exe);
  assert.ok(!fonts.status(exe).sharpened);
  for (const f of fonts.FILES) assert.strictEqual(fs.readFileSync(path.join(tmp, 'Data', f), 'utf8'), 'old');
});

test('smooth scaling: flag is stored, section grows, 3 games', { skip }, () => {
  for (const f of ['cm3.exe', 'cm9900.exe', 'cm0001.exe']) {
    const b = fs.readFileSync(path.join(dir, f));
    const a = res.apply(b, 1600, 1200, false), s = res.apply(b, 1600, 1200, true);
    assert.strictEqual(res.read(a.buf).smooth, false);
    assert.strictEqual(res.read(s.buf).smooth, true);
    assert.ok(s.sectionSize > a.sectionSize);
    assert.strictEqual(core.status(s.buf).features.resolution.smooth, true);
  }
});

test('modern substitutes: 98/99 only, goes in and out', { skip }, () => {
  const src = new Uint8Array(fs.readFileSync(path.join(dir, 'cm3.exe')));
  assert.strictEqual(core.status(src).features.subs.state, 'off');
  const r = core.build(src, { subs: { named: 9, used: 5 } });
  const st = core.status(r.buf).features.subs;
  assert.deepStrictEqual([st.state, st.named, st.used], ['on', 9, 5]);
  assert.strictEqual(r.edits.filter((e) => e.feature === 'subs').length, 6);
  assert.ok(core.build(src, {}).buf.equals(Buffer.from(src)));
  for (const f of ['cm9900.exe', 'cm0001.exe']) assert.strictEqual(core.status(new Uint8Array(fs.readFileSync(path.join(dir, f)))).features.subs.state, 'unsupported');
});

test('scaling filters: the filter number is stored for 3 games and sizes down to 720x480', { skip }, () => {
  for (const f of ['cm3.exe', 'cm9900.exe', 'cm0001.exe']) {
    const b = fs.readFileSync(path.join(dir, f));
    for (let n = 0; n <= 5; n++) {
      const r = res.apply(b, 1280, 800, n);
      assert.strictEqual(res.read(r.buf).filter, n);
      assert.strictEqual(core.status(r.buf).features.resolution.filter, n);
    }
    assert.strictEqual(res.read(res.apply(b, 720, 480, 4).buf).width, 720);
    assert.strictEqual(res.read(res.apply(b, 1280, 800, false).buf).filter, -1);
  }
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'src', 'patcher-core', 'cm3smooth.dll')).indexOf('CM3FILTER=0') > 0);
});
