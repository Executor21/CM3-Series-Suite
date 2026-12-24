'use strict';
/**
 * Patch files in the format of CM0102Patcher / the champman0102 forum:  one change per line, "offset old new", all hex.
 *   0013DE5 05 01          (one byte)
 *   0x13DE5 0501 0101      (several bytes, old and new of the same length)
 * Empty lines and lines starting with ; # // are ignored. Offsets are FILE offsets.
 */
const hexBytes = (s) => {
  const t = s.replace(/^0x/i, '').replace(/[^0-9a-f]/gi, '');
  if (!t.length || t.length % 2 || !/^[0-9a-f]+$/i.test(s.replace(/^0x/i, ''))) return null;
  const out = []; for (let i = 0; i < t.length; i += 2) out.push(parseInt(t.slice(i, i + 2), 16));
  return out;
};

function parse(text) {
  const edits = [], problems = [];
  String(text).split(/\r?\n/).forEach((raw, n) => {
    const line = raw.replace(/\/\/.*$/, '').replace(/^[;#].*$/, '').trim();
    if (!line) return;
    const p = line.split(/[\s,=:]+/).filter(Boolean);
    const off = p[0] && /^(0x)?[0-9a-f]{1,9}$/i.test(p[0]) ? parseInt(p[0].replace(/^0x/i, ''), 16) : NaN;
    let oldB, newB;
    if (p.length === 3) { oldB = hexBytes(p[1]); newB = hexBytes(p[2]); }
    else if (p.length >= 5 && p.length % 2 === 1) { // "off o1 o2 o3 n1 n2 n3"
      const k = (p.length - 1) / 2; oldB = hexBytes(p.slice(1, 1 + k).join('')); newB = hexBytes(p.slice(1 + k).join(''));
    }
    if (!Number.isFinite(off) || !oldB || !newB || oldB.length !== newB.length || !oldB.length) { problems.push({ line: n + 1, text: raw.trim().slice(0, 80) }); return; }
    edits.push({ off, old: oldB, nw: newB, line: n + 1 });
  });
  return { edits, problems };
}

const same = (buf, off, bytes) => { for (let i = 0; i < bytes.length; i++) if (buf[off + i] !== bytes[i]) return false; return true; };

/** state of every edit in this exe: 'old' (can be applied), 'new' (already in), 'other' (the exe has other bytes), 'range' (outside the file) */
function check(buf, edits) {
  return edits.map((e) => {
    if (e.off + e.old.length > buf.length) return { ...e, state: 'range' };
    if (same(buf, e.off, e.old) && !same(buf, e.off, e.nw)) return { ...e, state: 'old' };
    if (same(buf, e.off, e.nw)) return { ...e, state: 'new' };
    return { ...e, state: 'other' };
  });
}

/** apply (dir 'do') or take out (dir 'undo'). Nothing is written when any change cannot be checked: all or nothing. */
function apply(buf, edits, dir = 'do') {
  const list = check(buf, dir === 'do' ? edits : edits.map((e) => ({ ...e, old: e.nw, nw: e.old })));
  const bad = list.filter((e) => e.state === 'other' || e.state === 'range');
  if (bad.length) return { ok: false, bad, total: list.length };
  const out = Uint8Array.from(buf);
  let changed = 0;
  for (const e of list) if (e.state === 'old') { out.set(e.nw, e.off); changed++; }
  return { ok: true, buf: out, changed, already: list.length - changed, total: list.length };
}

/** every range where two exes differ (neighbours closer than `gap` bytes are one range) */
function diff(a, b, gap = 4, limit = 2000) {
  const ranges = [], n = Math.min(a.length, b.length);
  let start = -1, last = -1;
  for (let i = 0; i < n; i++) {
    if (a[i] === b[i]) continue;
    if (start >= 0 && i - last <= gap) { last = i; continue; }
    if (start >= 0) ranges.push([start, last]);
    start = last = i;
    if (ranges.length >= limit) break;
  }
  if (start >= 0 && ranges.length < limit) ranges.push([start, last]);
  let total = 0; for (const [s, e] of ranges) total += e - s + 1;
  const hex = (u, s, e) => Array.from(u.subarray(s, Math.min(e + 1, s + 24)), (x) => x.toString(16).padStart(2, '0')).join(' ') + (e - s + 1 > 24 ? ' …' : '');
  return {
    sizeDiffers: a.length !== b.length, truncated: ranges.length >= limit, bytes: total,
    ranges: ranges.map(([s, e]) => ({ off: s, len: e - s + 1, old: hex(a, s, e), now: hex(b, s, e) })),
  };
}

/** the report of diff(a, b) as text, in the form of a patch file ("offset old new"): every changed byte is in it, long ranges in lines of 64 bytes */
function report(d, a, b) {
  const hex = (u, s, e) => Array.from(u.subarray(s, e), (x) => x.toString(16).padStart(2, '0')).join('');
  const L = [`; ${d.ranges.length} changed ranges, ${d.bytes} bytes changed${d.truncated ? ' (list cut)' : ''}${d.sizeDiffers ? ', the file sizes differ' : ''}`];
  for (const r of d.ranges) for (let s = r.off, end = r.off + r.len; s < end; s += 64) {
    const e = Math.min(end, s + 64);
    L.push(`${s.toString(16).toUpperCase().padStart(8, '0')} ${hex(a, s, e)} ${hex(b, s, e)}`);
  }
  return L.join('\r\n') + '\r\n';
}

module.exports = { parse, check, apply, diff, report };
