/*
 * CM Scout's model of a saved game or a database, read through the shared library cm0102-core (4.1.0 on).
 *
 * cm0102-core (lib/cm0102-core, the compiled library) reads the save container, the RLE parts, the records by the
 * field names of the Bosman Edition schema.json, the contracts, the game date and the 1-20 rating rule. This file
 * only turns those tables into the records the rest of CM Scout uses (the names of the Delphi CMDatabase component
 * by Michael Nygreen: Name, ShortName, CurrentAbility, ...), so columns, searches and lists are unchanged.
 *
 * A database (a Data folder of 20 .dat files) loads the same way: its staff are the 157-byte staff_file form (SI
 * data) or the 110-byte form (Update Team databases), its ratings are already 1-20, and it has no contracts. Ages are
 * those of a new game: the dates of the data are for the database profile's year (2001 for nearly every database).
 *
 * SCHEMAS below is CM Scout's view of each record (names and the original packed offsets); test/synth.js builds
 * synthetic saves from it.
 */
'use strict';

// ---------------------------------------------------------------- record schemas (packed, little endian)
const T = {
  i32: { size: 4 }, u16: { size: 2 }, u8: { size: 1 }, i8: { size: 1 },
  f64: { size: 8 }, bool: { size: 1 }, ptr: { size: 4 }, date: { size: 8 },
};
const str = (n) => ({ str: n, size: n });
const bytes = (n) => ({ bytes: n, size: n });
const ptrs = (n) => ({ ptrs: n, size: 4 * n });

const SHORT = 26, STANDARD = 51;
/** the Bosman Edition schema version whose record layout CM Scout reads */
const SCHEMA_VERSION = 1;   // schema.json version that cm0102-core reads

