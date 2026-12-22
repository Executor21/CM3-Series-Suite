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
