/*
 * Scout lists (.pls) of Championship Manager 98/99, 99/00 and 00/01, written the way the games write them.
 *
 * The layout was read from a shortlist saved by each of the three games (3 players each, kept in test/data):
 *   0x000  6   9E 4A 02 00 01 01
 *   0x006  list name (101 bytes, zero filled)       0x06B  author name (252 bytes)
 *   0x167  4   (the games write a different number each time; 0 is accepted, like CM 01/02 accepts it)
 *   0x16B  4   250 (the most players in a list)     0x16F  4  player count N
 *   0x173  N * recordSize   { int32 firstNameId, secondNameId, commonNameId, staffId;
 *                             date of birth (u16 day, u16 year, u32 leap); the date of the game (same form); zero bytes }
 *          recordSize = 43 (98/99, 99/00), 44 (00/01: last byte 0x0F)
 *   end    166 (98/99) or 186 (99/00, 00/01) bytes with the list settings, copied from the games' own files
 */
'use strict';
const T = require('./oldPlsTrailers');

const HEADER_SIZE = 0x173, COUNT_OFFSET = 0x16f, MAX_PLAYERS = 250;
const hex = (s) => Uint8Array.from(s.match(/../g).map((h) => parseInt(h, 16)));
const ascii = (s) => Array.from(s, (c) => c.charCodeAt(0) & 0x7f);

/**
 * @param {string} gameId   cm9899 | cm9900 | cm0001
 * @param {object[]} players  staff records of the loaded game (FirstName, SecondName, CommonName, ID, DateOfBirth)
 * @param {{day:number,year:number,leap:number}} gameDate
 * @param {{name?:string}} [opts]
 */
function writeOldPls(gameId, players, gameDate, opts = {}) {
  const t = T[gameId];
  if (!t) throw new Error('A scout list of this game cannot be written');
  const list = players.slice(0, MAX_PLAYERS), n = list.length, rs = t.recordSize, trailer = hex(t.trailer);
  const out = new Uint8Array(HEADER_SIZE + n * rs + trailer.length);
  const dv = new DataView(out.buffer);
  out.set([0x9e, 0x4a, 0x02, 0x00, 0x01, 0x01], 0);
  out.set(ascii(String(opts.name || 'Scout List').slice(0, 40)), 6);
  dv.setInt32(0x16b, MAX_PLAYERS, true);
  dv.setInt32(COUNT_OFFSET, n, true);
  let o = HEADER_SIZE;
  for (const s of list) {
    dv.setInt32(o, s.FirstName ? s.FirstName.ID : -1, true);
    dv.setInt32(o + 4, s.SecondName ? s.SecondName.ID : -1, true);
    dv.setInt32(o + 8, s.CommonName ? s.CommonName.ID : -1, true);
    dv.setInt32(o + 12, s.ID, true);
    dv.setUint16(o + 16, s.DateOfBirth.day, true); dv.setUint16(o + 18, s.DateOfBirth.year, true); dv.setUint32(o + 20, s.DateOfBirth.leap ? 1 : 0, true);
    dv.setUint16(o + 24, gameDate.day, true); dv.setUint16(o + 26, gameDate.year, true); dv.setUint32(o + 28, gameDate.leap ? 1 : 0, true);
    out[o + rs - 1] = t.lastByte;
    o += rs;
  }
  out.set(trailer, o);
  return out;
}

/** The staff ids of a .pls written by one of the three games or by writeOldPls (to check a file) */
function readOldPls(gameId, bytes) {
  const t = T[gameId], dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = dv.getInt32(COUNT_OFFSET, true), rs = t.recordSize, ids = [];
  if (n < 0 || bytes.length !== HEADER_SIZE + n * rs + t.trailer.length / 2) throw new Error('This is not a scout list of this game');
  for (let i = 0; i < n; i++) ids.push(dv.getInt32(HEADER_SIZE + i * rs + 12, true));
  return ids;
}
module.exports = { writeOldPls, readOldPls, MAX_PLAYERS };
