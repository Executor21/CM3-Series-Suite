/*
 * Editing a saved game of CM 98/99, 99/00 or 00/01: writes the changed records of a loaded game (format.js) back into the
 * parts of its container and gives the bytes of the new saved game. Only the fields that are written are touched; every
 * other byte of every record stays as it was, and parts that did not change are copied as they are.
 */
'use strict';
const F = require('./format');
const { COMPILED, SIZES, ratingFromRaw, rawForRating, shownRating, relativeOf, NP_RELATIVE } = F;

const FIELD = {};
for (const [rec, list] of Object.entries(COMPILED)) { FIELD[rec] = {}; for (const f of list) FIELD[rec][f.name] = f; }

function view(u8) { return new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
/** Writes `value` into field `name` of record `row` of kind `rec` in the part bytes `u8` */
function setField(u8, rec, row, name, value) {
  const f = FIELD[rec][name];
  if (!f) throw new Error(`${rec} has no field ${name}`);
  const at = row * SIZES[rec] + f.offset, v = view(u8), k = f.def.kind;
  if (k === 'i32' || k === 'ptr') v.setInt32(at, value | 0, true);
  else if (k === 'u16') v.setUint16(at, value & 0xffff, true);
  else if (k === 'u8') v.setUint8(at, value & 0xff);
  else if (k === 'i8') v.setInt8(at, (value << 24) >> 24);
  else throw new Error(`cannot write ${name} (${k})`);
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, Math.round(Number(v) || 0)));

/** The number of the Delphi style day for a calendar date, as CM Scout shows them (see cmfunctions.cmDateToString) */
function dayFor(d, m, y) {
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 1 : 0;
  const want = `${d}.${m}.${y}`;
  const cm = require('../../lib/cm0102-core/dist/src/scout/cmfunctions');
  for (let day = 0; day < 367; day++) if (cm.cmDateToString({ day, year: y, leap }) === want) return { day, year: y, leap };
  return null;
}

/**
 * The edits are kept on the records of the loaded game (db.players[i] ...). `dirty` sets say which records changed:
 * db.dirty = { players:Set, staff:Set, nonPlayers:Set, contracts:Set, clubs:Set }. This function marks one.
 */
function touch(db, kind, i) { (db.dirty || (db.dirty = { players: new Set(), staff: new Set(), nonPlayers: new Set(), contracts: new Set(), clubs: new Set() }))[kind].add(i); }

const PLAYER_PLAIN = ['CurrentAbility', 'PotentialAbility', 'HomeReputation', 'CurrentReputation', 'WorldReputation', 'Goalkeeper', 'Sweeper', 'Defender',
  'DefensiveMidfielder', 'Midfielder', 'AttackingMidfielder', 'Attacker', 'WingBack', 'RightSide', 'LeftSide', 'Central', 'FreeRole'];
const STAFF_PLAIN = ['Wage', 'Value', 'Adaptability', 'Ambition', 'Determination', 'Loyality', 'Pressure', 'Professionalism', 'Sportsmanship', 'Temperament'];

/** What a record holds right now, as it was loaded: used to find which attributes changed (kept in rec.orig) */
function snapshot(db) {
  for (const p of db.players) p.orig = { ...p, raw: p.raw };
  for (const s of db.staff) s.orig = { Wage: s.Wage, Value: s.Value, Adaptability: s.Adaptability, Ambition: s.Ambition, Determination: s.Determination, Loyality: s.Loyality, Pressure: s.Pressure, Professionalism: s.Professionalism, Sportsmanship: s.Sportsmanship, Temperament: s.Temperament };
  for (const n of db.nonPlayers) n.orig = { ...n };
  for (const c of db.contracts) c.orig = { Wage: c.Wage, ContractExpires: { ...c.ContractExpires }, ContractType: c.ContractType, SquadStatus: c.SquadStatus, GoalBonus: c.GoalBonus, AssistBonus: c.AssistBonus, CleanSheetBonus: c.CleanSheetBonus };
  for (const c of db.clubs) c.orig = { Reputation: c.Reputation, Cash: c.Cash };
  for (const n of db.nations) n.orig = { GroupMembership: n.GroupMembership, Reputation: n.Reputation };
  db.dirty = { players: new Set(), staff: new Set(), nonPlayers: new Set(), contracts: new Set(), clubs: new Set() };
}

