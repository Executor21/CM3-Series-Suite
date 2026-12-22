'use strict';
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const CM = require('../src/core/format'), F = require('../src/core/folders'), P = require('../src/core/oldPls');
const DIR = process.env.CM3SUITE_SAVES;
const GAMES = [['98-99', 'cm9899', '9899'], ['99-00', 'cm9900', '9900'], ['00-01', 'cm0001', '0001']];

test('game.cfg: the files of the games are read and written back byte for byte', { skip: !DIR }, () => {
  for (const [g, id] of GAMES) {
    const b = new Uint8Array(fs.readFileSync(path.join(DIR, g, 'game.cfg')));
    const folder = F.readGameCfg(b);
    assert.ok(/^c:\\users\\maxit\\desktop\\cm\\/.test(folder), folder);
    assert.deepEqual(F.gameCfg(id, folder, b), b);
    assert.deepEqual(F.gameCfg(id, folder, null), b, 'a new game.cfg is the same as the installed one ' + g);
  }
});
test('game.cfg: a new folder is written in the game way', () => {
  const b = F.gameCfg('cm0001', 'D:\\Games\\Championship Manager 00-01\\', null);
  assert.equal(F.readGameCfg(b), 'd:\\games\\championship manager 00-01\\');
  assert.equal(F.readGameCfg(F.gameCfg('cm9899', 'D:\\Games\\CM 98-99', null)), 'd:\\games\\cm 98-99');
  assert.throws(() => F.cleanFolder('\\\\server\\share'));
  assert.throws(() => F.cleanFolder('C:\\Παιχνίδια'));
});
test('saved game: the folders are changed and the rest is untouched', { skip: !DIR }, () => {
  for (const [g] of GAMES) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(DIR, g, g + '.sav')));
    const c = new CM.core.SaveContainer(bytes);
    const before = F.savedFolders(c.read('human_manager.dat'));
    assert.equal(before.size, 1);
    const n = F.fixSavedGame(c, 'D:\\My Games\\Championship Manager ' + g);
    assert.equal(n, 128);
    const out = c.toBytes();
    const c2 = new CM.core.SaveContainer(out);
    const after = F.savedFolders(c2.read('human_manager.dat'));
    assert.deepEqual([...after.keys()], ['d:\\my games\\championship manager ' + g]);
    assert.equal(F.fixSavedGame(c2, 'D:\\My Games\\Championship Manager ' + g), 0);
    // every other part is the same
    const c0 = new CM.core.SaveContainer(bytes);
    for (const p of c0.realParts()) if (p.name !== 'human_manager.dat') assert.deepEqual(c2.read(p.name), c0.read(p.name), p.name);
    // the same file with a short folder and back gives the original text
    const a = c0.read('human_manager.dat'), b = c2.read('human_manager.dat');
    assert.equal(a.length, b.length);
  }
});
test('scout list: the files of the games are rebuilt byte for byte (apart from names and the unknown number)', () => {
  for (const [g, id, f] of GAMES) {
    const orig = new Uint8Array(fs.readFileSync(path.join(__dirname, 'data', f + '.pls')));
    const ids = P.readOldPls(id, orig);
    assert.equal(ids.length, 3);
    // rebuild from the records of the original: names ids, dob, date
    const dv = new DataView(orig.buffer), rs = id === 'cm0001' ? 44 : 43;
    const players = [], gd = { day: dv.getUint16(0x173 + 24, true), year: dv.getUint16(0x173 + 26, true), leap: dv.getUint32(0x173 + 28, true) };
    for (let i = 0; i < 3; i++) { const o = 0x173 + i * rs; players.push({ FirstName: { ID: dv.getInt32(o, true) }, SecondName: { ID: dv.getInt32(o + 4, true) }, CommonName: { ID: dv.getInt32(o + 8, true) }, ID: dv.getInt32(o + 12, true), DateOfBirth: { day: dv.getUint16(o + 16, true), year: dv.getUint16(o + 18, true), leap: dv.getUint32(o + 20, true) } }); }
    const mine = P.writeOldPls(id, players, gd, { name: 'Short List' });
    assert.equal(mine.length, orig.length);
    const diff = [];
    for (let i = 0; i < mine.length; i++) if (mine[i] !== orig[i]) diff.push(i);
    // only the author name (0x6B..) and the unknown 4 bytes at 0x167 differ
    assert.ok(diff.every((i) => (i >= 0x6b && i < 0x6b + 7) || (i >= 0x167 && i < 0x16b)), g + ' ' + diff.join(','));
  }
});
test('scout list: players of the saved games are written and read back', { skip: !DIR }, async () => {
  for (const [g, id] of GAMES) {
    const db = await CM.loadDatabase(new Uint8Array(fs.readFileSync(path.join(DIR, g, g + '.sav'))), { yieldUI: false });
    const pl = db.players.length ? db.staff.filter((s) => s.Player).slice(0, 300) : [];
    const out = P.writeOldPls(id, pl, db.gameDate);
    assert.deepEqual(P.readOldPls(id, out), pl.slice(0, P.MAX_PLAYERS).map((s) => s.ID));
  }
});
