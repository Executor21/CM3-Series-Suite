'use strict';
// No-CD for the three old games. The games look at every drive for a CD (GetLogicalDriveStrings, drive type 5) and then
// for "<drive>cm9900.exe" (the exe name is built from single letters pushed on the stack, so the exe name is not a
// plain string in the file). 99/00 and 00/01 also read hidden files of the CD (d:\SPBB.AFP, ...).
//
// 99/00   the way CM0102Patcher 2.x does it ("generic CD crack") and the way the community's cm9900NoCD.exe does it:
//         `cmp eax,5` -> `cmp eax,eax` (every drive counts as a CD drive) and the file name `cm9900.exe` -> `*` (any file),
//         the 4 AFP files are all redirected to data\index.dat, the checks of them always pass.
// 00/01   CM0102Patcher's own method: the `jne` after `cmp eax,5` is removed and the file name is changed to `*`.
// 98/99   the community's cm3NoCD: `jne` -> `ja` after `cmp eax,5`, and the `je` after the file test -> `jmp`.
// All three: the "CD Not Required, you may now remove the CD" message boxes are removed (98/99, 99/00).
const E = (off, old, nw, label) => ({ off, old: Buffer.from(old), nw: Buffer.from(nw), label });

function allMatches(re, buf) {
  const out = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(buf.toString('latin1'))) !== null) { out.push(m); if (m[0].length === 0) re.lastIndex++; }
  return out;
}

// the drive check: `83 f8 05 75 xx` then the pushes e x e . <digits> m c  and push esi/edi
function driveSites(buf, game) {
  const re = /\x83\xf8\x05\x75([\s\S])\x6a\x65\x6a\x78\x6a\x65\x6a\x2e(?:\x6a[\s\S]){1,4}\x6a\x6d\x6a\x63([\x56\x57])/g;
  return allMatches(re, buf).map(m => ({ at: m.index, regLast: m[2].charCodeAt(0), len: m[0].length }));
}

// the `85 c0 74 xx` (test eax,eax; je) after the file test, within `max` bytes after `from`
function partnerJe(buf, from, max) {
  const win = buf.subarray(from, from + max);
  const i = win.indexOf(Buffer.from([0x85, 0xc0, 0x74]));
  return i < 0 ? -1 : from + i + 2;
}

function planDrive(buf, game) {
  const edits = [];
  const sites = driveSites(buf, game);
  for (const s of sites) {
    const a = s.at;
    const tail = a + s.len - 4; // the `6d` of `6a 6d 6a 63` (then push esi/edi)
    if (game.id === '9899') {
      edits.push(E(a + 3, [0x75], [0x77], 'drive: jne -> ja'));
      const j = partnerJe(buf, a + 8, 0x80);
      if (j > 0) edits.push(E(j, [0x74], [0xeb], 'file test: je -> jmp'));
    } else if (game.id === '9900') {
      edits.push(E(a, [0x83, 0xf8, 0x05], [0x39, 0xc0, 0x90], 'drive: cmp eax,5 -> cmp eax,eax'));
      if (s.regLast === 0x57) {
        edits.push(E(tail, [0x6d, 0x6a, 0x63, 0x57], [0x00, 0x6a, 0x2a, 0x56], 'file name: * (esi)'));
        const j = partnerJe(buf, a + 8, 0x80);
        if (j > 0) edits.push(E(j, [0x74], [0xeb], 'file test: je -> jmp'));
      } else {
        edits.push(E(tail, [0x6d, 0x6a, 0x63], [0x00, 0x6a, 0x2a], 'file name: *'));
      }
    } else {
      edits.push(E(a + 3, [buf[a + 3], buf[a + 4]], [0x90, 0x90], 'drive: jne removed'));
      edits.push(E(tail, [0x6d, 0x6a, 0x63], [0x00, 0x6a, 0x2a], 'file name: *'));
    }
  }
  return { edits, sites: sites.length };
}

// "CD Not Required" boxes: push of that string, then the call (5 bytes) right before `add esp,0x14|0x18|0x1c`
function planMessages(buf, game) {
  const edits = [];
  const s = buf.indexOf('CD Not Required\0');
  if (s < 0) return edits;
  const va = Buffer.alloc(4); va.writeUInt32LE(s + 0x400000);
  let from = 0;
  for (;;) {
    const p = buf.indexOf(Buffer.concat([Buffer.from([0x68]), va]), from);
    if (p < 0) break;
    from = p + 1;
    const win = buf.subarray(p, p + 0x60);
    const m = /\xe8[\s\S]{4}\x83\xc4[\x14\x18\x1c]/g;
    let r; const txt = win.toString('latin1');
    while ((r = m.exec(txt)) !== null) {
      // the call after the 3 pushes of the message box helper: it is the one with `51 52` / `52 50` just before it
      const k = r.index;
      if (k >= 2 && ((txt.charCodeAt(k - 2) === 0x51 && txt.charCodeAt(k - 1) === 0x52) || (txt.charCodeAt(k - 2) === 0x52 && txt.charCodeAt(k - 1) === 0x50) || (txt.charCodeAt(k - 2) === 0x50 && txt.charCodeAt(k - 1) === 0x51))) {
        edits.push(E(p + k, buf.subarray(p + k, p + k + 5), [0x90, 0x90, 0x90, 0x90, 0x90], 'message "CD Not Required" removed'));
        break;
      }
    }
  }
  return edits;
}

