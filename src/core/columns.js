/* Column model - mirrors TListContents.GetColumnText / GetColumnInteger / CompareNodes of SearchUnit.pas */
'use strict';
const baseDefs = require('../../lib/cm0102-core/dist/src/scout/columnDefs');
const RR = require('../../lib/cm0102-core/dist/src/scout/roleRating');
/** Extra column(s) added after the original 76: Best Role Rating (sort tag 4 = role rating, descending) */
const BEST_ROLE = baseDefs.length;
const IM = require('../../lib/cm0102-core/dist/src/scout/inmatch');
/** 4.2: one column per attribute that has an in-match value of its own (sort tag 5 = in-match value, descending) */
const IM_BASE = baseDefs.length + 1;
// the in-match columns are a CM 01/02 model: not in CM3 Series Suite
const defs = [...baseDefs, ['Best Role Rating', 4, 125]];
const IM_FIELD = (col) => (col >= IM_BASE && col < IM_BASE + IM.FIELDS.length ? IM.FIELDS[col - IM_BASE] : null);
const F = require('../../lib/cm0102-core/dist/src/scout/cmfunctions');
const S = require('../../lib/cm0102-core/dist/src/scout/scout');

const NAME = 41, NATION = 43, CLUB = 11, POSITION = 51, ABILITY = 0, POT_ABILITY = 53, AGE = 3, VALUE = 71,
  SCOUT = 59, DOB = 20;

/** Initial layout (the layout seen in the original screenshots). */
const INITIAL_COLUMNS = [NAME, NATION, CLUB, POSITION, DOB, ABILITY, POT_ABILITY, AGE, VALUE, SCOUT, BEST_ROLE];
/** DEFAULT_COLUMNS of the Delphi source */
const DEFAULT_COLUMNS = [41, 43, 11, 51, 0, 53, 3, 71, 59];

// player-record based integer columns
const PLAYER_INT = {
  0: 'CurrentAbility', 53: 'PotentialAbility', 29: 'HomeReputation', 19: 'CurrentReputation', 75: 'WorldReputation',
  1: 'Acceleration', 4: 'Aggression', 5: 'Agility', 7: 'Anticipation', 8: 'Balance', 9: 'Bravery', 13: 'Consistency',
  16: 'Corners', 18: 'Crossing', 21: 'Decisions', 23: 'Dirtiness', 24: 'Dribbling', 25: 'Finishing', 26: 'Flair',
  60: 'FreeKicks', 27: 'Handling', 28: 'Heading', 30: 'ImportantMatches', 32: 'InjuryProneness', 34: 'Jumping',
  31: 'Leadership', 35: 'LeftFoot', 36: 'LongShots', 39: 'Marking', 46: 'Movement', 42: 'NaturalFitness',
  47: 'OneOnOnes', 48: 'PlayerPace', 49: 'Passing', 50: 'Penalties', 52: 'Positioning', 56: 'Reflexes',
  58: 'RightFoot', 63: 'Stamina', 64: 'Strength', 65: 'Tackling', 66: 'Teamwork', 67: 'Technique',
  69: 'ThrowIns', 72: 'Versatility', 17: 'Vision', 74: 'WorkRate',
};
// staff-record based integer columns
const STAFF_INT = { 73: 'Wage', 10: 'IntApps', 33: 'IntGoals', 71: 'Value', 2: 'Adaptability', 6: 'Ambition',
  22: 'Determination', 37: 'Loyality', 54: 'Pressure', 55: 'Professionalism', 61: 'Sportsmanship', 68: 'Temperament' };
// release-clause columns: [column] -> contract field
const RELEASE = { 40: 'MinimumFeeRC', 44: 'NonPlayingRC', 45: 'NonPromotionRC', 57: 'RelegationRC', 38: 'ManagerJobRC' };

