'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const core = require('./src/patcher-core');
const tct = require('./src/patcher-core/tct');
const folders = require('./src/core/folders');
const saveCore = require('./src/core/format').core;

const APP_NAME = 'CM3 Series Suite';
app.setName(APP_NAME);
// settings in %APPDATA%\CM3 Series Suite, also for the portable exe
app.setPath('userData', path.join(app.getPath('appData'), APP_NAME));
// the app was called "CM3 Suite" up to 1.3: take its settings over once
try {
  const oldDir = path.join(app.getPath('appData'), 'CM3 Suite');
  if (!fs.existsSync(path.join(app.getPath('userData'), 'settings.json')) && fs.existsSync(path.join(oldDir, 'settings.json'))) {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.copyFileSync(path.join(oldDir, 'settings.json'), path.join(app.getPath('userData'), 'settings.json'));
  }
} catch (e) { /* ignore */ }

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function readSettings() { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch (e) { return {}; } }
function writeSettings(obj) { try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(obj, null, 2)); } catch (e) { /* ignore */ } }
const patchSettings = (p) => { const s = { ...readSettings(), ...p }; writeSettings(s); return s; };

const BG = { light: '#ffffff', dark: '#0f1626' };
// every window has its own theme: the Scout is light, the others dark, until the user changes one
const themeOf = (kind) => { const t = (readSettings().themes || {})[kind]; return t === 'light' || t === 'dark' ? t : (kind === 'scout' ? 'light' : 'dark'); };
const bgNow = (kind) => BG[themeOf(kind)];
const isEl = () => readSettings().lang === 'el';
const L = (en, el) => (isEl() ? el : en);

// ---------------------------------------------------------------- windows
const wins = {}; // kind -> BrowserWindow
const kindOf = (w) => Object.keys(wins).find((k) => wins[k] === w);
const send = (w, action) => { if (w && !w.isDestroyed()) w.webContents.send('menu', action); };

const SIZES = { home: [980, 720, 760, 560], scout: [1110, 760, 700, 450], patcher: [900, 860, 700, 560], tct: [760, 420, 600, 360], editor: [1180, 800, 900, 560] };
const PAGES = { home: 'src/home/index.html', scout: 'src/renderer/index.html', patcher: 'src/patcher/index.html', tct: 'src/patcher/index.html', editor: 'src/editor/index.html' };
const PRELOAD = { home: 'preload-home.js', scout: 'preload.js', patcher: 'preload-patcher.js', tct: 'preload-patcher.js', editor: 'preload-editor.js' };
const TITLES = { home: 'CM3 Series Suite', scout: 'CM3 Series Suite - Scout', patcher: 'CM3 Series Suite - Patcher', tct: 'CM3 Series Suite - Tactics Converter', editor: 'CM3 Series Suite - Save Editor' };