const SCHEMAS = {
  nation: [
    ['ID', 'i32'], ['Name', str(STANDARD)], ['GenderName', str(1)], ['ShortName', str(SHORT)],
    ['GenderShortName', str(1)], ['ThreeLetterName', str(4)], ['Nationality', str(SHORT)],
    ['Continent', 'i32'], ['Region', 'u8'], ['ActualRegion', 'u8'], ['FirstLanguage', 'u8'],
    ['SecondLanguage', 'u8'], ['ThirdLanguage', 'u8'], ['Capital', 'i32'], ['StateOfDevelopment', 'u8'],
    ['GroupMembership', 'u8'], ['NationalStadium', 'i32'], ['GameImportance', 'u8'], ['LeagueStandard', 'u8'],
    ['NumberClubs', 'u16'], ['NumberStaff', 'i32'], ['UpdateDay', 'u16'], ['Reputation', 'u16'],
    ['ForeColour1', 'i32'], ['BackColour1', 'i32'], ['ForeColour2', 'i32'], ['BackColour2', 'i32'],
    ['ForeColour3', 'i32'], ['BackColour3', 'i32'],
    ['FIFACoefficient', 'f64'], ['FIFACoefficient91', 'f64'], ['FIFACoefficient92', 'f64'],
    ['FIFACoefficient93', 'f64'], ['FIFACoefficient94', 'f64'], ['FIFACoefficient95', 'f64'],
    ['FIFACoefficient96', 'f64'], ['UEFACoefficient91', 'f64'], ['UEFACoefficient92', 'f64'],
    ['UEFACoefficient93', 'f64'], ['UEFACoefficient94', 'f64'], ['UEFACoefficient95', 'f64'],
    ['UEFACoefficient96', 'f64'],
    ['Rival1', 'ptr'], ['Rival2', 'ptr'], ['Rival3', 'ptr'],
    ['LeagueSelected', 'u8'], ['ShortlistOffset', 'i32'], ['GamesPlayed', 'u8'],
  ],
  division: [
    ['ID', 'i32'], ['Name', str(STANDARD)], ['GenderName', str(1)], ['ShortName', str(SHORT)],
    ['GenderShortName', str(1)], ['ThreeLetterName', str(4)], ['Scope', 'u8'], ['Selected', 'u8'],
    ['Continent', 'i32'], ['Nation', 'ptr'], ['ForeColour', 'i32'], ['BackColour', 'i32'], ['Reputation', 'u16'],
  ],
  club: [
    ['ID', 'i32'], ['Name', str(STANDARD)], ['GenderName', str(1)], ['ShortName', str(SHORT)],
    ['ShortGenderName', str(1)], ['Nation', 'ptr'], ['Division', 'ptr'], ['LastDivision', 'ptr'],
    ['LastPosition', 'u8'], ['ReserveDivision', 'ptr'], ['ProfessionalStatus', 'u8'], ['Cash', 'i32'],
    ['Stadium', 'i32'], ['OwnStadium', 'u8'], ['ReserveStadium', 'i32'], ['MatchDay', 'u8'],
    ['Attendance', 'i32'], ['MinAttendance', 'i32'], ['MaxAttendance', 'i32'], ['Training', 'u8'],
    ['Reputation', 'u16'], ['PLC', 'u8'],
    ['ForeColour1', 'i32'], ['BackColour1', 'i32'], ['ForeColour2', 'i32'], ['BackColour2', 'i32'],
    ['ForeColour3', 'i32'], ['BackColour3', 'i32'],
    ['FavStaff1', 'ptr'], ['FavStaff2', 'ptr'], ['FavStaff3', 'ptr'],
    ['DisStaff1', 'ptr'], ['DisStaff2', 'ptr'], ['DisStaff3', 'ptr'],
    ['Rival1', 'ptr'], ['Rival2', 'ptr'], ['Rival3', 'ptr'],
    ['Chairman', 'ptr'], ['Directors', ptrs(3)], ['Manager', 'ptr'], ['AssistantManager', 'ptr'],
    ['Squad', ptrs(50)], ['Coaches', ptrs(5)], ['Scouts', ptrs(7)], ['Physios', ptrs(3)],
    ['EuroFlag', 'i32'], ['EuroSeeding', 'u8'], ['TeamSelected', ptrs(20)],
    ['TacticTraining', ptrs(4)], ['TacticSelected', 'i32'], ['HasLinkedClub', 'u8'],
  ],
  name: [['Name', str(STANDARD)], ['ID', 'i32'], ['Nation', 'ptr'], ['Count', 'u8']],
  // The in-memory Delphi record is longer (Scouted/GKScout/...); only the first 70 bytes come from the file.
  player: [
    ['ID', 'i32'], ['SquadNumber', 'u8'], ['CurrentAbility', 'u16'], ['PotentialAbility', 'u16'],
    ['HomeReputation', 'u16'], ['CurrentReputation', 'u16'], ['WorldReputation', 'u16'],
    ...['Goalkeeper', 'Sweeper', 'Defender', 'DefensiveMidfielder', 'Midfielder', 'AttackingMidfielder',
      'Attacker', 'WingBack', 'RightSide', 'LeftSide', 'Central', 'FreeRole'].map((n) => [n, 'i8']),
    ...['Acceleration', 'Aggression', 'Agility', 'Anticipation', 'Balance', 'Bravery', 'Consistency',
      'Corners', 'Crossing', 'Decisions', 'Dirtiness', 'Dribbling', 'Finishing', 'Flair', 'FreeKicks',
      'Handling', 'Heading', 'ImportantMatches', 'InjuryProneness', 'Jumping', 'Leadership', 'LeftFoot',
      'LongShots', 'Marking', 'Movement', 'NaturalFitness', 'OneOnOnes', 'PlayerPace', 'Passing',
      'Penalties', 'Positioning', 'Reflexes', 'RightFoot', 'Stamina', 'Strength', 'Tackling', 'Teamwork',
      'Technique', 'ThrowIns', 'Versatility', 'Vision', 'WorkRate'].map((n) => [n, 'i8']),
    ['PlayerMorale', 'u8'],
  ],
  nonplayer: [
    ['ID', 'i32'], ['CurrentAbility', 'u16'], ['PotentialAbility', 'u16'], ['HomeReputation', 'u16'],
    ['CurrentReputation', 'u16'], ['WorldReputation', 'u16'],
    ...['Attacking', 'Business', 'Coaching', 'CoachingGks', 'CoachingTechnique', 'Directness', 'Discipline',
      'FreeRoles', 'Interference', 'Judgement', 'JudgingPotential', 'ManHandling', 'Marking', 'Motivating',
      'Offside', 'Patience', 'Physiotherapy', 'Pressing', 'Resources', 'Tactics', 'Youngsters'].map((n) => [n, 'u8']),
    ...['Goalkeeper', 'Sweeper', 'Defender', 'DefensiveMidfielder', 'Midfielder', 'AttackingMidfielder',
      'Attacker', 'WingBack'].map((n) => [n, 'i32']),
    ['Formation', 'u8'],
  ],
  // The in-memory record has two extra pointers (Contract, LoanContract) after the 110 bytes of file data.
  staff: [
    ['ID', 'i32'], ['FirstName', 'ptr'], ['SecondName', 'ptr'], ['CommonName', 'ptr'],
    ['DateOfBirth', 'date'], ['YearOfBirth', 'u16'], ['Nation', 'ptr'], ['SecondNation', 'ptr'],
    ['IntApps', 'u8'], ['IntGoals', 'u8'], ['NationalJob', 'ptr'], ['JobForNation', 'u8'],
    ['DateJoinedNation', 'date'], ['DateExpiresNation', 'date'], ['ClubJob', 'ptr'], ['JobForClub', 'u8'],
    ['DateJoinedClub', 'date'], ['DateExpiresClub', 'date'], ['Wage', 'i32'], ['Value', 'i32'],
    ['Adaptability', 'u8'], ['Ambition', 'u8'], ['Determination', 'u8'], ['Loyality', 'u8'],
    ['Pressure', 'u8'], ['Professionalism', 'u8'], ['Sportsmanship', 'u8'], ['Temperament', 'u8'],
    ['PlayingSquad', 'u8'], ['Classification', 'u8'], ['ClubValuation', 'u8'],
    ['Player', 'ptr'], ['StaffPreferences', 'i32'], ['NonPlayer', 'ptr'], ['SquadSelectedFor', 'u8'],
  ],
  contract: [
    ['ID', 'i32'], ['Club', 'ptr'], ['Unknown1', bytes(4)], ['Wage', 'i32'], ['GoalBonus', 'i32'],
    ['AssistBonus', 'i32'], ['CleanSheetBonus', 'i32'], ['NonPromotionRC', 'u8'], ['MinimumFeeRC', 'u8'],
    ['NonPlayingRC', 'u8'], ['RelegationRC', 'u8'], ['ManagerJobRC', 'u8'], ['ReleaseFee', 'i32'],
    ['DateStarted', 'date'], ['ContractExpires', 'date'], ['ContractType', 'u8'], ['Unknown2', bytes(19)],
    ['LeavingOnBosman', 'bool'], ['TransferArrangedFor', 'ptr'], ['TransferStatus', 'u8'], ['SquadStatus', 'u8'],
  ],
};

