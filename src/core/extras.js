/*
 * The parts of a saved game of CM 98/99, 99/00 and 00/01 that the Save Editor 1.2 edits besides players, staff and contracts:
 * fitness and injuries (injury.dat), the likes and dislikes (Preferences.dat), the money of a club (finance.dat), the referees
 * (officials.dat), the reputation of divisions and awards, the Europe registration (last byte of the staff record), the
 * "train willing" flags (awol.dat) and the checks of Validate.
 *
 * Every function writes straight into the bytes of the part (db.container.read(name) is the live copy) and remembers what it
 * changed in db.xchanged, so the editor can count the changes. Nothing reaches a file before the editor saves.
 */
'use strict';
const F = require('./format');
const E = require('./edit');
const cm = require('../../lib/cm0102-core/dist/src/scout/cmfunctions');

const dv = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
const note = (db, key) => { (db.xchanged || (db.xchanged = new Set())).add(key); };
const part = (db, name) => (db.container.has(name) ? db.container.read(name) : null);
const touch = (db, name) => db.container.markChanged(name);
const clampInt = (v, a, b) => Math.min(b, Math.max(a, Math.round(Number(v) || 0)));

// ------------------------------------------------------------------ injury.dat
// A record for every staff id (fitness +8, match condition +10 as u16 of 10000, the injury list index as s16 (-1 = fit): at +12 in
// 98/99, at +14 in 99/00 and 00/01), then a count and the injury list. The list entries are 44 bytes (98/99, 99/00) or 48 bytes
// (00/01); +0 is the injury type (the ids of the game's own list of injury names, 0xff = a free place), +0x20 the start date,
// +0x28 / +0x2a the days without training and the days with light training at the start (00/01 also +0x2c / +0x2e: the days left).
const INJURY = {
  cm9899: { rec: 29, at: 12, entry: 44, left: false },
  cm9900: { rec: 31, at: 14, entry: 44, left: false },
  cm0001: { rec: 31, at: 14, entry: 48, left: true },
};
// the names are the injury lists of the three exes (cm3.exe, cm9900.exe, cm0001.exe), by id (injuryNames.json)
let NAMES = {};
try { NAMES = require('./injuryNames.json'); } catch (e) { NAMES = {}; }
const injuryName = (game, id) => {
  const list = NAMES[game];
  const raw = list && list[id];
  if (!raw) return 'Injury ' + id;
  return raw.charAt(0) + raw.slice(1).toLowerCase().replace(/_/g, ' ').replace(/ lig$/, ' ligament').replace(/ ten$/, ' tendon').replace(/ cart$/, ' cartilage').replace(/ 1$| 2$/, '');
};

function injuryInfo(db) {
  if (db._inj !== undefined) return db._inj;
  const L = INJURY[db.game], bytes = part(db, 'injury.dat');
  if (!L || !bytes) return (db._inj = null);
  const n = db.staff.length, at = n * L.rec;
  if (at + 4 > bytes.length) return (db._inj = null);
  const count = dv(bytes).getUint32(at, true);
  if (at + 4 + count * L.entry > bytes.length) return (db._inj = null);
  return (db._inj = { ...L, n, count, base: at + 4 });
}
const hasCondition = (db) => !!injuryInfo(db);