const menuState = {}; // kind -> what the window told the main process (a saved game is open, ...): the menus are rebuilt from it
function menuFor(kind) {
  const w = () => wins[kind];
  const ms = menuState[kind] || {};
  const sw = (a) => () => send(w(), a);
  const common = {
    view: { label: L('&View', '&Προβολή'), submenu: [
      { id: 'themeDark', label: L('&Dark Theme', '&Σκούρο Θέμα'), type: 'radio', checked: themeOf(kind) !== 'light', click: sw('themeDark') },
      { id: 'themeLight', label: L('&Light Theme', '&Ανοιχτό Θέμα'), type: 'radio', checked: themeOf(kind) === 'light', click: sw('themeLight') },
      { type: 'separator' },
      { label: 'English', type: 'radio', checked: !isEl(), click: sw('langEn') },
      { label: 'Ελληνικά', type: 'radio', checked: isEl(), click: sw('langEl') },
    ] },
    help: { label: L('&Help', '&Βοήθεια'), submenu: [{ label: L('&About ', '&Σχετικά Με Το ') + TITLES[kind], click: sw('about') }] },
  };
  const tools = { label: L('&Tools', '&Εργαλεία'), submenu: ['home', 'scout', 'patcher', 'tct', 'editor'].filter((k) => k !== kind).map((k) => ({ label: TITLES[k].replace('CM3 Series Suite - ', '').replace('CM3 Series Suite', 'Home'), click: () => openTool(k) })) };
  if (kind === 'home') return [{ label: L('&File', '&Αρχείο'), submenu: [{ label: L('E&xit', 'Έ&ξοδος'), click: () => app.quit() }] }, common.view, common.help];
  if (kind === 'scout') return [
    { label: L('&File', '&Αρχείο'), submenu: [
      { id: 'open', label: L('&Open Saved Game…', '&Άνοιγμα Saved Game…'), accelerator: 'CmdOrCtrl+O', click: sw('open') },
      { id: 'opendb', label: L('Open &Database Folder…', 'Άνοιγμα Φακέλου &Βάσης…'), accelerator: 'CmdOrCtrl+D', click: sw('openDatabase') },
      { id: 'save', label: L('&Save List…', '&Αποθήκευση Λίστας…'), accelerator: 'CmdOrCtrl+S', enabled: !!ms.hasDb, click: sw('save') },
      { type: 'separator' }, { label: L('E&xit', 'Έ&ξοδος'), click: () => wins.scout.close() },
    ] },
    { label: L('&Options', '&Επιλογές'), submenu: [
      { label: L('&Preferences…', '&Προτιμήσεις…'), click: sw('preferences') }, { label: L('&Role Rating Settings…', '&Ρυθμίσεις Role Rating…'), click: sw('roleSettings') },
    ] },
    { label: L('&Search', '&Αναζήτηση'), submenu: [
      { id: 'psearch', label: L('&Player Search…', '&Αναζήτηση Παικτών…'), accelerator: 'CmdOrCtrl+F', enabled: !!ms.hasDb, click: sw('playerSearch') },
      { id: 'tsearch', label: L('&Team Search…', 'Αναζήτηση &Ομάδας…'), accelerator: 'CmdOrCtrl+T', enabled: !!ms.hasDb, click: sw('teamSearch') },
      { type: 'separator' }, { id: 'shortlist', label: L('&Shortlist', '&Shortlist'), accelerator: 'CmdOrCtrl+L', enabled: !!ms.hasDb, click: sw('shortlist') },
    ] },
    common.view, tools, common.help,
  ];
  if (kind === 'patcher' || kind === 'tct') return [
    { label: L('&File', '&Αρχείο'), submenu: kind === 'patcher' ? [
      { label: L('&Open A Game Exe…', '&Άνοιγμα Exe Παιχνιδιού…'), accelerator: 'CmdOrCtrl+O', click: sw('open') },
      { label: L('Open The Game &Folder', 'Άνοιγμα &Φακέλου Παιχνιδιού'), click: sw('openFolder') },
      { type: 'separator' }, { label: L('E&xit', 'Έ&ξοδος'), click: () => w().close() },
    ] : [
      { label: L('&Convert Tactics…', '&Μετατροπή Τακτικών…'), accelerator: 'CmdOrCtrl+O', click: sw('tct') },
      { type: 'separator' }, { label: L('E&xit', 'Έ&ξοδος'), click: () => w().close() },
    ] },
    ...(kind === 'patcher' ? [{ label: L('&Edit', '&Επεξεργασία'), submenu: [
      { label: L('&Restore The Original Exe', '&Επαναφορά Του Αρχικού Exe'), click: sw('restore') },
      { type: 'separator' },
      { label: L('&Apply Patch File…', '&Εφαρμογή Αρχείου Patch…'), click: sw('pfApply') },
      { label: L('&Take Out Patch File…', '&Αφαίρεση Αρχείου Patch…'), click: sw('pfUndo') },
      { label: L('&Scan For Changes…', '&Σάρωση Αλλαγών…'), click: sw('pfScan') },
      { type: 'separator' },
      { label: L('&Fix The Game Folder (game.cfg + Saved Games)', '&Διόρθωση Φακέλου Παιχνιδιού (game.cfg + Saved Games)'), click: sw('fixFolder') },
      { label: L('&Read The Exe Again', '&Νέα Ανάγνωση Του Exe'), accelerator: 'F5', click: sw('reload') },
    ] }] : []),
    common.view, tools, common.help,
  ];
  // editor
  const has = !!ms.hasDb;
  const mode = (id, en, el) => ({ label: L(en, el), click: sw('mode:' + id), enabled: has });
  return [
    { label: L('&File', '&Αρχείο'), submenu: [
      { label: L('&Open Saved Game…', '&Άνοιγμα Saved Game…'), accelerator: 'CmdOrCtrl+O', click: sw('open') },
      { id: 'save', label: L('&Save…', '&Αποθήκευση…'), accelerator: 'CmdOrCtrl+S', enabled: has, click: sw('save') },
      { label: L('&Export The List To CSV…', 'Εξαγωγή Λίστας Σε &CSV…'), enabled: has, click: sw('csv') },
      { type: 'separator' },
      { id: 'fixFolder', label: L('Set The &Game Folder Inside The Saved Game When Saving', 'Ορισμός &Φακέλου Παιχνιδιού Μέσα Στο Saved Game Κατά Την Αποθήκευση'), type: 'checkbox', checked: readSettings().fixFolder !== false, click: (mi) => patchSettings({ fixFolder: mi.checked }) },
      { type: 'separator' }, { label: L('E&xit', 'Έ&ξοδος'), click: () => w().close() },
    ] },
    { label: L('&Edit', '&Επεξεργασία'), submenu: [
      { label: L('Edit &Club…', 'Επεξεργασία &Συλλόγου…'), accelerator: 'CmdOrCtrl+E', enabled: has, click: sw('club') },
      { label: L('&Terminate Contract Of The Selected Person', '&Λήξη Συμβολαίου Επιλεγμένου'), accelerator: 'CmdOrCtrl+T', enabled: has, click: sw('terminate') },
      { label: L('Show The &Squad Of The Club In The List', 'Εμφάνιση &Ομάδας Στη Λίστα'), accelerator: 'CmdOrCtrl+Q', enabled: has, click: sw('squad') },
      { type: 'separator' },
      { label: L('&Custom Command…', '&Μαζική Επεξεργασία…'), accelerator: 'CmdOrCtrl+M', enabled: has, click: sw('custom') },
      { label: L('Edit &Nation…', 'Επεξεργασία &Έθνους…'), accelerator: 'CmdOrCtrl+N', enabled: has, click: sw('nation') },
      { label: L('&Competitions…', '&Διοργανώσεις…'), enabled: has, click: sw('comps') },
      { label: L('&Validate…', 'Έ&λεγχος (Validate)…'), enabled: has, click: sw('validate') },
    ] },
    { label: L('&List', '&Λίστα'), submenu: [
      mode('players', '&Players', '&Παίκτες'), mode('staff', '&Staff', '&Προσωπικό'), mode('all', 'Players And S&taff', 'Παίκτες Και Πρ&οσωπικό'),
      mode('clubs', '&Clubs', '&Σύλλογοι'), mode('referees', '&Referees', '&Διαιτητές'), mode('injured', '&Injured Players', '&Τραυματίες'),
    ] },
    common.view, tools, common.help,
  ];
}
function applyMenu(kind) { const w = wins[kind]; if (w && !w.isDestroyed()) w.setMenu(Menu.buildFromTemplate(menuFor(kind))); }