const SIZES = {
  block: 268, nation: 290, division: 107, club: 581, name: 60,
  player: 70, nonplayer: 68, staff: 110, contract: 80,
};

// Compile each schema into [name, kind, offset, extra] and verify the packed size.
const COMPILED = {};
for (const [rec, fields] of Object.entries(SCHEMAS)) {
  let off = 0;
  COMPILED[rec] = fields.map(([name, t]) => {
    const def = typeof t === 'string' ? { ...T[t], kind: t } : t;
    const f = { name, offset: off, def };
    off += def.size;
    return f;
  });
  const expected = SIZES[rec];
  if (off !== expected) throw new Error(`Schema ${rec}: packed size ${off} != expected ${expected}`);
}

// ---------------------------------------------------------------- the shared library (text + saved game container only)
const core = require('../../lib/cm0102-core/dist/src');

/** The text at `start`, at most `len` bytes, up to the first 0 byte (Windows-1252, as the game's files) */
function decodeCString(u8, start, len) { return core.decodeText(u8, start, len); }

/** Windows-1252 bytes of a text (for CSV / TXT files that Excel and the game's tools read); unknown letters become '?' */
function encodeWindows1252(s) {
  const out = [];
  for (const ch of s) { let b; try { b = core.encodeTextBytes(ch); } catch (e) { b = [0x3f]; } out.push(b.length === 1 ? b[0] : 0x3f); }
  return Uint8Array.from(out);
}

