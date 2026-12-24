'use strict';
(() => {
  const CM = window.CM;
  const { loadDatabase, inmatch: IM, columns: C, search: S, cm, scout, roles, pls, writers, encodeWindows1252 } = window.CM;
  const api = window.api;
  const ROW_H = 18;

  const state = {
    db: null, rows: [], gameName: '', sortCol: -1, sortDir: 1, cols: [], settings: {}, selected: -1,
    criteria: S.defaultCriteria(), midText: '',
    // v3.2: two views share the grid. 'main' = search results, 'short' = shortlist tab.
    tab: 'main', shortlist: [],
    views: {
      main: { rows: [], selected: -1, sortCol: -1, sortDir: 1, top: 0, mid: '' },
      short: { open: false, rows: [], selected: -1, sortCol: -1, sortDir: 1, top: 0 },
    },
  };

  const $ = (id) => document.getElementById(id);
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else if (v !== false && v != null) e.setAttribute(k, v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null) e.append(kid.nodeType ? kid : document.createTextNode(kid));
    return e;
  }
  const tick = () => new Promise((r) => setTimeout(r, 0));

  // ------------------------------------------------------------------ status bar
  function setStatus({ left, mid, right }) {
    if (left !== undefined) $('stLeft').textContent = left;
    if (mid !== undefined) { $('stMidText').textContent = mid; state.midText = mid; }
    if (right !== undefined) $('stRight').textContent = right;
  }
  function showGauge(on) { $('gauge').hidden = !on; $('stMidText').style.visibility = on ? 'hidden' : 'visible'; if (!on) $('gaugeBar').style.width = '0'; }
  const setProgress = (p) => { $('gaugeBar').style.width = p + '%'; };
  function updateMenuState() { api.setState({ hasDb: !!state.db, hasResults: state.rows.length > 0 }); $('tbSave').disabled = !state.db; $('tbPSearch').disabled = $('tbTSearch').disabled = $('tbShort').disabled = !state.db; }

  // ------------------------------------------------------------------ columns
  function defaultColState() { return C.INITIAL_COLUMNS.map((id) => ({ id, width: Math.round(C.defs[id][2] * 1.15) })); }
  function persistColumns() { api.setSettings({ columns: state.cols }); }

  function totalWidth() { return state.cols.reduce((a, c) => a + c.width, 0); }
  const isRight = (id) => C.defs[id][1] !== 1;

  function renderHeader() {
    const h = $('gridHeader');
    h.textContent = '';
    state.cols.forEach((c, idx) => {
      const cell = el('div', { class: 'hcell' + (isRight(c.id) ? ' right' : ''), title: C.defs[c.id][0] }, C.defs[c.id][0]);
      cell.style.width = c.width + 'px';
      if (state.sortCol === c.id) cell.append(el('span', { class: 'arrow', text: state.sortDir === 1 ? '▲' : '▼' }));
      const grip = el('div', { class: 'grip' });
      grip.addEventListener('mousedown', (ev) => startResize(ev, idx));
      cell.append(grip);
      // press + move = drag the column to a new place; press + release = sort by this column
      cell.addEventListener('mousedown', (ev) => { if (ev.button === 0 && ev.target !== grip) startColumnDrag(ev, idx, c.id, cell); });
      h.append(cell);
    });
    $('gridBody').style.width = totalWidth() + 'px';
  }

  function startColumnDrag(ev, idx, colId, cell) {
    ev.preventDefault();
    const startX = ev.clientX;
    let dragging = false, mark = null, pos = idx;
    const cells = () => [...$('gridHeader').children];
    const place = (x) => {
      const cs = cells();
      let p = cs.length;
      for (let i = 0; i < cs.length; i++) { const r = cs[i].getBoundingClientRect(); if (x < r.left + r.width / 2) { p = i; break; } }
      return p;
    };
    const move = (e) => {
      if (!dragging && Math.abs(e.clientX - startX) > 5) {
        dragging = true; cell.classList.add('dragging');
        mark = el('div', { class: 'dropMark' }); document.body.append(mark); document.body.classList.add('colDragging');
      }
      if (!dragging) return;
      pos = place(e.clientX);
      const cs = cells();
      const r = (pos < cs.length ? cs[pos] : cs[cs.length - 1]).getBoundingClientRect();
      mark.style.left = (pos < cs.length ? r.left : r.right) - 1 + 'px'; mark.style.top = r.top + 'px'; mark.style.height = r.height + 'px';
    };
    const up = () => {
      window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
      document.body.classList.remove('colDragging');
      if (mark) mark.remove();
      if (!dragging) { sortBy(colId); return; }
      cell.classList.remove('dragging');
      const to = pos > idx ? pos - 1 : pos;
      if (to !== idx) {
        const [m] = state.cols.splice(idx, 1);
        state.cols.splice(to, 0, m);
        persistColumns(); renderHeader(); renderRows(true);
      }
    };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  }

  function startResize(ev, idx) {
    ev.preventDefault(); ev.stopPropagation();
    const startX = ev.clientX, startW = state.cols[idx].width;
    const move = (e) => {
      state.cols[idx].width = Math.max(24, startW + e.clientX - startX);
      const cell = $('gridHeader').children[idx];
      cell.style.width = state.cols[idx].width + 'px';
      $('gridBody').style.width = totalWidth() + 'px';
      renderRows(true);
    };
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); persistColumns(); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  }

  // ------------------------------------------------------------------ sorting
  function sortKey(col, s) {
    const gd = state.db.gameDate;
    switch (C.defs[col][1]) {
      case 0: return -C.getInt(col, s, gd);
      case 1: return C.getText(col, s, gd).toLowerCase();
      case 2: { const d = col === 14 ? (s.ClubJob ? s.DateExpiresClub : { day: 0, year: 0 }) : s.DateOfBirth; return d.year * 400 + d.day; }
      case 3: return -scout.scoutRatingDbl(s);
      case 4: return -roles.bestValue(s);
      case 5: { const v = C.inMatch(col, s, gd); return v === null ? 1 : -v; }
      default: return 0;
    }
  }
  function sortedRows(rows, col, dir) {
    const dec = rows.map((s, i) => ({ s, i, k: sortKey(col, s) }));
    dec.sort((a, b) => (a.k < b.k ? -dir : a.k > b.k ? dir : a.i - b.i));
    return dec.map((d) => d.s);
  }
  function sortBy(col, keepDir) {
    if (!state.db) return;
    if (!keepDir) {
      if (state.sortCol !== col) { state.sortCol = col; state.sortDir = 1; }
      else state.sortDir = -state.sortDir;
    }
    const sel = state.selected >= 0 ? state.rows[state.selected] : null;
    state.rows = sortedRows(state.rows, col, state.sortDir);
    state.selected = sel ? state.rows.indexOf(sel) : -1;
    renderHeader(); renderRows(true);
  }

  // ------------------------------------------------------------------ virtual rows
  let lastFirst = -1, lastLast = -1;
  function renderRows(force) {
    const scroller = $('gridScroll');
    const body = $('gridBody');
    body.style.height = state.rows.length * ROW_H + 'px';
    const viewTop = scroller.scrollTop;
    const viewH = scroller.clientHeight;
    const first = Math.max(0, Math.floor(viewTop / ROW_H) - 5);
    const last = Math.min(state.rows.length - 1, Math.ceil((viewTop + viewH) / ROW_H) + 5);
    if (!force && first === lastFirst && last === lastLast) return;
    lastFirst = first; lastLast = last;
    const host = $('gridRows');
    host.style.top = first * ROW_H + 'px';
    const frag = document.createDocumentFragment();
    const gd = state.db ? state.db.gameDate : null;
    for (let i = first; i <= last; i++) {
      const s = state.rows[i];
      const row = el('div', { class: 'row' + (i === state.selected ? ' sel' : ''), 'data-i': i });
      for (const c of state.cols) {
        const cell = el('div', { class: 'cell' + (isRight(c.id) ? ' right' : '') }, C.getText(c.id, s, gd));
        cell.style.width = c.width + 'px';
        row.append(cell);
      }
      frag.append(row);
    }
    host.textContent = '';
    host.append(frag);
  }

  function select(i, scrollTo = true) {
    if (!state.rows.length) return;
    i = Math.max(0, Math.min(state.rows.length - 1, i));
    state.selected = i;
    if (scrollTo) {
      const sc = $('gridScroll');
      const top = i * ROW_H, bottom = top + ROW_H + 21;
      if (top < sc.scrollTop) sc.scrollTop = top;
      else if (bottom > sc.scrollTop + sc.clientHeight) sc.scrollTop = bottom - sc.clientHeight;
    }
    const host = $('gridRows');
    const ok = host.children.length && i >= lastFirst && i <= lastLast;
    if (ok) {
      const old = host.querySelector('.row.sel'); if (old) old.classList.remove('sel');
      const cur = host.querySelector(`.row[data-i="${i}"]`); if (cur) cur.classList.add('sel');
    } else renderRows(true);
  }

  function setRows(rows) {
    state.rows = rows; state.selected = -1; lastFirst = lastLast = -1;
    if (state.sortCol >= 0 && state.db) sortBy(state.sortCol, true); else renderRows(true);
    $('gridScroll').scrollTop = 0;
    updateMenuState();
  }

  $('gridScroll').addEventListener('scroll', () => renderRows(false));
  window.addEventListener('resize', () => renderRows(true));
  $('gridRows').addEventListener('mousedown', (ev) => {
    const r = ev.target.closest('.row');
    if (!r || ev.button !== 0) return;
    const i = Number(r.dataset.i);
    select(i, false); $('grid').focus();
    if (ev.detail >= 2) { ev.preventDefault(); showPlayer(state.rows[i]); }
  });
  let typeBuf = '', typeTimer = null;
  $('grid').addEventListener('keydown', (ev) => {
    const page = Math.floor($('gridScroll').clientHeight / ROW_H) - 1;
    const keys = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page };
    if (keys[ev.key] !== undefined) { ev.preventDefault(); select((state.selected < 0 ? 0 : state.selected) + keys[ev.key]); }
    else if (ev.key === 'Delete' && state.tab === 'short' && state.selected >= 0) {
      ev.preventDefault();
      const at = state.selected;
      removeFromShortlist(state.rows[at]);
      if (state.rows.length) select(at);
    }
    else if (ev.key === 'Home') { ev.preventDefault(); select(0); }
    else if (ev.key === 'End') { ev.preventDefault(); select(state.rows.length - 1); }
    else if (ev.key === 'Enter' && state.selected >= 0) showPlayer(state.rows[state.selected]);
    else if (ev.key.length === 1 && !ev.ctrlKey && !ev.altKey && !ev.metaKey && state.db) {
      typeBuf += ev.key.toLowerCase(); clearTimeout(typeTimer); typeTimer = setTimeout(() => { typeBuf = ''; }, 1000);
      const gd = state.db.gameDate;
      const idx = state.rows.findIndex((s) => C.getText(C.NAME, s, gd).toLowerCase().startsWith(typeBuf));
      if (idx >= 0) select(idx);
    }
  });

  // ------------------------------------------------------------------ dialogs
  function openDialog(title, body, buttons, { width, onClose } = {}) {
    const dlg = el('dialog', {});
    if (width) dlg.style.width = width + 'px';
    const btns = el('div', { class: 'dlgButtons' });
    for (const b of buttons) {
      btns.append(el('button', { class: 'btn' + (b.def ? ' def' : ''), type: 'button', ...(b.title ? { title: b.title } : {}), onclick: () => { if (b.onClick && b.onClick() === false) return; if (!b.keepOpen) dlg.close(b.value || 'ok'); } }, b.label));
    }
    dlg.append(el('div', { class: 'dlgTitle', text: title }), el('div', { class: 'dlgBody' }, body), btns);
    dlg.addEventListener('close', () => { dlg.remove(); if (onClose) onClose(dlg.returnValue); });
    dlg.addEventListener('cancel', () => { dlg.returnValue = 'cancel'; });
    $('dialogHost').append(dlg);
    dlg.showModal();
    return dlg;
  }
  // Messages use the program's own dialog (same look as the rest), not a Windows message box
  const ALERT_TITLES = { error: 'CM3 Series Suite - Scout - Error', warning: 'CM3 Series Suite - Scout - Warning', info: 'CM3 Series Suite - Scout' };
  const alertBox = (message, type = 'info') => new Promise((resolve) => {
    const body = el('div', { class: 'dlgMsg ' + type },
      el('span', { class: 'dlgIcon', text: type === 'error' ? '\u2716' : type === 'warning' ? '!' : 'i' }),
      el('div', { class: 'dlgText', text: String(message) }));
    openDialog(ALERT_TITLES[type] || ALERT_TITLES.info, body, [{ label: 'OK', def: true, value: 'ok' }], { onClose: () => resolve(true) });
  });

  // ---- number range helper
  function range(label, min, max, [dMin, dMax], extra = {}) {
    const a = el('input', { type: 'number', min, max, value: dMin });
    const b = el('input', { type: 'number', min, max, value: dMax });
    const row = el('div', { class: 'frow' + (extra.tight ? ' tight' : '') }, el('label', { class: 'lbl', text: label }), a, '-', b);
    return { row, a, b, get: () => [clamp(a.value, min, max, dMin), clamp(b.value, min, max, dMax)], set: (v) => { a.value = v[0]; b.value = v[1]; } };
  }
  function clamp(v, min, max, def) { const n = parseInt(v, 10); return Number.isNaN(n) ? def : Math.max(min, Math.min(max, n)); }
  const check = (label) => { const i = el('input', { type: 'checkbox' }); return { i, row: el('label', {}, i, ' ' + label) }; };
  function select_(items) { const s = el('select', {}, el('option', { value: -1, text: '' }), items.map((t, i) => el('option', { value: i, text: t }))); return s; }

  // ---- Player search dialog
  let searchForm = null;
  function buildSearchForm() {
    const db = state.db;
    const F = {};
    // General
    F.name = el('input', { type: 'text' });
    F.age = range('Age:', 0, 100, [0, 0]);
    F.nation = select_(db.nations.map((n) => n.ShortName));
    F.eu = check('EU National');
    F.based = select_(db.nations.map((n) => n.ShortName));
    F.division = select_(db.divisions.map((d) => d.Name));
    const posDefs = [['goalkeeper', 'Goalkeeper'], ['defender', 'Defender'], ['midfielder', 'Midfielder'], ['attacker', 'Attacker'],
      ['sweeper', 'Sweeper'], ['defensiveMidfielder', 'Def. Midfielder'], ['attackingMidfielder', 'Att. Midfielder'],
      ['leftSide', 'Left Side'], ['central', 'Central'], ['rightSide', 'Right Side'], ['wingBack', 'Wing Back'], ['freeRole', 'Free Role']];
    F.pos = {}; for (const [k, l] of posDefs) F.pos[k] = check(l);
    F.ability = range('Ability:', 0, 200, [0, 200]); F.potential = range('Potential Ability:', 0, 200, [0, 200]); F.scout = range('Scout Rating:', 0, 100, [0, 100]); F.bestRole = range('Best Role Rating:', 0, 100, [0, 100]);
    // Random potentials exist only in a database: with a saved game open the boxes are not there
    F.minus2 = check('-2'); F.minus1 = check('-1');
    F.negative = el('div', { class: 'frow', id: 'negativePa', title: 'The game gives these players a random potential when a new game starts, higher for -2 than for -1. With the Potential Ability boxes at 0 - 200 only the ticked ones are found.' }, el('label', { class: 'lbl', text: 'Show Negative PA:' }), F.minus2.row, F.minus1.row);
    const ROLE_LABELS = ['Goalkeeper:', 'Defender:', 'Wing Back:', 'Def. Midfielder:', 'Midfielder:', 'Winger:', 'Att. Midfielder:', 'Forward:', 'Striker:'];
    F.roles = ROLE_LABELS.map((t) => range(t, 0, 100, [0, 100]));
    F.homeRep = range('Home Reputation', 0, 10000, [0, 10000]); F.currentRep = range('Current Reputation', 0, 10000, [0, 10000]);
    F.worldRep = range('World Reputation', 0, 10000, [0, 10000]); F.clubRep = range('Club Reputation', 0, 10000, [0, 10000]);
    // Contract
    F.contract = select_(S.CONTRACT_OPTIONS); F.bosman = check('Leaving On Bosman Ruling'); F.notArranged = check('Not Transfer Arranged');
    F.nonPromo = check('Non Promotion Release'); F.nonPromoA = check('Active');
    F.relegation = check('Relegation Release'); F.relegationA = check('Active');
    F.nonPlaying = check('Non Playing Release'); F.nonPlayingA = check('Active');
    F.minFee = check('Minimum Fee Release');
    F.releaseFee = range('Release Fee', 0, 2000000000, [0, 0]);
    F.transferStatus = select_(S.TRANSFER_STATUS_OPTIONS); F.squadStatus = select_(S.SQUAD_STATUS_OPTIONS);
    F.contractType = select_(S.CONTRACT_TYPE_OPTIONS);
    F.value = range('Value', 0, 2000000000, [0, 0]); F.wage = range('Wage', 0, 2000000000, [0, 0]);
    F.attrs = {}; for (const a of S.ATTRIBUTES) F.attrs[a[0]] = range(a[1] + ':', 0, 20, [0, 20]);

    const fs = (legend, ...kids) => el('fieldset', {}, el('legend', { text: legend }), kids);
    const lab = (t, w) => el('div', { class: 'frow' }, el('label', { class: 'lbl', text: t }), w);
    const general = el('div', { class: 'cols' },
      el('div', {},
        fs('General', lab('Name:', F.name), F.age.row, lab('Nation:', F.nation), el('div', { class: 'frow' }, F.eu.row), lab('Based:', F.based), lab('Division:', F.division)),
        fs('Positions', el('div', { class: 'posCols' },
          el('div', {}, ...['goalkeeper', 'defender', 'midfielder', 'attacker'].map((k) => F.pos[k].row), el('div', { class: 'posGap' }),
            ...['sweeper', 'defensiveMidfielder', 'attackingMidfielder'].map((k) => F.pos[k].row)),
          el('div', {}, ...['leftSide', 'central', 'rightSide'].map((k) => F.pos[k].row), el('label', { style: 'visibility:hidden;padding-bottom:4px' }, '\u00a0'), el('div', { class: 'posGap' }),
            ...['wingBack', 'freeRole'].map((k) => F.pos[k].row))))),
      el('div', {},
        fs('Ability', F.ability.row, F.potential.row, db.kind === 'database' ? F.negative : null, F.scout.row, F.bestRole.row),
        fs('Reputation', F.homeRep.row, F.currentRep.row, F.worldRep.row, F.clubRep.row)));
    const contract = el('div', { class: 'cols' },
      el('div', {},
        fs('Contract', lab('Contract:', F.contract), F.bosman.row, el('div', {}, F.notArranged.row)),
        fs('Release Clauses', F.nonPromo.row, el('div', { class: 'sub' }, F.nonPromoA.row), F.relegation.row, el('div', { class: 'sub' }, F.relegationA.row),
          F.nonPlaying.row, el('div', { class: 'sub' }, F.nonPlayingA.row), el('div', {}, F.minFee.row), F.releaseFee.row)),
      el('div', {},
        fs('Status', lab('Transfer Status:', F.transferStatus), lab('Squad Status:', F.squadStatus)),
        fs('Contract Details', lab('Contract Type:', F.contractType), F.value.row, F.wage.row)));
    const attrTab = (n) => el('div', { class: 'attrGrid' }, S.ATTRIBUTES.filter((a) => a[4] === n).map((a) => F.attrs[a[0]].row));
    const panes = [['General', general], ['Contract', contract], ['Attributes 1', attrTab(1)], ['Attributes 2', attrTab(2)], ['Role Ratings', el('div', { class: 'attrGrid' }, F.roles.map((r) => r.row))]];

    const tabs = el('div', { class: 'tabs' }); const paneHost = el('div', {});
    panes.forEach(([t, p], i) => {
      const tab = el('div', { class: 'tab' + (i === 0 ? ' active' : ''), text: t });
      p = el('div', { class: 'tabPane' + (i === 0 ? ' active' : '') }, p);
      tab.addEventListener('click', () => { tabs.querySelectorAll('.tab').forEach((x) => x.classList.remove('active')); paneHost.querySelectorAll('.tabPane').forEach((x) => x.classList.remove('active')); tab.classList.add('active'); p.classList.add('active'); });
      tabs.append(tab); paneHost.append(p);
    });

    const idx = (sel) => parseInt(sel.value, 10);
    F.read = () => {
      const c = S.defaultCriteria();
      c.name = F.name.value.trim(); c.age = F.age.get(); c.nation = idx(F.nation); c.euNational = F.eu.i.checked; c.based = idx(F.based); c.division = idx(F.division);
      for (const k of Object.keys(F.pos)) c.pos[k] = F.pos[k].i.checked;
      c.ability = F.ability.get(); c.potential = F.potential.get(); c.negativePotential = { minus2: F.minus2.i.checked, minus1: F.minus1.i.checked }; c.scoutRating = F.scout.get(); c.bestRole = F.bestRole.get(); c.roles = F.roles.map((r) => r.get());
      c.homeRep = F.homeRep.get(); c.currentRep = F.currentRep.get(); c.worldRep = F.worldRep.get(); c.clubRep = F.clubRep.get();
      c.contract = idx(F.contract); c.bosman = F.bosman.i.checked; c.notTransferArranged = F.notArranged.i.checked;
      c.nonPromotion = { on: F.nonPromo.i.checked, active: F.nonPromoA.i.checked };
      c.relegation = { on: F.relegation.i.checked, active: F.relegationA.i.checked };
      c.nonPlaying = { on: F.nonPlaying.i.checked, active: F.nonPlayingA.i.checked };
      c.minimumFee = F.minFee.i.checked; c.releaseFee = F.releaseFee.get();
      c.transferStatus = idx(F.transferStatus); c.squadStatus = idx(F.squadStatus); c.contractType = idx(F.contractType);
      c.value = F.value.get(); c.wage = F.wage.get();
      for (const a of S.ATTRIBUTES) c.attrs[a[0]] = F.attrs[a[0]].get();
      return c;
    };
    F.write = (c) => {
      F.name.value = c.name; F.age.set(c.age); F.nation.value = c.nation; F.eu.i.checked = c.euNational; F.based.value = c.based; F.division.value = c.division;
      for (const k of Object.keys(F.pos)) F.pos[k].i.checked = !!c.pos[k];
      F.ability.set(c.ability); F.potential.set(c.potential); F.minus2.i.checked = c.negativePotential.minus2; F.minus1.i.checked = c.negativePotential.minus1; F.scout.set(c.scoutRating); F.bestRole.set(c.bestRole || [0, 100]); F.roles.forEach((r, i) => r.set((c.roles && c.roles[i]) || [0, 100]));
      F.homeRep.set(c.homeRep); F.currentRep.set(c.currentRep); F.worldRep.set(c.worldRep); F.clubRep.set(c.clubRep);
      F.contract.value = c.contract; F.bosman.i.checked = c.bosman; F.notArranged.i.checked = c.notTransferArranged;
      F.nonPromo.i.checked = c.nonPromotion.on; F.nonPromoA.i.checked = c.nonPromotion.active;
      F.relegation.i.checked = c.relegation.on; F.relegationA.i.checked = c.relegation.active;
      F.nonPlaying.i.checked = c.nonPlaying.on; F.nonPlayingA.i.checked = c.nonPlaying.active;
      F.minFee.i.checked = c.minimumFee; F.releaseFee.set(c.releaseFee);
      F.transferStatus.value = c.transferStatus; F.squadStatus.value = c.squadStatus; F.contractType.value = c.contractType;
      F.value.set(c.value); F.wage.set(c.wage);
      for (const a of S.ATTRIBUTES) F.attrs[a[0]].set(c.attrs[a[0]]);
    };
    F.root = el('div', {}, tabs, paneHost);
    return F;
  }

  function showPlayerSearch() {
    if (!state.db) return;
    if (!searchForm || searchForm.db !== state.db) { searchForm = buildSearchForm(); searchForm.db = state.db; }
    const F = searchForm;
    F.write(state.criteria);   // the search as it was last run, also after Cancel
    openDialog('Player Search', F.root, [
      { label: 'OK', def: true, value: 'ok', onClick: () => { state.criteria = F.read(); } },
      { label: 'Cancel', value: 'cancel' },
      { label: 'Clear', keepOpen: true, title: 'Remove all the filters', onClick: () => { state.criteria = S.defaultCriteria(); F.write(state.criteria); } },
    ], { width: 700, onClose: (rv) => { if (rv === 'ok') runPlayerSearch(); } });
  }

  async function runPlayerSearch() {
    activateTab('main');
    setStatus({ left: 'Clearing List' }); showGauge(true); setProgress(0);
    setRows([]);
    await tick();
    const rows = await S.searchPlayers(state.db, state.criteria, {
      yieldUI: true,
      onStatus: (t) => setStatus({ left: t }),
      onProgress: setProgress,
    });
    showGauge(false);
    setStatus({ left: state.gameName, mid: `${rows.length} Players Found.` });
    setRows(rows);
  }

  function showTeamSearch() {
    if (!state.db) return;
    const db = state.db;
    const teams = [
      ...db.clubs.map((c, i) => ({ c, national: false, i })),
      ...db.nationalTeams.map((c, i) => ({ c, national: true, i })),
    ];
    const kind = el('select', { style: 'width:100%' }, el('option', { value: 'club', text: 'Clubs' }), el('option', { value: 'nat', text: 'National teams' }));
    const sel = el('select', { size: 12, style: 'width:100%;min-width:260px' });
    const eligible = el('input', { type: 'checkbox' });
    eligible.checked = false;
    const eligibleRow = el('label', { class: 'frow' }, eligible, ' All players eligible by nationality (not only the called-up squad)');
    const fill = () => {
      const nat = kind.value === 'nat';
      const list = teams.filter((t) => t.national === nat).sort((a, b) => a.c.ShortName.localeCompare(b.c.ShortName));
      sel.textContent = '';
      for (const t of list) sel.append(el('option', { value: t.i, text: t.c.ShortName }));
      eligibleRow.style.display = nat ? '' : 'none';
    };
    kind.addEventListener('change', fill); fill();
    openDialog('Team Search', el('div', {}, el('div', { class: 'frow' }, 'Team:'), kind, sel, eligibleRow), [
      { label: 'OK', def: true, value: 'ok', onClick: () => (sel.value === '' ? false : undefined) },
      { label: 'Cancel', value: 'cancel' },
    ], { width: 360, onClose: (rv) => {
      if (rv !== 'ok' || sel.value === '') return;
      activateTab('main');
      if (kind.value === 'club') {
        const club = db.clubs[Number(sel.value)];
        setStatus({ mid: `${club.ShortName}, Reputation: ${club.Reputation}` });
        setRows(club.Squad.filter((s) => s));
        return;
      }
      const team = db.nationalTeams[Number(sel.value)];
      let rows = team.Staff.filter((s) => s.Player);
      if (eligible.checked) {
        const gd = db.gameDate;
        rows = db.staff.filter((s) => s.Player && (s.Nation === team.Nation || s.SecondNation === team.Nation) && (team.kind === 'Senior' || cm.cmAge(gd, s.DateOfBirth) <= 21));
      }
      const m = team.Manager;
      const mgr = m ? `, Manager: ${C.nameText(m)}` : '';
      setStatus({ mid: `${team.ShortName}, Reputation: ${team.Reputation}${mgr}` });
      setRows(rows);
    } });
  }

  // ------------------------------------------------------------------ shortlist (v3.2)
  // Kept in memory only: the shortlist is empty every time the application starts. Entries are {id, day, year}
  // (staff id + date of birth), so if another saved game is opened during the same session an entry never points
  // at the wrong person; entries that do not exist in the loaded game are kept but not shown.
  const inShortlist = (st) => state.shortlist.some((e) => e.id === st.ID);
  function resolveShortlist() {
    const out = [];
    if (!state.db) return out;
    for (const e of state.shortlist) {
      const st = state.db.staff[e.id];
      if (st && st.ID === e.id && st.Player && st.DateOfBirth.day === e.day && st.DateOfBirth.year === e.year) out.push(st);
    }
    return out;
  }
  const shortCount = () => (state.tab === 'short' ? state.rows.length : state.views.short.rows.length);
  const shortMid = () => `${shortCount()} ${shortCount() === 1 ? 'Player' : 'Players'} In Shortlist.`;

  function renderTabs() {
    const bar = $('tabbar'), open = state.views.short.open;
    bar.hidden = !open; bar.textContent = '';
    if (!open) return;
    const add = (id, label, closable) => {
      const t = el('div', { class: 'ttab' + (state.tab === id ? ' active' : '') }, label);
      t.addEventListener('click', () => activateTab(id));
      if (closable) {
        const x = el('span', { class: 'tclose', title: 'Close', text: '\u2715' });
        x.addEventListener('click', (ev) => { ev.stopPropagation(); closeShortlist(); });
        t.append(x);
      }
      bar.append(t);
    };
    add('main', 'Results', false);
    add('short', `Shortlist (${shortCount()})`, true);
  }

  const VIEW_KEYS = ['rows', 'selected', 'sortCol', 'sortDir'];
  function activateTab(tab) {
    if (tab === state.tab || (tab === 'short' && !state.views.short.open)) return;
    const from = state.views[state.tab], to = state.views[tab];
    for (const k of VIEW_KEYS) from[k] = state[k];
    from.top = $('gridScroll').scrollTop;
    if (state.tab === 'main') from.mid = state.midText;
    state.tab = tab;
    for (const k of VIEW_KEYS) state[k] = to[k];
    lastFirst = lastLast = -1;
    renderTabs(); renderHeader();
    $('gridScroll').scrollTop = to.top || 0;
    renderRows(true);
    setStatus({ mid: tab === 'short' ? shortMid() : (to.mid || '') });
    updateMenuState();
  }

  /** Rebuilds the shortlist rows (in the active view or in the stored one) keeping sort order and selection. */
  function refreshShortlist() {
    const act = state.tab === 'short';
    const cur = act ? state : state.views.short;
    const sel = cur.selected >= 0 ? cur.rows[cur.selected] : null;
    let rows = resolveShortlist();
    if (cur.sortCol >= 0 && state.db) rows = sortedRows(rows, cur.sortCol, cur.sortDir);
    cur.rows = rows;
    cur.selected = sel ? rows.indexOf(sel) : -1;
    if (act) { renderRows(true); setStatus({ mid: shortMid() }); updateMenuState(); }
    renderTabs();
  }

  function addToShortlist(st) {
    if (!st || !st.Player) return;
    state.shortlist = state.shortlist.filter((e) => e.id !== st.ID);
    state.shortlist.push({ id: st.ID, day: st.DateOfBirth.day, year: st.DateOfBirth.year });
    refreshShortlist();
  }
  function removeFromShortlist(st) {
    if (!st) return;
    state.shortlist = state.shortlist.filter((e) => e.id !== st.ID);
    refreshShortlist();
  }
  function showShortlist() {
    if (!state.db) return;
    state.views.short.open = true;
    refreshShortlist();
    if (state.tab !== 'short') activateTab('short');
    renderTabs(); renderRows(true);
    $('grid').focus();
  }
  function closeShortlist() {
    if (state.tab === 'short') activateTab('main');
    state.views.short.open = false;
    renderTabs(); renderRows(true);
  }

  // ---- Preferences
  function showPreferences() {
    const s = state.settings;
    const gameDir = el('input', { type: 'text', value: s.gameDir || '' });
    const saveDir = el('input', { type: 'text', value: s.saveDir || '' });
    const browse = (inp) => el('button', { class: 'btn', type: 'button', style: 'min-width:30px', onclick: async () => { const d = await api.chooseDir(inp.value); if (d) inp.value = d; } }, '...');
    const interested = el('input', { type: 'checkbox' }); interested.checked = !!s.interested;
    const defCols = el('input', { type: 'checkbox' });
    const visible = new Set(state.cols.map((c) => c.id));
    const boxes = C.defs.map((d, id) => { const i = el('input', { type: 'checkbox' }); i.checked = visible.has(id); if (id === C.NAME) { i.checked = true; i.disabled = true; } return { id, i, row: el('label', {}, i, ' ' + d[0]) }; });
    const body = el('div', { style: 'width:470px' },
      el('div', { class: 'frow' }, el('label', { class: 'lbl', text: 'Game directory:' }), gameDir, browse(gameDir)),
      el('div', { class: 'frow' }, el('label', { class: 'lbl', text: 'Scout list directory:' }), saveDir, browse(saveDir)),
      el('fieldset', {}, el('legend', { text: 'Columns' }), el('div', { class: 'colList' }, boxes.map((b) => b.row)),
        el('div', { class: 'frow' }, el('label', {}, defCols, ' Restore the default columns'))));
    openDialog('Preferences', body, [
      { label: 'OK', def: true, value: 'ok' }, { label: 'Cancel', value: 'cancel' },
    ], { onClose: async (rv) => {
      if (rv !== 'ok') return;
      const patch = { gameDir: gameDir.value, saveDir: saveDir.value, interested: interested.checked };
      if (defCols.checked) state.cols = C.DEFAULT_COLUMNS.map((id) => ({ id, width: C.defs[id][2] }));
      else {
        const keep = state.cols.filter((c) => boxes[c.id].i.checked);
        for (const b of boxes) if (b.i.checked && !keep.some((c) => c.id === b.id)) keep.push({ id: b.id, width: C.defs[b.id][2] });
        state.cols = keep;
      }
      patch.columns = state.cols;
      state.settings = await api.setSettings(patch);
      renderHeader(); renderRows(true);
    } });
  }

  // ---- Role Rating settings (weights 0-5, * = critical attribute, critical limit)
  function showRoleSettings() {
    const work = roles.getSettings();
    const col1 = [[0, 8], null, [8, 12]], col2 = [[12, 25]], col3 = [[25, 37]], col4 = [[37, 48], null, [48, 50]];
    const labels = roles.ATTRS.map((a) => a[0]).concat(['Left Foot', 'Right Foot']);
    const tabs = el('div', { class: 'tabs' }); const host = el('div', {});
    const limit = el('input', { type: 'number', min: 1, max: 20, value: work.limit, style: 'width:56px' });
    limit.addEventListener('input', () => { const n = parseInt(limit.value, 10); if (n >= 1 && n <= 20) work.limit = n; });
    const selects = {};
    const mkSelect = (key, i) => {
      const sel = el('select', {}, [0, 1, 2, 3, 4, 5, 6].map((v) => el('option', { value: v, text: v === 6 ? '*' : String(v) })));
      sel.value = work.weights[key][i];
      sel.addEventListener('change', () => { work.weights[key][i] = parseInt(sel.value, 10); });
      (selects[key] = selects[key] || [])[i] = sel;
      return sel;
    };
    const defaults = roles.defaults();
    roles.ROLES.forEach(([key, name], ri) => {
      const colEl = (spec) => el('div', {}, spec.map((g) => (g === null ? el('div', { class: 'rrGap' }) :
        Array.from({ length: g[1] - g[0] }, (_, k) => el('div', { class: 'rrRow' }, el('span', { text: labels[g[0] + k] }), mkSelect(key, g[0] + k))))));
      const pane = el('div', { class: 'tabPane' + (ri === 0 ? ' active' : '') },
        el('div', { class: 'rrGrid' }, colEl(col1), colEl(col2), colEl(col3), colEl(col4)));
      const tab = el('div', { class: 'tab' + (ri === 0 ? ' active' : ''), text: name });
      tab.addEventListener('click', () => { tabs.querySelectorAll('.tab').forEach((x) => x.classList.remove('active')); host.querySelectorAll('.tabPane').forEach((x) => x.classList.remove('active')); tab.classList.add('active'); pane.classList.add('active'); current = key; });
      tabs.append(tab); host.append(pane);
    });
    let current = roles.ROLES[0][0];
    const reset = el('button', { class: 'btn', type: 'button', title: 'Restore the default weights of the selected role', onclick: () => {
      work.weights[current] = defaults.weights[current].slice();
      work.weights[current].forEach((v, i) => { selects[current][i].value = v; });
    } }, 'Default');
    const body = el('div', { style: 'width:760px' },
      el('div', { class: 'frow' }, el('span', { text: 'The weights of the attributes calculated in Role Rating.' }), el('span', { style: 'flex:1' }), reset),
      tabs, host,
      el('div', { class: 'rrNote' }, '0 ~ 5 : the importance of the attribute for the role.', el('br'),
        '*  : the critical attribute for the role. (As an ideal player for the role, the critical attributes should not be less than the critical limit.)'),
      el('div', { class: 'frow' }, el('span', { style: 'flex:1' }), el('label', {}, 'Critical Limit ', limit)));
    openDialog('Role Rating Settings', body, [{ label: 'OK', def: true, value: 'ok' }, { label: 'Cancel', value: 'cancel' }], {
      onClose: async (rv) => {
        if (rv !== 'ok') return;
        roles.setSettings(work);
        state.settings = await api.setSettings({ roleRating: roles.getSettings() });
        if (state.db) { if (C.defs[state.sortCol] && C.defs[state.sortCol][1] === 4) sortBy(state.sortCol, true); else { renderHeader(); renderRows(true); } }
      } });
  }

  // ---- Player details (5 tabs: Profile / Hidden / Report / Contract / Transfer)
  let numLocale;
  const money = (n) => '£' + Number(n).toLocaleString(numLocale || undefined, { maximumFractionDigits: 0 });

  function showPlayer(st) {
    if (!st || !st.Player) return;
    const gd = state.db.gameDate, p = st.Player;
    if (!p.scouted) scout.scoutPlayer(st);
    const first = st.FirstName ? st.FirstName.Name : '', second = st.SecondName ? st.SecondName.Name : '';
    let title = `${first} ${second}`.trim();
    let caption = (st.CommonName && st.CommonName.Name !== '') ? st.CommonName.Name : title;
    if (st.ClubJob) { caption += ` (${st.ClubJob.ShortName})`; title += ` (${st.ClubJob.Name})`; }
    let born = `Born ${cm.cmDateToString(st.DateOfBirth)} (Age ${cm.cmAge(gd, st.DateOfBirth)}). ${st.Nation ? st.Nation.Nationality : ''}`;
    if (st.IntApps > 0) {
      born += ` (${st.IntApps} ${st.IntApps === 1 ? 'cap' : 'caps'}`;
      if (st.IntGoals > 0) born += `/${st.IntGoals} ${st.IntGoals === 1 ? 'goal' : 'goals'}`;
      born += ')';
    }
    born += '.';

    // ---- Profile / Hidden: three columns of "label ..... value"
    const kv = (k, v) => (k === null ? el('div', { class: 'pk gap' }) : el('div', { class: 'pk' }, el('span', { text: k }), el('span', { class: 'pv', text: String(v) })));
    const column = (rows, extra) => el('div', { class: 'pcol' + (extra ? ' ' + extra : '') }, rows.map((r) => (r ? kv(r[0], r[1]) : kv(null))));
    const profile = el('div', { class: 'pcols' },
      column([['Acceleration:', p.Acceleration], ['Aggression:', p.Aggression], ['Agility:', p.Agility], ['Anticipation:', p.Anticipation], ['Balance:', p.Balance],
        ['Bravery:', p.Bravery], ['Creativity:', p.Vision], ['Crossing:', p.Crossing], ['Decisions:', p.Decisions], ['Determination:', st.Determination],
        ['Dribbling:', p.Dribbling], ['Finishing:', p.Finishing]]),
      column([['Flair:', p.Flair], ['Handling:', p.Handling], ['Heading:', p.Heading], ['Influence:', p.Leadership], ['Jumping:', p.Jumping], ['Long Shots:', p.LongShots],
        ['Marking:', p.Marking], ['Off The Ball:', p.Movement], ['Pace:', p.PlayerPace], ['Passing:', p.Passing], ['Positioning:', p.Positioning], ['Reflexes:', p.Reflexes]]),
      column([['Set Pieces:', p.FreeKicks], ['Stamina:', p.Stamina], ['Strength:', p.Strength], ['Tackling:', p.Tackling], ['Teamwork:', p.Teamwork], ['Technique:', p.Technique],
        ['Work Rate:', p.WorkRate], null, ['Left Foot:', p.LeftFoot], ['Right Foot:', p.RightFoot], null, ['Morale:', p.PlayerMorale]]));

    const pct = (v) => scout.fixed2(v) + ' %';
    const scoutCol = el('div', { class: 'pcol wide' }, el('div', { class: 'pk' }, el('b', { class: 'ul', text: 'Scout Ratings:' })),
      ...[['Goalkeeper:', p.GKScout], ['Defender:', p.DScout], ['Defensive Midfielder:', p.DMScout], ['Midfielder:', p.MScout], ['Attacking Midfielder:', p.AMScout],
        ['Wing:', p.WScout], ['Attacker:', p.AScout]].map(([k, v]) => kv(k, pct(v))));
    const hidden = el('div', { class: 'pcols' },
      column([['Adaptability:', st.Adaptability], ['Ambition:', st.Ambition], ['Consistency:', p.Consistency], ['Corners:', p.Corners], ['Dirtiness:', p.Dirtiness],
        ['Important Matches:', p.ImportantMatches], ['Injury Proneness:', p.InjuryProneness], ['Loyality:', st.Loyality], ['Natural Fitness:', p.NaturalFitness],
        ['One On Ones:', p.OneOnOnes], ['Penalties:', p.Penalties], ['Pressure:', st.Pressure]]),
      column([['Professionalism:', st.Professionalism], ['Sportsmanship:', st.Sportsmanship], ['Temperament:', st.Temperament], ['Throw Ins:', p.ThrowIns], ['Versatility:', p.Versatility],
        null, ['Ability:', p.CurrentAbility], ['Potential Ability:', p.PotentialAbility], null, ['Home Reputation:', p.HomeReputation],
        ['Current Reputation:', p.CurrentReputation], ['World Reputation:', p.WorldReputation]]),
      scoutCol);

    // ---- Contract
    const k = st.Contract;
    const crow = [['Type', [k ? cm.contractTypeToStr(k.ContractType) : '']], ['Wages', [k ? `${money(k.Wage)} per week` : '']]];
    if (k) {
      crow.push(['Started', [cm.cmDateToString(k.DateStarted)]]);
      let prot;
      if (k.DateStarted.year < 2001 || (k.DateStarted.year === 2001 && k.DateStarted.day < 244)) prot = 'Yes';
      else {
        const yrs = cm.cmAge(k.DateStarted, st.DateOfBirth) >= 28 ? 2 : 3;
        prot = (k.DateStarted.year + yrs > gd.year || (k.DateStarted.year + yrs === gd.year && k.DateStarted.day > gd.day)) ? 'Yes' : `No (At least ${yrs} years since start of contract)`;
      }
      crow.push(['Protected', [prot]], ['Expires', [cm.cmDateToString(k.ContractExpires)]]);
      if (st.LoanContract) crow.push(['Loan Details', [`On loan from ${k.Club ? k.Club.ShortName : ''} until ${cm.cmDateToString(st.LoanContract.ContractExpires)}`]]);
      crow.push(['Squad Status', [cm.squadStatusToLongStr(k.SquadStatus)]]);
      const bonus = [];
      if (k.GoalBonus !== -1) bonus.push(`${money(k.GoalBonus)} Goal Bonus`);
      if (k.AssistBonus !== -1) bonus.push(`${money(k.AssistBonus)} Assist Bonus`);
      if (k.CleanSheetBonus !== -1) bonus.push(`${money(k.CleanSheetBonus)} Clean Sheet Bonus`);
      crow.push(['Bonuses', bonus.length ? bonus : ['None']]);
      const cl = [];
      const fee = money(k.ReleaseFee);
      if (k.NonPromotionRC > 0) cl.push(`Non Promotion Release Clause (${fee})`);
      if (k.RelegationRC > 0) cl.push(`Relegation Release Clause (${fee})`);
      if (k.MinimumFeeRC > 0) cl.push(`Minimum Fee Release Clause (${fee})`);
      if (k.NonPlayingRC > 0) cl.push(`Non Playing Release Clause (${fee})`);
      if (k.ManagerJobRC > 0) cl.push(`Manager Job Release Clause (${fee})`);
      crow.push(['Clauses', cl.length ? cl : ['None']]);
    } else {
      crow.push(['Expires', ['N/A']], ['Bonuses', ['-']], ['Clauses', ['-']]);
    }
    // ---- Transfer
    const trow = [['Availability', [k ? cm.transferStatusToStr(k.TransferStatus) : 'Unknown']], ['Value', [k ? money(st.Value) : '£0']]];
    if (st.SecondNation) trow.push(['Second Nationality', [st.SecondNation.Nationality]]);
    trow.push(['Future', [k && k.LeavingOnBosman ? `Leaving the club under the Bosman ruling on ${cm.cmDateToString(k.ContractExpires)}` : '-']]);
    const info = (rows) => el('div', { class: 'pinfo' }, rows.map(([l, lines]) => [el('div', { class: 'il', text: l }), el('div', { class: 'iv' }, lines.map((x) => el('div', { text: x })))]));

    // ---- Report: abilities, position ratings and the role ratings (see Options > Role Rating Settings)
    const rc = roles.compute(st);
    const roleRows = roles.ROLES.map(([, name], i) => {
      const r = el('div', { class: 'pk' + (rc.eligible[i] ? '' : ' dim') }, el('span', { text: name }), el('span', { class: 'pv', text: roles.fmt(rc.ratings[i]) }));
      return r;
    });
    const report = el('div', { class: 'pcols' },
      column([['Current Ability:', p.CurrentAbility], ['Potential Ability:', p.PotentialAbility], ['Ability Difference:', p.PotentialAbility - p.CurrentAbility], null,
        ['Goalkeeper:', p.Goalkeeper], ['Sweeper:', p.Sweeper], ['Defender:', p.Defender], ['Def. Midfielder:', p.DefensiveMidfielder], ['Midfielder:', p.Midfielder],
        ['Att. Midfielder:', p.AttackingMidfielder], ['Attacker:', p.Attacker], ['Wing Back:', p.WingBack]]),
      column([['Home Reputation:', p.HomeReputation], ['Current Reputation:', p.CurrentReputation], ['World Reputation:', p.WorldReputation], null,
        ['Right:', p.RightSide], ['Left:', p.LeftSide], ['Central:', p.Central], ['Free Role:', p.FreeRole]]),
      el('div', { class: 'pcol wide' }, el('div', { class: 'pk' }, el('b', { class: 'ul', text: 'Role Ratings:' })), roleRows,
        el('div', { class: 'pk gap' }), el('div', { class: 'pk' }, el('b', { class: 'ul', text: 'Best Role Rating:' })),
        el('div', { class: 'pk best' }, el('span', { text: rc.best < 0 ? '-' : roles.ROLES[rc.best][1] }), el('span', { class: 'pv', text: rc.best < 0 ? '' : roles.fmt(rc.bestValue) }))));

    const age = cm.cmAge(gd, st.DateOfBirth);
    const panes = [['Profile', profile], ['Hidden', hidden], ['Report', report], ['Contract', info(crow)], ['Transfer', info(trow)]];
    const tabs = el('div', { class: 'ptabs' }); const host = el('div', { class: 'pbody' });
    panes.forEach(([t, content], i) => {
      const tab = el('div', { class: 'ptab' + (i === 0 ? ' active' : '') }, t);
      const pane = el('div', { class: 'ppane' + (i === 0 ? ' active' : '') }, content);
      tab.addEventListener('click', () => { tabs.querySelectorAll('.ptab').forEach((x) => x.classList.remove('active')); host.querySelectorAll('.ppane').forEach((x) => x.classList.remove('active')); tab.classList.add('active'); pane.classList.add('active'); });
      tabs.append(tab); host.append(pane);
    });

    const slBtn = el('button', { class: 'slBtn', type: 'button', tabindex: '-1' });
    const refreshSlBtn = () => { slBtn.textContent = inShortlist(st) ? 'Remove From Shortlist' : 'Add To Shortlist'; };
    slBtn.addEventListener('click', () => { if (inShortlist(st)) removeFromShortlist(st); else addToShortlist(st); refreshSlBtn(); });
    refreshSlBtn();

    const dlg = el('dialog', { class: 'playerDlg' });
    const close = el('button', { class: 'xbtn', type: 'button', tabindex: '-1', title: 'Close', onclick: () => dlg.close() }, '\u2715');
    dlg.append(
      el('div', { class: 'ptitle' }, el('span', { text: title }), close),
      el('div', { class: 'pwin' },
        el('div', { class: 'ppanel big' }, el('span', { text: caption }), slBtn),
        el('div', { class: 'ppanel mid', text: born }),
        tabs, host,
        el('div', { class: 'ppanel pos', text: cm.fullPosition(p) })));
    dlg.addEventListener('close', () => dlg.remove());
    $('dialogHost').append(dlg);
    dlg.showModal();
  }

  function applyTheme(t, save) {
    t = t === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('cmscout-theme', t); } catch (e) { /* ignore */ }
    api.setTheme(t);
    if (save) api.setSettings({ theme: t }).then((s) => { state.settings = s; });
  }

  async function showAbout() {
    const { version } = await api.info();
    openDialog('About CM3 Series Suite - Scout', el('div', { style: 'width:420px;line-height:1.55' },
      el('b', { text: 'CM3 Series Suite - Scout' }), el('br'),
      `Version ${version.replace(/\.0$/, '')}`, el('br'), el('br'),
      'Scouting for the saved games and the databases (Data folders) of Championship Manager 98/99, 99/00 and 00/01.', el('br'), el('br'),
      'Free and open source software (MIT license): everyone can take the code.', el('br'),
      el('a', { href: 'https://github.com/Executor21/CM3-Series-Suite', target: '_blank', text: 'github.com/Executor21/CM3-Series-Suite' }), el('br'), el('br'),
      'Credits: Inspired by the original CM Scout 2.0 by Michael Nygreen and by CM Agent 1.0 by Aidan Chan.', el('br'), el('br'),
      '\u00a9 2026 Executor21'), [{ label: 'OK', def: true, value: 'ok' }]);
  }

  // ------------------------------------------------------------------ open / save
  async function openSave() {
    const r = await api.openSave(state.settings.gameDir);
    if (!r) return;
    if (r.error) { alertBox(`Could not read the file: ${r.error}`, 'error'); return; }
    state.settings = await api.setSettings({ gameDir: r.dir });
    await loadBytes(r.name, new Uint8Array(r.data.buffer || r.data, r.data.byteOffset || 0, r.data.byteLength));
  }

  async function openDatabase() {
    const r = await api.openDatabase(state.settings.dbDir || state.settings.gameDir);
    if (!r) return;
    if (r.error) { alertBox(r.error, 'error'); return; }
    state.settings = await api.setSettings({ dbDir: r.dir });
    await loadBytes(r.name, { files: r.files, game: r.game });
  }

  /** The search stays when another file is opened: the nations and the division are found again by their names (their numbers differ from file to file) */
  let criteriaNames = null;
  function keepCriteria(db) {
    const c = state.criteria, old = criteriaNames;
    if (db.kind !== 'database') c.negativePotential = { minus2: false, minus1: false };
    const names = { nations: db.nations.map((n) => n.Name), divisions: db.divisions.map((d) => d.Name) };
    if (old) for (const [key, list] of [['nation', 'nations'], ['based', 'nations'], ['division', 'divisions']]) {
      if (c[key] >= 0) c[key] = names[list].indexOf(old[list][c[key]]);
    }
    criteriaNames = names;
  }

  async function loadBytes(name, bytes) {
    activateTab('main');
    state.db = null; state.rows = []; setRows([]); refreshShortlist(); updateMenuState();
    setStatus({ left: 'Clearing List', mid: '', right: '' });
    showGauge(true); setProgress(0);
    await tick();
    try {
      const db = await loadDatabase(bytes, { onStatus: (t) => setStatus({ left: t }), onProgress: setProgress });
      state.db = db;
      keepCriteria(db);
      refreshShortlist();
      state.gameName = name.replace(/\.[^.]*$/, '');
      searchForm = null;
      showGauge(false);
      setStatus({ left: state.gameName, mid: '', right: (db.gameInfo ? db.gameInfo.short + '  ' : '') + cm.cmDateToString(db.gameDate) });
      updateMenuState();
      if (db.schemaWarning) alertBox(db.schemaWarning, 'warning');
      return true;
    } catch (e) {
      console.error(e);
      showGauge(false);
      setStatus({ left: '', mid: '', right: '' });
      alertBox('An error occurred while trying to open the file!\n' + e.message, 'error');
      return false;
    }
  }

  async function saveList() {
    if (!state.db) { alertBox('Open a saved game first (File, Open Saved Game).', 'info'); return; }
    if (!state.rows.length) { alertBox('The list is empty. Run a Player Search or a Team Search first (or open the Shortlist), then save the list.', 'info'); return; }
    const file = await api.saveDialog({ dir: state.settings.saveDir, gameDir: state.settings.gameDir, name: state.tab === 'short' ? 'shortlist.pls' : 'scoutlist.pls' });
    if (!file) return;
    const ext = (file.match(/\.[^.\\/]*$/) || [''])[0].toLowerCase();
    const dir = file.replace(/[\\/][^\\/]*$/, '');
    const gd = state.db.gameDate;
    const cols = state.cols.map((c) => ({ id: c.id, caption: C.defs[c.id][0] }));
    const get = (id, s) => C.getText(id, s, gd);
    let res;
    if (ext === '.pls' && state.db.kind === 'database') { alertBox('A scout list (.pls) can only be made from a saved game, because the people have other numbers in a database. Save it as .csv or .txt, or open the saved game.', 'warning'); return; }
    if (ext === '.pls') {
      const rows = state.rows.filter((r) => r && r.ID !== undefined && r.DateOfBirth);
      if (!rows.length) { alertBox('There are no people in this list that a scout list (.pls) can hold.', 'warning'); return; }
      const max = CM.oldPls.MAX_PLAYERS;
      res = await api.writeFile({ file, data: CM.oldPls.writeOldPls(state.db.game, rows, gd, { name: file.replace(/^.*[\\/]/, '').replace(/\.pls$/i, '') }) });
      if (res.ok && rows.length > max) alertBox(`The game holds at most ${max} players in a scout list: the first ${max} of the ${rows.length} were saved.`, 'warning');
    }
    else if (ext === '.csv') res = await api.writeFile({ file, data: encodeWindows1252(writers.writeCsv(state.rows, cols, get)) });
    else if (ext === '.txt') res = await api.writeFile({ file, data: encodeWindows1252(writers.writeTxt(state.rows, cols, get)) });
    else { alertBox('Unknown file type. Use .pls, .csv or .txt', 'warning'); return; }
    if (!res.ok) { alertBox('Could not write the file: ' + res.error, 'error'); return; }
    state.settings = await api.setSettings({ saveDir: dir });
  }

  // ------------------------------------------------------------------ boot
  async function setLang(l) { state.settings = await api.setSettings({ lang: l }); if (window.I18N) window.I18N.setLang(l); }
  window.__cmTest = { setLang, openDatabase, loadBytes, runPlayerSearch, showPlayerSearch, showPlayer, state, showPreferences, showRoleSettings, addToShortlist, removeFromShortlist, showShortlist, closeShortlist, activateTab };
  $('tbOpen').addEventListener('click', openSave);
  $('tbSave').addEventListener('click', saveList);
  $('tbPSearch').addEventListener('click', showPlayerSearch);
  $('tbTSearch').addEventListener('click', showTeamSearch);
  $('tbShort').addEventListener('click', showShortlist);
  api.onMenu((a) => ({ open: openSave, openDatabase, langEn: () => setLang('en'), langEl: () => setLang('el'), save: saveList, preferences: showPreferences, roleSettings: showRoleSettings, playerSearch: showPlayerSearch, teamSearch: showTeamSearch, shortlist: showShortlist, about: showAbout, themeLight: () => applyTheme('light', true), themeDark: () => applyTheme('dark', true) }[a] || (() => {}))());

  (async () => {
    state.settings = await api.getSettings();
    applyTheme(state.settings.theme, false);
    if (window.I18N) window.I18N.setLang(state.settings.lang === 'el' ? 'el' : 'en');
    const loc = api.locale();
    numLocale = loc;
    try { scout.setDecimalSeparator(new Intl.NumberFormat(loc).format(1.5).charAt(1) || '.'); } catch (e) { /* keep */ }
    roles.setSettings(state.settings.roleRating);
    roles.setDecimalSeparator(scout.fixed2(1.5).charAt(1) || '.');
    const valid = Array.isArray(state.settings.columns) && state.settings.columns.every((c) => C.defs[c.id]);
    state.cols = valid && state.settings.columns.length ? state.settings.columns : defaultColState();
    if (!state.settings.roleColAdded) { // one-time: show the new Best Role Rating column for users upgrading from 3.1
      if (!state.cols.some((c) => c.id === C.BEST_ROLE)) state.cols.push({ id: C.BEST_ROLE, width: Math.round(C.defs[C.BEST_ROLE][2] * 1.15) });
      state.settings = await api.setSettings({ roleColAdded: true, columns: state.cols });
    }
    renderHeader(); renderRows(true); updateMenuState();
  })();
})();
