'use strict';
// Player Search, Show Negative PA: the random potentials -1 and -2 are found only in a database, never in a saved game
const test = require('node:test');
const assert = require('node:assert/strict');
const { search: S } = require('../src/core');

test('Show Negative PA finds the ticked random potentials, and only in a database', async () => {
  const staff = [-2, -1, 0, 140, 160].map((pa) => ({ Player: { PotentialAbility: pa } }));
  const find = async (kind, minus2, minus1, potential = [0, 200]) => (await S.searchPlayers({ kind, staff, nations: [], divisions: [] },
    { ...S.defaultCriteria(), potential, negativePotential: { minus2, minus1 } })).map((s) => s.Player.PotentialAbility);
  assert.deepEqual(await find('database', false, false), [-2, -1, 0, 140, 160]);
  assert.deepEqual(await find('database', true, false), [-2]);
  assert.deepEqual(await find('database', false, true), [-1]);
  assert.deepEqual(await find('database', true, true), [-2, -1]);
  assert.deepEqual(await find('database', false, false, [150, 200]), [160]);
  assert.deepEqual(await find('database', true, true, [150, 200]), [-2, -1, 160]);
  assert.deepEqual(await find('save', true, true), [-2, -1, 0, 140, 160]);
  assert.deepEqual(await find('save', true, true, [150, 200]), [160]);
});
