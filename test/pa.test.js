'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../src/core/format');

test('random potential ability (-1, -2) is read as negative, not 65535 / 65534', () => {
  const size = F.SIZES ? F.SIZES.player : 70;
  const u8 = new Uint8Array(size * 3);
  const v = new DataView(u8.buffer);
  const at = F.COMPILED.player.find((f) => f.name === 'PotentialAbility').offset;
  v.setUint16(at, 0xffff, true); v.setUint16(size + at, 0xfffe, true); v.setUint16(2 * size + at, 150, true);
  const rows = F.readRows(u8, 'player');
  assert.deepEqual(rows.map((r) => r.PotentialAbility), [-1, -2, 150]);
});