function conditionOf(db, i) {
  const L = injuryInfo(db); if (!L) return null;
  const v = dv(part(db, 'injury.dat')), o = i * L.rec;
  return { fitness: v.getUint16(o + 8, true), condition: v.getUint16(o + 10, true), index: v.getInt16(o + L.at, true) };
}
function setCondition(db, i, key, value) {
  const L = injuryInfo(db); if (!L) return false;
  const b = part(db, 'injury.dat'), v = dv(b), o = i * L.rec + (key === 'fitness' ? 8 : 10);
  const x = clampInt(value, 0, 10000);
  if (v.getUint16(o, true) === x) return false;
  v.setUint16(o, x, true); touch(db, 'injury.dat'); note(db, key + ':' + i); return true;
}
/** The injury of a person (null = fit): { type, name, start, daysFull, daysLight, left } */
function injuryOf(db, i) {
  const L = injuryInfo(db); if (!L) return null;
  const c = conditionOf(db, i);
  if (c.index < 0 || c.index >= L.count) return null;
  const b = part(db, 'injury.dat'), v = dv(b), e = L.base + c.index * L.entry;
  const type = b[e];
  if (type === 0xff) return null;
  const start = { day: v.getUint16(e + 0x20, true), year: v.getUint16(e + 0x22, true), leap: v.getUint32(e + 0x24, true) & 1 };
  const daysFull = v.getInt16(e + 0x28, true), daysLight = v.getInt16(e + 0x2a, true);
  let left;
  if (L.left) left = { full: v.getInt16(e + 0x2c, true), light: v.getInt16(e + 0x2e, true) };
  else {
    const g = db.gameDate, passed = (g.year - start.year) * 365 + (g.day - start.day);
    left = { full: Math.max(0, daysFull - passed), light: Math.max(0, daysFull + daysLight - passed), estimated: true };
  }
  return { type, name: injuryName(db.game, type), start, daysFull, daysLight, left };
}
/** Cures one person (the record says fit and the list place is free again, as the game does when an injury ends) */
function heal(db, i) {
  const L = injuryInfo(db); if (!L) return false;
  const b = part(db, 'injury.dat'), v = dv(b), o = i * L.rec + L.at, idx = v.getInt16(o, true);
  if (idx < 0) return false;
  if (idx < L.count) b[L.base + idx * L.entry] = 0xff;
  v.setInt16(o, -1, true);
  touch(db, 'injury.dat'); note(db, 'inj:' + i); return true;
}
function injured(db) {
  const L = injuryInfo(db); if (!L) return [];
  const out = [];
  for (let i = 0; i < L.n; i++) { if (injuryOf(db, i)) out.push(i); }
  return out;
}

// ------------------------------------------------------------------ Preferences.dat (id, 6 clubs, 6 staff: the first 3 of each are liked, the last 3 disliked)
const PREF = 52;
function prefsOf(db, s) {
  const b = part(db, 'Preferences.dat'); if (!b || s.StaffPreferences < 0 || (s.StaffPreferences + 1) * PREF > b.length) return null;
  const v = dv(b), o = s.StaffPreferences * PREF, rd = (k) => v.getInt32(o + k, true);
  return { row: s.StaffPreferences, clubs: [0, 1, 2, 3, 4, 5].map((k) => rd(4 + 4 * k)), staff: [0, 1, 2, 3, 4, 5].map((k) => rd(28 + 4 * k)) };
}
function setPref(db, s, kind, k, value) {
  const b = part(db, 'Preferences.dat'); if (!b || s.StaffPreferences < 0) return false;
  const v = dv(b), o = s.StaffPreferences * PREF + (kind === 'clubs' ? 4 : 28) + 4 * k;
  if (v.getInt32(o, true) === value) return false;
  v.setInt32(o, value | 0, true); touch(db, 'Preferences.dat'); note(db, 'pref:' + s.StaffPreferences); return true;
}
function clearPrefs(db, s) {
  let ch = false;
  for (let k = 0; k < 6; k++) { ch = setPref(db, s, 'clubs', k, -1) || ch; ch = setPref(db, s, 'staff', k, -1) || ch; }
  return ch;
}

