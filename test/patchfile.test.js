'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/patcher-core/patchfile');

test('parse: one byte, several bytes, comments, bad lines', () => {
  const t = P.parse('; c\n// c2\n0013DE5 05 01\n0x10 0501 0101\n20 aa bb cc dd ee ff\nzzz 1 2\n30 1 22\n');
  assert.deepStrictEqual(t.edits.map((e) => [e.off, e.old, e.nw]), [[0x13de5, [5], [1]], [0x10, [5, 1], [1, 1]], [0x20, [0xaa, 0xbb, 0xcc], [0xdd, 0xee, 0xff]]]);
  assert.deepStrictEqual(t.problems.map((x) => x.line), [6, 7]);
});

test('apply is all or nothing, undo gives the original back, a second apply changes nothing', () => {
  const e = P.parse('13DE5 05 01\n10 0501 0101\n').edits;
  const b = new Uint8Array(0x20000); b[0x13de5] = 5; b[0x10] = 5; b[0x11] = 1;
  const r = P.apply(b, e);
  assert.ok(r.ok); assert.strictEqual(r.changed, 2); assert.strictEqual(r.buf[0x13de5], 1);
  assert.strictEqual(P.apply(r.buf, e).changed, 0);
  const u = P.apply(r.buf, e, 'undo');
  assert.ok(u.ok); assert.ok(Buffer.from(u.buf).equals(Buffer.from(b)));
  const w = Uint8Array.from(b); w[0x13de5] = 9;
  const bad = P.apply(w, e); assert.strictEqual(bad.ok, false); assert.strictEqual(bad.bad.length, 1);
  assert.strictEqual(P.apply(b, P.parse('FFFFFF 00 01').edits).ok, false); // outside the file
});

test('diff finds the changed ranges', () => {
  const a = new Uint8Array(100), b = Uint8Array.from(a); b[10] = 1; b[12] = 2; b[50] = 3;
  const d = P.diff(a, b);
  assert.deepStrictEqual(d.ranges.map((r) => [r.off, r.len]), [[10, 3], [50, 1]]);
  assert.strictEqual(d.bytes, 4);
});

test('the report holds every changed byte and can be used as a patch file', () => {
  const a = new Uint8Array(400), b = Uint8Array.from(a); for (let i = 50; i < 200; i++) b[i] = 1 + (i % 200); b[300] = 7;
  const text = P.report(P.diff(a, b), a, b), back = P.parse(text);
  assert.deepStrictEqual(back.problems, []);
  assert.deepStrictEqual(Buffer.from(P.apply(a, back.edits).buf), Buffer.from(b));
});
