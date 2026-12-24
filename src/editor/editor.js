'use strict';
(() => {
  const CM = window.CM;
  const { loadDatabase, columns: C, cm, edit: E, relativeOf, extras: X } = CM;
  const PLAIN_ATTRS = E.PLAIN_ATTRS;
  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(kid));
    return e;
  };
  const state = { db: null, mode: 'players', sel: null, name: '', dir: '', tab: 0, settings: {}, rows: [], squad: null, nation: '', club: '', clip: null, refs: null };
  // the test hooks replace the file dialogs (the real ones cannot be driven by a script)
  const T = { override: {} };
  const api = (name, ...a) => (T.override[name] ? T.override[name](...a) : window.api[name](...a));

  const LABELS = { Movement: 'Off The Ball', Vision: 'Creativity', FreeKicks: 'Set Pieces', PlayerPace: 'Pace', OneOnOnes: 'One On Ones', ThrowIns: 'Throw Ins', LongShots: 'Long Shots',
    LeftFoot: 'Left Foot', RightFoot: 'Right Foot', ImportantMatches: 'Important Matches', InjuryProneness: 'Injury Proneness', NaturalFitness: 'Natural Fitness', WorkRate: 'Work Rate',
    CoachingGks: 'Coaching Goalkeepers', CoachingTechnique: 'Coaching Technique', FreeRoles: 'Free Roles', JudgingPotential: 'Judging Potential', ManHandling: 'Man Handling',
    Youngsters: 'Working With Youngsters', Loyality: 'Loyalty', DefensiveMidfielder: 'Defensive Midfielder', AttackingMidfielder: 'Attacking Midfielder', WingBack: 'Wing Back',
    RightSide: 'Right Side', LeftSide: 'Left Side', FreeRole: 'Free Role', HomeReputation: 'Home Reputation', CurrentReputation: 'Current Reputation', WorldReputation: 'World Reputation',
    CurrentAbility: 'Current Ability', PotentialAbility: 'Potential Ability' };
  const label = (k) => LABELS[k] || k.replace(/([a-z])([A-Z])/g, '$1 $2');
  const ATTRS = ['Acceleration', 'Aggression', 'Agility', 'Anticipation', 'Balance', 'Bravery', 'Consistency', 'Corners', 'Crossing', 'Decisions', 'Dirtiness', 'Dribbling', 'Finishing', 'Flair',
    'FreeKicks', 'Handling', 'Heading', 'ImportantMatches', 'InjuryProneness', 'Jumping', 'Leadership', 'LeftFoot', 'LongShots', 'Marking', 'Movement', 'NaturalFitness', 'OneOnOnes', 'PlayerPace',
    'Passing', 'Penalties', 'Positioning', 'Reflexes', 'RightFoot', 'Stamina', 'Strength', 'Tackling', 'Teamwork', 'Technique', 'ThrowIns', 'Versatility', 'Vision', 'WorkRate'];
  const POS = ['Goalkeeper', 'Sweeper', 'Defender', 'DefensiveMidfielder', 'Midfielder', 'AttackingMidfielder', 'Attacker', 'WingBack', 'RightSide', 'LeftSide', 'Central', 'FreeRole'];
  const PERSON = ['Adaptability', 'Ambition', 'Determination', 'Loyality', 'Pressure', 'Professionalism', 'Sportsmanship', 'Temperament'];
  const JOBS = { 0: 'None', 1: 'Chairman', 2: 'Managing Director', 3: 'General Manager', 4: 'Director Of Football', 5: 'Manager', 6: 'Assistant Manager', 7: 'Reserve Manager', 8: 'Coach', 9: 'Scout', 10: 'Physio', 11: 'Player', 12: 'Player/Manager', 13: 'Player/Assistant Manager', 15: 'Player/Coach' };
  const SQUAD = ['Uncertain', 'Indispensable', 'Important First Team Player', 'Squad Rotation', 'Backup', 'Hot Prospect', 'Decent Young Player', 'Not Needed'];
  const CTYPES = [[2, 'Contract'], [1, 'Monthly'], [5, 'Trial'], [6, 'Loan']];

  // ------------------------------------------------------------------ dialogs
  function ask(text, buttons = ['OK'], body, validate) {
    return new Promise((resolve) => {
      $('askText').textContent = text;
      const bodyHost = $('askBody'); bodyHost.textContent = ''; if (body) bodyHost.append(body);
      const host = $('askActions'); host.textContent = '';
      buttons.forEach((b, i) => host.append(el('button', { class: 'btn' + (i === 0 ? ' def' : ''), onclick: () => {
        if (i === 0 && validate && !validate()) return;
        $('ask').classList.add('hidden'); bodyHost.textContent = ''; resolve(i);
      } }, b)));
      $('ask').classList.remove('hidden');
    });
  }

  // ------------------------------------------------------------------ inputs bound to a record field
  function markList() { renderList(true); updateStatus(); }
  function num(obj, key, min, max, orig, onChange) {
    const i = el('input', { type: 'number', min, max });
    i.value = obj[key];
    const mark = () => i.classList.toggle('chg', orig !== undefined && obj[key] !== orig[key]);
    mark();
    i.addEventListener('input', () => {
      const v = i.value === '' ? NaN : Math.round(Number(i.value));
      if (!Number.isFinite(v) || v < min || v > max) { i.style.outline = '1px solid var(--err)'; return; }
      i.style.outline = ''; obj[key] = v; mark(); if (onChange) onChange(); markList();
    });
    return i;
  }
  /** a number box that calls set(value) (which writes it and returns true when it changed) */
  function numFn(value, min, max, set, width) {
    const i = el('input', { type: 'number', min, max, style: width ? 'width:' + width + 'px' : '' });
    i.value = value;
    i.addEventListener('input', () => {
      const v = i.value === '' ? NaN : Math.round(Number(i.value));
      if (!Number.isFinite(v) || v < min || v > max) { i.style.outline = '1px solid var(--err)'; return; }
      i.style.outline = ''; if (set(v)) i.classList.add('chg'); updateStatus();
    });
    return i;
  }
  /** a text box that calls set(text) when the user leaves it or presses Enter */
  function textFn(value, max, set) {
    const i = el('input', { type: 'text', maxlength: max, style: 'width:260px' });
    i.value = value;
    const done = () => { if (i.value.trim() && i.value !== value) { set(i.value); i.classList.add('chg'); } };
    i.addEventListener('change', done);
    return i;
  }
  const row = (text, ...ctl) => el('div', { class: 'frow' }, el('span', { text }), ...ctl);
  const field = (obj, key, min, max, orig, onChange) => el('label', {}, label(key), num(obj, key, min, max, orig, onChange));
  const wide = (i) => { i.style.width = '120px'; return i; };
  const box = (title, ...kids) => el('div', { class: 'box' }, el('h3', { text: title }), ...kids);
  const btn = (text, fn, title, cls) => el('button', { class: 'btn' + (cls ? ' ' + cls : ''), title: title || '', onclick: fn }, text);

  // ------------------------------------------------------------------ names
  const gd = () => state.db.gameDate;
  const nameOf = (s) => C.getText(C.NAME, s, gd());
  const clubOf = (s) => (s.ClubJob ? s.ClubJob.Name : (s.NationalTeam ? s.NationalTeam.Name : 'No Club'));
  const allClubs = () => [...state.db.clubs, ...(state.db.nationalTeams || [])];
  const clubName = (id) => { const c = allClubs()[id]; return c ? c.Name : '-'; };
  const pct = (v) => Math.round(v / 100);

  // ------------------------------------------------------------------ the detail panes
  function dateBoxes(date, onDate) {
    const d = cm.cmDateToString(date).split('.');
    const dd = el('input', { type: 'number', min: 1, max: 31 }), mm = el('input', { type: 'number', min: 1, max: 12 }), yy = el('input', { type: 'number', min: 1900, max: 2100, style: 'width:84px' });
    [dd.value, mm.value, yy.value] = d;
    const msg = el('span', { class: 'hint' });
    const upd = () => {
      const r = E.dayFor(Number(dd.value), Number(mm.value), Number(yy.value));
      if (!r) { msg.textContent = 'Not a valid date'; msg.style.color = 'var(--err)'; return; }
      msg.textContent = ''; const ch = onDate(r);
      for (const x of [dd, mm, yy]) x.classList.toggle('chg', !!ch);
      markList();
    };
    for (const x of [dd, mm, yy]) x.addEventListener('input', upd);
    return [dd, mm, yy, msg];
  }

  function contractPane(s, k, isLoan) {
    if (!k) return el('div', { class: 'muted', text: 'This person has no contract in the saved game.' });
    const [dd, mm, yy, dateMsg] = dateBoxes(k.ContractExpires, (r) => {
      k.ContractExpires = { day: r.day, year: r.year, leap: r.leap };
      return k.ContractExpires.day !== k.orig.ContractExpires.day || k.ContractExpires.year !== k.orig.ContractExpires.year;
    });
    const month = el('span', { class: 'hint' });
    const wage = num(k, 'Wage', 0, 2000000000, k.orig, () => { month.textContent = `= ${(k.Wage * 4).toLocaleString()} per month in the game`; });
    month.textContent = `= ${(k.Wage * 4).toLocaleString()} per month in the game`;
    const type = el('select', {}, CTYPES.map(([v, t]) => el('option', { value: v, text: t })));
    type.value = (k.ContractType & 0x3f); const part = el('input', { type: 'checkbox' }); part.checked = !!(k.ContractType & 0x80);
    const setType = () => { k.ContractType = (Number(type.value) | (part.checked ? 0x80 : 0)) | (k.ContractType & 0x40); type.classList.toggle('chg', k.ContractType !== k.orig.ContractType); markList(); };
    type.addEventListener('change', setType); part.addEventListener('change', setType);
    const sq = el('select', {}, SQUAD.map((t, i) => el('option', { value: i, text: t })));
    sq.value = k.SquadStatus >> 4;
    sq.addEventListener('change', () => { k.SquadStatus = (Number(sq.value) << 4) | (k.SquadStatus & 15); sq.classList.toggle('chg', k.SquadStatus !== k.orig.SquadStatus); markList(); });
    const bonus = (key) => num(k, key, -1, 2000000000, k.orig);
    const term = btn('Terminate Contract', () => { E.terminateContract(state.db, s); markList(); show(); }, 'The contract ends the day after the date of the game, so the person leaves at once');
    return el('div', {},
      box(isLoan ? 'Loan Contract' : 'Contract', row('Club', el('span', { text: k.Club ? k.Club.Name : '-' })), row('Weekly Wage', wage, month),
        row('Expires (D.M.Y)', dd, mm, yy, isLoan ? '' : term, dateMsg), row('Type', type, el('label', { class: 'hint' }, part, ' Part time')), row('Squad Status', sq)),
      box('Bonuses (-1 = none)', row('Goal Bonus', bonus('GoalBonus')), row('Assist Bonus', bonus('AssistBonus')), row('Clean Sheet Bonus', bonus('CleanSheetBonus'))));
  }
  function contractPanes(s) {
    const main = contractPane(s, s.Contract, false);
    if (!s.LoanContract) return main;
    return el('div', {}, main, contractPane(s, s.LoanContract, true));
  }

  function personPane(s) {
    const g = el('div', { class: 'grid' }, PERSON.map((k) => field(s, k, 0, 20, s.orig)));
    return box('Personality And Value', g, row('Value', wide(num(s, 'Value', 0, 2000000000, s.orig))), row('Wage In Staff Record', wide(num(s, 'Wage', 0, 2000000000, s.orig))));
  }

  // details: nationalities, caps, squad number, morale, Europe
  function detailsPane(s) {
    const db = state.db, nations = db.nations.slice().sort((a, b) => a.Name.localeCompare(b.Name));
    const nsel = (key, none) => {
      const sel = el('select', {}, none ? el('option', { value: -1, text: '(None)' }) : null, nations.map((n) => el('option', { value: db.nations.indexOf(n), text: n.Name })));
      sel.value = s[key] ? db.nations.indexOf(s[key]) : -1;
      sel.addEventListener('change', () => { if (X.setStaffField(db, s, key, Number(sel.value))) sel.classList.add('chg'); markList(); });
      return sel;
    };
    const b = s.DateOfBirth, born = cm.cmDateToString(b);
    const subRefresh = () => { const sub = $('subText'); if (sub) sub.textContent = subOf(s); };
    let ageBox;
    const [bd, bm, by, bmsg] = dateBoxes(b, (r) => { const ch = X.setBirth(db, s, r); if (ageBox) ageBox.value = cm.cmAge(gd(), s.DateOfBirth); subRefresh(); return ch; });
    ageBox = numFn(cm.cmAge(gd(), b), 14, 80, (v) => {
      const ch = X.setAge(db, s, v);
      const d = cm.cmDateToString(s.DateOfBirth).split('.'); [bd.value, bm.value, by.value] = d;
      subRefresh(); markList(); return ch;
    }, 70);
    const row0Age = [bd, bm, by, el('span', { class: 'hint', text: 'Age' }), ageBox, bmsg];
    const items = [
      row('Born (D.M.Y)', row0Age),
      row('Nationality', nsel('Nation', false)), row('Second Nationality', nsel('SecondNation', true)),
      row('International Caps', numFn(s.IntApps, 0, 255, (v) => X.setStaffField(db, s, 'IntApps', v))),
      row('International Goals', numFn(s.IntGoals, 0, 255, (v) => X.setStaffField(db, s, 'IntGoals', v))),
    ];
    if (s.Player) {
      items.push(row('Squad Number', numFn(s.Player.SquadNumber, 0, 99, (v) => X.setPlayerByte(db, s, 'SquadNumber', v, 99))));
      items.push(row('Morale', numFn(s.Player.PlayerMorale, 0, 20, (v) => X.setPlayerByte(db, s, 'PlayerMorale', v, 20))));
      const eu = el('input', { type: 'checkbox' }); eu.checked = X.isEuroRegistered(s);
      const cupTied = (s.SquadSelectedFor & 0x18) !== 0;
      if (cupTied) eu.disabled = true;
      eu.addEventListener('change', () => { X.setEuro(db, s, eu.checked); updateStatus(); });
      items.push(row('Registered For Europe', eu, el('span', { class: 'hint', text: cupTied ? 'Cup-tied or on loan: the game does not let him be registered' : 'The game counts a player as registered when this is set' })));
    }
    items.push(row('Club', el('span', { text: clubOf(s) })), row('Job', el('span', { text: JOBS[s.JobForClub] || '' })));
    return el('div', {}, box('Details', items));
  }

  // fitness and injury
  function conditionPane(s) {
    const db = state.db, i = s.index, c = X.conditionOf(db, i), inj = X.injuryOf(db, i);
    const fit = numFn(pct(c.fitness), 0, 100, (v) => X.setCondition(db, i, 'fitness', v * 100));
    const cond = numFn(pct(c.condition), 0, 100, (v) => X.setCondition(db, i, 'condition', v * 100));
    const injBox = inj
      ? box('Injury', row('Injury', el('span', { text: inj.name })), row('Started', el('span', { text: cm.cmDateToString(inj.start) })),
        row('Days Without Training', el('span', { text: String(inj.left.full) + (inj.left.estimated ? ' (estimated from the start date)' : '') })),
        row('Days Of Light Training', el('span', { text: String(Math.max(0, inj.left.light - inj.left.full)) })),
        el('div', { class: 'actions' }, btn('Cure Injury', () => { X.heal(db, i); updateStatus(); show(); }, 'The person is fit at once, as when an injury ends')))
      : box('Injury', el('span', { class: 'good', text: 'Not injured.' }));
    return el('div', {},
      box('Condition', row('Fitness (%)', fit), row('Match Condition (%)', cond),
        el('div', { class: 'actions' }, btn('Make 100%', () => { X.setCondition(db, i, 'fitness', 10000); X.setCondition(db, i, 'condition', 10000); updateStatus(); show(); }),
          X.hasAwol(db) ? btn('Train Willing', () => { if (X.trainWilling(db, s)) updateStatus(); show(); }, 'Clears the "missed training" flag of the person') : '')),
      injBox);
  }

  // likes and dislikes
  function pickFrom(title, items, textOf) {
    return new Promise((resolve) => {
      const q = el('input', { type: 'text', placeholder: 'Type to search…', style: 'width:100%' }), list = el('div', { class: 'pl' });
      const finish = (v) => { $('ask').classList.add('hidden'); $('askBody').textContent = ''; resolve(v); };
      const fill = () => {
        const t = q.value.trim().toLowerCase(); list.textContent = '';
        list.append(el('div', { text: '(None)', onclick: () => finish(-1) }));
        let n = 0;
        for (const it of items) {
          if (t && !textOf(it).toLowerCase().includes(t)) continue;
          if (!t && n >= 150) { list.append(el('div', { class: 'hint', text: 'Type to search…' })); break; }
          list.append(el('div', { text: textOf(it), onclick: () => finish(it.__idx) })); n++;
          if (n > 300) break;
        }
      };
      q.addEventListener('input', fill); fill();
      ask(title, ['Cancel'], el('div', { class: 'picker' }, q, list)).then(() => resolve(undefined));
      q.focus();
    });
  }
  function prefsPane(s) {
    const db = state.db, p = X.prefsOf(db, s);
    if (!p) return el('div', { class: 'muted', text: 'This person has no likes and dislikes record in the saved game.' });
    const clubs = allClubs().map((c, i) => ({ __idx: i, name: c.Name }));
    let people = null;
    const slot = (kind, k, text) => btn(text, async () => {
      if (kind === 'staff' && !people) people = db.staff.map((x, i) => ({ __idx: i, name: nameOf(x) + (x.ClubJob ? ' — ' + x.ClubJob.Name : '') }));
      const r = await pickFrom(kind === 'clubs' ? 'Choose A Club' : 'Choose A Person', kind === 'clubs' ? clubs : people, (c) => c.name);
      if (r === undefined) return;
      X.setPref(db, s, kind, k, r); updateStatus(); show();
    }, '', 'slot');
    const list = (title, kind, from) => box(title, ...[0, 1, 2].map((n) => {
      const v = kind === 'clubs' ? p.clubs[from + n] : p.staff[from + n];
      const text = v < 0 ? '(None)' : kind === 'clubs' ? clubName(v) : (db.staff[v] ? nameOf(db.staff[v]) : '?');
      return row(`${n + 1}.`, slot(kind, from + n, text));
    }));
    return el('div', {}, el('div', { class: 'bar' }, btn('Clear All', () => { X.clearPrefs(db, s); updateStatus(); show(); })),
      el('div', { class: 'two' }, list('Favourite Clubs', 'clubs', 0), list('Disliked Clubs', 'clubs', 3), list('Favourite People', 'staff', 0), list('Disliked People', 'staff', 3)),
      el('div', { class: 'hint', text: 'The game looks at these when it decides about a transfer or a contract.' }));
  }

  function attrsClipboard(p) { const o = { attrs: {}, pos: {} }; for (const k of ATTRS) o.attrs[k] = p[k]; for (const k of POS) o.pos[k] = p[k]; return o; }
  function playerPanes(s) {
    const db = state.db, p = s.Player, rel = relativeOf(db.gameInfo);
    const setAll = (v) => { for (const k of ATTRS) if (rel.includes(k) || PLAIN_ATTRS.includes(k)) p[k] = rel.includes(k) ? Math.max(1, v) : v; markList(); show(); };
    const bar = el('div', { class: 'actions' },
      btn('Maximum Everything', () => { for (const k of ATTRS) { p[k] = 20; } p.CurrentAbility = 200; p.PotentialAbility = 200; markList(); show(); }, 'All attributes 20, ability 200'),
      btn('Minimum Attributes', () => setAll(1), 'All attributes 1'),
      btn('Random Current Ability', () => { X.randomAbility(p, 'ca'); markList(); show(); }, 'A random ability from 1 to 200'),
      btn('Random Potential Ability', () => { X.randomAbility(p, 'pa'); markList(); show(); }, 'A random potential, not below the current ability'));
    const profile = el('div', {},
      box('Ability', el('div', { class: 'grid' }, field(p, 'CurrentAbility', 0, 200, p.orig), field(p, 'PotentialAbility', 0, 200, p.orig))),
      box('Reputation', el('div', { class: 'grid' }, ['HomeReputation', 'CurrentReputation', 'WorldReputation'].map((k) => field(p, k, 0, 10000, p.orig)))),
      box('Position Ratings (0-20)', el('div', { class: 'grid' }, POS.map((k) => field(p, k, 0, 20, p.orig)))),
      personPane(s), bar);
    const pasteBtn = btn('Paste Attributes', () => {
      if (!state.clip) return;
      for (const k of ATTRS) if (rel.includes(k) || PLAIN_ATTRS.includes(k)) p[k] = state.clip.attrs[k];
      for (const k of POS) p[k] = state.clip.pos[k];
      markList(); show();
    }, 'Give this player the attributes and positions that were copied');
    pasteBtn.disabled = !state.clip;
    const copyBar = el('div', { class: 'bar' }, btn('Copy Attributes', () => { state.clip = attrsClipboard(p); show(); }, 'Remember the attributes and positions of this player'), pasteBtn);
    const attrs = el('div', {}, copyBar,
      box('Attributes (1-20, as the game shows them)', el('div', { class: 'grid' }, ATTRS.filter((k) => rel.includes(k) || PLAIN_ATTRS.includes(k)).map((k) => {
        const min = rel.includes(k) ? 1 : 0;
        return field(p, k, min, 20, p.orig);
      })), el('div', { class: 'hint', style: 'margin-top:6px', text: 'Some attributes are stored relative to the current ability; the editor writes the value that makes the game show the number you typed.' })));
    const panes = [['Profile', profile], ['Attributes', attrs], ['Contract', contractPanes(s)], ['Details', detailsPane(s)]];
    if (X.hasCondition(db)) panes.push(['Condition', conditionPane(s)]);
    panes.push(['Likes And Dislikes', prefsPane(s)]);
    return panes;
  }

  function nonPlayerPanes(s) {
    const n = s.NonPlayer;
    const extra = [['Details', detailsPane(s)], ['Likes And Dislikes', prefsPane(s)]];
    if (!n) return [['Profile', box('Staff', el('div', { class: 'muted', text: 'No non player record.' }), personPane(s))], ['Contract', contractPanes(s)], ...extra];
    const NP = E.NP_ATTR;
    const profile = el('div', {},
      box('Ability', el('div', { class: 'grid' }, field(n, 'CurrentAbility', 0, 200, n.orig), field(n, 'PotentialAbility', 0, 200, n.orig))),
      box('Reputation', el('div', { class: 'grid' }, ['HomeReputation', 'CurrentReputation', 'WorldReputation'].map((k) => field(n, k, 0, 10000, n.orig)))),
      personPane(s),
      el('div', { class: 'actions' }, btn('Random Current Ability', () => { X.randomAbility(n, 'ca'); markList(); show(); }), btn('Random Potential Ability', () => { X.randomAbility(n, 'pa'); markList(); show(); })));
    const attrs = box('Attributes (0-20)', el('div', { class: 'grid' }, NP.map((k) => field(n, k, 0, 20, n.orig))));
    return [['Profile', profile], ['Attributes', attrs], ['Contract', contractPanes(s)], ...extra];
  }

  function clubPanes(c) {
    const db = state.db;
    const squad = c.Squad.filter(Boolean).map((s) => el('div', { text: `${nameOf(s)}  (${s.Player ? 'CA ' + s.Player.CurrentAbility : JOBS[s.JobForClub] || ''})` }));
    const fin = X.financeOf(db, c);
    const fields = X.CLUB_FIELDS.map(([key, text, lo, hi]) => (key === 'Reputation'
      ? row(text, num(c, 'Reputation', lo, hi, c.orig))
      : row(text, numFn(c[key], lo, hi, (v) => X.setClubField(db, c, key, v), 100))));
    const money = fin ? box('Money',
      row('Balance', numFn(fin.balance, -2000000000, 2000000000, (v) => X.setFinance(db, c, 'balance', v), 140), el('span', { class: 'hint', text: 'the bank balance of the club' })),
      row('Weekly Wage Bill', numFn(fin.wageBill, 0, 2000000000, (v) => X.setFinance(db, c, 'wageBill', v), 140))) : null;
    const st = X.stadiumOf(db, c);
    const stadium = st ? box('Stadium',
      row('Name', textFn(st.name, 50, (v) => { X.setStadium(db, c, 'name', v); updateStatus(); })),
      row('Capacity', numFn(st.capacity, 0, 500000, (v) => X.setStadium(db, c, 'capacity', v), 100)),
      row('Seated Capacity', numFn(st.seated, 0, 500000, (v) => X.setStadium(db, c, 'seated', v), 100), el('span', { class: 'hint', text: 'the game says "all seated" when this is not below the capacity' })),
      st.sharedBy > 1 ? el('div', { class: 'hint', text: `${st.sharedBy} clubs use this stadium: a change applies to all of them.` }) : null) : null;
    return [['Club', el('div', {},
      box('Club', row('Name', el('span', { text: c.Name })), row('Nation', el('span', { text: c.Nation ? c.Nation.Name : '-' })), row('Division', el('span', { text: c.Division ? c.Division.Name : '-' })), fields),
      money,
      stadium,
      el('div', { class: 'actions' },
        btn('Show Squad In The List', () => showSquad(c)),
        btn('Terminate All Player Contracts', () => terminateSquad(c))),
      box(`Squad (${squad.length})`, el('div', { style: 'columns:2' }, squad)))]];
  }

  function refereePanes(r) {
    const db = state.db;
    const attrs = X.REF_ATTRS.map((n, k) => row(n, numFn(r.attrs[k], 1, 20, (v) => X.setReferee(db, r.row, String(k), v))));
    const maxOne = (x) => { X.REF_ATTRS.forEach((_, k) => X.setReferee(db, x.row, String(k), 20)); X.setReferee(db, x.row, 'ca', 200); X.setReferee(db, x.row, 'pa', 200); };
    return [['Referee', el('div', {},
      box('Referee', row('Nation', el('span', { text: r.nation })), row('Born', el('span', { text: cm.cmDateToString(r.born) })),
        row('Current Ability', numFn(r.ca, 0, 200, (v) => X.setReferee(db, r.row, 'ca', v))), row('Potential Ability', numFn(r.pa, 0, 200, (v) => X.setReferee(db, r.row, 'pa', v))),
        row('Reputation', numFn(r.reputation, 0, 10000, (v) => X.setReferee(db, r.row, 'reputation', v)))),
      box('Attributes (1-20)', attrs, el('div', { class: 'hint', text: 'The names follow CM 01/02; the older games may use some of them differently.' })),
      el('div', { class: 'actions' },
        btn('Maximum Attributes', () => { maxOne(r); updateStatus(); refreshRef(r); }),
        btn('All Referees: Maximum Attributes', async () => {
          if ((await ask(`Give all ${X.referees(db).length} referees the maximum attributes and ability?`, ['Yes', 'Cancel'])) !== 0) return;
          for (const x of X.referees(db)) maxOne(x);
          updateStatus(); refreshRef(r);
        })))]];
  }
  function refreshRef(r) { state.refs = X.referees(state.db); state.sel = state.refs[r.row]; state.rows = []; renderList(); show(); }

  const subOf = (s) => `${clubOf(s)} · ${JOBS[s.JobForClub] || ''} · Age ${cm.cmAge(gd(), s.DateOfBirth)}`;
  function show() {
    const host = $('detail'); host.textContent = '';
    const s = state.sel;
    if (!s) {
      host.append(el('div', { class: 'muted', style: 'padding:20px', text: state.db ? 'Choose a country or a club, or type a name, then click a person in the list.' : '' }));
      updateButtons();
      return;
    }
    let title, sub, panes;
    if (state.mode === 'clubs') { title = s.Name; sub = s.Nation ? s.Nation.Name : ''; panes = clubPanes(s); }
    else if (state.mode === 'referees') { title = s.name; sub = 'Referee · ' + s.nation; panes = refereePanes(s); }
    else { title = nameOf(s); sub = subOf(s); panes = s.Player ? playerPanes(s) : nonPlayerPanes(s); }
    if (state.tab >= panes.length) state.tab = 0;
    const tabs = el('div', { class: 'tabs' }), body = el('div');
    panes.forEach(([t, c], i) => {
      const tab = el('div', { class: 'tab' + (i === state.tab ? ' active' : ''), onclick: () => { state.tab = i; show(); } }, t);
      tabs.append(tab);
      if (i === state.tab) body.append(c);
    });
    const person = state.mode !== 'clubs' && state.mode !== 'referees';
    const clubBtn = person && s.ClubJob ? btn('Show The Squad Of This Club', () => showSquad(s.ClubJob), '', 'tiny') : '';
    host.append(el('h2', { text: title }), el('div', { class: 'sub' }, el('span', { id: 'subText', text: sub }), clubBtn), panes.length > 1 ? tabs : '', body);
    updateButtons();
  }

  // ------------------------------------------------------------------ squad, terminate, nation, competitions, validate
  function showSquad(club) {
    if (!club) return;
    state.mode = 'all'; $('mode').value = 'all';
    state.nation = ''; $('fNation').value = ''; fillClubs();
    const i = allClubs().indexOf(club);
    state.club = String(i); $('fClub').value = String(i); $('search').value = '';
    state.sel = null; state.tab = 0; state.rows = []; renderList(); show();
  }
  async function terminateSquad(club) {
    const people = state.db.staff.filter((s) => s.ClubJob === club && s.Player && s.Contract);
    const a = await ask(`Terminate the contracts of the ${people.length} players of ${club.Name}?\nEach contract ends the day after the date of the game.`, ['Terminate', 'Cancel']);
    if (a !== 0) return;
    let n = 0; for (const p of people) if (E.terminateContract(state.db, p)) n++;
    markList(); show(); await ask(`${n} contracts terminated.`);
  }
  function needDb() { if (state.db) return true; ask('Open a saved game first (File, Open Saved Game).'); return false; }
  const isPerson = () => !!state.sel && state.mode !== 'clubs' && state.mode !== 'referees';
  function terminateSelected() {
    if (!needDb()) return;
    if (isPerson()) {
      if (!state.sel.Contract) { ask('This person has no contract.'); return; }
      E.terminateContract(state.db, state.sel); markList(); show();
    } else ask('Select a person first.');
  }

  const SCOPES = [['selected', 'The Selected Person'], ['list', 'Everyone In The List'], ['club', 'The Club Of The Selected Person'], ['all', 'Everyone In The Game']];
  const COMMANDS = () => [
    ['terminate', 'Terminate Contract', null],
    ['attr', 'Set One Attribute (1-20)', 'attr'],
    ['allattrs', 'Set All Attributes (1-20)', 'value20'],
    ['ca', 'Set Current Ability (0-200)', 'value200'],
    ['pa', 'Set Potential Ability (0-200)', 'value200'],
    ['rep', 'Set All Reputations (0-10000)', 'value10000'],
    ['wage', 'Set Weekly Wage', 'wage'],
    ['expiry', 'Set Contract End Date', 'date'],
    ['squadstatus', 'Set Squad Status', 'squad'],
    ['person', 'Set All Personality Values (0-20)', 'value20'],
    ...(X.hasCondition(state.db) ? [['heal', 'Cure Injuries', null], ['fit', 'Fitness And Match Condition 100%', null]] : []),
    ['euro', 'Register For Europe (Players)', null], ['uneuro', 'Remove Europe Registration (Players)', null],
    ...(X.hasAwol(state.db) ? [['willing', 'Make Players Train Willing', null]] : []),
  ];
  async function customCommand() {
    if (!needDb()) return;
    const sel = isPerson() ? state.sel : null;
    const scope = el('select', {}, SCOPES.map(([v, t]) => el('option', { value: v, text: t })));
    scope.value = sel ? 'selected' : 'list';
    const cmds = COMMANDS();
    const cmd = el('select', {}, cmds.map(([v, t]) => el('option', { value: v, text: t })));
    const attr = el('select', {}, ATTRS.map((a) => el('option', { value: a, text: label(a) })));
    const val = el('input', { type: 'number', value: 20, style: 'width:90px' });
    const dd = el('input', { type: 'number', min: 1, max: 31, value: 30 }), mm = el('input', { type: 'number', min: 1, max: 12, value: 6 }), yy = el('input', { type: 'number', min: 1990, max: 2040, value: gd().year + 3, style: 'width:84px' });
    const sq = el('select', {}, SQUAD.map((t, i) => el('option', { value: i, text: t })));
    const opts = el('div', { class: 'frow' });
    const upd = () => {
      const kind = cmds.find((c) => c[0] === cmd.value)[2];
      opts.textContent = '';
      if (kind === 'attr') opts.append(el('span', { text: 'Attribute' }), attr, val);
      else if (kind && kind.startsWith('value')) { val.value = kind === 'value200' ? 200 : kind === 'value10000' ? 10000 : 20; opts.append(el('span', { text: 'Value' }), val); }
      else if (kind === 'wage') { val.value = 10000; opts.append(el('span', { text: 'Per Week' }), val); }
      else if (kind === 'date') opts.append(el('span', { text: 'Date (D.M.Y)' }), dd, mm, yy);
      else if (kind === 'squad') opts.append(el('span', { text: 'Status' }), sq);
    };
    cmd.addEventListener('change', upd); upd();
    const body = el('div', { class: 'cmdForm' }, el('div', { class: 'frow' }, el('span', { text: 'Apply To' }), scope), el('div', { class: 'frow' }, el('span', { text: 'Command' }), cmd), opts,
      el('div', { class: 'hint', text: 'The people of the scope that the command fits are changed (attributes only for players, contracts only for people with one). Nothing is written to the file until you save.' }));
    T.lastForm = { scope, cmd, val, attr, dd, mm, yy, sq };
    const a = await ask('Custom Command', ['Apply', 'Cancel'], body);
    if (a !== 0) return;
    const db = state.db;
    let who;
    if (scope.value === 'selected') who = sel ? [sel] : [];
    else if (scope.value === 'list') who = state.mode === 'clubs' || state.mode === 'referees' ? [] : state.rows.slice();
    else if (scope.value === 'club') { const c = sel && sel.ClubJob; who = c ? db.staff.filter((x) => x.ClubJob === c) : []; }
    else who = db.staff.slice();
    if (!who.length) { await ask('There is nobody in this scope. Select a person first, or choose another scope.'); return; }
    const v = Math.round(Number(val.value)), c = cmd.value;
    const clampTo = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
    let n = 0;
    const rel = relativeOf(db.gameInfo);
    const setIf = (o, k, x) => { if (o[k] !== x) { o[k] = x; return true; } return false; };
    let date = null;
    if (c === 'expiry') { date = E.dayFor(Number(dd.value), Number(mm.value), Number(yy.value)); if (!date) { await ask('This date does not exist.'); return; } }
    for (const s of who) {
      let ch = false;
      const p = s.Player, np = s.NonPlayer, k = s.Contract;
      if (c === 'terminate') ch = E.terminateContract(db, s);
      else if (c === 'attr' && p) ch = setIf(p, attr.value, clampTo(v, rel.includes(attr.value) ? 1 : 0, 20));
      else if (c === 'allattrs' && p) { for (const a2 of ATTRS) if (rel.includes(a2) || PLAIN_ATTRS.includes(a2)) ch = setIf(p, a2, clampTo(v, rel.includes(a2) ? 1 : 0, 20)) || ch; }
      else if ((c === 'ca' || c === 'pa') && (p || np)) { const key = c === 'ca' ? 'CurrentAbility' : 'PotentialAbility'; ch = setIf(p || np, key, clampTo(v, 0, 200)); }
      else if (c === 'rep' && (p || np)) { for (const key of ['HomeReputation', 'CurrentReputation', 'WorldReputation']) ch = setIf(p || np, key, clampTo(v, 0, 10000)) || ch; }
      else if (c === 'wage' && k) ch = setIf(k, 'Wage', clampTo(v, 0, 2000000000));
      else if (c === 'expiry' && k) { if (k.ContractExpires.day !== date.day || k.ContractExpires.year !== date.year) { k.ContractExpires = { day: date.day, year: date.year, leap: date.leap }; ch = true; } }
      else if (c === 'squadstatus' && k) ch = setIf(k, 'SquadStatus', (Number(sq.value) << 4) | (k.SquadStatus & 15));
      else if (c === 'person') { for (const key of PERSON) ch = setIf(s, key, clampTo(v, 0, 20)) || ch; }
      else if (c === 'heal' && p) ch = X.heal(db, s.index);
      else if (c === 'fit' && p) { const a1 = X.setCondition(db, s.index, 'fitness', 10000), a2 = X.setCondition(db, s.index, 'condition', 10000); ch = a1 || a2; }
      else if ((c === 'euro' || c === 'uneuro') && p) ch = X.setEuro(db, s, c === 'euro');
      else if (c === 'willing' && p) ch = X.trainWilling(db, s);
      if (ch) n++;
    }
    markList(); show();
    await ask(`${n} of ${who.length} people changed.`);
  }

  async function editNation() {
    if (!needDb()) return;
    const db = state.db;
    const nations = db.nations.slice().sort((a, b) => a.Name.localeCompare(b.Name));
    const pick = el('select', {}, nations.map((n) => el('option', { value: n.ID, text: n.Name })));
    const start = isPerson() && state.sel.Nation ? state.sel.Nation : (state.sel && state.mode === 'clubs' && state.sel.Nation) || null;
    if (start) pick.value = start.ID;
    const eu = el('input', { type: 'checkbox' }), rep = el('input', { type: 'number', min: 0, max: 10000, style: 'width:90px' });
    const info = el('div', { class: 'hint' });
    const cur = () => nations.find((n) => String(n.ID) === pick.value);
    const load = () => { const n = cur(); eu.checked = n.GroupMembership === 2; rep.value = n.Reputation; info.textContent = `${nations.filter((x) => x.GroupMembership === 2).length} nations are in the EU now.`; };
    pick.addEventListener('change', load); load();
    const body = el('div', { class: 'cmdForm' }, el('div', { class: 'frow' }, el('span', { text: 'Nation' }), pick),
      el('div', { class: 'frow' }, el('span', { text: 'EU Member' }), eu, el('span', { class: 'hint', text: 'Its players count as EU players (no work permit)' })),
      el('div', { class: 'frow' }, el('span', { text: 'Reputation (0-10000)' }), rep), info);
    T.lastForm = { pick, eu, rep };
    const a = await ask('Edit Nation', ['OK', 'Cancel'], body, () => { const x = Number(rep.value); return Number.isFinite(x) && x >= 0 && x <= 10000; });
    if (a !== 0) return;
    const n = cur();
    n.GroupMembership = eu.checked ? 2 : (n.GroupMembership === 2 ? 1 : n.GroupMembership);
    n.Reputation = Math.round(Number(rep.value));
    updateStatus();
  }

  async function competitions() {
    if (!needDb()) return;
    const db = state.db;
    const q = el('input', { type: 'text', placeholder: 'Type to search…', style: 'width:100%' }), host = el('div', { class: 'scrollBox' });
    const fill = () => {
      const t = q.value.trim().toLowerCase(); host.textContent = '';
      const tb = el('tbody');
      const section = (title) => tb.append(el('tr', {}, el('td', { colspan: 3, style: 'font-weight:600;color:var(--hi)', text: title })));
      section('Divisions');
      db.divisions.forEach((d) => {
        if (t && !(d.Name.toLowerCase().includes(t) || (d.Nation && d.Nation.Name.toLowerCase().includes(t)))) return;
        tb.append(el('tr', {}, el('td', { text: d.Name }), el('td', { class: 'muted', text: d.Nation ? d.Nation.Name : '' }), el('td', {}, numFn(d.Reputation, 0, 20, (v) => X.setDivisionReputation(db, d, v), 60))));
      });
      section('Awards');
      X.awards(db).forEach((a) => {
        if (t && !a.name.toLowerCase().includes(t)) return;
        tb.append(el('tr', {}, el('td', { text: a.name }), el('td'), el('td', {}, numFn(a.reputation, 0, 20, (v) => X.setAwardReputation(db, a.row, v), 60))));
      });
      host.append(el('table', {}, tb));
    };
    q.addEventListener('input', fill); fill();
    await ask('Competitions (Reputation 0-20)', ['Close'], el('div', { class: 'picker' }, q, host));
    updateStatus();
  }
  async function validateDialog() {
    if (!needDb()) return;
    const r = X.validate(state.db, false);
    const bad = r.clubBad + r.clubDup + r.prefBad + r.prefDup;
    const text = `Checked ${r.clubLists} club lists and ${r.prefRows} likes and dislikes records.\n` + (bad ? `Found: ${r.clubBad} wrong links and ${r.clubDup} repeated people in club lists, ${r.prefBad} wrong links and ${r.prefDup} repeats in the preferences.` : 'Nothing is wrong.');
    if (!bad) { await ask(text); return; }
    const a = await ask(text, ['Fix Them', 'Close']);
    if (a === 0) { const f = X.validate(state.db, true); updateStatus(); await ask(`${f.fixed} links were cleared.`); }
  }

  async function exportCsv() {
    if (!needDb()) return;
    if (!state.rows.length || state.mode === 'clubs' || state.mode === 'referees') { await ask('The list has no people to write. Choose a country or a club first.'); return; }
    const file = await api('saveDialog', { dir: state.dir, name: 'people.csv' });
    if (!file) return;
    const esc = (v) => { const s = String(v == null ? '' : v); return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['Name', 'Club', 'Nationality', 'Age', 'Job', 'Current Ability', 'Potential Ability', 'Value', 'Wage', 'Contract Expires'];
    const lines = [head.join(',')];
    for (const s of state.rows) {
      const p = s.Player || s.NonPlayer, k = s.Contract;
      lines.push([nameOf(s), clubOf(s), s.Nation ? s.Nation.Name : '', cm.cmAge(gd(), s.DateOfBirth), JOBS[s.JobForClub] || '', p ? p.CurrentAbility : '', p ? p.PotentialAbility : '', s.Value, k ? k.Wage : s.Wage, k ? cm.cmDateToString(k.ContractExpires) : ''].map(esc).join(','));
    }
    const res = await api('writeFile', { file, data: CM.encodeWindows1252(lines.join('\r\n') + '\r\n') });
    if (!res.ok) { await ask('Could not write the file: ' + res.error); return; }
    await ask(`${state.rows.length} people were written to the file.`);
  }

  // ------------------------------------------------------------------ the list: empty until a country, a club or a name is chosen
  function isChanged(x, mode) {
    if (!x.orig) return false;
    if (mode === 'clubs') return x.Reputation !== x.orig.Reputation;
    const s = x, p = s.Player, n = s.NonPlayer, k = s.Contract;
    if (p) for (const f of Object.keys(p.orig)) { if (f === 'raw' || f === 'orig' || f === 'rawFields') continue; if (p[f] !== p.orig[f]) return true; }
    if (n) for (const f of Object.keys(n.orig)) { if (f === 'orig' || f === 'rawRel') continue; if (n[f] !== n.orig[f]) return true; }
    for (const f of Object.keys(s.orig)) if (s[f] !== s.orig[f]) return true;
    if (k && (k.Wage !== k.orig.Wage || k.ContractType !== k.orig.ContractType || k.SquadStatus !== k.orig.SquadStatus || k.GoalBonus !== k.orig.GoalBonus || k.AssistBonus !== k.orig.AssistBonus || k.CleanSheetBonus !== k.orig.CleanSheetBonus ||
      k.ContractExpires.day !== k.orig.ContractExpires.day || k.ContractExpires.year !== k.orig.ContractExpires.year)) return true;
    return false;
  }
  function countChanged() {
    const db = state.db; let n = 0;
    for (const s of db.staff) if (isChanged(s, 'staff')) n++;
    for (const c of db.clubs) if (isChanged(c, 'clubs')) n++;
    for (const x of db.nations) if (x.orig && (x.GroupMembership !== x.orig.GroupMembership || x.Reputation !== x.orig.Reputation)) n++;
    return n + (db.xchanged ? db.xchanged.size : 0);
  }
  const isClubRow = () => state.mode === 'clubs';
  const isRefRow = () => state.mode === 'referees';
  const textOf = (x) => (isClubRow() ? x.Name : isRefRow() ? x.name : nameOf(x));
  const lineOf = (x) => {
    if (isClubRow()) return `${x.Name}  —  ${x.Nation ? x.Nation.Name : ''}`;
    if (isRefRow()) return `${x.name}  —  ${x.nation}`;
    if (state.mode === 'injured') { const i = X.injuryOf(state.db, x.index); return `${nameOf(x)}  —  ${clubOf(x)}  —  ${i ? i.name : ''}`; }
    return `${nameOf(x)}  —  ${clubOf(x)}`;
  };
  function wanted() { return state.mode === 'injured' || $('search').value.trim() !== '' || state.nation !== '' || state.club !== ''; }
  function sourceRows() {
    const db = state.db, q = $('search').value.trim().toLowerCase();
    const nat = state.nation === '' ? null : db.nations[Number(state.nation)];
    const club = state.club === '' ? null : allClubs()[Number(state.club)];
    const has = (s) => !q || nameOf(s).toLowerCase().includes(q) || clubOf(s).toLowerCase().includes(q);
    if (state.mode === 'clubs') return db.clubs.filter((c) => (!nat || c.Nation === nat) && (!club || c === club) && (!q || c.Name.toLowerCase().includes(q)));
    if (state.mode === 'referees') { if (!state.refs) state.refs = X.referees(db); return state.refs.filter((r) => (!nat || r.nation === nat.Name) && (!q || r.name.toLowerCase().includes(q))); }
    const kind = state.mode;
    return db.staff.filter((s) => {
      if (kind === 'players' && !s.Player) return false;
      if (kind === 'staff' && s.Player) return false;
      if (kind === 'injured' && !(s.Player && X.injuryOf(db, s.index))) return false;
      if (nat && s.Nation !== nat && s.SecondNation !== nat) return false;
      if (club && s.ClubJob !== club && s.NationalTeam !== club) return false;
      return has(s);
    });
  }
  function renderList(keepScroll) {
    const db = state.db; if (!db) return;
    const list = $('list'), top = list.scrollTop;
    list.replaceChildren();
    if (!wanted()) {
      state.rows = [];
      list.append(el('div', { class: 'empty', text: 'The list is empty. Choose a country or a club above, or type a name.' }));
      $('count').textContent = '';
      return;
    }
    if (!keepScroll || !state.rows.length) {
      state.rows = sourceRows();
      state.rows.sort((a, b) => textOf(a).localeCompare(textOf(b)));
    }
    const body = el('div', { class: 'rows' });
    list.append(body);
    const all = longList(body, { total: state.rows.length, scroller: list, row: (i) => {
      const x = state.rows[i], d = el('div', { class: 'row ' + (x === state.sel ? 'sel ' : '') + (isChanged(x, state.mode === 'clubs' ? 'clubs' : 'staff') && !isRefRow() ? 'chg' : ''), text: lineOf(x) });
      d.addEventListener('click', () => { state.sel = x; renderList(true); show(); });
      return d;
    } });
    all.refresh();
    list.scrollTop = keepScroll ? top : 0;
    $('count').textContent = `${state.rows.length} found`;
  }
  function fillNations() {
    const sel = $('fNation'), db = state.db; sel.textContent = '';
    sel.append(el('option', { value: '', text: '(All Countries)' }));
    db.nations.map((n, i) => [n, i]).sort((a, b) => a[0].Name.localeCompare(b[0].Name)).forEach(([n, i]) => sel.append(el('option', { value: i, text: n.Name })));
    sel.value = state.nation;
  }
  function fillClubs() {
    const sel = $('fClub'), db = state.db; sel.textContent = '';
    sel.append(el('option', { value: '', text: '(All Clubs)' }));
    const items = allClubs().map((c, i) => [c, i, i >= db.clubs.length]);
    items.sort((a, b) => a[0].Name.localeCompare(b[0].Name));
    const natI = state.nation === '' ? null : db.nations[Number(state.nation)];
    for (const [c, i, national] of items) {
      if (natI && c.Nation !== natI) continue;
      sel.append(el('option', { value: i, text: national ? c.Name + ' (National Team)' : c.Name }));
    }
    if ([...sel.options].some((o) => o.value === state.club)) sel.value = state.club; else { state.club = ''; sel.value = ''; }
  }
  function updateButtons() {
    const has = !!state.db;
    for (const id of ['tbClub', 'tbCustom', 'tbNation', 'tbComps', 'tbValidate', 'tbCsv']) $(id).disabled = !has;
  }
  function updateStatus() {
    if (!state.db) { updateButtons(); return; }
    const n = countChanged();
    $('stRight').textContent = n ? `${n} Changed` : '';
    $('tbSave').disabled = false;
    $('tbSave').classList.toggle('saveOn', n > 0);
    $('tbSave').textContent = n ? `Save (${n})` : 'Save';
    updateButtons();
    window.api.setState({ hasDb: true, canSave: true, changes: n });
  }

  // ------------------------------------------------------------------ open / save
  async function openSave() {
    const r = await api('openSave', state.settings.gameDir);
    if (!r) return;
    if (r.error) { await ask('Could not read the file: ' + r.error); return; }
    state.settings = await window.api.setSettings({ gameDir: r.dir });
    await openBytes(r.name, r.dir, new Uint8Array(r.data.buffer || r.data, r.data.byteOffset || 0, r.data.byteLength));
  }
  async function openBytes(name, dir, bytes) {
    $('stLeft').textContent = 'Loading…';
    try {
      const db = await loadDatabase(bytes, { onStatus: (t) => { $('stLeft').textContent = t; }, yieldUI: !T.sync });
      E.snapshot(db);
      state.db = db; state.name = name; state.dir = dir; state.sel = null; state.rows = []; state.mode = 'players'; state.tab = 0; state.squad = null; state.nation = ''; state.club = ''; state.refs = null; state.clip = null;
      $('mode').value = 'players';
      $('empty').hidden = true; $('app').hidden = false; $('search').value = '';
      fillNations(); fillClubs(); renderList(); show(); updateStatus();
      state.stText = `${name}  ${db.gameInfo.name}  ${cm.cmDateToString(db.gameDate)}`; $('stLeft').textContent = state.stText;
    } catch (e) { $('stLeft').textContent = ''; await ask('An error occurred while trying to open the file!\n' + e.message); }
  }
  const dirOf = (f) => f.replace(/[\\/][^\\/]*$/, '');
  let flashTimer = null;
  function flash(text) { $('stLeft').textContent = text; clearTimeout(flashTimer); flashTimer = setTimeout(() => { $('stLeft').textContent = state.stText || ''; }, 6000); }
  async function save() {
    const db = state.db; if (!db) { await ask('Open a saved game first (File, Open Saved Game).'); return; }
    state.settings = await window.api.getSettings();
    const n = countChanged();
    const stem = state.name.replace(/\.sav$/i, '');
    const fixOn = state.settings.fixFolder !== false;
    const fixNeeded = fixOn && await folderWrong(state.dir);
    if (!n && !fixNeeded) { flash('Nothing was changed yet.'); return; }
    const file = await api('saveSavDialog', { dir: state.dir, name: stem + '_edited.sav' });
    if (!file) return;
    try {
      // the game folder inside the saved game is set to the folder the file is saved in (when a game is there)
      let fixed = 0;
      if (fixOn && await api('hasGame', dirOf(file))) fixed = CM.folders.fixSavedGame(db.container, dirOf(file));
      const { bytes, counts } = E.build(db);
      const res = await api('writeFile', { file, data: bytes, backup: true });
      if (!res.ok) { await ask('Could not write the file: ' + res.error); return; }
      // read it back and check it loads
      const back = await loadDatabase(bytes, { yieldUI: false });
      if (back.players.length !== db.players.length || back.staff.length !== db.staff.length) throw new Error('The written file does not read back the same.');
      state.lastSaved = { counts, fixed, file };
      flash(`Saved: ${file.replace(/^.*[\\/]/, '')}`);
    } catch (e) { await ask('Saving failed: ' + e.message); }
  }
  async function folderWrong(dir) {
    try {
      if (!dir || !(await api('hasGame', dir))) return false;
      const stored = [...CM.folders.savedFolders(state.db.container.read('human_manager.dat')).keys()], want = CM.folders.cleanFolder(dir);
      return stored.some((x) => x.toLowerCase() !== want);
    } catch (e) { return false; }
  }

  // ------------------------------------------------------------------ boot
  async function about() {
    const { version } = await window.api.info();
    await ask('CM3 Series Suite - Save Editor\nVersion ' + version.replace(/\.0$/, '') + '\n\nEdits the saved games of Championship Manager 98/99, 99/00 and 00/01: players, staff, contracts, clubs and their money, nations (EU members), referees, injuries and fitness, likes and dislikes, Europe registration, with Terminate Contract and Custom Command.\n\nThis tool is open source: https://github.com/Executor21/CM3-Series-Suite\n\n© 2026 Executor21', ['OK']);
  }
  function editClub() {
    if (!needDb()) return;
    const s = state.sel, c = s ? (state.mode === 'clubs' ? s : s.ClubJob) : null;
    if (!c) { ask('Select a person who has a club, or a club, first.'); return; }
    setMode('clubs'); $('search').value = c.Name; state.nation = ''; state.club = ''; $('fNation').value = ''; fillClubs(); state.rows = []; renderList();
    const hit = state.rows.find((x) => x === c) || state.rows[0];
    if (hit) { state.sel = hit; renderList(true); show(); }
  }
  const setMode = (m) => { state.mode = m; state.sel = null; state.rows = []; state.tab = 0; $('mode').value = m; renderList(); show(); };
  $('btnOpen').onclick = openSave;
  $('tbOpen').onclick = openSave; $('tbSave').onclick = save; $('tbClub').onclick = editClub; $('tbCustom').onclick = customCommand;
  $('tbNation').onclick = editNation; $('tbComps').onclick = competitions; $('tbValidate').onclick = validateDialog; $('tbCsv').onclick = exportCsv;
  $('clear').onclick = () => { $('search').value = ''; state.nation = ''; state.club = ''; if (state.db) { $('fNation').value = ''; fillClubs(); } state.rows = []; renderList(); };
  $('search').addEventListener('input', () => { state.rows = []; renderList(); });
  $('mode').addEventListener('change', () => setMode($('mode').value));
  $('fNation').addEventListener('change', () => { state.nation = $('fNation').value; fillClubs(); state.rows = []; renderList(); });
  $('fClub').addEventListener('change', () => { state.club = $('fClub').value; state.rows = []; renderList(); });
  const MODES = { 'mode:players': 'players', 'mode:staff': 'staff', 'mode:all': 'all', 'mode:clubs': 'clubs', 'mode:referees': 'referees', 'mode:injured': 'injured' };
  async function setLang(l) { state.settings = await window.api.setSettings({ lang: l }); if (window.I18N) window.I18N.setLang(l); }
  const actions = {
    open: openSave, save, about, custom: customCommand, nation: editNation, terminate: terminateSelected, club: editClub, comps: competitions, validate: validateDialog, csv: exportCsv,
    squad: () => { if (!needDb()) return; const s = state.sel; const c = s && (state.mode === 'clubs' ? s : s.ClubJob); if (c) showSquad(c); else ask('Select a person or a club first.'); },
    langEn: () => setLang('en'), langEl: () => setLang('el'),
  };
  window.api.onMenu((a) => {
    if (MODES[a]) { if (state.db) setMode(MODES[a]); else ask('Open a saved game first (File, Open Saved Game).'); return; }
    if (actions[a]) actions[a]();
  });
  window.api.onTheme((t) => { document.documentElement.dataset.theme = t; });
  window.__cmTest = { loadBytes: (n, b) => openBytes(n, "", b), T, state, actions, openSave, openBytes, save, renderList, show, customCommand, editNation, showSquad, competitions, validateDialog, exportCsv, setMode, editClub, terminateSelected, ask, setLang };
  (async () => {
    state.settings = await window.api.getSettings();
    document.documentElement.dataset.theme = state.settings.theme === 'light' ? 'light' : 'dark';
    if (window.I18N) window.I18N.setLang(state.settings.lang === 'el' ? 'el' : 'en');
    window.api.setState({ hasDb: false, canSave: false });
  })();
})();