// ------------------------------------------------------------------ finance.dat
// 00/01: 359 byte records as in CM 01/02 (balance s64 at +0, club at +8, weekly wage bill s32 at +12); 98/99: 355 bytes, club at +0,
// balance at +4; 99/00: 355 bytes, balance at +0, club at +8. The wage bill is at +12 in all three.
const FIN = { cm9899: { size: 355, club: 0, bal: 4 }, cm9900: { size: 355, club: 8, bal: 0 }, cm0001: { size: 359, club: 8, bal: 0 } };
function financeIndex(db) {
  if (db._fin !== undefined) return db._fin;
  const L = FIN[db.game], b = part(db, 'finance.dat');
  if (!L || !b || b.length % L.size) return (db._fin = null);
  const v = dv(b), map = new Map();
  for (let r = 0; r < b.length / L.size; r++) map.set(v.getInt32(r * L.size + L.club, true), r);
  return (db._fin = { ...L, map });
}
function financeOf(db, club) {
  const L = financeIndex(db); if (!L) return null;
  const r = L.map.get(db.clubs.indexOf(club)); if (r === undefined) return null;
  const v = dv(part(db, 'finance.dat')), o = r * L.size;
  return { row: r, balance: Number(v.getBigInt64(o + L.bal, true)), wageBill: v.getInt32(o + 12, true) };
}
function setFinance(db, club, key, value) {
  const L = financeIndex(db); if (!L) return false;
  const r = L.map.get(db.clubs.indexOf(club)); if (r === undefined) return false;
  const b = part(db, 'finance.dat'), v = dv(b), o = r * L.size;
  if (key === 'balance') {
    const x = BigInt(clampInt(value, -2000000000, 2000000000));
    if (v.getBigInt64(o + L.bal, true) === x) return false;
    v.setBigInt64(o + L.bal, x, true);
  } else {
    const x = clampInt(value, 0, 2000000000);
    if (v.getInt32(o + 12, true) === x) return false;
    v.setInt32(o + 12, x, true);
  }
  touch(db, 'finance.dat'); note(db, 'fin:' + r + key); return true;
}

// ------------------------------------------------------------------ stadium.dat (78 byte records, the same in all three games)
// +0 id (= the record number), +4 name (52 bytes, up to 50 letters), +56 the city (an id), +60 capacity, +64 seated capacity (the game says
// "all seated" when the seated number is not below the capacity), +68 a number that is not understood (left alone). The club record's
// Stadium field is the id. Checked on the saves of all three games (Old Trafford, Highbury, Nikos Goumas ...).
const STAD = 78;
const STAD_NAME = 50;
function stadiumOf(db, club) {
  const b = part(db, 'stadium.dat'); if (!b || b.length % STAD || !club || club.Stadium < 0) return null;
  const r = club.Stadium, o = r * STAD; if (o + STAD > b.length) return null;
  const v = dv(b); if (v.getInt32(o, true) !== r) return null;
  const sharedBy = db.clubs.filter((c) => c.Stadium === r).length;
  return { row: r, name: F.decodeCString(b, o + 4, 52), capacity: v.getInt32(o + 60, true), seated: v.getInt32(o + 64, true), sharedBy };
}
function setStadium(db, club, key, value) {
  const cur = stadiumOf(db, club); if (!cur) return false;
  const b = part(db, 'stadium.dat'), v = dv(b), o = cur.row * STAD;
  if (key === 'name') {
    const text = String(value).replace(/[^\x20-\x7e\xa0-\xff]/g, '').slice(0, STAD_NAME).trim();
    if (!text || text === cur.name) return false;
    for (let i = 0; i < 52; i++) b[o + 4 + i] = 0;
    for (let i = 0; i < text.length; i++) b[o + 4 + i] = text.charCodeAt(i);
  } else if (key === 'capacity' || key === 'seated') {
    const x = clampInt(value, 0, 500000), at = o + (key === 'capacity' ? 60 : 64);
    if (v.getInt32(at, true) === x) return false;
    v.setInt32(at, x, true);
  } else return false;
  touch(db, 'stadium.dat'); note(db, 'stad:' + cur.row + key); return true;
}