/** Writes every record that differs from its snapshot and returns the bytes of the saved game */
function build(db) {
  const c = db.container, g = db.gameInfo, out = { players: 0, staff: 0, nonPlayers: 0, contracts: 0, clubs: 0, nations: 0 };
  const player = c.read('player.dat'), staff = c.read('staff.dat'), np = c.read('nonplayer.dat'), club = c.read('club.dat'), contract = c.read('contract.dat');
  const rel = relativeOf(g);
  db.players.forEach((p, i) => {
    const o = p.orig; let changed = false;
    for (const k of PLAYER_PLAIN) if (p[k] !== o[k]) { setField(player, 'player', i, k, p[k]); changed = true; }
    const caChanged = p.CurrentAbility !== o.CurrentAbility;
    // the relative attributes: the stored byte for the number shown is written for the attributes that were changed, and
    // for all of them when the current ability (their base) was changed, so every shown number stays as it is
    rel.forEach((k, j) => {
      if (p[k] === o[k] && !caChanged && p.Goalkeeper === o.Goalkeeper) return;
      // the byte that is there stays when it still gives the number shown
      if (p[k] === o[k] && shownRating(k, p.raw[j], p) === p[k]) return;
      setField(player, 'player', i, k, rawForRating(k, p[k], p));
      changed = true;
    });
    for (const k of PLAYER_ABS) if (!rel.includes(k) && p[k] !== o[k]) { setField(player, 'player', i, k, p[k]); changed = true; }
    if (changed) out.players++;
  });
  db.staff.forEach((s, i) => {
    let changed = false;
    for (const k of STAFF_PLAIN) if (s[k] !== s.orig[k]) { setField(staff, 'staff', i, k, s[k]); changed = true; }
    if (changed) out.staff++;
  });
  db.nonPlayers.forEach((n, i) => {
    const o = n.orig; let changed = false;
    for (const k of ['CurrentAbility', 'PotentialAbility', 'HomeReputation', 'CurrentReputation', 'WorldReputation']) if (n[k] !== o[k]) { setField(np, 'nonplayer', i, k, n[k]); changed = true; }
    for (const k of NP_ATTR) {
      const relative = n.rawRel && NP_RELATIVE.includes(k);
      if (relative) {
        if (n[k] === o[k] && n.CurrentAbility === o.CurrentAbility) continue;
        const base = { Goalkeeper: 1, CurrentAbility: n.CurrentAbility };
        if (n[k] === o[k] && shownRating(k, n.rawRel[k], base) === n[k]) continue;
        setField(np, 'nonplayer', i, k, rawForRating(k, n[k], base)); changed = true;
      } else if (n[k] !== o[k]) { setField(np, 'nonplayer', i, k, n[k]); changed = true; }
    }
    if (changed) out.nonPlayers++;
  });
  db.clubs.forEach((cl, i) => {
    if (cl.Reputation !== cl.orig.Reputation) { setField(club, 'club', i, 'Reputation', cl.Reputation); out.clubs++; }
  });
  if (db.nations && db.nations.length && db.nations[0].orig) {
    const nat = c.read('nation.dat');
    db.nations.forEach((n, i) => {
      let changed = false;
      for (const k of ['GroupMembership', 'Reputation']) if (n[k] !== n.orig[k]) { setField(nat, 'nation', i, k, n[k]); changed = true; }
      if (changed) out.nations++;
    });
    if (out.nations) c.markChanged('nation.dat');
  }
  // contracts: record at _offset
  const cv = view(contract);
  for (const k of db.contracts) {
    const o = k.orig, b = k._offset; let changed = false;
    if (k.Wage !== o.Wage) { cv.setInt32(b + 12, k.Wage, true); changed = true; }
    for (const [f, at] of [['GoalBonus', 16], ['AssistBonus', 20], ['CleanSheetBonus', 24]]) if (k[f] !== o[f]) { cv.setInt32(b + at, k[f], true); changed = true; }
    if (k.ContractExpires.day !== o.ContractExpires.day || k.ContractExpires.year !== o.ContractExpires.year) {
      cv.setUint16(b + 45, k.ContractExpires.day, true); cv.setUint16(b + 47, k.ContractExpires.year, true); cv.setUint32(b + 49, k.ContractExpires.leap ? 1 : 0, true); changed = true;
    }
    if (k.ContractType !== o.ContractType) { contract[b + 53] = k.ContractType; changed = true; }
    if (k.SquadStatus !== o.SquadStatus) { contract[b + k._offsetTail + 5] = k.SquadStatus; changed = true; }
    if (changed) out.contracts++;
  }
  // the wage is also in the staff record when it holds the contract's wage (the game keeps both)
  for (const k of db.contracts) {
    if (k.Wage === k.orig.Wage) continue;
    const s = db.staff[k.ID];
    if (s && s.Wage === k.orig.Wage && s.Wage === s.orig.Wage) { s.Wage = k.Wage; setField(staff, 'staff', k.ID, 'Wage', k.Wage); }
  }
  if (out.players) c.markChanged('player.dat');
  if (out.staff || out.contracts) c.markChanged('staff.dat');
  if (out.nonPlayers) c.markChanged('nonplayer.dat');
  if (out.clubs) c.markChanged('club.dat');
  if (out.contracts) c.markChanged('contract.dat');
  const bytes = c.toBytes();
  return { bytes, counts: out };
}
/** The day after a date of the game (the form {day, year, leap}), or null */
function nextDay(d) {
  const cm = require('../../lib/cm0102-core/dist/src/scout/cmfunctions');
  const next = { day: d.day + 1, year: d.year, leap: d.leap };
  const [d1, m1] = cm.cmDateToString(d).split('.').map(Number), [d2, m2] = cm.cmDateToString(next).split('.').map(Number);
  if (m1 === 12 && d1 === 31 && !(m2 === 12 && d2 === 31)) return dayFor(1, 1, d.year + 1);   // the New Year: the day numbers start again
  if (next.day > 366) return null;
  return next;
}
/**
 * Terminate Contract: the contract of the person ends the day after the date of the game, so the person leaves at once.
 * Returns true when the contract was changed.
 */
