'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const RR = require('../lib/cm0102-core/dist/src/scout/roleRating');

// Attribute values in the order of RR.ATTRS (48 attributes), plus feet, positions and sides.
const PLAYERS = {
  Grimaldi: {
    a: [14, 11, 11, 20, 19, 20, 12, 11, 10, 20, 16, 20, 17, 20, 19, 6, 11, 20, 15, 17, 15, 13, 10, 1, 20, 19, 5, 8, 13, 15, 17, 17, 11, 1, 12, 20, 15, 20, 1, 14, 16, 20, 20, 20, 15, 15, 15, 19],
    L: 14, R: 20, pos: [1, 1, 1, 20, 20, 1, 1, 1], side: [1, 1, 20],
    expect: [44.43, 83.53, 60.48, 83.30, 53.49, 82.71, 67.02, 67.10], best: 3, M: 83.32, best403: 4,
  },
  Rudzki: {
    a: [18, 17, 20, 13, 13, 20, 11, 16, 18, 12, 14, 14, 18, 17, 17, 15, 17, 16, 9, 20, 17, 20, 17, 1, 16, 14, 15, 20, 12, 17, 12, 17, 4, 6, 12, 17, 12, 16, 2, 19, 20, 16, 17, 20, 16, 17, 15, 10],
    L: 20, R: 15, pos: [1, 1, 1, 1, 20, 20, 17, 1], side: [1, 20, 17],
    expect: [45.25, 79.53, 79.59, 79.67, 81.37, 81.80, 82.62, 83.20], best: 7, M: 67.33, best403: 8,
  },
  Santelli: {
    a: [14, 17, 18, 15, 15, 16, 15, 16, 14, 8, 18, 20, 15, 18, 20, 7, 16, 15, 8, 14, 12, 6, 8, 1, 18, 18, 3, 14, 13, 10, 18, 13, 8, 1, 9, 16, 11, 20, 3, 16, 18, 18, 15, 18, 16, 12, 12, 13],
    L: 11, R: 20, pos: [1, 13, 20, 14, 1, 1, 1, 13], side: [20, 4, 20],
    expect: [45.73, 81.25, 59.49, 79.26, 63.39, 76.32, 62.12, 75.40], best: 1, M: 77.21, best403: 1,
  },
};

function staffOf(d) {
  const st = { Player: {} };
  RR.ATTRS.forEach((at, i) => { (at[2] ? st : st.Player)[at[1]] = d.a[i]; });
  const p = st.Player;
  p.LeftFoot = d.L; p.RightFoot = d.R;
  ['Goalkeeper', 'Sweeper', 'Defender', 'DefensiveMidfielder', 'Midfielder', 'AttackingMidfielder', 'Attacker', 'WingBack'].forEach((n, i) => { p[n] = d.pos[i]; });
  ['RightSide', 'LeftSide', 'Central'].forEach((n, i) => { p[n] = d.side[i]; });
  return st;
}

for (const [name, d] of Object.entries(PLAYERS)) {
  test(`role ratings match the reference program: ${name}`, () => {
    RR.setSettings(null);
    const c = RR.compute(staffOf(d));
    // the reference program has the 8 roles without Midfielder (index 4, added in 4.0.3)
    assert.deepEqual(c.ratings.filter((_, i) => i !== 4), d.expect);
    assert.equal(c.ratings[4], d.M);
    assert.equal(c.best, d.best403);
    assert.equal(c.bestValue, c.ratings[d.best403]);
  });
}

test('settings are normalised and invalidate the cache', () => {
  RR.setSettings(null);
  const st = staffOf(PLAYERS.Grimaldi);
  const before = RR.bestValue(st);
  const s = RR.defaults(); s.limit = 20; // all critical attributes now fail -> half rating for roles with critical attributes
  RR.setSettings(s);
  assert.ok(RR.bestValue(st) < before);
  RR.setSettings({ limit: 999, weights: { GK: [1, 2] } });
  assert.equal(RR.getSettings().limit, 12);
  assert.equal(RR.getSettings().weights.GK.length, 50);
  RR.setSettings(null);
  assert.equal(RR.bestValue(st), before);
  assert.match(RR.bestText(st), /^83\.32 \(Midfielder\)$/);
});