// ------------------------------------------------------------------ officials.dat (referees, 43 byte records)
const REF = 43;
const REF_ATTRS = ['Allowing Flow', 'Discipline', 'Attribute 3', 'Attribute 4', 'Refereeing', 'Running Line', 'Attribute 7'];
function referees(db) {
  const b = part(db, 'officials.dat'); if (!b) return [];
  const v = dv(b), out = [];
  for (let r = 0; r < Math.floor(b.length / REF); r++) {
    const o = r * REF, first = db.firstNames[v.getInt32(o + 4, true)], second = db.secondNames[v.getInt32(o + 8, true)];
    const nation = db.nations[v.getInt32(o + 22, true)];
    out.push({
      row: r, name: `${first ? first.Name : ''} ${second ? second.Name : ''}`.trim() || 'Referee ' + r, nation: nation ? nation.Name : '-',
      born: { day: v.getUint16(o + 12, true), year: v.getUint16(o + 14, true), leap: v.getUint32(o + 16, true) & 1 },
      ca: v.getInt16(o + 30, true), pa: v.getInt16(o + 32, true), reputation: v.getInt16(o + 34, true),
      attrs: REF_ATTRS.map((_, k) => b[o + 36 + k]),
    });
  }
  return out;
}
function setReferee(db, row, key, value) {
  const b = part(db, 'officials.dat'); if (!b) return false;
  const v = dv(b), o = row * REF;
  if (key === 'ca' || key === 'pa' || key === 'reputation') {
    const at = o + (key === 'ca' ? 30 : key === 'pa' ? 32 : 34), x = clampInt(value, 0, key === 'reputation' ? 10000 : 200);
    if (v.getInt16(at, true) === x) return false;
    v.setInt16(at, x, true);
  } else {
    const k = Number(key), x = clampInt(value, 1, 20);
    if (b[o + 36 + k] === x) return false;
    b[o + 36 + k] = x;
  }
  touch(db, 'officials.dat'); note(db, 'ref:' + row + key); return true;
}

// ------------------------------------------------------------------ competitions
function setDivisionReputation(db, d, value) {
  const i = db.divisions.indexOf(d); if (i < 0) return false;
  const x = clampInt(value, 0, 20); if (d.Reputation === x) return false;
  E.setField(db.container.read('club_comp.dat'), 'division', i, 'Reputation', x); d.Reputation = x;
  touch(db, 'club_comp.dat'); note(db, 'div:' + i); return true;
}
function awards(db) {
  const b = part(db, 'staff_comp.dat'); if (!b) return [];
  const out = [];
  for (let r = 0; r < Math.floor(b.length / 101); r++) out.push({ row: r, name: F.core.decodeText(b, r * 101 + 4, 51), reputation: b[r * 101 + 99] });
  return out;
}
function setAwardReputation(db, row, value) {
  const b = part(db, 'staff_comp.dat'); if (!b) return false;
  const x = clampInt(value, 0, 20), o = row * 101 + 99;
  if (b[o] === x) return false;
  b[o] = x; touch(db, 'staff_comp.dat'); note(db, 'award:' + row); return true;
}

// ------------------------------------------------------------------ the club record
const CLUB_FIELDS = [['Reputation', 'Reputation (0-10000)', 0, 10000], ['Training', 'Training Facilities (0-20)', 0, 20], ['MinAttendance', 'Lowest Attendance', 0, 200000],
  ['Attendance', 'Average Attendance', 0, 200000], ['MaxAttendance', 'Highest Attendance', 0, 200000]];
function setClubField(db, c, key, value) {
  const def = CLUB_FIELDS.find((f) => f[0] === key); if (!def) return false;
  const i = db.clubs.indexOf(c), x = clampInt(value, def[2], def[3]);
  if (i < 0 || c[key] === x) return false;
  E.setField(db.container.read('club.dat'), 'club', i, key, x); c[key] = x;
  touch(db, 'club.dat'); note(db, 'club:' + i + key); return true;
}

