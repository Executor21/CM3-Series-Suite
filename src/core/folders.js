/*
 * The folder of the game is kept in two places, and both must name the folder the game is really in, or the game cannot
 * save or load a shortlist (.pls), a tactic, a training schedule or a print-out:
 *   - game.cfg next to the exe (275 bytes: 15 bytes of header, then the folder as text, zero filled to 260 bytes);
 *   - the saved game: human_manager.dat holds the folders "...\tactics", "...\search", "...\training" and "...\print"
 *     of every manager (as they were when the game was saved), and a loaded game uses these, not game.cfg.
 * A game that was copied or renamed after it was installed (or a saved game from another computer) therefore kept looking
 * in the old folder. fixSavedGame() and gameCfg() write the real folder into both.
 */
'use strict';

const CFG_SIZE = 275, CFG_PATH_AT = 15, CFG_PATH_MAX = 260;
// the 15 header bytes of game.cfg as each game installs it; 98/99 stores the folder without a closing backslash
const CFG_HEADS = {
  cm9899: { head: '7c1153155255460200000000051e00', slash: false },
  cm9900: { head: '7c1153155255461200000000051e00', slash: true },
  cm0001: { head: '7c11531552554612000000000c1e00', slash: true },
};
const hex = (s) => Uint8Array.from(s.match(/../g).map((h) => parseInt(h, 16)));

/** the folder the way the game writes it: lower case, no closing backslash */
function cleanFolder(folder) {
  let f = String(folder || '').trim().replace(/\//g, '\\').replace(/\\+$/, '');
  if (!/^[a-zA-Z]:\\/.test(f)) throw new Error('The folder must be a normal Windows folder like C:\\Games\\CM (not a network folder).');
  if (f.length > 200) throw new Error('The folder name is too long for the game (200 letters at most).');
  if (/[^\x20-\x7e]/.test(f)) throw new Error('The game cannot use a folder with letters outside the English alphabet in its name. Rename the folder.');
  return f.toLowerCase();
}

/** the bytes of a new game.cfg; `existing` (bytes of the old game.cfg, if any) keeps its header and its way of ending the folder */
function gameCfg(gameId, folder, existing) {
  const f = cleanFolder(folder), d = CFG_HEADS[gameId];
  if (!d) throw new Error('Unknown game');
  const out = new Uint8Array(CFG_SIZE);
  let slash = d.slash;
  if (existing && existing.length === CFG_SIZE && existing[0] === 0x7c && existing[1] === 0x11) {
    out.set(existing.subarray(0, CFG_PATH_AT), 0);
    let e = CFG_PATH_AT; while (e < CFG_SIZE && existing[e]) e++;
    slash = e > CFG_PATH_AT && existing[e - 1] === 0x5c;
    out.set(existing.subarray(CFG_PATH_AT + CFG_PATH_MAX, CFG_SIZE), CFG_PATH_AT + CFG_PATH_MAX);
  } else out.set(hex(d.head), 0);
  const text = f + (slash ? '\\' : '');
  for (let i = 0; i < text.length; i++) out[CFG_PATH_AT + i] = text.charCodeAt(i);
  return out;
}
function readGameCfg(bytes) {
  if (!bytes || bytes.length !== CFG_SIZE || bytes[0] !== 0x7c || bytes[1] !== 0x11) return null;
  let e = CFG_PATH_AT; while (e < CFG_SIZE && bytes[e]) e++;
  return String.fromCharCode(...bytes.subarray(CFG_PATH_AT, e));
}

const latin1 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
const LEAVES = /^(.*)\\(tactics|search|training|print)$/i;
/** The folders stored in a saved game (the part human_manager.dat): the folder the game was in when it was saved */
function savedFolders(u8) {
  const s = latin1(u8), re = /[a-zA-Z]:\\[ -~]*/g, out = new Map();
  let m;
  while ((m = re.exec(s))) { const k = LEAVES.exec(m[0]); if (k) out.set(k[1], (out.get(k[1]) || 0) + 1); }
  return out;   // folder -> how many times
}

/**
 * Writes `folder` over the folders stored in the saved game. Returns how many were changed (0 = already right or none found).
 * @param container a SaveContainer (cm0102-core) of the saved game
 */
function fixSavedGame(container, folder) {
  const f = cleanFolder(folder);
  if (!container.has('human_manager.dat')) return 0;
  const u8 = container.read('human_manager.dat');
  const s = latin1(u8), re = /[a-zA-Z]:\\[ -~]*/g;
  let m, n = 0;
  while ((m = re.exec(s))) {
    const k = LEAVES.exec(m[0]);
    if (!k) continue;
    const text = f + '\\' + k[2].toLowerCase();
    let z = 0; const end = m.index + m[0].length;
    while (end + z < u8.length && u8[end + z] === 0 && z < 1000) z++;
    const room = m[0].length + z;
    // room = length of the text plus the zero bytes behind it, one zero must stay as the end of the text
    if (text.length >= room) throw new Error('The folder name is too long for this saved game');
    if (m[0] === text) continue;
    for (let i = 0; i < room; i++) u8[m.index + i] = i < text.length ? text.charCodeAt(i) : 0;
    n++;
  }
  if (n) container.markChanged('human_manager.dat');
  return n;
}
module.exports = { cleanFolder, gameCfg, readGameCfg, savedFolders, fixSavedGame, CFG_SIZE };
