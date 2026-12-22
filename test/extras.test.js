'use strict';
// CM3SUITE_SAVES = a folder with 98-99/98-99.sav, 99-00/99-00.sav, 00-01/00-01.sav
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/core');
const X = core.extras, E = core.edit;
const dir = process.env.CM3SUITE_SAVES;
const load = (g) => core.loadDatabase(new Uint8Array(fs.readFileSync(path.join(dir, g, g + '.sav'))), { yieldUI: false });
for (const g of ['98-99', '99-00', '00-01']) {
  test(`extras ${g}`, { skip: !dir }, async () => {
    const db = await load(g); E.snapshot(db);
    assert.ok(X.hasCondition(db));
    // fitness and match condition are percentages of 10000
    const fit = db.staff.filter((s) => s.Player).map((s) => X.conditionOf(db, s.index));
    assert.ok(fit.every((c) => c.fitness <= 10000 && c.condition <= 10000));
    const inj = X.injured(db);
    assert.ok(inj.length > 5, 'injured people found');
    const one = inj[0], info = X.injuryOf(db, one);
    assert.ok(info.name && !/^Injury /.test(info.name), info.name);
    // preferences links are inside the tables
    const withPref = db.staff.filter((s) => X.prefsOf(db, s));
    assert.ok(withPref.length > 1000);
    for (const s of withPref.slice(0, 500)) { const p = X.prefsOf(db, s); for (const c of p.clubs) assert.ok(c >= -1 && c < db.clubs.length + db.nationalTeams.length); }
    // finance
    const fin = X.financeOf(db, db.clubs[0]); assert.ok(fin && Math.abs(fin.balance) < 1e10 && fin.wageBill >= 0, JSON.stringify(fin));
    // referees
    const refs = X.referees(db); assert.ok(refs.length > 500 && refs[0].attrs.every((a) => a >= 1 && a <= 20));
    // edit, save, read back
    assert.ok(X.heal(db, one)); assert.ok(X.setCondition(db, 5, 'fitness', 5000));
    assert.ok(X.setFinance(db, db.clubs[0], 'balance', 123456789));
    assert.ok(X.setReferee(db, 3, 'ca', 150)); const cur0 = X.referees(db)[3].attrs[0], nv0 = cur0 === 7 ? 8 : 7; assert.ok(X.setReferee(db, 3, '0', nv0));
    const s0 = db.staff.find((s) => X.prefsOf(db, s) && X.prefsOf(db, s).clubs[0] === -1);
    assert.ok(X.setPref(db, s0, 'clubs', 0, 2));
    const pl = db.staff.find((s) => s.Player && !(s.SquadSelectedFor & 0x18));
    assert.ok(X.setEuro(db, pl, true)); assert.ok(X.isEuroRegistered(pl));
    assert.ok(X.setDivisionReputation(db, db.divisions[0], 3));
    assert.ok(X.setClubField(db, db.clubs[0], 'Training', 9));
    const { bytes } = E.build(db);
    const b = await core.loadDatabase(bytes, { yieldUI: false });
    assert.equal(X.injuryOf(b, one), null); assert.equal(X.conditionOf(b, 5).fitness, 5000);
    assert.equal(X.financeOf(b, b.clubs[0]).balance, 123456789);
    assert.equal(X.referees(b)[3].ca, 150); assert.equal(X.referees(b)[3].attrs[0], nv0);
    assert.equal(X.prefsOf(b, b.staff[s0.index]).clubs[0], 2);
    assert.ok(X.isEuroRegistered(b.staff[pl.index]));
    assert.equal(b.divisions[0].Reputation, 3); assert.equal(b.clubs[0].Training, 9);
    // everything else is unchanged: the number of injured people drops by one
    assert.equal(X.injured(b).length, inj.length - 1);
    // validate on an untouched save reports and a fix then finds nothing more
    const d2 = await load(g); const v = X.validate(d2, true); const v2 = X.validate(d2, false);
    assert.equal(v2.clubBad + v2.clubDup + v2.prefBad + v2.prefDup, 0, JSON.stringify(v));
  });
}
test('train willing exists only in 99/00 and 00/01', { skip: !dir }, async () => {
  assert.equal(X.hasAwol(await load('98-99')), false);
  assert.equal(X.hasAwol(await load('99-00')), true);
  assert.equal(X.hasAwol(await load('00-01')), true);
});

test('setAge moves the year of birth, keeps day and month, and reads back', { skip: !process.env.CM3SUITE_SAVES }, async () => {
  const fs = require('fs'), core = require('../src/core');
  const b = new Uint8Array(fs.readFileSync(process.env.CM3SUITE_SAVES + '/99-00/99-00.sav'));
  const db = await core.loadDatabase(b); core.edit.snapshot(db);
  const s = db.staff.find((x) => x.Player), d0 = core.cm.cmDateToString(s.DateOfBirth).split('.').slice(0, 2).join('.');
  assert.ok(core.extras.setAge(db, s, 40));
  assert.strictEqual(core.cm.cmAge(db.gameDate, s.DateOfBirth), 40);
  const back = await core.loadDatabase(core.edit.build(db).bytes), t = back.staff[s.index];
  assert.strictEqual(core.cm.cmAge(back.gameDate, t.DateOfBirth), 40); assert.strictEqual(t.YearOfBirth, 40);
  const r2 = core.edit.dayFor(14, 11, 1950); assert.ok(core.extras.setBirth(db, s, r2));
  const back2 = await core.loadDatabase(core.edit.build(db).bytes); assert.strictEqual(core.cm.cmDateToString(back2.staff[s.index].DateOfBirth), '14.11.1950');
  assert.strictEqual(core.cm.cmDateToString(t.DateOfBirth).split('.').slice(0, 2).join('.'), d0);
});