test('attribute decryption: outfield Handling uses CA/10', () => {
  const { playerConvert } = require('../src/core/format');
  const p = { CurrentAbility: 180, Goalkeeper: 1, Anticipation: 0, Tackling: 10, Handling: 10, Crossing: 0 };
  playerConvert(p);
  assert.equal(p.Anticipation, 18);
  assert.equal(p.Handling, 9); // outfield player: CA/10 scale
  assert.ok(p.Tackling >= 1 && p.Tackling <= 20);
});

test('search by role rating range', () => {
  const S = require('../lib/cm0102-core/dist/src/scout/search');
  RR.setSettings(null);
  const st = staffOf(PLAYERS.Rudzki);
  const c = S.defaultCriteria();
  c.roles[8] = [83, 100]; // Striker 83.20
  assert.ok(S.buildPredicates(c, { nations: [], divisions: [] }).every((f) => f(st)));
  c.roles[8] = [84, 100];
  assert.ok(!S.buildPredicates(c, { nations: [], divisions: [] }).every((f) => f(st)));
  const d = S.defaultCriteria(); d.bestRole = [83, 83];
  assert.ok(S.buildPredicates(d, { nations: [], divisions: [] }).every((f) => f(st)));
});

test('attribute decryption equals the game formula (cm0102.exe 0x544380) for every raw value and ability', () => {
  const { playerConvert } = require('../src/core/format');
  const game = (raw, ca) => { const x = 10 + 0.05 * (2 * raw + ca); return Math.trunc(Math.max(1, Math.min(20, (x + 0.1 * x * x) / 3 + 0.5))); };
  let cases = 0;
  for (let ca = 1; ca <= 200; ca++) {
    for (let raw = -128; raw <= 127; raw++) {
      if (raw + Math.trunc(ca / 2) > 127) continue;
      const p = { CurrentAbility: ca, Goalkeeper: 1, Passing: raw };
      playerConvert(p);
      assert.equal(p.Passing, game(raw, ca), `raw ${raw}, CA ${ca}`);
      cases++;
    }
  }
  assert.equal(cases, 41200);
});

test('Midfielder role (4.0.3): central midfielders only, searchable', () => {
  const S = require('../lib/cm0102-core/dist/src/scout/search');
  RR.setSettings(null);
  assert.deepEqual(RR.ROLES[4], ['M', 'Midfielder', 'Midfielder']);
  const w = RR.DEFAULT_WEIGHTS.M; assert.equal(w.length, 50);
  const names = RR.ATTRS.map((a) => a[0]);
  assert.deepEqual(names.filter((_, i) => w[i] === 6).sort(), ['Passing', 'Teamwork', 'Work Rate']);
  // eligible: Midfielder 15+ and Central 15+
  const base = (mid, central, right) => RR.eligibleRoles({ Goalkeeper: 1, Sweeper: 1, Defender: 1, DefensiveMidfielder: 1, Midfielder: mid,
    AttackingMidfielder: 1, Attacker: 1, WingBack: 1, RightSide: right, LeftSide: 1, Central: central })[4];
  assert.ok(base(20, 20, 1)); assert.ok(!base(20, 1, 20)); assert.ok(!base(14, 20, 1));
  // old settings files without the M weights get the defaults
  RR.setSettings({ limit: 12, weights: { GK: RR.DEFAULT_WEIGHTS.GK } });
  assert.deepEqual(RR.getSettings().weights.M, w);
  RR.setSettings(null);
  // search by Midfielder rating (Grimaldi 83.32)
  const st = staffOf(PLAYERS.Grimaldi);
  const c = S.defaultCriteria(); assert.equal(c.roles.length, 9);
  c.roles[4] = [83, 100]; assert.ok(S.buildPredicates(c, { nations: [], divisions: [] }).every((f) => f(st)));
  c.roles[4] = [84, 100]; assert.ok(!S.buildPredicates(c, { nations: [], divisions: [] }).every((f) => f(st)));
});
