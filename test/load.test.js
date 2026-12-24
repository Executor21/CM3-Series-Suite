'use strict';
// Loads a saved game of each game (CM3SUITE_SAVES = a folder with 98-99/98-99.sav, 99-00/99-00.sav, 00-01/00-01.sav) and checks it
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/core');
const dir = process.env.CM3SUITE_SAVES;
const CASES = [['98-99', 'cm9899', 3356, 1998], ['99-00', 'cm9900', 6097, 1999], ['00-01', 'cm0001', 2601, 2000]];
for (const [g, id, players, year] of CASES) {
  test(`loads ${g}`, { skip: !dir }, async () => {
    const db = await core.loadDatabase(new Uint8Array(fs.readFileSync(path.join(dir, g, g + '.sav'))), { yieldUI: false });
    assert.equal(db.game, id);
    assert.equal(db.players.length, players);
    assert.equal(db.gameDate.year, year);
    assert.ok(db.contracts.length > 1000);
    const ages = db.staff.filter((s) => s.Player).map((s) => year - s.DateOfBirth.year);
    assert.ok(ages.filter((a) => a >= 15 && a <= 40).length / ages.length > 0.95);
    for (const p of db.players) for (const k of core.relativeOf(db.gameInfo)) assert.ok(p[k] >= 1 && p[k] <= 20);
  });
}
test('rating formula is the game formula and rawForRating inverts it', () => {
  assert.equal(core.ratingFromRaw(0, 100), 13);
  for (const r of [3, 10, 15, 19]) {
    const raw = core.rawForRating('Passing', r, { Goalkeeper: 1, CurrentAbility: 120 });
    assert.equal(core.ratingFromRaw(raw, 120), r);
  }
});
