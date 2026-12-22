'use strict';
const { identify, originalBuild, md5, asBuffer } = require('./games');
const speed = require('./speed');
const colours = require('./colours');
const idle = require('./idle');
const nocd = require('./nocd');
const closex = require('./closex');
const resolution = require('./resolution');
const subs = require('./subs');

const FEATURES = ['speed', 'colours', 'idle', 'nocd', 'registry', 'workPermits', 'foreignLimit', 'closeX', 'subs', 'resolution'];

const same = (buf, e) => buf.subarray(e.off, e.off + e.nw.length).equals(e.nw);
const was = (buf, e) => buf.subarray(e.off, e.off + e.old.length).equals(e.old);

function byteEdit(buf, spec, label) {
  return [{ off: spec.off, old: Buffer.from([spec.old]), nw: Buffer.from([spec.nw]), label }];
}

// the edits of one feature for this exe. `want` is the value for speed, true for the others.
function editsOf(feature, buf, info, want) {
  const { game, build } = info;
  switch (feature) {
    case 'speed': return speed.plan(buf, want);
    case 'colours': return colours.plan(buf, build);
    case 'idle': return idle.plan(buf, build);
    case 'nocd': { const p = nocd.planNoCd(buf, game); return p.edits.length ? p : { edits: [], error: 'The CD check was not found in this exe.' }; }
    case 'registry': { const e = nocd.planRegistry(buf); return e.length ? { edits: e } : { edits: [], error: 'The registry text was not found.' }; }
    case 'workPermits': return build && build.workPermits ? { edits: byteEdit(buf, build.workPermits, 'work permits off') } : { edits: [], error: 'Only known for the original cm3.exe.' };
    case 'foreignLimit': return build && build.foreignLimit ? { edits: byteEdit(buf, build.foreignLimit, 'foreign player limit off') } : { edits: [], error: 'Only known for the original cm3.exe.' };
    case 'closeX': return closex.plan(buf);
    case 'subs': return game.id === '9899' ? subs.plan(buf, want) : { edits: [], error: 'Only for CM 98/99.' };
    default: return { edits: [], error: 'Unknown feature' };
  }
}

// state of one feature in this exe: 'on', 'off', 'partial', 'unsupported'
function stateOf(feature, buf, info) {
  if (feature === 'resolution') {
    const r = resolution.read(buf);
    if (r) return { state: 'on', width: r.width, height: r.height, smooth: r.smooth };
    const l = resolution.locate(buf);
    return l.error ? { state: 'unsupported', note: l.error } : { state: 'off' };
  }
  if (feature === 'subs') {
    if (info.game.id !== '9899') return { state: 'unsupported', note: 'Only for CM 98/99.' };
    const r = subs.read(buf);
    if (!r) return { state: 'unsupported', note: 'The substitute rules were not found.' };
    return r.named ? { state: 'on', named: r.named, used: r.used } : { state: 'off' };
  }
  if (feature === 'speed') {
    const v = speed.read(buf);
    return v == null ? { state: 'unsupported', note: 'The speed code was not found.' } : { state: 'on', value: v };
  }
  if (feature === 'nocd') return nocd.state(buf, info.game);
  if (feature === 'registry' && buf.indexOf('Nocation\0') >= 0) return { state: 'on' };
  const p = editsOf(feature, buf, info, true);
  if (p.error) return { state: 'unsupported', note: p.error };
  if (feature === 'colours') {
    const c = info.build.colour;
    const call = Buffer.from([0xe8, 0, 0, 0, 0, 0x90, 0x90]); call.writeInt32LE(c.cave - (c.at + 5), 1);
    const cur = buf.subarray(c.at, c.at + 7);
    if (cur.equals(call)) return { state: p.edits.every(e => same(buf, e)) ? 'on' : 'partial' };
    return { state: 'off' };
  }
  const on = p.edits.filter(e => same(buf, e)).length;
  if (on === p.edits.length) return { state: 'on' };
  if (on === 0 && p.edits.every(e => was(buf, e) || feature === 'registry')) return { state: 'off' };
  return { state: on ? 'partial' : 'off' };
}

function status(u8) {
  const buf = asBuffer(u8);
  const info = identify(buf);
  if (!info) return null;
  const out = { game: info.game, build: info.build, md5: md5(buf), original: !!originalBuild(buf), features: {} };
  for (const f of FEATURES) out.features[f] = stateOf(f, buf, info);
  return out;
}

// the new exe: `want` = { speed: value|null (leave), colours, idle, nocd, registry, workPermits, foreignLimit : bool|undefined (undefined = leave as it is) }
function build(u8, want) {
  const src = asBuffer(u8);
  const info = identify(src);
  if (!info) throw new Error('This is not a Championship Manager 98/99, 99/00 or 00/01 exe.');
  let buf = Buffer.from(src);
  const edits = [], notes = [];
  for (const f of FEATURES) {
    if (f === 'resolution') continue;
    const w = want[f];
    if (w === undefined || w === null || w === false) continue;
    const p = editsOf(f, buf, info, w);
    if (p.error) { notes.push({ feature: f, error: p.error }); continue; }
    for (const e of p.edits) {
      if (same(buf, e)) continue;
      // the bytes must be the expected old bytes (or, for rule-made edits, whatever the rule found)
      if (!e.old.equals(buf.subarray(e.off, e.off + e.old.length))) { notes.push({ feature: f, error: 'Unexpected bytes at 0x' + e.off.toString(16) }); continue; }
      e.nw.copy(buf, e.off);
      edits.push({ feature: f, off: e.off, old: e.old, nw: e.nw, label: e.label });
    }
  }
  // the resolution adds a section to the exe, so it comes last (on top of all the other changes)
  const rw = want.resolution;
  if (rw && rw.width && rw.height) {
    try { const r = resolution.apply(buf, rw.width, rw.height, !!rw.smooth); buf = r.buf; edits.push({ feature: 'resolution', off: r.hooks.win1, old: Buffer.alloc(0), nw: Buffer.alloc(0), label: `resolution ${rw.width}x${rw.height}` }); }
    catch (e) { notes.push({ feature: 'resolution', error: e.message }); }
  }
  return { buf, edits, notes, info };
}

module.exports = { FEATURES, status, build, editsOf, speed, identify, originalBuild, md5 };