// ---------------------------------------------------------------- the three games
/**
 * CM3 Series Suite reads the saved games of Championship Manager 98/99 (cm3.exe 3.04e), 99/00 and 00/01. They share the
 * container, the record sizes of club / nation / staff / player / non player and the field offsets of these records
 * with CM 01/02 (checked on a saved game of each game), and differ in some details:
 *  - contract.dat: 72 byte records (98/99) or 76 byte records (99/00, 00/01), after a count (and for 99/00 and
 *    00/01 an empty list of offers first),
 *  - general.dat: where the game date is,
 *  - Flair is one of the ability dependent attributes in 98/99 only (19 of them; 18 in 99/00 and 00/01).
 */
const GAMES = {
  cm9899: { id: 'cm9899', name: 'Championship Manager 98/99', short: '98/99', exe: 'cm3.exe', contractSize: 72, flairRelative: true },
  cm9900: { id: 'cm9900', name: 'Championship Manager 99/00', short: '99/00', exe: 'cm9900.exe', contractSize: 76, flairRelative: false },
  cm0001: { id: 'cm0001', name: 'Championship Manager 00/01', short: '00/01', exe: 'cm0001.exe', contractSize: 76, flairRelative: false },
};

/** Which game wrote a saved game: 00/01 has media.dat (and the Greek leagues), 99/00 has fine.dat and awol.dat, 98/99 neither */
function detectGame(container) {
  if (container.has('media.dat') || container.has('Greek Premier Division_144.tmp')) return GAMES.cm0001;
  if (container.has('fine.dat') || container.has('awol.dat')) return GAMES.cm9900;
  return GAMES.cm9899;
}

// ---------------------------------------------------------------- attribute conversion
// The save stores 18 attributes (19 in 98/99) as s8 bytes relative to the player's own current ability (checked on a
// saved game of each game: those bytes are mostly above 127); the game shows (function 0x4C9FE0 in cm3.exe, the same
// formula as CM 01/02):
//   x = 10 + 0.05 * (2 * raw + a),  rating = trunc(clamp((x + 0.1 x^2) / 3 + 0.5, 1, 20))
// a is the current ability, or a tenth of it for Crossing, Dribbling, Finishing, Marking, Movement, Vision when the
// Goalkeeper rating is 20, and for Handling, Reflexes when it is below 15 (the rule that was confirmed on the screen
// of CM 01/02; for the older games it is assumed to be the same).
const DEPENDENT = ['Anticipation', 'Crossing', 'Decisions', 'Dribbling', 'Finishing', 'Handling', 'Heading', 'LongShots',
  'Marking', 'Movement', 'OneOnOnes', 'Passing', 'Penalties', 'Positioning', 'Reflexes', 'Tackling', 'ThrowIns', 'Vision'];
/** the fields stored relative to the ability, in the order of p.raw (98/99 adds Flair) */
const RELATIVE = DEPENDENT;
require('../../lib/cm0102-core/dist/src/scout/inmatch').setRelative(RELATIVE);
const relativeOf = (game) => (game && game.flairRelative ? [...DEPENDENT, 'Flair'] : DEPENDENT);
const GK_SCALED = new Set(['Crossing', 'Dribbling', 'Finishing', 'Marking', 'Movement', 'Vision']);
const KEEPER_SCALED = new Set(['Handling', 'Reflexes']);

function ratingFromRaw(raw, a) {
  const x = 10 + 0.05 * (2 * (raw > 127 ? raw - 256 : raw) + a);
  const r = Math.trunc((x + 0.1 * x * x) / 3 + 0.5);
  return Math.min(20, Math.max(1, r));
}
/** true when field k uses a tenth of the current ability for a player with this Goalkeeper rating */
function isScaled(k, goalkeeper) {
  if (GK_SCALED.has(k)) return goalkeeper === 20;
  if (KEEPER_SCALED.has(k)) return goalkeeper < 15;
  return false;
}
/** Turns the relative bytes of a player record into the 1-20 ratings the game shows (keeps the bytes in p.raw) */
function playerConvert(p, game) {
  const fields = relativeOf(game);
  p.raw = Int8Array.from(fields, (k) => (p[k] > 127 ? p[k] - 256 : p[k]) | 0);
  p.rawFields = fields;
  for (const k of fields) {
    const a = isScaled(k, p.Goalkeeper) ? p.CurrentAbility / 10 : p.CurrentAbility;
    p[k] = ratingFromRaw(p[k], a);
  }
}
/** The rating that a stored byte shows for a player */
function shownRating(k, raw, p) { return ratingFromRaw(raw, isScaled(k, p.Goalkeeper) ? p.CurrentAbility / 10 : p.CurrentAbility); }
/** The stored byte that makes the game show `rating` for a player (the nearest one) */
function rawForRating(k, rating, p) {
  const a = isScaled(k, p.Goalkeeper) ? p.CurrentAbility / 10 : p.CurrentAbility;
  let best = 0, bd = 1e9;
  for (let r = -128; r < 128; r++) {
    const d = Math.abs(ratingFromRaw(r & 0xff, a) - rating);
    if (d < bd) { bd = d; best = r; }
  }
  return best & 0xff;
}