function terminateContract(db, staff) {
  const k = staff && staff.Contract;
  if (!k) return false;
  const nd = nextDay(db.gameDate);
  if (!nd) return false;
  if (k.ContractExpires.day === nd.day && k.ContractExpires.year === nd.year) return false;
  k.ContractExpires = { day: nd.day, year: nd.year, leap: nd.leap };
  return true;
}
const PLAYER_ABS = [];
// the plain (not ability relative) attributes and personality bytes of a player
const PLAIN_ATTRS = ['Acceleration', 'Aggression', 'Agility', 'Balance', 'Bravery', 'Consistency', 'Corners', 'Dirtiness', 'FreeKicks', 'ImportantMatches', 'InjuryProneness',
  'Jumping', 'Leadership', 'LeftFoot', 'NaturalFitness', 'PlayerPace', 'RightFoot', 'Stamina', 'Strength', 'Teamwork', 'Technique', 'Versatility', 'WorkRate', 'Flair'];
PLAYER_ABS.push(...PLAIN_ATTRS);
const NP_ATTR = ['Attacking', 'Business', 'Coaching', 'CoachingGks', 'CoachingTechnique', 'Directness', 'Discipline', 'FreeRoles', 'Interference', 'Judgement', 'JudgingPotential',
  'ManHandling', 'Marking', 'Motivating', 'Offside', 'Patience', 'Physiotherapy', 'Pressing', 'Resources', 'Tactics', 'Youngsters'];

module.exports = { snapshot, build, touch, dayFor, nextDay, terminateContract, setField, clamp, PLAYER_PLAIN, PLAIN_ATTRS, STAFF_PLAIN, NP_ATTR };
