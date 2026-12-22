'use strict';
// loading the Data folder of an old game (Scout: Open Database Folder)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const core = require('../src/core');
const dir = process.env.CM3SUITE_SAVES;
const skip = !dir || !fs.existsSync(path.join(dir, '98-99', 'Data'));
const EXPECT = { '98-99': 38078, '99-00': 46460, '00-01': 74928 };
for (const g of Object.keys(EXPECT)) {
  test('Data folder ' + g, { skip }, async () => {
    const d = path.join(dir, g, 'Data'), files = {};
    for (const f of fs.readdirSync(d)) if (/\.dat$/i.test(f)) files[f] = new Uint8Array(fs.readFileSync(path.join(d, f)));
    const db = await core.loadDatabase({ files });
    assert.strictEqual(db.kind, 'database');
    assert.strictEqual(db.players.length, EXPECT[g]);
    assert.ok(db.clubs.length > 1000 && db.nations.length > 100);
  });
}
