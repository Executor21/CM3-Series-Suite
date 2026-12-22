"""Smooth Scaling caves (blt and BltFast): the first call loads cm3smooth.dll and finds SmoothBlt, later calls use it; if the dll is missing the game's own Blt is used."""
import sys, struct, subprocess, json
sys.path.insert(0, '/tmp/w/s14/tools/resolution')
from emu import *
games = {'98': '/tmp/w/flat/cm3.exe', '99': '/tmp/w/flat/cm9900.exe', '01': '/tmp/w/flat/cm0001.exe'}
allok = True
for g, orig in games.items():
    out = f'/tmp/w/smooth_{g}.exe'
    info = json.loads(subprocess.check_output(['node', '/tmp/w/mk.js', orig, out]))
    sites = info['hooks']
    pe, mu, base = load(out); d = open(orig, 'rb').read()
    # find the smooth data (SM, names) through the cave: parse imm32 operands of the cave
    cave = base + struct.unpack_from('<i', mu.mem_read(base + sites['blt'] + 1, 4))[0] + sites['blt'] + 5
    code = bytes(mu.mem_read(cave, 400))
    # first `mov eax,[SM]` after the rect maths: A1 imm32
    i = code.index(b'\xa1'); SM = struct.unpack_from('<I', code, i + 1)[0]
    # LoadLibrary / GetProcAddress slots: `ff 15 imm32` calls
    calls = [struct.unpack_from('<I', code, k + 2)[0] for k in range(len(code) - 6) if code[k:k+2] == b'\xff\x15']
    LLA, GPA = calls[0], calls[1]
    mu.mem_map(0x90000, 0x10000)
    VT_STUB, SM_STUB, LL_STUB, GP_STUB = 0x71000, 0x71100, 0x71200, 0x71300
    mu.mem_write(VT_STUB, b'\xc2\x18\x00'); mu.mem_write(SM_STUB, b'\xc2\x18\x00'); mu.mem_write(LL_STUB, b'\xc2\x04\x00'); mu.mem_write(GP_STUB, b'\xc2\x08\x00')
    mu.mem_write(LLA, struct.pack('<I', LL_STUB)); mu.mem_write(GPA, struct.pack('<I', GP_STUB))
    count = {}; state = {'ll': 1}
    def hook(uc, addr, size, ud):
        if addr in (VT_STUB, SM_STUB, LL_STUB, GP_STUB):
            count[addr] = count.get(addr, 0) + 1
            if addr == LL_STUB: uc.reg_write(UC_X86_REG_EAX, state['ll'])
            if addr == GP_STUB: uc.reg_write(UC_X86_REG_EAX, SM_STUB)
            if addr == VT_STUB: ud['args'] = struct.unpack('<6I', uc.mem_read(uc.reg_read(UC_X86_REG_ESP) + 4, 24))
    st = {}
    mu.hook_add(UC_HOOK_CODE, hook, st)
    vt = 0x70000; mu.mem_write(vt + 0x14, struct.pack('<I', VT_STUB))
    ok = True
    def blt_call():
        esp = 0x21000; dest = 0x72000; src = 0x72100
        mu.mem_write(dest, struct.pack('<4i', 10, 30, 810, 630)); mu.mem_write(src, struct.pack('<4i', 0, 0, 800, 600))
        mu.mem_write(esp, struct.pack('<6I', 0x73000, dest, 0x73100, src, 0x01000000, 0))
        mu.reg_write(UC_X86_REG_ESP, esp); mu.reg_write(UC_X86_REG_EDX, vt)
        for r in (UC_X86_REG_ESI, UC_X86_REG_EDI, UC_X86_REG_EAX, UC_X86_REG_ECX): mu.reg_write(r, 0x1234)
        count.clear(); run(mu, base + sites['blt'], base + sites['blt'] + 11, 5000)
        return mu.reg_read(UC_X86_REG_ESP) == esp + 24 and mu.reg_read(UC_X86_REG_ESI) == 0x1234
    mu.mem_write(SM, struct.pack('<I', 0))
    ok &= blt_call() and count.get(SM_STUB) == 1 and count.get(LL_STUB) == 1 and count.get(GP_STUB) == 1 and count.get(VT_STUB) is None
    ok &= struct.unpack('<I', mu.mem_read(SM, 4))[0] == SM_STUB
    ok &= blt_call() and count.get(SM_STUB) == 1 and count.get(LL_STUB) is None     # second call: no loading
    # dll missing
    mu.mem_write(SM, struct.pack('<I', 0)); state['ll'] = 0
    ok &= blt_call() and count.get(VT_STUB) == 1 and count.get(SM_STUB) is None and struct.unpack('<I', mu.mem_read(SM, 4))[0] == 1
    ok &= blt_call() and count.get(VT_STUB) == 1 and count.get(LL_STUB) is None
    # BltFast
    f_ = sites['bltfast']; rel = struct.unpack_from('<i', d, f_ + 4)[0]; ret = base + f_ + 8 + rel
    def fast_call():
        esp = 0x22000; src = 0x72100; this = 0x72200
        mu.mem_write(this, struct.pack('<I', vt)); mu.mem_write(src, struct.pack('<4i', 0, 0, 800, 600))
        mu.mem_write(esp, struct.pack('<6I', this, 0, 0, 0x73100, src, 0x10))
        mu.reg_write(UC_X86_REG_ESP, esp); mu.reg_write(UC_X86_REG_ECX, vt); mu.reg_write(UC_X86_REG_EAX, this)
        for r in (UC_X86_REG_EBX, UC_X86_REG_ESI, UC_X86_REG_EDI, UC_X86_REG_EBP): mu.reg_write(r, 0xabcd)
        count.clear(); run(mu, base + f_, ret, 5000)
        return mu.reg_read(UC_X86_REG_ESP) == esp + 24 and mu.reg_read(UC_X86_REG_EBX) == 0xabcd and mu.reg_read(UC_X86_REG_EDI) == 0xabcd
    mu.mem_write(SM, struct.pack('<I', 0)); state['ll'] = 1
    ok &= fast_call() and count.get(SM_STUB) == 1 and count.get(VT_STUB) is None
    ok &= fast_call() and count.get(SM_STUB) == 1 and count.get(LL_STUB) is None
    mu.mem_write(SM, struct.pack('<I', 0)); state['ll'] = 0
    ok &= fast_call() and count.get(VT_STUB) == 1
    print(g, ok, hex(LLA), hex(GPA)); allok &= ok
print('ALL', allok)
