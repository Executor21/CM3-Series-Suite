'use strict';
// CM3SUITE_SAVES = a folder with 98-99/98-99.sav, 99-00/99-00.sav, 00-01/00-01.sav
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/core');
const X = core.extras, E = core.edit;
const dir = process.env.CM3SUITE_SAVES;
const load = (b) => core.loadDatabase(b, { yieldUI: false });
for (const g of ['98-99', '99-00', '00-01']) {
  test(`stadium ${g}`, { skip: !dir }, async () => {
    const db = await load(new Uint8Array(fs.readFileSync(path.join(dir, g, g + '.sav')))); E.snapshot(db);
    const mu = db.clubs.find((c) => c.Name.startsWith('Manchester United'));
    const st = X.stadiumOf(db, mu);
    assert.equal(st.name, 'Old Trafford');
    assert.ok(st.capacity > 50000 && st.seated > 50000);
    assert.equal(X.setStadium(db, mu, 'capacity', st.capacity), false, 'same value is no change');
    assert.ok(X.setStadium(db, mu, 'name', 'New Trafford'));
    assert.ok(X.setStadium(db, mu, 'capacity', 90000));
    assert.ok(X.setStadium(db, mu, 'seated', 80000));
    const other = db.clubs.find((c) => c.Name.startsWith('Arsenal')), before = X.stadiumOf(db, other);
    const { bytes } = E.build(db);
    const db2 = await load(bytes);
    const back = X.stadiumOf(db2, db2.clubs.find((c) => c.Name.startsWith('Manchester United')));
    assert.deepEqual([back.name, back.capacity, back.seated], ['New Trafford', 90000, 80000]);
    assert.deepEqual(X.stadiumOf(db2, db2.clubs.find((c) => c.Name.startsWith('Arsenal'))), before, 'another stadium is untouched');
  });
}