// In 00/01 eight attributes of the non players are relative to their current ability too (as in CM 01/02); in 98/99 and
// 99/00 all of them are plain 0-20 bytes (checked on a saved game of each game).
const NP_RELATIVE = ['Coaching', 'CoachingGks', 'Judgement', 'JudgingPotential', 'ManHandling', 'Motivating', 'Physiotherapy', 'Tactics'];
function nonPlayerConvert(n, game) {
  if (game.id !== 'cm0001') return;
  n.rawRel = {};
  for (const k of NP_RELATIVE) { n.rawRel[k] = n[k]; n[k] = ratingFromRaw(n[k], n.CurrentAbility); }
}

// ---------------------------------------------------------------- reading the records
const rd = {
  i32: (v, o) => v.getInt32(o, true), u16: (v, o) => v.getUint16(o, true), u8: (v, o) => v.getUint8(o),
  i8: (v, o) => v.getInt8(o), f64: (v, o) => v.getFloat64(o, true), ptr: (v, o) => v.getInt32(o, true),
  bool: (v, o) => v.getUint8(o) !== 0,
  date: (v, o) => ({ day: v.getUint16(o, true), year: v.getUint16(o + 2, true), leap: v.getUint32(o + 4, true) & 1 }),
};
/** Reads rows [from, to) of fixed size records of kind `rec` from the bytes `u8` (no header) */
function readRows(u8, rec, from = 0, to = null, stride = 0) {
  const fields = COMPILED[rec], size = stride || SIZES[rec];
  const n = to === null ? Math.floor(u8.length / size) : to;
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const out = new Array(n - from);
  for (let r = from; r < n; r++) {
    const base = r * size, o = {};
    for (const f of fields) {
      const d = f.def, at = base + f.offset;
      if (d.str !== undefined) o[f.name] = decodeCString(u8, at, d.str);
      else if (d.ptrs !== undefined) { const a = new Array(d.ptrs); for (let i = 0; i < d.ptrs; i++) a[i] = v.getInt32(at + 4 * i, true); o[f.name] = a; }
      else if (d.bytes !== undefined) o[f.name] = u8.slice(at, at + d.bytes);
      else o[f.name] = rd[d.kind](v, at);
      if (f.name === 'PotentialAbility' && o[f.name] > 32767) o[f.name] -= 65536;   // -1 / -2 = random PA, stored as 65535 / 65534
    }
    out[r - from] = o;
  }
  return out;
}

/** The game date: [day u16, year u16, flag u32] twice in a row in general.dat (found by that pattern) */
function findGameDate(g) {
  const v = new DataView(g.buffer, g.byteOffset, g.byteLength);
  for (let i = 0; i + 16 <= Math.min(g.length, 70000); i++) {
    const day = v.getUint16(i, true), year = v.getUint16(i + 2, true), flag = v.getUint32(i + 4, true);
    if (year < 1997 || year > 2003 || day > 366 || flag > 1) continue;
    if (v.getUint16(i + 8, true) === day && v.getUint16(i + 10, true) === year && v.getUint32(i + 12, true) === flag) return { day, year, leap: flag };
  }
  return null;
}

/** Where the contracts of 99/00 and 00/01 start: after the list of the squad status offers ([count] then records), -1 = not found. The list is empty in
 *  every saved game we have; the size of its record is 21 bytes in CM 01/02, so other sizes are tried too, and the contracts found there must make sense. */