// the hidden files of the CD (99/00)
function planAfp(buf, game) {
  const edits = [];
  if (game.id !== '9900' && game.id !== '0001') return edits;
  const names = ['d:\\SPBB.AFP', 'd:\\PWQE.AFP', 'd:\\KPWN.AFP', 'd:\\EVWF.AFP'];
  const pos = names.map(n => buf.indexOf(n + '\0'));
  if (pos[0] < 0) return edits;
  const vaOf = (p) => { const b = Buffer.alloc(4); b.writeUInt32LE(p + 0x400000); return b; };
  const spbb = vaOf(pos[0]);
  if (game.id === '0001') { // no code uses the AFP files in this build; CM0102Patcher still rewrites the first name
    const s1 = Buffer.from('ata\\index.dat\0');
    return [E(pos[0] + 1, buf.subarray(pos[0] + 1, pos[0] + 1 + s1.length), s1, 'SPBB.AFP -> data\\index.dat')];
  }
  names.forEach((n, i) => {
    if (pos[i] < 0) return;
    let from = 0;
    for (;;) {
      const ref = buf.indexOf(Buffer.concat([Buffer.from([0x68]), vaOf(pos[i])]), from);
      if (ref < 0) break;
      from = ref + 1;
      // the drive scanner (push path; mov [path],bl ...) : its first bytes become `xor eax,eax; inc eax; ret`
      if (buf[ref + 5] === 0x88) {
        const fn = ref - 0x2b;
        if (buf[fn] === 0x51 && buf[fn + 1] === 0xa1) edits.push(E(fn, buf.subarray(fn, fn + 6), [0x31, 0xc0, 0x40, 0xc3, 0x90, 0x90], 'CD scanner returns 1'));
        continue;
      }
      if (i > 0) edits.push(E(ref + 1, buf.subarray(ref + 1, ref + 5), spbb, names[i] + ' -> SPBB.AFP'));
      const win = buf.subarray(ref, ref + 0x90).toString('latin1');
      const m = /(?:\x3b[\xc0-\xff]|\x85[\xc0-\xff])\x75/.exec(win);
      if (m) edits.push(E(ref + m.index + 2, [0x75], [0xeb], 'AFP check always passes'));
    }
  });
  const s = Buffer.from('ata\\index.dat\0');
  edits.push(E(pos[0] + 1, buf.subarray(pos[0] + 1, pos[0] + 1 + s.length), s, 'SPBB.AFP -> data\\index.dat'));
  return edits;
}

// everything the game's own code needs besides: single `cmp eax,5; jne` of 98/99
function planExtra(buf, game) {
  const edits = [];
  if (game.id === '9899' && buf.length === 4415488) {
    // the drive type switch of the CD handler (98/99 only; the community patch does this too)
    if (buf[0x4c86a] === 0x75 && buf[0x4c867] === 0x83 && buf[0x4c868] === 0xf8 && buf[0x4c869] === 0x05) edits.push(E(0x4c86a, [0x75], [0x77], 'drive type switch: jne -> ja'));
  }
  return edits;
}

function planNoCd(buf, game) {
  const d = planDrive(buf, game);
  const edits = [...d.edits, ...planExtra(buf, game), ...planMessages(buf, game), ...planAfp(buf, game)];
  return { edits, sites: d.sites };
}

// "Location" -> "Nocation": the game does not read the install folder from the registry, it works in its own folder
function planRegistry(buf) {
  const p = buf.indexOf('Location\0Software');
  if (p < 0) { const q = buf.indexOf('Location\0'); if (q < 0) return []; return [E(q, [0x4c], [0x4e], 'registry: Location -> Nocation')]; }
  return [E(p, [0x4c], [0x4e], 'registry: Location -> Nocation')];
}

// on / off / partial: how many drive-check sites still have the original code, how many are patched
function state(buf, game) {
  const txt = buf.toString('latin1');
  const open = (driveSites(buf, game)).length;
  const tail = '\\x6a\\x65\\x6a\\x78\\x6a\\x65\\x6a\\x2e';
  const done = (txt.match(new RegExp('(?:\\x83\\xf8\\x05\\x77[\\s\\S]|\\x39\\xc0\\x90\\x75[\\s\\S]|\\x83\\xf8\\x05\\x90\\x90)' + tail, 'g')) || []).length;
  if (open === 0 && done > 0) return { state: 'on', sites: done };
  if (done === 0 && open > 0) return { state: 'off', sites: open };
  if (open === 0 && done === 0) return { state: 'unsupported', note: 'The CD check was not found in this exe.' };
  return { state: 'partial', open, done };
}

module.exports = { planNoCd, planRegistry, state, E };
