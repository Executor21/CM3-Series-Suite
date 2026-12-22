import sys,json,struct
sys.path.insert(0,'/tmp/w/gen')
from emu import *
O={'98':'98-99/cm3.exe','99':'99-00/cm9900.exe','01':'00-01/cm0001.exe'}
allok=True
for g,path,at,W,H in json.load(open('tests.json')):
    d=open('/mnt/project-files/CM/'+O[g],'rb').read()
    pe,mu,base=load(path); ok=True
    # win1: orig mov edx,[G]
    s=at['win1']; G=struct.unpack_from('<I',d,s+2)[0]; mu.mem_write(G,struct.pack('<I',0x55667788))
    mu.reg_write(UC_X86_REG_EBX,1); mu.reg_write(UC_X86_REG_EBP,2); mu.reg_write(UC_X86_REG_ESP,0x20000)
    run(mu,base+s,base+s+6)
    ok&= (mu.reg_read(UC_X86_REG_EBX),mu.reg_read(UC_X86_REG_EBP),mu.reg_read(UC_X86_REG_EDX),mu.reg_read(UC_X86_REG_ESP))==(W,H,0x55667788,0x20000)
    # win2: test eax,eax ; mov [hw],eax
    s=at['win2']; hw=struct.unpack_from('<I',d,s+3)[0]
    for eax in (0,0x1234):
        mu.reg_write(UC_X86_REG_EAX,eax); mu.reg_write(UC_X86_REG_ESP,0x20000)
        run(mu,base+s,base+s+7)
        zf=(mu.reg_read(UC_X86_REG_EFLAGS)>>6)&1
        ok&= (mu.reg_read(UC_X86_REG_EBX),mu.reg_read(UC_X86_REG_EBP),struct.unpack('<I',mu.mem_read(hw,4))[0],zf,mu.reg_read(UC_X86_REG_ESP))==(800,600,eax,1 if eax==0 else 0,0x20000)
    # togend: mov edx,[hw]
    s=at['togend']; hw2=struct.unpack_from('<I',d,s+2)[0]; mu.mem_write(hw2,struct.pack('<I',0xdead))
    mu.reg_write(UC_X86_REG_ESP,0x20000); run(mu,base+s,base+s+6)
    ok&= (mu.reg_read(UC_X86_REG_EBX),mu.reg_read(UC_X86_REG_EBP),mu.reg_read(UC_X86_REG_EDX))==(800,600,0xdead)
    # fsmode: stack must hold 16,H,W (top = W), ecx=[eax]
    s=at['fsmode']; mu.mem_write(0x72300,struct.pack('<I',0x7777)); mu.reg_write(UC_X86_REG_EAX,0x72300); mu.reg_write(UC_X86_REG_ESP,0x20100)
    run(mu,base+s,base+s+6)
    esp=mu.reg_read(UC_X86_REG_ESP); st=struct.unpack('<3I',mu.mem_read(esp,12))
    ok&= st==(W,H,16) and esp==0x20100-12 and mu.reg_read(UC_X86_REG_ECX)==0x7777
    # brush
    s=at['brush']; mu.reg_write(UC_X86_REG_EDI,0); mu.reg_write(UC_X86_REG_ESP,0x20200); mu.mem_write(0x20234,b'\xff'*8)
    run(mu,base+s,base+s+8)
    ok&= struct.unpack('<2I',mu.mem_read(0x20234,8))==(9,0) and mu.reg_read(UC_X86_REG_ESP)==0x20200
    # toggle inline
    t=at['toggle']; b=open(path,'rb').read()[t:t+14]
    ok&= b[0]==0xbd and struct.unpack_from('<I',b,1)[0]==H and b[5]==0xbb and struct.unpack_from('<I',b,6)[0]==W and b[10:]==b'\x90'*4
    print(g,W,H,ok); allok&=ok
print('ALL',allok)