function afterOffers(v, size) {
  const len = v.byteLength, offers = len >= 8 ? v.getUint32(0, true) : 0;
  if (!offers) return len >= 8 ? 4 : -1;
  if (offers > 100000) return -1;
  const fits = (at) => {
    if (at + 4 > len) return false;
    const count = v.getUint32(at, true); at += 4;
    if (!count || count > 100000 || at + count * size > len) return false;
    for (const j of new Set([0, 1, count >> 1, count - 1])) {
      if (j >= count) continue;
      const b = at + j * size, started = v.getUint16(b + 39, true), expires = v.getUint16(b + 47, true);
      if (v.getInt32(b, true) < 0 || v.getInt32(b, true) > 200000 || v.getInt32(b + 4, true) < -1 || v.getInt32(b + 4, true) > 20000 || v.getInt32(b + 12, true) < 0) return false;
      if (started > 2200 || expires < 1950 || expires > 2200) return false;
    }
    return true;
  };
  for (const n of [21, ...Array.from({ length: 77 }, (_, i) => i + 4)]) if (fits(4 + offers * n)) return 4 + offers * n;
  return -1;
}

/** The contracts: [count] then records (98/99); [offers count, offers...] [count] then records (99/00, 00/01) */
function readContracts(game, u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), size = game.contractSize;
  const at0 = game.id === 'cm9899' ? 0 : afterOffers(v, size);
  if (at0 < 0) return [];
  let at = at0;
  const count = v.getUint32(at, true); at += 4;
  if (count > 100000 || at + count * size > u8.length) return [];
  const list = [];
  const tail = size - 6; // transfer arranged (i32), transfer status (u8), squad status (u8)
  for (let j = 0; j < count; j++) {
    const b = at + j * size;
    const bytes = (o, n) => u8.slice(b + o, b + o + n);
    list.push({
      ID: v.getInt32(b, true), Club: v.getInt32(b + 4, true), Unknown1: bytes(8, 4), Wage: v.getInt32(b + 12, true),
      GoalBonus: v.getInt32(b + 16, true), AssistBonus: v.getInt32(b + 20, true), CleanSheetBonus: v.getInt32(b + 24, true),
      NonPromotionRC: u8[b + 28], MinimumFeeRC: u8[b + 29], NonPlayingRC: u8[b + 30], RelegationRC: u8[b + 31], ManagerJobRC: u8[b + 32],
      ReleaseFee: v.getInt32(b + 33, true),
      DateStarted: rd.date(v, b + 37), ContractExpires: rd.date(v, b + 45), ContractType: u8[b + 53], Unknown2: bytes(54, tail - 54),
      LeavingOnBosman: false, TransferArrangedFor: v.getInt32(b + tail, true), TransferStatus: u8[b + tail + 4], SquadStatus: u8[b + tail + 5],
      _offset: b, _offsetTail: tail,
    });
  }
  return list;
}


/** index.dat of a Data folder: entries of 67 bytes (file name 51, table id, row count, offset, format) after 8 bytes */
function readIndex(files) {
  const b = files.get('index.dat');
  if (!b) throw new Error('This folder has no index.dat, so it is not the Data folder of a Championship Manager game.');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tables = {};
  for (let o = 8; o + 67 <= b.length; o += 67) tables[v.getInt32(o + 51, true)] = { count: v.getInt32(o + 55, true), offset: v.getInt32(o + 59, true) };
  const need = [0, 1, 4, 6, 9, 10, 12];
  for (const t of need) if (!tables[t]) throw new Error('index.dat does not list a table that the game databases have (' + t + ').');
  const staff = files.get('staff.dat');
  if (!staff || staff.length < tables[10].offset + tables[10].count * SIZES.player) throw new Error('staff.dat is shorter than index.dat says.');
  const gap = tables[9].offset - tables[6].count * 157;
  if (gap < 0 || gap > 1000) throw new Error('This database is not in the form of the three old games (staff rows are not 157 bytes).');
  // the game: by the number of divisions (152 = 98/99, 175 = 99/00, 282 = 00/01)
  const byDiv = { 152: GAMES.cm9899, 175: GAMES.cm9900, 282: GAMES.cm0001 }[tables[12].count];
  const game = byDiv || (tables[4].count > 203 ? GAMES.cm0001 : GAMES.cm9900);
  return { tables, game, staff: tables[6], nonPlayer: tables[9], player: tables[10] };
}