function getInt(col, s, gameDate) {
  if (col === 12) return s.ClubJob ? s.ClubJob.Reputation : 0;
  if (PLAYER_INT[col]) return s.Player[PLAYER_INT[col]];
  if (STAFF_INT[col]) return s[STAFF_INT[col]];
  if (RELEASE[col]) return s.Contract && s.Contract[RELEASE[col]] > 0 ? s.Contract.ReleaseFee : 0;
  if (col === AGE) return F.cmAge(gameDate, s.DateOfBirth);
  return 0;
}

function nameText(s) {
  if (s.CommonName && s.CommonName.Name !== '') return s.CommonName.Name;
  return `${s.SecondName ? s.SecondName.Name : ''}, ${s.FirstName ? s.FirstName.Name : ''}`;
}

/** In-match value of column col for staff s (null: not known, a database holds no stored bytes) */
function inMatch(col, s, gameDate) {
  const f = IM_FIELD(col);
  return f && s.Player ? IM.value(s.Player, f, F.cmAge(gameDate, s.DateOfBirth)) : null;
}

function getText(col, s, gameDate) {
  if (col >= IM_BASE) return IM.fmt(inMatch(col, s, gameDate));
  switch (col) {
    case 11: return s.ClubJob ? s.ClubJob.ShortName : '';
    case 12: return String(s.ClubJob ? s.ClubJob.Reputation : 0);
    case 43: {
      if (!s.Nation) return '';
      return s.SecondNation ? `${s.Nation.ShortName}/${s.SecondNation.ShortName}` : s.Nation.ShortName;
    }
    case 51: return F.shortPosition(s.Player);
    case 14: return s.ClubJob ? F.cmDateToString(s.DateExpiresClub) : '';
    case 15: return s.Contract ? F.contractTypeToStr(s.Contract.ContractType) : '';
    case 70: return s.Contract ? F.transferStatusToStr(s.Contract.TransferStatus) : '';
    case 62: return s.Contract ? F.squadStatusToStr(s.Contract.SquadStatus) : '';
    case 41: return nameText(s);
    case 20: return F.cmDateToString(s.DateOfBirth);
    case 59: return S.scoutRating(s);
    case BEST_ROLE: return RR.bestText(s);
    default: return String(getInt(col, s, gameDate));
  }
}

const compareText = (a, b) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; };

/** Comparison for ascending order (CompareNodes): ints & scout rating are descending, text/dates ascending */
function compare(col, a, b, gameDate) {
  const tag = defs[col][1];
  switch (tag) {
    case 0: { const x = getInt(col, a, gameDate), y = getInt(col, b, gameDate); return x < y ? 1 : x === y ? 0 : -1; }
    case 1: return compareText(getText(col, a, gameDate), getText(col, b, gameDate));
    case 2: {
      const dateOf = (s) => {
        if (col === 14) return s.ClubJob ? s.DateExpiresClub : { day: 0, year: 0 };
        return s.DateOfBirth;
      };
      const x = dateOf(a), y = dateOf(b);
      if (x.year !== y.year) return x.year < y.year ? -1 : 1;
      return x.day === y.day ? 0 : x.day < y.day ? -1 : 1;
    }
    case 3: { const x = S.scoutRatingDbl(a), y = S.scoutRatingDbl(b); return x === y ? 0 : x > y ? -1 : 1; }
    case 4: { const x = RR.bestValue(a), y = RR.bestValue(b); return x === y ? 0 : x > y ? -1 : 1; }
    case 5: { const x = inMatch(col, a, gameDate) ?? -1, y = inMatch(col, b, gameDate) ?? -1; return x === y ? 0 : x > y ? -1 : 1; }
    default: return 0;
  }
}

module.exports = {
  defs, getInt, getText, compare, nameText, inMatch, IM_BASE,
  NAME, NATION, CLUB, POSITION, ABILITY, POT_ABILITY, AGE, VALUE, SCOUT, DOB, BEST_ROLE,
  INITIAL_COLUMNS, DEFAULT_COLUMNS,
};
