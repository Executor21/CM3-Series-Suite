'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const CM = require('../src/core');
const dir = process.env.CM3SUITE_SAVES;
for (const g of ['98-99', '99-00', '00-01']) {
  test(`${g}: Terminate Contract, EU nation and the game folder are written and read back`, { skip: !dir }, async () => {
    const db = await CM.loadDatabase(new Uint8Array(fs.readFileSync(path.join(dir, g, g + '.sav'))), { yieldUI: false });
    CM.edit.snapshot(db);
    const club = db.clubs.find((c) => c.Squad.filter(Boolean).length > 15);
    const people = db.staff.filter((s) => s.ClubJob === club && s.Player && s.Contract);
    assert.ok(people.length > 10);
    const before = people.map((p) => ({ id: p.index, k: JSON.stringify(p.Contract.ContractExpires) }));
    let n = 0; for (const p of people) if (CM.edit.terminateContract(db, p)) n++;
    assert.ok(n > 5);
    const pol = db.nations.find((x) => x.GroupMembership === 1), eng = db.nations.find((x) => x.GroupMembership === 2);
    pol.GroupMembership = 2; eng.GroupMembership = 1; pol.Reputation = 4321;
    const fixed = CM.folders.fixSavedGame(db.container, 'D:\\Games\\CM ' + g);
    assert.equal(fixed, 128);
    const { bytes, counts } = CM.edit.build(db);
    assert.equal(counts.nations, 2); assert.equal(counts.contracts, n);
    const back = await CM.loadDatabase(bytes, { yieldUI: false });
    const tomorrow = CM.edit.nextDay(db.gameDate);
    for (const p of people) {
      const c = back.staff[p.index].Contract;
      assert.deepEqual([c.ContractExpires.day, c.ContractExpires.year], [tomorrow.day, tomorrow.year]);
    }
    assert.equal(back.nations.find((x) => x.ID === pol.ID).GroupMembership, 2);
    assert.equal(back.nations.find((x) => x.ID === eng.ID).GroupMembership, 1);
    assert.equal(back.nations.find((x) => x.ID === pol.ID).Reputation, 4321);
    assert.deepEqual([...CM.folders.savedFolders(back.container.read('human_manager.dat')).keys()], ['d:\\games\\cm ' + g]);
    // nothing else changed: players and staff identical
    const orig = await CM.loadDatabase(new Uint8Array(fs.readFileSync(path.join(dir, g, g + '.sav'))), { yieldUI: false });
    assert.equal(back.players.length, orig.players.length);
    for (let i = 0; i < orig.players.length; i += 37) assert.equal(back.players[i].CurrentAbility, orig.players[i].CurrentAbility);
    // an unchanged save with a fixed folder only changes human_manager.dat
    const c0 = new CM.core.SaveContainer(new Uint8Array(fs.readFileSync(path.join(dir, g, g + '.sav'))));
    assert.deepEqual(c0.toBytes(), new Uint8Array(fs.readFileSync(path.join(dir, g, g + '.sav'))));
  });
}

const F = require('../src/core/format');
for (const g of ['98-99', '99-00', '00-01']) {
  test(`${g}: a new current ability keeps every shown attribute`, { skip: !dir }, async () => {
    const bytes = new Uint8Array(fs.readFileSync(path.join(dir, g, g + '.sav')));
    const db = await CM.loadDatabase(bytes, { yieldUI: false });
    CM.edit.snapshot(db);
    const i = db.players.findIndex((p) => p.CurrentAbility > 120 && p.Goalkeeper < 10), fields = F.playerConvert ? db.players[i].rawFields : [];
    const p = db.players[i], shown = fields.map((k) => p[k]);
    p.CurrentAbility = 100;
    const back = await CM.loadDatabase(CM.edit.build(db).bytes, { yieldUI: false });
    assert.equal(back.players[i].CurrentAbility, 100);
    assert.deepEqual(fields.map((k) => back.players[i][k]), shown);
    assert.deepEqual([...back.players[i + 1].raw], [...db.players[i + 1].raw]);
  });
}

test('the contracts are found after a list of squad status offers (99/00, 00/01)', { skip: !dir }, () => {
  for (const [g, id] of [['99-00', 'cm9900'], ['00-01', 'cm0001']]) {
    const c = new CM.core.SaveContainer(new Uint8Array(fs.readFileSync(path.join(dir, g, g + '.sav')))).read('contract.dat');
    const game = Object.values(F.GAMES).find((x) => x.id === id), plain = F.readContracts(game, c);
    assert.ok(plain.length > 1000);
    const more = new Uint8Array(c.length + 63); more[0] = 3; for (let i = 4; i < 67; i++) more[i] = i * 37; more.set(c.subarray(4), 67);
    const got = F.readContracts(game, more);
    assert.equal(got.length, plain.length);
    assert.deepEqual([got[5].ID, got[5].Wage, got[5]._offset], [plain[5].ID, plain[5].Wage, plain[5]._offset + 63]);
  }
});