// ---------------------------------------------------------------- loader
const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * Loads a saved game of CM 98/99, 99/00 or 00/01 (the bytes of a .sav).
 * @param {Uint8Array} input
 * @param {{onStatus?:(s:string)=>void, onProgress?:(p:number)=>void, yieldUI?:boolean}} [cb]
 */
async function loadDatabase(input, cb = {}) {
  const status = cb.onStatus || (() => {});
  const progress = cb.onProgress || (() => {});
  const yieldUI = cb.yieldUI !== false;
  const step = async (label) => { status(label); progress(0); if (yieldUI) await tick(); };

  await step('Loading Blocks');
  let container = null, isFolder = false, game, part, blocks, gameDate, folder = null;
  if (input instanceof Uint8Array) {
    try { container = new core.SaveContainer(input); } catch (e) { throw new Error(`Not a valid Championship Manager saved game (${e.message})`); }
    for (const n of ['general.dat', 'nation.dat', 'club_comp.dat', 'club.dat', 'player.dat', 'staff.dat', 'contract.dat'])
      if (!container.has(n)) throw new Error(`Block ${n} not found in saved game`);
    game = detectGame(container);
    part = (n) => container.read(n);
    blocks = container.realParts().map((p) => ({ name: p.name, size: p.size }));
    gameDate = findGameDate(part('general.dat'));
    if (!gameDate) throw new Error('The date of the saved game was not found in general.dat');
  } else {
    // the Data folder of a game: { files: { 'staff.dat': bytes, ... }, game?: 'cm9899' | 'cm9900' | 'cm0001' }
    isFolder = true;
    const files = new Map(Object.entries(input.files || {}).map(([k, v]) => [k.toLowerCase(), v]));
    folder = readIndex(files);
    game = (input.game && GAMES[input.game]) || folder.game;
    part = (n) => { const b = files.get(n.toLowerCase()); if (!b) throw new Error(`The file ${n} is not in this folder`); return b; };
    blocks = [];
    gameDate = newGameDate(game.id === 'cm9899' ? 1998 : game.id === 'cm9900' ? 1999 : 2000);
  }

  const ref = (idx, list) => (idx >= 0 && idx < list.length ? list[idx] : null);
  const rows = async (name, rec, label, from, to, post) => {
    await step(label);
    const list = readRows(part(name), rec, from, to);
    if (post) list.forEach(post);
    return list;
  };

  const nations = await rows('nation.dat', 'nation', 'Loading Nations');
  for (const n of nations) { n.Rival1 = ref(n.Rival1, nations); n.Rival2 = ref(n.Rival2, nations); n.Rival3 = ref(n.Rival3, nations); }
  const divisions = await rows('club_comp.dat', 'division', 'Loading Divisions');
  for (const d of divisions) d.Nation = ref(d.Nation, nations);
  const clubs = await rows('club.dat', 'club', 'Loading Clubs');
  const nationalTeams = (container ? container.has('nat_club.dat') : !!input.files && Object.keys(input.files).some((k) => k.toLowerCase() === 'nat_club.dat')) ? await rows('nat_club.dat', 'club', 'Loading National Teams') : [];
  nationalTeams.forEach((t, j) => {
    t.index = j; t.kind = j < nations.length ? 'Senior' : 'U21';
    t.Nation = ref(t.Nation, nations);
    if (t.kind === 'U21') { t.Name += ' U21'; t.ShortName += ' U21'; }
    t.Staff = [];
  });
  for (const c of clubs) {
    c.Nation = ref(c.Nation, nations); c.Division = ref(c.Division, divisions);
    c.LastDivision = ref(c.LastDivision, divisions); c.ReserveDivision = ref(c.ReserveDivision, divisions);
  }
  for (const c of clubs) { c.Rival1 = ref(c.Rival1, clubs); c.Rival2 = ref(c.Rival2, clubs); c.Rival3 = ref(c.Rival3, clubs); }

  const firstNames = await rows('first_names.dat', 'name', 'Loading First Names');
  const secondNames = await rows('second_names.dat', 'name', 'Loading Second Names');
  const commonNames = await rows('common_names.dat', 'name', 'Loading Common Names');
  for (const list of [firstNames, secondNames, commonNames]) for (const n of list) n.Nation = ref(n.Nation, nations);

  let players, nonPlayers, staff;
  if (!isFolder) {
    players = await rows('player.dat', 'player', 'Loading Players', 0, null, (p) => { p.scouted = false; playerConvert(p, game); });
    nonPlayers = await rows('nonplayer.dat', 'nonplayer', 'Loading Non Players', 0, null, (n) => nonPlayerConvert(n, game));
    staff = await rows('staff.dat', 'staff', 'Loading Staff', 0, null, (s, j) => { s.index = j; s.Contract = null; s.LoanContract = null; });
  } else {
    // a database holds the 1-20 values themselves; the people are in staff.dat (157 byte rows), then non players and players
    await step('Loading Players');
    const sf = part('staff.dat');
    players = readRows(sf.subarray(folder.player.offset), 'player', 0, folder.player.count);
    players.forEach((p) => { p.scouted = false; });
    nonPlayers = readRows(sf.subarray(folder.nonPlayer.offset), 'nonplayer', 0, folder.nonPlayer.count);
    await step('Loading Staff');
    staff = readRows(sf, 'staff', 0, folder.staff.count, 157);
    // the 157 byte form keeps the links to the player and non player records at +145 and +153 (the 110 byte form of a save at +97 and +105)
    const sv = new DataView(sf.buffer, sf.byteOffset, sf.byteLength);
    staff.forEach((s, j) => { s.index = j; s.Contract = null; s.LoanContract = null; s.Player = sv.getInt32(j * 157 + 145, true); s.NonPlayer = sv.getInt32(j * 157 + 153, true); s.StaffPreferences = -1; });
  }
  for (const s of staff) {
    s.FirstName = ref(s.FirstName, firstNames); s.SecondName = ref(s.SecondName, secondNames); s.CommonName = ref(s.CommonName, commonNames);
    s.Nation = ref(s.Nation, nations); s.SecondNation = ref(s.SecondNation, nations);
    const nt = s.NationalJob >= clubs.length ? ref(s.NationalJob - clubs.length, nationalTeams) : null;
    s.NationalTeam = nt;
    s.NationalJob = nt ? nt.Nation : null;
    if (nt) nt.Staff.push(s);
    s.ClubJob = ref(s.ClubJob, clubs);
    s.Player = ref(s.Player, players);
    s.NonPlayer = ref(s.NonPlayer, nonPlayers);
  }
  const STAFF_REFS = ['FavStaff1', 'FavStaff2', 'FavStaff3', 'DisStaff1', 'DisStaff2', 'DisStaff3', 'Chairman', 'Manager', 'AssistantManager'];
  const STAFF_ARRAYS = ['Directors', 'Squad', 'Coaches', 'Scouts', 'Physios', 'TeamSelected'];
  for (const c of [...clubs, ...nationalTeams]) {
    for (const k of STAFF_REFS) c[k] = ref(c[k], staff);
    for (const k of STAFF_ARRAYS) c[k] = c[k].map((i) => ref(i, staff));
  }

  await step('Loading Contracts');
  const contracts = isFolder ? [] : readContracts(game, part('contract.dat'));
  for (const c of contracts) {
    c.Club = ref(c.Club, clubs);
    c.TransferArrangedFor = ref(c.TransferArrangedFor, clubs);
    const st = c.ID >= 0 && c.ID < staff.length ? staff[c.ID] : null;
    if (st) {
      if (st.Contract === null) st.Contract = c;
      else if (st.Contract.Club === st.ClubJob) { st.LoanContract = st.Contract; st.Contract = c; }
      else st.LoanContract = c;
    }
  }

  progress(100);
  return {
    kind: isFolder ? 'database' : 'save', game: game.id, gameInfo: game, dataYear: isFolder ? gameDate.year : null, dateShift: 0,
    compressed: container ? container.compressed : false, version: container ? container.version : 0,
    schemaWarning: null, gameDate, blocks, nations, divisions, clubs, nationalTeams, firstNames, secondNames, commonNames,
    players, nonPlayers, staff, contracts, container,
  };
}
const newGameDate = (year) => ({ day: 194, year, leap: 0 });

module.exports = {
  GAMES, detectGame, loadDatabase, readRows, readContracts, findGameDate, SCHEMAS, COMPILED, SIZES, playerConvert, rawForRating, shownRating,
  ratingFromRaw, isScaled, NP_RELATIVE, decodeCString, encodeWindows1252, newGameDate, core, RELATIVE, relativeOf,
};
