"""Runs the compiled cm3smooth.dll in a CPU emulator (unicorn) with fake DirectDraw/GDI: checks SmoothBlt end to end."""
import struct, sys, pefile
from unicorn import *
from unicorn.x86_const import *
path = sys.argv[1] if len(sys.argv) > 1 else 'build/cm3smooth.dll'
pe = pefile.PE(path); base = pe.OPTIONAL_HEADER.ImageBase
mu = Uc(UC_ARCH_X86, UC_MODE_32)
mu.mem_map(base, 0x10000)
for s in pe.sections:
    mu.mem_write(base + s.VirtualAddress, s.get_data())
HEAP = 0x2000000; mu.mem_map(HEAP, 0x1000000); STACK = 0x7000000; mu.mem_map(STACK, 0x100000)
mu.mem_map(0x9000000, 0x10000)  # api stubs
stubs = {}; nxt = [0x9000000]
for e in pe.DIRECTORY_ENTRY_IMPORT:
    for i in e.imports:
        a = nxt[0]; nxt[0] += 16; stubs[a] = i.name.decode()
        mu.mem_write(i.address, struct.pack('<I', a))   # IAT holds VA
        mu.mem_write(a, b'\xf4')
heap = [HEAP + 0x100000]
W, H = 800, 600
SURF = HEAP + 0x10; PITCH = 1600
rgb565 = lambda r, g, b: ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
px = bytearray()
for y in range(H):
    for x in range(W):
        px += struct.pack('<H', rgb565(255, 255, 255) if (x // 2 + y // 2) % 2 else 0)
mu.mem_write(SURF, bytes(px))
OBJ_SRC, OBJ_DST, VT_SRC, VT_DST = HEAP + 0x20000, HEAP + 0x20100, HEAP + 0x20200, HEAP + 0x20300
# fake vtables: addresses with hlt, handled below
fake = {}
def mkfake(name):
    a = nxt[0]; nxt[0] += 16; mu.mem_write(a, b'\xf4'); fake[a] = name; return a
for vt, obj in ((VT_SRC, OBJ_SRC), (VT_DST, OBJ_DST)):
    mu.mem_write(obj, struct.pack('<I', vt))
    for idx, nm in ((5, 'Blt'), (17, 'DDGetDC'), (25, 'Lock'), (26, 'RelDC'), (32, 'Unlock')):
        mu.mem_write(vt + idx * 4, struct.pack('<I', mkfake(nm)))
TEXTBUF = HEAP + 0x800000
textfn = {n: mkfake(n) for n in ('CmtBeginStretchRect', 'CmtBeginStretch', 'CmtGetBuffer', 'CmtDrawText', 'CmtEndStretch')}
import os
state = {'rect': bool(os.environ.get('RECT')), 'log': [], 'drawn': None, 'style': 0xC00000}
def rd(a): return struct.unpack('<I', mu.mem_read(a, 4))[0]
def hook(mu_, addr, size, ud):
    esp = mu.reg_read(UC_X86_REG_ESP)
    name = stubs.get(addr) or fake.get(addr)
    if name is None: return
    args = [rd(esp + 4 + 4 * i) for i in range(12)]; ret = rd(esp); r = 0; pop = 0
    if name == 'VirtualAlloc': r = heap[0]; heap[0] += (args[1] + 0xfff) & ~0xfff; pop = 16
    elif name == 'VirtualFree': pop = 12; r = 1
    elif name == 'GetModuleHandleA': r = 0x777 if state.get('text') else 0; pop = 4
    elif name == 'GetProcAddress':
        nm = bytes(mu.read_str(args[1])) if False else bytes(mu.mem_read(args[1], 20)).split(b'\0')[0].decode()
        r = textfn[nm] if (nm != 'CmtBeginStretchRect' or state.get('rect')) else 0; pop = 8
    elif name in ('CmtBeginStretch', 'CmtEndStretch'): pop = 4; r = 1 if name == 'CmtBeginStretch' else 0
    elif name == 'CmtBeginStretchRect': pop = 8; r = 1
    elif name == 'CmtGetBuffer': pop = 8; r = TEXTBUF if state.get('buf', True) else 0
    elif name == 'CmtDrawText': pop = 8
    elif name == 'GetActiveWindow': r = 0x1234
    elif name == 'IsIconic': r = 0; pop = 4
    elif name == 'GetWindowLongA': r = state['style']; pop = 8
    elif name == 'GetDC': r = 0x5555; pop = 4
    elif name == 'ReleaseDC': r = 1; pop = 8
    elif name == 'ClientToScreen': mu.mem_write(args[1], struct.pack('<ii', 100, 50)); r = 1; pop = 8
    elif name == 'SetDIBitsToDevice':
        state['drawn'] = args[:12]; dw, dh = args[3], args[4]; bits = args[9]
        state['pix'] = bytes(mu.mem_read(bits, dw * dh * 4)); r = dh; pop = 48
    elif name == 'Lock':
        d = args[2]; mu.mem_write(d + 8, struct.pack('<IIi', H, W, PITCH)); mu.mem_write(d + 36, struct.pack('<I', SURF))
        mu.mem_write(d + 72, struct.pack('<IIIIIII', 32, 0x40, 0, 16, 0xf800, 0x7e0, 0x1f)); pop = 20
    elif name == 'Unlock': pop = 8
    elif name == 'RelDC': pop = 8
    elif name == 'Blt': state['log'].append('realBlt'); pop = 24
    elif name == 'GetDC' and False: pass
    state['log'].append(name)
    if name == 'DDGetDC': mu.mem_write(args[1], struct.pack('<I', 0x6666)); r = 0; pop = 8
    mu.reg_write(UC_X86_REG_EAX, r); mu.reg_write(UC_X86_REG_ESP, esp + 4 + pop); mu.reg_write(UC_X86_REG_EIP, ret)
mu.hook_add(UC_HOOK_CODE, hook)
fn = base + [e.address for e in pe.DIRECTORY_ENTRY_EXPORT.symbols if e.name == b'SmoothBlt'][0]
def call(dr, sr):
    state['log'] = []; state['drawn'] = None
    mem = HEAP + 0x30000
    mu.mem_write(mem, struct.pack('<8i', *dr, *sr))
    sp = STACK + 0x80000
    args = [OBJ_DST, mem, OBJ_SRC, mem + 16, 0x1000000, 0]
    for a in reversed(args): sp -= 4; mu.mem_write(sp, struct.pack('<I', a & 0xffffffff))
    sp -= 4; mu.mem_write(sp, struct.pack('<I', 0x9fff000))
    mu.mem_map(0x9fff000, 0x1000) if not hasattr(call, 'm') else None; call.m = 1
    mu.mem_write(0x9fff000, b'\xf4')
    mu.reg_write(UC_X86_REG_ESP, sp)
    try: mu.emu_start(fn, 0x9fff000, count=50000000)
    except UcError as e: print('ERR', e, hex(mu.reg_read(UC_X86_REG_EIP)))
    return mu.reg_read(UC_X86_REG_ESP) - (STACK + 0x80000)
# windowed frame at screen (120,70)
sp_delta = call((120, 70, 520, 370), (0, 0, 800, 600))
print('windowed:', state['log'], 'drawn', state['drawn'] and state['drawn'][1:6], 'esp delta (expect 0):', sp_delta)
assert 'realBlt' not in state['log'] and state['drawn'][1:3] == [20, 20]
pix = state['pix']
print('sample', [hex(struct.unpack('<I', pix[i*4:i*4+4])[0]) for i in (0, 1, 2, 3, 4, 5)])
# fullscreen path: no caption -> primary GetDC
state['style'] = 0x80000000
sp_delta = call((0, 0, 320, 240), (0, 0, 800, 600)); print('fullscreen:', state['log'], sp_delta)
assert 'DDGetDC' in state['log'] and 'RelDC' in state['log'] and 'realBlt' not in state['log']
# partial rect
state['style'] = 0xC00000
call((300, 300, 500, 400), (100, 100, 200, 150)); print('partial:', state['drawn'][3:5])
# a rect outside the surface -> fallback to real Blt
call((0, 0, 100, 100), (0, 0, 900, 700)); print('fallback:', state['log'])
assert 'realBlt' in state['log']
# with the text dll present: order Begin, Lock, GetBuffer, DrawText, Unlock, End, then drawing from the text buffer
state['text'] = True; state['style'] = 0xC00000
call((0, 0, 160, 120), (0, 0, 800, 600)); lg = [x for x in state['log'] if x.startswith('Cmt') or x in ('Lock', 'Unlock', 'SetDIBitsToDevice')]; lg = [('CmtBeginStretch' if x == 'CmtBeginStretchRect' else x) for x in lg]
print('text:', lg); assert lg == ['CmtBeginStretch', 'Lock', 'CmtGetBuffer', 'CmtDrawText', 'Unlock', 'CmtEndStretch', 'SetDIBitsToDevice'], lg
assert state['drawn'][9] == TEXTBUF, hex(state['drawn'][9])
state['buf'] = False; call((0, 0, 160, 120), (0, 0, 800, 600)); lg = [x for x in state['log'] if x.startswith('Cmt') or x in ('Lock', 'Unlock')]
print('no buffer:', lg); assert 'CmtDrawText' not in lg and lg[-1] == 'CmtEndStretch'
state['buf'] = True; call((0, 0, 100, 100), (0, 0, 900, 700)); print('fallback with text:', state['log']); assert state['log'].count('CmtEndStretch') == 1 and 'realBlt' in state['log']
print('ALL PASS')