function openTool(kind) {
  if (wins[kind] && !wins[kind].isDestroyed()) { const w = wins[kind]; if (w.isMinimized()) w.restore(); w.focus(); return w; }
  const s = readSettings(), b = (s.bounds && s.bounds[kind]) || {}, z = SIZES[kind];
  const win = new BrowserWindow({
    width: b.width || z[0], height: b.height || z[1], x: b.x, y: b.y, minWidth: z[2], minHeight: z[3],
    title: TITLES[kind], backgroundColor: bgNow(kind), icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, PRELOAD[kind]), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  wins[kind] = win;
  win.setMenu(Menu.buildFromTemplate(menuFor(kind)));
  win.loadFile(path.join(__dirname, PAGES[kind]), kind === 'tct' ? { query: { mode: 'tct' } } : kind === 'patcher' ? { query: { mode: 'patch' } } : undefined);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\/github\.com\/Executor21\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', () => {
    if (win.isMinimized()) return;
    const cur = readSettings(); cur.bounds = cur.bounds || {};
    if (!win.isMaximized()) cur.bounds[kind] = win.getBounds();
    writeSettings(cur);
  });
  win.on('closed', () => { delete wins[kind]; if (kind !== 'home' && !wins.home && !Object.keys(wins).length) app.quit(); });
  return win;
}

const winOf = (e) => BrowserWindow.fromWebContents(e.sender);
function friendly(e) {
  if (e && (e.code === 'EBUSY' || e.code === 'EPERM' || e.code === 'EACCES'))
    return 'Windows did not allow writing ' + (e.path ? path.basename(e.path) : 'a file') + '. Close the game if it is running, and check that the folder is not read-only (a game in Program Files may need this tool to be run as administrator).';
  return e && e.message ? e.message : String(e);
}

// ---------------------------------------------------------------- shared IPC
ipcMain.handle('app:info', () => ({ name: APP_NAME, version: app.getVersion(), packaged: app.isPackaged }));
const forWin = (e, s) => { const k = kindOf(winOf(e)); return k ? { ...s, theme: themeOf(k) } : s; };
ipcMain.handle('settings:get', (e) => forWin(e, readSettings()));
ipcMain.handle('settings:set', (e, p) => {
  const w = winOf(e), kind = kindOf(w), patch = { ...p };
  if (patch.theme) {
    // the theme belongs to the window that asked
    const t = patch.theme === 'light' ? 'light' : 'dark', cur = readSettings();
    if (kind) patchSettings({ themes: { ...(cur.themes || {}), [kind]: t } });
    delete patch.theme;
    if (w && !w.isDestroyed()) { w.setBackgroundColor(BG[t]); const m = w.getMenu && w.getMenu(), it = m && m.getMenuItemById(t === 'light' ? 'themeLight' : 'themeDark'); if (it) it.checked = true; }
  }
  const s = Object.keys(patch).length ? patchSettings(patch) : readSettings();
  if (patch.lang) for (const k of Object.keys(wins)) applyMenu(k);
  return forWin(e, s);
});
ipcMain.handle('theme', (e, t) => {
  const kind = kindOf(winOf(e)), w = winOf(e), cur = readSettings(), th = t === 'light' ? 'light' : 'dark';
  if (kind) patchSettings({ themes: { ...(cur.themes || {}), [kind]: th } });
  if (w && !w.isDestroyed()) w.setBackgroundColor(BG[th]);
});
ipcMain.handle('open-tool', (_e, kind) => { if (PAGES[kind]) openTool(kind); });
ipcMain.handle('state', (e, st) => {
  const w = winOf(e), kind = kindOf(w);
  if (!kind) return;
  const next = { hasDb: !!st.hasDb, hasResults: !!st.hasResults };
  if (JSON.stringify(menuState[kind] || {}) === JSON.stringify(next)) return;
  menuState[kind] = next;
  applyMenu(kind);
});