// ------------------------------------------------------------------ the staff record
// SquadSelectedFor (+109) is the Europe registration in CM 01/02 (2 = registered); the old games hold the same values in it
// (98/99: 2 for 312 people, 99/00: 2 and 16), so the same meaning is assumed.
const STAFF_FIELDS = { IntApps: [0, 255], IntGoals: [0, 255], SquadSelectedFor: [0, 255] };
function setStaffField(db, s, key, value) {
  const i = s.index, b = db.container.read('staff.dat');
  if (key === 'Nation' || key === 'SecondNation') {
    const idx = value === null || value === undefined || value < 0 ? -1 : value, cur = s[key] ? db.nations.indexOf(s[key]) : -1;
    if (idx === cur) return false;
    E.setField(b, 'staff', i, key, idx); s[key] = idx >= 0 ? db.nations[idx] : null;
  } else {
    const r = STAFF_FIELDS[key]; if (!r) return false;
    const x = clampInt(value, r[0], r[1]); if (s[key] === x) return false;
    E.setField(b, 'staff', i, key, x); s[key] = x;
  }
  touch(db, 'staff.dat'); note(db, 'staff:' + i + key); return true;
}

/** Sets the date of birth of a person (r = {day, year, leap} as E.dayFor gives it); YearOfBirth holds the age on the date of the game, as the game keeps it */
function setBirth(db, s, r) {
  const cm = require('../../lib/cm0102-core/dist/src/scout/cmfunctions');
  if (!r || (s.DateOfBirth.day === r.day && s.DateOfBirth.year === r.year)) return false;
  const b = db.container.read('staff.dat'), f = F.COMPILED.staff.find((x) => x.name === 'DateOfBirth'), at = s.index * F.SIZES.staff + f.offset;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  v.setUint16(at, r.day, true); v.setUint16(at + 2, r.year, true); v.setUint32(at + 4, r.leap, true);
  s.DateOfBirth = { day: r.day, year: r.year, leap: r.leap };
  // 99/00 and 00/01 keep the age on the date of the game in that field; in 98/99 it is 0 for most people, so it is left alone
  if (db.game !== 'cm9899') { const na = cm.cmAge(db.gameDate, s.DateOfBirth); E.setField(b, 'staff', s.index, 'YearOfBirth', na); s.YearOfBirth = na; }
  touch(db, 'staff.dat'); note(db, 'staff:' + s.index + 'birth');
  return true;
}
/** Sets the age on the date of the game: the same day and month of birth, the year moved */
function setAge(db, s, age) {
  const cm = require('../../lib/cm0102-core/dist/src/scout/cmfunctions');
  age = clampInt(age, 14, 80);
  const g = db.gameDate;
  if (cm.cmAge(g, s.DateOfBirth) === age) return false;
  const [dd, mm] = cm.cmDateToString(s.DateOfBirth).split('.').map(Number);
  const y = g.year - age - (g.day < s.DateOfBirth.day ? 1 : 0);
  const r = E.dayFor(dd, mm, y) || E.dayFor(28, mm, y);
  return setBirth(db, s, r);
}
const isEuroRegistered = (s) => s.SquadSelectedFor === 2;
/** Registers (value 2) or unregisters (0) a player for Europe; people who are cup-tied or on loan (bits 0x18) are left alone */
function setEuro(db, s, on) {
  if (!s.Player || (s.SquadSelectedFor & 0x18)) return false;
  return setStaffField(db, s, 'SquadSelectedFor', on ? 2 : 0);
}
function setPlayerByte(db, s, key, value, max) {
  const p = s.Player; if (!p) return false;
  const i = db.players.indexOf(p), x = clampInt(value, 0, max);
  if (i < 0 || p[key] === x) return false;
  E.setField(db.container.read('player.dat'), 'player', i, key, x); p[key] = x; if (p.orig) p.orig[key] = x;
  touch(db, 'player.dat'); note(db, 'pl:' + i + key); return true;
}

