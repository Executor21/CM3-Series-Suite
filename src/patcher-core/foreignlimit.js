'use strict';
// Remove The Foreign Player Limit. The limit of foreign / non-EU players in a match squad is not a fixed number in the
// code: every competition carries its own rule bytes (from the database), and one function turns them into a small rule
// record { type (1 = non-EU limit, 2 = foreign limit, 3 = other), ..., limit at +5 }. Type 0 means "no rule", and the
// squad check (called from team selection, the match and the competition screen) then does nothing.
// The old patch (Nick+Co's cm3 exe) only changed the DEFAULT limit of 3 to a different byte, which did not remove the
// limit of the competitions that have their own rule. This patch makes the rule function return type 0 at once:
//   push esi ; ... ; push 1 ; [store 0 in the record]   <-- here:  pop ecx ; pop esi ; add esp,0x2c ; ret 8
// The function is the same in all three games (found by its code pattern, also in other builds).
const HEAD = Buffer.from('83ec2c33c0568b7424388bd66a01890266894204', 'hex');   // 0x14 bytes
const REST = Buffer.from('8b5424388d4424085052e8', 'hex');                       // the original code after HEAD
const TAIL = Buffer.from('8a4424093cff74', 'hex');
const OLD = Buffer.from('8b5424388d442408', 'hex');
const NEW = Buffer.from('595e83c42cc20800', 'hex');

// the start of the function; works in the original and in the patched exe
function find(buf) {
  for (let from = 0; ;) {
    const i = buf.indexOf(HEAD, from);
    if (i < 0) return -1;
    const at = i + HEAD.length;
    if (buf.subarray(at, at + NEW.length).equals(NEW)) return i;
    if (buf.subarray(at, at + REST.length).equals(REST) && buf.subarray(at + REST.length + 4, at + REST.length + 4 + TAIL.length).equals(TAIL)) return i;
    from = i + 1;
  }
}

function plan(buf) {
  const i = find(buf);
  if (i < 0) return { edits: [], error: 'The competition rule function was not found in this exe.' };
  return { edits: [{ off: i + HEAD.length, old: OLD, nw: NEW, label: 'foreign player limit off' }] };
}

module.exports = { plan, find };
