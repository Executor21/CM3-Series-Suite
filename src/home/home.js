'use strict';
const $ = (id) => document.getElementById(id);
let LANG = 'en';
const T = {
  en: {
    sub: 'Championship Manager 98/99, 99/00 and 00/01: patcher, save game editor, scout and tactics converter',
    open: 'Open',
    patcher: ['Patcher', 'No-CD, game speed, coloured attributes, idle sensitivity and closing with the X button for the exe of the three games, and a fix for the game folder. The original exe is saved first, so every patch can be taken out again.'],
    editor: ['Save Game Editor', 'Edit the players, staff, clubs and nations of a saved game: ability, attributes, positions, contracts (Terminate Contract), wages, EU members and Custom Command for many people at once.'],
    scout: ['Scout', 'Search every player and member of staff in a saved game with ranges, positions, roles and ratings, and save the list as a scout list (.pls) for the game, or as CSV or TXT.'],
    tct: ['Tactics Converter', 'Make a tactic (.tct) saved in Championship Manager 01/02 loadable in 98/99, 99/00 or 00/01.'],
    about: 'About', aboutText: 'CM3 Series Suite\nVersion %v\n\nPatcher, save game editor, scout and tactics converter for Championship Manager 98/99, 99/00 and 00/01.\n\nThis tool is open source: https://github.com/Executor21/CM3-Series-Suite\n\nThe patches come from the community exes of Nick+Co and from CM0102Patcher. CM3 Utils by Scottapotamus was used as documentation of the CM3 file layouts.\n\n© 2026 Executor21',
  },
  el: {
    sub: 'Championship Manager 98/99, 99/00 και 00/01: patcher, save game editor, scout και μετατροπή τακτικών',
    open: 'Άνοιγμα',
    patcher: ['Patcher', 'No-CD, ταχύτητα παιχνιδιού, χρωματιστά attributes, idle sensitivity και κλείσιμο με το κουμπί X για το exe των τριών παιχνιδιών, και διόρθωση του φακέλου του παιχνιδιού. Το αρχικό exe αποθηκεύεται πρώτο, οπότε κάθε patch βγαίνει ξανά.'],
    editor: ['Save Game Editor', 'Επεξεργασία παικτών, staff, ομάδων και εθνών σε saved game: ability, attributes, θέσεις, συμβόλαια (Terminate Contract), μισθοί, μέλη ΕΕ και Custom Command για πολλούς ταυτόχρονα.'],
    scout: ['Scout', 'Αναζήτηση σε κάθε παίκτη και μέλος του staff ενός saved game με εύρη τιμών, θέσεις, ρόλους και βαθμολογίες, και αποθήκευση της λίστας ως scout list (.pls) για το παιχνίδι, ή ως CSV ή TXT.'],
    tct: ['Μετατροπή Τακτικών', 'Κάνε μια τακτική (.tct) από το Championship Manager 01/02 να ανοίγει σε 98/99, 99/00 ή 00/01.'],
    about: 'Σχετικά', aboutText: 'CM3 Series Suite\nΈκδοση %v\n\nPatcher, save game editor, scout και μετατροπή τακτικών για Championship Manager 98/99, 99/00 και 00/01.\n\nΤο εργαλείο είναι ανοιχτού κώδικα: https://github.com/Executor21/CM3-Series-Suite\n\nΤα patches προέρχονται από τα exe της κοινότητας του Nick+Co και από το CM0102Patcher. Το CM3 Utils του Scottapotamus χρησιμοποιήθηκε ως τεκμηρίωση για τη δομή των αρχείων του CM3.\n\n© 2026 Executor21',
  },
};
const t = (k) => T[LANG][k];
const ICONS = {
  patcher: '<svg class="ic" viewBox="0 0 48 48"><path fill="none" stroke="#3fa7ff" stroke-width="4" stroke-linecap="round" d="M30 6a10 10 0 0 0-9 14L7 34l7 7 14-14a10 10 0 0 0 14-9l-7 5-5-5 5-7z"/></svg>',
  editor: '<svg class="ic" viewBox="0 0 48 48"><rect x="8" y="5" width="32" height="38" rx="4" fill="none" stroke="#35d07f" stroke-width="3.5"/><path d="M15 17h18M15 25h18M15 33h10" stroke="#35d07f" stroke-width="3.5" stroke-linecap="round"/></svg>',
  scout: '<svg class="ic" viewBox="0 0 48 48"><circle cx="20" cy="20" r="12" fill="none" stroke="#f5c542" stroke-width="4"/><path d="M29 29l12 12" stroke="#f5c542" stroke-width="5" stroke-linecap="round"/></svg>',
  tct: '<svg class="ic" viewBox="0 0 48 48"><rect x="6" y="9" width="36" height="30" rx="3" fill="none" stroke="#ff8f5a" stroke-width="3.5"/><path d="M24 9v30" stroke="#ff8f5a" stroke-width="3"/><circle cx="24" cy="24" r="6" fill="none" stroke="#ff8f5a" stroke-width="3"/></svg>',
};
const ORDER = ['patcher', 'editor', 'scout', 'tct'];
function render() {
  $('sub').textContent = t('sub');
  const host = $('cards'); host.textContent = '';
  for (const k of ORDER) {
    const c = document.createElement('div'); c.className = 'card'; c.tabIndex = 0;
    c.innerHTML = ICONS[k] + '<h2></h2><p></p><button class="btn def go"></button>';
    c.querySelector('h2').textContent = t(k)[0]; c.querySelector('p').textContent = t(k)[1]; c.querySelector('button').textContent = t('open');
    c.onclick = () => window.api.openTool(k);
    c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') window.api.openTool(k); };
    host.append(c);
  }
}
async function init() {
  const s = await window.api.getSettings();
  LANG = s.lang === 'el' ? 'el' : 'en';
  document.documentElement.dataset.theme = s.theme === 'light' ? 'light' : 'dark';
  const i = await window.api.info(); $('ver').textContent = 'Version ' + i.version.replace(/\.0$/, '');
  window.api.onTheme((th) => { document.documentElement.dataset.theme = th; });
  window.api.onMenu(async (a) => {
    if (a === 'themeDark' || a === 'themeLight') { const th = a === 'themeDark' ? 'dark' : 'light'; document.documentElement.dataset.theme = th; window.api.setSettings({ theme: th }); }
    else if (a === 'langEn' || a === 'langEl') { LANG = a === 'langEl' ? 'el' : 'en'; await window.api.setSettings({ lang: LANG }); render(); }
    else if (a === 'about') { $('askText').textContent = t('aboutText').replace('%v', i.version.replace(/\.0$/, '')); $('ask').classList.remove('hidden'); }
  });
  $('askOk').onclick = () => $('ask').classList.add('hidden');
  render();
}
init();