// ---------------------------------------------------------------- Scout + Save Editor: saved games
ipcMain.handle('open-save', async (e, initialDir) => {
  const r = await dialog.showOpenDialog(winOf(e), {
    title: 'Open a Saved Game', defaultPath: initialDir || undefined, properties: ['openFile'],
    filters: [{ name: 'Championship Manager saved games (*.sav)', extensions: ['sav'] }, { name: 'All files (*.*)', extensions: ['*'] }],
  });
  if (r.canceled || !r.filePaths.length) return null;
  const file = r.filePaths[0];
  try { return { path: file, name: path.basename(file), dir: path.dirname(file), data: fs.readFileSync(file) }; } catch (err) { return { error: err.message, path: file }; }
});
ipcMain.handle('open-database', async (e, initialDir) => {
  const r = process.env.CM3SUITE_TEST_DIR ? { canceled: false, filePaths: [process.env.CM3SUITE_TEST_DIR] } : await dialog.showOpenDialog(winOf(e), { title: 'Open The Data Folder Of A Game', defaultPath: initialDir || undefined, properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths.length) return null;
  let dir = r.filePaths[0];
  const hasIndex = (d) => { try { return fs.readdirSync(d).some((f) => f.toLowerCase() === 'index.dat'); } catch (err) { return false; } };
  if (!hasIndex(dir)) {
    const inner = ['Data', 'data'].map((n) => path.join(dir, n)).find(hasIndex);
    if (!inner) return { error: 'This folder has no index.dat. Choose the Data folder of the game (it holds club.dat, staff.dat and index.dat).', path: dir };
    dir = inner;
  }
  try {
    const files = {};
    for (const f of fs.readdirSync(dir)) if (/\.dat$/i.test(f)) files[f] = new Uint8Array(fs.readFileSync(path.join(dir, f)));
    // which game: the exe next to the Data folder, when there is one
    const up = path.dirname(dir), hint = ['cm3.exe', 'cm9900.exe', 'cm0001.exe'].findIndex((x) => fs.existsSync(path.join(up, x)));
    return { path: dir, name: path.basename(up) + ' \\ ' + path.basename(dir), dir: up, files, game: hint < 0 ? null : ['cm9899', 'cm9900', 'cm0001'][hint] };
  } catch (err) { return { error: friendly(err), path: dir }; }
});
const GAME_EXES = ['cm3.exe', 'cm9900.exe', 'cm0001.exe'];
const hasGameExe = (dir) => { try { return GAME_EXES.some((x) => fs.existsSync(path.join(dir, x))); } catch (e) { return false; } };
ipcMain.handle('dir:hasGame', (_e, dir) => hasGameExe(dir));
ipcMain.handle('save-dialog', async (e, { dir, name, gameDir }) => {
  const base = name || 'scoutlist.pls', isPls = /\.pls$/i.test(base);
  let start = dir;
  // the game looks for its scout lists in the "search" folder of its own folder
  if (isPls && gameDir && hasGameExe(gameDir)) { const sd = path.join(gameDir, 'search'); try { fs.mkdirSync(sd, { recursive: true }); start = sd; } catch (err) { /* keep */ } }
  const filters = [{ name: 'Championship Manager scout list (*.pls)', extensions: ['pls'] }, { name: 'Comma separated values (*.csv)', extensions: ['csv'] }, { name: 'Text file (*.txt)', extensions: ['txt'] }];
  if (!isPls) filters.push(filters.shift());
  if (process.env.CM3SUITE_TEST_SAVE) return process.env.CM3SUITE_TEST_SAVE;
  const r = await dialog.showSaveDialog(winOf(e), { title: 'Save A Scout List', defaultPath: start ? path.join(start, base) : base, filters });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle('save-sav-dialog', async (e, { dir, name }) => {
  const r = await dialog.showSaveDialog(winOf(e), {
    title: 'Save The Saved Game', defaultPath: dir ? path.join(dir, name) : name,
    filters: [{ name: 'Championship Manager saved games (*.sav)', extensions: ['sav'] }],
  });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle('write-file', (_e, { file, data, encoding, backup }) => {
  try {
    if (backup && fs.existsSync(file) && !fs.existsSync(file + '.bak')) fs.copyFileSync(file, file + '.bak');
    // written next to the target first and then renamed, so an interrupted write never leaves half a saved game
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, typeof data === 'string' ? Buffer.from(data, encoding || 'latin1') : Buffer.from(data));
    fs.renameSync(tmp, file);
    return { ok: true };
  } catch (err) { return { ok: false, error: friendly(err) }; }
});
ipcMain.handle('choose-dir', async (e, initial) => {
  const r = await dialog.showOpenDialog(winOf(e), { properties: ['openDirectory'], defaultPath: initial || undefined });
  return r.canceled ? null : r.filePaths[0];
});

// ---------------------------------------------------------------- Patcher + Tactics: the exe and its backup
const patchfile = require('./src/patcher-core/patchfile');
const fonts = require('./src/patcher-core/fonts');
const resolutionCore = require('./src/patcher-core/resolution');
const modernCore = require('./src/patcher-core/modernText');
const backupPath = (exe) => exe + '.original.bak';
const customPath = (exe) => exe + '.patchfiles.json';
const readCustom = (exe) => { try { return JSON.parse(fs.readFileSync(customPath(exe), 'utf8')); } catch (e) { return []; } };
const writeCustom = (exe, list) => { if (list.length) fs.writeFileSync(customPath(exe), JSON.stringify(list)); else try { fs.unlinkSync(customPath(exe)); } catch (e) { /* none */ } };
const toEdit = (e) => ({ off: e.off, old: Array.from(e.old), nw: Array.from(e.nw) });
const readExe = (p) => new Uint8Array(fs.readFileSync(p));
function findBase(exe, buf) {
  if (core.originalBuild(buf)) return { path: exe, buf, self: true };
  try { const b = readExe(backupPath(exe)); if (core.originalBuild(b)) return { path: backupPath(exe), buf: b, self: false }; } catch (e) { /* no backup */ }
  return null;
}
function describe(exe) {
  const buf = readExe(exe), st = core.status(buf);
  if (!st) return { ok: false, error: 'notGame' };
  const base = findBase(exe, buf);
  return { ok: true, path: exe, size: buf.length, md5: st.md5, game: { id: st.game.id, name: st.game.name, short: st.game.short },
    knownBuild: !!st.build, original: st.original, hasBase: !!base, hasBackup: fs.existsSync(backupPath(exe)), features: st.features, fonts: fonts.status(exe), modernFont: modernFontOf(exe) };
}
// the font that cm3text.ini next to the exe names (Modern Text)
function modernFontOf(exe) {
  try { const m = /^\s*font\s*=\s*(.+?)\s*$/mi.exec(fs.readFileSync(path.join(path.dirname(exe), modernCore.INI_NAME), 'utf8')); if (m) return m[1]; } catch (e) { /* none */ }
  return 'Arial';
}
ipcMain.handle('exe:choose', async (e) => {
  const s = readSettings();
  const r = await dialog.showOpenDialog(winOf(e), {
    title: 'Open A Game Exe', defaultPath: s.lastDir || undefined, properties: ['openFile'],
    filters: [{ name: 'Championship Manager', extensions: ['exe'] }, { name: 'All Files', extensions: ['*'] }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  patchSettings({ lastDir: path.dirname(r.filePaths[0]), lastExe: r.filePaths[0] });
  return r.filePaths[0];
});
const TCT_NAMES = { '9899': '98-99', '9900': '99-00', '0001': '00-01', '0102': '01-02' };
ipcMain.handle('tct:convert', async (e, target) => {
  const s = readSettings();
  const r = await dialog.showOpenDialog(winOf(e), {
    title: 'Choose The Tactic Files (.tct)', defaultPath: s.lastTctDir || undefined, properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Tactics', extensions: ['tct'] }, { name: 'All Files', extensions: ['*'] }],
  });
  if (r.canceled || !r.filePaths.length) return null;
  patchSettings({ lastTctDir: path.dirname(r.filePaths[0]) });
  const outDir = path.join(path.dirname(r.filePaths[0]), 'Converted For ' + TCT_NAMES[target]);
  const done = [], same = [], bad = [];
  for (const f of r.filePaths) {
    try {
      const c = tct.convert(fs.readFileSync(f), target);
      if (c.error) { bad.push(path.basename(f)); continue; }
      if (c.same) { same.push(path.basename(f)); continue; }
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, path.basename(f)), c.buf);
      done.push(path.basename(f));
    } catch (err) { bad.push(path.basename(f) + ' (' + friendly(err) + ')'); }
  }
  return { outDir, done, same, bad };
});
ipcMain.handle('exe:status', (_e, exe) => { try { return describe(exe); } catch (e) { return { ok: false, error: 'read', message: friendly(e) }; } });
ipcMain.handle('exe:openFolder', (_e, exe) => { if (exe) shell.showItemInFolder(exe); });
ipcMain.handle('exe:apply', (_e, exe, want) => {
  try {
    const cur = readExe(exe), base = findBase(exe, cur), src = base ? base.buf : cur, sel = {};
    for (const f of core.FEATURES) sel[f] = f === 'speed' ? (want.speed && want.speed !== 10000 ? want.speed : null) : f === 'resolution' ? (want.resolution || null) : f === 'subs' ? (want.subs || null) : !!want[f];
    if (!base) {
      const st = core.status(cur);
      for (const f of core.FEATURES) if (f !== 'speed' && st.features[f].state === 'on') sel[f] = false;
      if (want.speed && want.speed !== 10000) sel.speed = want.speed;
    }
    const r = core.build(src, sel), bp = backupPath(exe);
    // patch files applied earlier are put in again on top of the new exe (they are kept in <exe>.patchfiles.json)
    const kept = [], lost = [];
    for (const pf of readCustom(exe)) {
      const res = patchfile.apply(r.buf, pf.edits);
      if (res.ok) { r.buf = Buffer.from(res.buf); kept.push(pf); } else lost.push(pf.name);
    }
    if (lost.length) { writeCustom(exe, kept); for (const n of lost) r.notes.push({ feature: 'patch file ' + n, error: 'could not be put in again after the change (its old bytes are not there any more), so it was taken off the list' }); }
    if (!fs.existsSync(bp)) fs.copyFileSync(exe, bp);
    fs.writeFileSync(exe, r.buf);
    // Smooth Scaling: the game loads cm3smooth.dll from its own folder
    try {
      const dllPath = path.join(path.dirname(exe), resolutionCore.DLL_NAME);
      if (want.resolution && want.resolution.smooth) fs.writeFileSync(dllPath, fs.readFileSync(path.join(__dirname, 'src', 'patcher-core', 'cm3smooth.dll')));
      else if (fs.existsSync(dllPath)) fs.unlinkSync(dllPath);
    } catch (err) { r.notes.push({ feature: 'smooth scaling', error: friendly(err) }); }
    // Modern Text: the game loads cm3text.dll from its own folder and reads its font from cm3text.ini
    try {
      const dir = path.dirname(exe), dllPath = path.join(dir, modernCore.DLL_NAME), iniPath = path.join(dir, modernCore.INI_NAME);
      const ok = want.modernText && !r.notes.some((n) => n.feature === 'modernText');
      if (ok) {
        fs.writeFileSync(dllPath, fs.readFileSync(path.join(__dirname, 'src', 'patcher-core', 'cm3text.dll')));
        const face = String(want.modernText.font || 'Arial').replace(/[\r\n\[\]=]/g, '').slice(0, 31) || 'Arial';
        fs.writeFileSync(iniPath, '[text]\r\nenabled=1\r\nfont=' + face + '\r\ncleartype=0\r\n');
      } else if (!want.modernText && fs.existsSync(dllPath)) fs.unlinkSync(dllPath);
    } catch (err) { r.notes.push({ feature: 'modern text', error: friendly(err) }); }
    if (want.fonts === 'off') { try { fonts.restore(exe); } catch (err) { r.notes.push({ feature: 'fonts', error: friendly(err) }); } }
    // the game must know its own folder: game.cfg is corrected at the same time (its old copy is kept as game.cfg.bak)
    let cfgFixed = false;
    try { const fi = folderInfo(exe); if (fi.cfgExists && !fi.cfgOk && !fi.badFolder) cfgFixed = writeCfg(exe); } catch (err) { /* ignore */ }
    return { ok: true, edits: r.edits.length, notes: r.notes, cfgFixed, status: describe(exe) };
  } catch (e) { return { ok: false, message: friendly(e) }; }
});
ipcMain.handle('exe:restore', (_e, exe) => {
  try {
    writeCustom(exe, []);
    const bp = backupPath(exe);
    if (!fs.existsSync(bp)) return { ok: false, message: 'There is no backup next to this exe.' };
    fs.copyFileSync(bp, exe);
    return { ok: true, status: describe(exe) };
  } catch (e) { return { ok: false, message: friendly(e) }; }
});


// ---------------------------------------------------------------- patch files (offset old new) and the scan of changes
const pending = new Map();
ipcMain.handle('patch:choose', async (e, exe, mode) => {
  try {
    const s = readSettings();
    const r = process.env.CM3SUITE_TEST_PICK ? { canceled: false, filePaths: [process.env.CM3SUITE_TEST_PICK] } : await dialog.showOpenDialog(winOf(e), {
      title: mode === 'undo' ? 'Choose The Patch File To Take Out' : 'Choose The Patch File', defaultPath: s.lastPatchDir || undefined, properties: ['openFile'],
      filters: [{ name: 'Patch Files', extensions: ['patch', 'txt', 'cmp'] }, { name: 'All Files', extensions: ['*'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    patchSettings({ lastPatchDir: path.dirname(r.filePaths[0]) });
    const name = path.basename(r.filePaths[0]);
    const txt = fs.readFileSync(r.filePaths[0], 'utf8');
    const p = patchfile.parse(txt);
    if (!p.edits.length) return { ok: false, message: 'No changes were found in this file. Each line must be: offset old-bytes new-bytes (hex).', problems: p.problems.slice(0, 8), name };
    const cur = readExe(exe);
    const list = patchfile.check(cur, mode === 'undo' ? p.edits.map((x) => ({ ...x, old: x.nw, nw: x.old })) : p.edits);
    const count = (st) => list.filter((x) => x.state === st).length;
    const id = String(Date.now()) + Math.random().toString(36).slice(2, 6);
    pending.set(id, { name, edits: p.edits });
    return { ok: true, id, name, total: list.length, canDo: count('old'), already: count('new'), wrong: count('other') + count('range'), problems: p.problems.slice(0, 8), nProblems: p.problems.length,
      wrongList: list.filter((x) => x.state === 'other' || x.state === 'range').slice(0, 8).map((x) => ({ off: x.off, line: x.line, state: x.state })) };
  } catch (err) { return { ok: false, message: friendly(err) }; }
});
ipcMain.handle('patch:do', (_e, exe, id, mode) => {
  try {
    const pf = pending.get(id);
    if (!pf) return { ok: false, message: 'The patch file is not loaded any more. Choose it again.' };
    const cur = readExe(exe);
    const res = patchfile.apply(cur, pf.edits, mode === 'undo' ? 'undo' : 'do');
    if (!res.ok) return { ok: false, message: `${res.bad.length} of ${res.total} changes do not fit this exe (other bytes than the file expects), so nothing was written.`, bad: res.bad.slice(0, 8).map((x) => ({ off: x.off, line: x.line })) };
    const bp = backupPath(exe);
    if (!fs.existsSync(bp)) fs.copyFileSync(exe, bp);
    if (res.changed) fs.writeFileSync(exe, res.buf);
    let list = readCustom(exe).filter((x) => x.name !== pf.name);
    if (mode !== 'undo') list.push({ name: pf.name, edits: pf.edits.map(toEdit) });
    writeCustom(exe, list);
    return { ok: true, changed: res.changed, already: res.already, total: res.total, status: describe(exe) };
  } catch (err) { return { ok: false, message: friendly(err) }; }
});
ipcMain.handle('patch:scan', async (e, exe, save) => {
  try {
    const cur = readExe(exe), st = core.status(cur);
    if (!st) return { ok: false, message: 'This is not a Championship Manager 98/99, 99/00 or 00/01 exe.' };
    const base = findBase(exe, cur);
    if (!base) return { ok: false, message: 'The untouched original exe is needed to compare with: put the original next to the exe as <exe>.original.bak, or open the original exe.' };
    if (base.self) return { ok: true, original: true, ranges: [], bytes: 0, text: '' };
    // what this tool itself changed is taken out of the list: build the same on the original and compare with that
    let ref = base.buf, explained = false;
    try {
      const sel = {};
      for (const f of core.FEATURES) { const ft = st.features[f]; if (ft && ft.state === 'on') sel[f] = f === 'speed' ? ft.value : f === 'resolution' ? { width: ft.width, height: ft.height, smooth: ft.smooth } : f === 'subs' ? { named: ft.named, used: ft.used } : true; }
      if (sel.speed === 10000) delete sel.speed;
      ref = new Uint8Array(core.build(base.buf, sel).buf); explained = true;
    } catch (err) { ref = base.buf; }
    const d = patchfile.diff(ref, cur);
    const text = patchfile.report(d);
    let saved = null;
    if (save) {
      const r = process.env.CM3SUITE_TEST_PICK ? { canceled: false, filePath: process.env.CM3SUITE_TEST_PICK + '.report.txt' } : await dialog.showSaveDialog(winOf(e), { title: 'Save The List Of Changes', defaultPath: path.join(path.dirname(exe), 'exe-changes.txt'), filters: [{ name: 'Text', extensions: ['txt'] }] });
      if (!r.canceled && r.filePath) { fs.writeFileSync(r.filePath, text); saved = r.filePath; }
    }
    return { ok: true, original: false, explained, ranges: d.ranges.slice(0, 40), nRanges: d.ranges.length, bytes: d.bytes, sizeDiffers: d.sizeDiffers, saved, text: undefined };
  } catch (err) { return { ok: false, message: friendly(err) }; }
});

// ---------------------------------------------------------------- the folder of the game (game.cfg + saved games)
function folderInfo(exe, scan) {
  const dir = path.dirname(exe), out = { folder: dir, cfg: null, cfgExists: false, cfgOk: false, saves: [] };
  try { const b = fs.readFileSync(path.join(dir, 'game.cfg')); out.cfgExists = true; out.cfg = folders.readGameCfg(new Uint8Array(b)); } catch (err) { /* none */ }
  let want = null; try { want = folders.cleanFolder(dir); out.want = want; } catch (err) { out.badFolder = err.message; }
  out.cfgOk = !!(out.cfg && want && out.cfg.toLowerCase().replace(/\\+$/, '') === want);
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!/\.sav$/i.test(f)) continue;
      let stored = [], ok = null, err = null;
      if (scan) try {
        const c = new saveCore.SaveContainer(new Uint8Array(fs.readFileSync(path.join(dir, f))));
        if (c.has('human_manager.dat')) { stored = [...folders.savedFolders(c.read('human_manager.dat')).keys()]; ok = !!want && stored.every((x) => x.toLowerCase() === want); }
      } catch (e2) { err = 'not readable'; }
      out.saves.push({ name: f, stored, ok, error: err });
    }
  } catch (err) { /* ignore */ }
  return out;
}
const GID = { '9899': 'cm9899', '9900': 'cm9900', '0001': 'cm0001' };
function writeCfg(exe) {
  const dir = path.dirname(exe), st = core.status(readExe(exe));
  if (!st) throw new Error('This is not a Championship Manager exe.');
  const file = path.join(dir, 'game.cfg');
  let old = null; try { old = new Uint8Array(fs.readFileSync(file)); } catch (err) { /* none */ }
  if (old && !fs.existsSync(file + '.bak')) fs.copyFileSync(file, file + '.bak');
  fs.writeFileSync(file, folders.gameCfg(GID[st.game.id], dir, old));
  return true;
}
ipcMain.handle('folder:status', (_e, exe, scan) => { try { return { ok: true, ...folderInfo(exe, scan) }; } catch (e) { return { ok: false, message: friendly(e) }; } });
ipcMain.handle('folder:fix', (_e, exe, what) => {
  try {
    const dir = path.dirname(exe), done = { cfg: false, saves: [], skipped: [] };
    if (what.cfg) done.cfg = writeCfg(exe);
    for (const name of what.saves || []) {
      const file = path.join(dir, name);
      try {
        const c = new saveCore.SaveContainer(new Uint8Array(fs.readFileSync(file)));
        const n = folders.fixSavedGame(c, dir);
        if (!n) { done.skipped.push(name); continue; }
        if (!fs.existsSync(file + '.bak')) fs.copyFileSync(file, file + '.bak');
        fs.writeFileSync(file + '.tmp', Buffer.from(c.toBytes())); fs.renameSync(file + '.tmp', file);
        done.saves.push(name);
      } catch (e2) { done.skipped.push(name + ' (' + friendly(e2) + ')'); }
    }
    return { ok: true, done, info: folderInfo(exe, true) };
  } catch (e) { return { ok: false, message: friendly(e) }; }
});

app.whenReady().then(() => {
  const first = process.env.CM3SUITE_TOOL || 'home';
  const w = openTool(first);
  // automatic UI test: CM3SUITE_TEST_SCRIPT = a file of steps "js <code>", "wait <ms>", "shot <png>"
  if (process.env.CM3SUITE_TEST_SCRIPT) {
    w.webContents.on('console-message', (_e, lvl, msg, line, src) => { if (lvl >= 2) console.log('console:', msg, src + ':' + line); });
    w.webContents.once('did-finish-load', async () => {
      const lines = fs.readFileSync(process.env.CM3SUITE_TEST_SCRIPT, 'utf8').split(/\r?\n/).filter(Boolean);
      for (const l of lines) {
        const sp = l.indexOf(' '), cmd = sp < 0 ? l : l.slice(0, sp), arg = sp < 0 ? '' : l.slice(sp + 1);
        if (cmd === 'wait') await new Promise((r) => setTimeout(r, Number(arg)));
        else if (cmd === 'js') { try { const v = await w.webContents.executeJavaScript(arg); if (v !== undefined) console.log('js:', JSON.stringify(v).slice(0, 30000)); } catch (e) { console.log('js error', e.message); } }
        else if (cmd === 'load') { const b64 = fs.readFileSync(arg).toString('base64'); try { await w.webContents.executeJavaScript(`(window.__cmTest.loadBytes ? window.__cmTest.loadBytes('t', Uint8Array.from(atob('${b64}'), c => c.charCodeAt(0))) : window.__cmTest.loadRaw(Uint8Array.from(atob('${b64}'), c => c.charCodeAt(0))))`); } catch (e) { console.log('load error', e.message); } }
        else if (cmd === 'menu' || cmd === 'menus') {
          const flat = []; const walk = (items, path) => { for (const it of items) { if (it.type === 'separator') continue; const lab = (it.label || '').replace(/&/g, ''); if (it.submenu) walk(it.submenu, path + lab + ' > '); else flat.push({ path: path + lab, it }); } };
          walk(menuFor(first), '');
          if (cmd === 'menus') console.log('menus:', flat.map((f) => (f.it.enabled === false ? '[off] ' : '') + f.path).join(' | '));
          else { const f = flat.find((x) => x.path === arg); if (!f) console.log('menu missing:', arg); else if (f.it.enabled === false) console.log('menu DISABLED:', arg); else { try { f.it.click && f.it.click({ checked: !f.it.checked }, w); console.log('menu clicked:', arg); } catch (e) { console.log('menu error', arg, e.message); } } }
        }
        else if (cmd === 'shot') { const img = await w.webContents.capturePage(); fs.writeFileSync(arg, img.toPNG()); }
      }
      app.quit();
    });
  }
});
app.on('window-all-closed', () => app.quit());
