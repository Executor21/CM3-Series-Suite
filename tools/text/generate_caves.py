"""Assembles the code that the Modern Text patch puts in the new .cm3txt section (needs `pip install keystone-engine`).
Writes src/patcher-core/modernTextCaves.json. Numbers that depend on the game / the section address are placeholders
(four bytes 7a 7a 7a nn) that modernText.js fills in."""
import json, struct, sys, os
from keystone import Ks, KS_ARCH_X86, KS_MODE_32
ks = Ks(KS_ARCH_X86, KS_MODE_32)
NAMES = ['STATE', 'PRE', 'POSTFN', 'BLOCK', 'DLL', 'INIT', 'LOADLIB', 'GETPROC', 'LOAD', 'RET']
P = {n: 0x7A7A7A00 + i + 1 for i, n in enumerate(NAMES)}

def asm(src):
    for n, v in P.items(): src = src.replace('{' + n + '}', hex(v))
    enc, _ = ks.asm(src)
    b = bytes(enc)
    pos = {}
    for n, v in P.items():
        s = struct.pack('<I', v); i = 0; lst = []
        while True:
            i = b.find(s, i)
            if i < 0: break
            lst.append(i); i += 4
        if lst: pos[n] = lst
    return b, pos

out = {}
def add(name, src, strip=0):
    b, pos = asm(src)
    if strip: b = b[:-strip]
    out[name] = {'hex': b.hex(), 'params': pos}

# The new first instructions of DrawString. Registers eax/ecx/edx are free at the entry of the function.
# state: 0 = not tried, 1 = switched off (DLL missing or failed), 2 = ready
add('enter', '''
  mov eax, {STATE}
  mov eax, [eax]
  cmp eax, 2
  je ready
  cmp eax, 0
  jne stolen
  mov eax, {LOAD}
  call eax
  mov eax, {STATE}
  cmp dword ptr [eax], 2
  jne stolen
ready:
  mov eax, esp
  lea ecx, [esp+4]
  push eax
  push ecx
  mov eax, {PRE}
  mov eax, [eax]
  call eax
  add esp, 8
stolen:
  nop
''', strip=1)

add('back', '''
  push {RET}
  ret
''')

# loads cm3text.dll the first time; whatever goes wrong, the game goes on with its own text
add('load', '''
  pushad
  push {DLL}
  mov eax, {LOADLIB}
  call dword ptr [eax]
  test eax, eax
  jz fail
  push {INIT}
  push eax
  mov ecx, {GETPROC}
  call dword ptr [ecx]
  test eax, eax
  jz fail
  push {BLOCK}
  call eax
  add esp, 4
  mov eax, {STATE}
  mov dword ptr [eax], 2
  popad
  ret
fail:
  mov eax, {STATE}
  mov dword ptr [eax], 1
  popad
  ret
''')

# DrawString "returns" here: the DLL gives back the real return address
add('post', '''
  push 0
  pushfd
  pushad
  mov eax, {POSTFN}
  mov eax, [eax]
  call eax
  mov [esp+0x24], eax
  popad
  popfd
  ret
''')
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
json.dump(out, open(os.path.join(root, 'src', 'patcher-core', 'modernTextCaves.json'), 'w'), indent=1)
for k, v in out.items(): print(k, len(v['hex']) // 2, v['params'])