// ------------------------------------------------------------------ awol.dat: "train willing"
const hasAwol = (db) => !!part(db, 'awol.dat');
function awolMissed(db, s) {
  const b = part(db, 'awol.dat'); if (!b) return false;
  const n = dv(b).getUint32(0, true);
  return s.index < n && (b[4 + s.index] & 2) !== 0;
}
function trainWilling(db, s) {
  const b = part(db, 'awol.dat'); if (!b) return false;
  const n = dv(b).getUint32(0, true);
  if (s.index >= n || !(b[4 + s.index] & 2)) return false;
  b[4 + s.index] &= ~2; touch(db, 'awol.dat'); note(db, 'awol:' + s.index); return true;
}

// ------------------------------------------------------------------ Validate
/** (club ids count the clubs first and then the national teams, as in the staff records) Looks for broken links: staff ids and club ids out of range or repeated in a list of a club or of Preferences.dat */
function validate(db, fix) {
  const rep = { clubLists: 0, clubBad: 0, clubDup: 0, prefRows: 0, prefBad: 0, prefDup: 0, fixed: 0 };
  const nStaff = db.staff.length, nClubs = db.clubs.length, nAllClubs = nClubs + (db.nationalTeams ? db.nationalTeams.length : 0);
  const club = db.container.read('club.dat'), cv = dv(club), COMP = F.COMPILED.club;
  const off = (name) => COMP.find((f) => f.name === name).offset;
  const LISTS = [['Squad', 50], ['Coaches', 5], ['Scouts', 7], ['Physios', 3], ['Directors', 3]];
  for (let i = 0; i < nClubs; i++) {
    for (const [name, cnt] of LISTS) {
      const seen = new Set(); rep.clubLists++;
      for (let k = 0; k < cnt; k++) {
        const at = i * F.SIZES.club + off(name) + 4 * k, x = cv.getInt32(at, true);
        if (x === -1) continue;
        let bad = false;
        if (x < -1 || x >= nStaff) { rep.clubBad++; bad = true; } else if (seen.has(x)) { rep.clubDup++; bad = true; } else seen.add(x);
        if (bad && fix) { cv.setInt32(at, -1, true); rep.fixed++; }
      }
    }
  }
  const pb = part(db, 'Preferences.dat');
  if (pb) {
    const pv = dv(pb), rows = Math.floor(pb.length / PREF);
    for (let r = 0; r < rows; r++) {
      rep.prefRows++;
      for (const [from, limit, label] of [[4, nAllClubs, 'clubs'], [28, nStaff, 'staff']]) {
        const seen = new Set();
        for (let k = 0; k < 6; k++) {
          const at = r * PREF + from + 4 * k, x = pv.getInt32(at, true);
          if (x === -1) continue;
          let bad = false;
          if (x < -1 || x >= limit) { rep.prefBad++; bad = true; } else if (seen.has(x)) { rep.prefDup++; bad = true; } else seen.add(x);
          if (bad && fix) { pv.setInt32(at, -1, true); rep.fixed++; }
        }
      }
    }
  }
  if (fix && rep.fixed) { touch(db, 'club.dat'); if (pb) touch(db, 'Preferences.dat'); note(db, 'validate'); }
  return rep;
}

const MAX_RANDOM = 200;
/** Random ability for a player or non player (1-200); the potential is not below the current ability */
function randomAbility(rec, which) {
  const r = () => 1 + Math.floor(Math.random() * MAX_RANDOM);
  if (which === 'ca') rec.CurrentAbility = r();
  else rec.PotentialAbility = Math.max(r(), rec.CurrentAbility);
}

module.exports = {
  setAge, setBirth, stadiumOf, setStadium,
  INJURY, injuryName, hasCondition, conditionOf, setCondition, injuryOf, heal, injured,
  prefsOf, setPref, clearPrefs, financeOf, setFinance, referees, setReferee, REF_ATTRS, setDivisionReputation, awards, setAwardReputation,
  CLUB_FIELDS, setClubField, setStaffField, isEuroRegistered, setEuro, setPlayerByte, hasAwol, awolMissed, trainWilling, validate, randomAbility,
};
