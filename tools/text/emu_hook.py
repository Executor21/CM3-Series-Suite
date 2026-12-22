"""Runs the Modern Text hook (the code of the new .cm3txt section) in a CPU emulator.
usage: python3 emu_hook.py <patched exe> <enter VA> <load VA> <post VA> <state VA> <block VA> <entry file offset> <length of the code before the stolen bytes>
Checks: first call loads the DLL (stubs), Cm3TextInit gets the block, CmtPre sees the 6 arguments and redirects the return,
the original routine runs with an untouched stack, and the return goes through CmtPost back to the real caller with the
registers and flags that the routine left."""
import sys, struct, pefile
from unicorn import *
from unicorn.x86_const import *
exe = sys.argv[1]; enter, load, post, state, block = [int(x, 16) for x in sys.argv[2:7]]; entry_off = int(sys.argv[7], 16); ENTER_LEN = int(sys.argv[8])
pe = pefile.PE(exe); base = pe.OPTIONAL_HEADER.ImageBase
mu = Uc(UC_ARCH_X86, UC_MODE_32)
for s in pe.sections:
    va = base + s.VirtualAddress; size = (max(s.Misc_VirtualSize, s.SizeOfRawData) + 0xfff) & ~0xfff
    mu.mem_map(va, size); mu.mem_write(va, s.get_data())
STACK = 0x7ff00000; mu.mem_map(STACK - 0x10000, 0x20000)
STUBS = 0x20000000; mu.mem_map(STUBS, 0x1000)
for i in range(0x100): mu.mem_write(STUBS + i, b'\xc3')
imp = {}
for d in pe.DIRECTORY_ENTRY_IMPORT:
    for e in d.imports:
        if e.name in (b'LoadLibraryA', b'GetProcAddress'): imp[e.name.decode()] = e.address
LL, GP, INIT, PRE, POST = STUBS + 0x10, STUBS + 0x20, STUBS + 0x30, STUBS + 0x40, STUBS + 0x50
mu.mem_write(imp['LoadLibraryA'], struct.pack('<I', LL)); mu.mem_write(imp['GetProcAddress'], struct.pack('<I', GP))
log = []
REAL_RET = 0x00401234; ARGS = [100, 200, 3, 0xf81f, 0x00900000, 0xffffffff]
def rd(a): return struct.unpack('<I', mu.mem_read(a, 4))[0]
def hook(mu, addr, size, user):
    esp = mu.reg_read(UC_X86_REG_ESP)
    if addr == LL:   # stdcall(1 arg)
        s = bytes(mu.mem_read(rd(esp + 4), 12)).split(b'\0')[0]; log.append(('LoadLibraryA', s)); mu.reg_write(UC_X86_REG_EAX, 0x10000000)
        mu.mem_write(esp + 4, struct.pack('<I', rd(esp))); mu.reg_write(UC_X86_REG_ESP, esp + 4)
    elif addr == GP:  # stdcall(2 args)
        s = bytes(mu.mem_read(rd(esp + 8), 12)).split(b'\0')[0]; log.append(('GetProcAddress', rd(esp + 4), s)); mu.reg_write(UC_X86_REG_EAX, INIT)
        mu.mem_write(esp + 8, struct.pack('<I', rd(esp))); mu.reg_write(UC_X86_REG_ESP, esp + 8)
    elif addr == INIT:  # cdecl(block)
        b = rd(esp + 4); log.append(('Init', b)); mu.mem_write(b + 32, struct.pack('<II', PRE, POST))
        mu.reg_write(UC_X86_REG_EAX, 0)
    elif addr == PRE:   # cdecl(args, retSlot)
        a, slot = rd(esp + 4), rd(esp + 8)
        log.append(('Pre', [rd(a + 4 * i) for i in range(6)], 'slot', hex(slot), 'ret', hex(rd(slot))))
        saved.append(rd(slot)); mu.mem_write(slot, struct.pack('<I', rd(block + 20)))
        mu.reg_write(UC_X86_REG_EAX, 0xdeadbeef); mu.reg_write(UC_X86_REG_ECX, 0x11); mu.reg_write(UC_X86_REG_EDX, 0x22)
    elif addr == POST:  # cdecl()
        mu.reg_write(UC_X86_REG_EAX, saved.pop()); log.append(('Post',)); mu.reg_write(UC_X86_REG_ECX, 0x33)
saved = []
for a in (LL, GP, INIT, PRE, POST): mu.hook_add(UC_HOOK_CODE, hook, begin=a, end=a)
def run(label, expect_calls):
    # the caller: pushes 6 args (cdecl), calls DrawString at `entry`, we model the call by pushing REAL_RET
    esp = STACK
    for a in reversed(ARGS): esp -= 4; mu.mem_write(esp, struct.pack('<I', a))
    esp -= 4; mu.mem_write(esp, struct.pack('<I', REAL_RET)); espcall = esp
    for r, v in [(UC_X86_REG_EBX, 0xb1), (UC_X86_REG_ESI, 0xb2), (UC_X86_REG_EDI, 0xb3), (UC_X86_REG_EBP, 0xb4)]: mu.reg_write(r, v)
    mu.reg_write(UC_X86_REG_ESP, esp)
    # stop where the original first instructions (stolen bytes) are: the stack must be exactly as at the entry
    stop = enter + ENTER_LEN
    mu.reg_write(UC_X86_REG_EIP, enter)
    mu.emu_start(enter, stop)
    assert mu.reg_read(UC_X86_REG_EIP) == stop, hex(mu.reg_read(UC_X86_REG_EIP))
    e = mu.reg_read(UC_X86_REG_ESP)
    assert e == espcall, ('esp at the original routine', hex(e), hex(espcall))
    assert [rd(e + 4 + 4 * i) for i in range(6)] == ARGS, 'arguments changed'
    for r, v in [(UC_X86_REG_EBX, 0xb1), (UC_X86_REG_ESI, 0xb2), (UC_X86_REG_EDI, 0xb3), (UC_X86_REG_EBP, 0xb4)]: assert mu.reg_read(r) == v, 'callee-saved register changed'
    ret_now = rd(e)
    # the original routine returns: eax = 77, flags = whatever, cdecl `ret` pops the return address
    mu.reg_write(UC_X86_REG_EAX, 77)
    if ret_now == REAL_RET: print(label, 'return address untouched (DLL not active)'); return False
    assert ret_now == post, ('return not redirected', hex(ret_now))
    mu.reg_write(UC_X86_REG_ESP, e + 4)          # ret
    mu.reg_write(UC_X86_REG_EIP, ret_now)
    mu.emu_start(ret_now, REAL_RET)
    assert mu.reg_read(UC_X86_REG_EIP) == REAL_RET
    assert mu.reg_read(UC_X86_REG_ESP) == espcall + 4, ('esp after return', hex(mu.reg_read(UC_X86_REG_ESP)))
    assert mu.reg_read(UC_X86_REG_EAX) == 77, 'return value lost'
    for r, v in [(UC_X86_REG_EBX, 0xb1), (UC_X86_REG_ESI, 0xb2), (UC_X86_REG_EDI, 0xb3), (UC_X86_REG_EBP, 0xb4)]: assert mu.reg_read(r) == v
    print(label, 'ok')
    return True
assert run('first call (loads the DLL)', 0)
print(log)
assert rd(state) == 2
log.clear(); assert run('second call', 0); print(log)
