import sys,struct,pefile
from unicorn import *
from unicorn.x86_const import *
def load(path):
    pe=pefile.PE(path); mu=Uc(UC_ARCH_X86,UC_MODE_32)
    base=pe.OPTIONAL_HEADER.ImageBase; size=(pe.OPTIONAL_HEADER.SizeOfImage+0xfff)&~0xfff
    mu.mem_map(base,size); mu.mem_write(base,pe.header[:pe.OPTIONAL_HEADER.SizeOfHeaders])
    for s in pe.sections: mu.mem_write(base+s.VirtualAddress,s.get_data())
    mu.mem_map(0x10000,0x20000)   # stack/scratch
    mu.mem_map(0x70000,0x10000)   # vtables, rects
    return pe,mu,base
def run(mu,start,stop,maxn=2000):
    mu.emu_start(start,stop,count=maxn)
def S(x,y,OX,OY,INV):
    f=lambda v,o,m: min(m,max(0,((v-o)*INV)>>16)) if v-o>=0 else 0
    return f(x,OX,799),f(y,OY,599)
def test(path,sites,W,H,orig):
    import json
    pe,mu,base=load(path)
    d=open(orig,'rb').read()
    S_=min(W/800,H/600); S16=int(S_*65536); sw=(800*S16)>>16; sh=(600*S16)>>16
    OX=(W-sw)//2; OY=(H-sh)//2; INV=(1<<32)//S16
    ok=True
    cap={}
    stub=0x71000
    def hook(uc,addr,size,user):
        if addr!=stub: return
        esp=uc.reg_read(UC_X86_REG_ESP)
        cap['args']=struct.unpack('<6I',uc.mem_read(esp+4,24)); cap['dest']=struct.unpack('<4i',uc.mem_read(cap['args'][1],16))
    h=mu.hook_add(UC_HOOK_CODE,hook)
    # ---- mouse
    m=sites['mouse']; disp=struct.unpack_from('<I',d,m+3)[0]
    xg=struct.unpack_from('<I',d,m+7+2+6+3+2)[0]; yg=struct.unpack_from('<I',d,m+7+2+6+3+6+1)[0]
    for (x,y) in [(0,0),(OX,OY),(W//2,H//2),(W-1,H-1),(OX+sw-1,OY+sh-1),(5,H-3),(OX+100,OY+100),(W-1,0)]:
        # globals live in the data section (mapped); write lParam
        esp=0x20000
        mu.mem_write(esp+disp,struct.pack('<I',(y<<16)|x))
        mu.reg_write(UC_X86_REG_ESP,esp)
        run(mu,base+m,base+m+29)
        gx=struct.unpack('<I',mu.mem_read(xg,4))[0]; gy=struct.unpack('<I',mu.mem_read(yg,4))[0]
        ex=S(x,y,OX,OY,INV)
        if (gx,gy)!=ex: ok=False; print('MOUSE FAIL',(x,y),(gx,gy),ex)
    # ---- windowed Blt
    b=sites['blt']
    vt=0x70000; stub=0x71000
    mu.mem_write(stub,b'\xc2\x18\x00')
    mu.mem_write(vt+0x14,struct.pack('<I',stub))
    for (L,T,R,B,ox,oy) in [(0,0,800,600,10,30),(100,50,300,250,10,30),(0,0,800,600,0,0),(3,7,10,11,5,5),(0,0,801,601,10,30)]:
        esp=0x21000
        dest=0x72000; src=0x72100
        mu.mem_write(dest,struct.pack('<4i',ox+L,oy+T,ox+R,oy+B)); mu.mem_write(src,struct.pack('<4i',L,T,R,B))
        args=struct.pack('<6I',0x73000,dest,0x73100,src,0x01000000,0)
        mu.mem_write(esp,args)
        mu.reg_write(UC_X86_REG_ESP,esp); mu.reg_write(UC_X86_REG_EDX,vt)
        for r in (UC_X86_REG_ESI,UC_X86_REG_EDI,UC_X86_REG_EAX,UC_X86_REG_ECX): mu.reg_write(r,0x1234)
        run(mu,base+b,base+b+11)
        got=struct.unpack('<4i',mu.mem_read(dest,16))
        f=lambda v: (v*S16)>>16
        c=lambda v: (v*S16+0xffff)>>16
        exp=(ox+OX+f(L),oy+OY+f(T),ox+OX+c(R),oy+OY+c(B))
        esp_end=mu.reg_read(UC_X86_REG_ESP)
        regs=[mu.reg_read(r) for r in (UC_X86_REG_ESI,)]
        if got!=exp or esp_end!=esp+24 or regs[0]!=0x1234: ok=False; print('BLT FAIL',(L,T,R,B,ox,oy),got,exp,hex(esp_end),hex(esp+24),regs)
    # ---- BltFast
    f_=sites['bltfast']; rel=struct.unpack_from('<i',d,f_+4)[0]; ret=base+f_+8+rel
    mu.mem_write(stub,b'\xc2\x18\x00')
    for (L,T,R,B) in [(0,0,800,600),(100,50,300,250),(7,9,11,13)]:
        esp=0x22000; src=0x72100; this=0x72200
        mu.mem_write(this,struct.pack('<I',vt)); mu.mem_write(src,struct.pack('<4i',L,T,R,B))
        # original: push eax(this), push x, push y, push surf, push srcrect, push 0x10 ; stack top = this
        mu.mem_write(esp,struct.pack('<6I',this,L,T,0x73100,src,0x10))
        mu.reg_write(UC_X86_REG_ESP,esp); mu.reg_write(UC_X86_REG_ECX,vt); mu.reg_write(UC_X86_REG_EAX,this)
        for r in (UC_X86_REG_EBX,UC_X86_REG_ESI,UC_X86_REG_EDI,UC_X86_REG_EBP): mu.reg_write(r,0xabcd)
        run(mu,base+f_,ret)
        exp=(OX+((L*S16)>>16),OY+((T*S16)>>16),OX+((R*S16+0xffff)>>16),OY+((B*S16+0xffff)>>16))
        a=cap['args']
        good=cap['dest']==exp and a[0]==this and a[2]==0x73100 and a[3]==src and a[4]==0x01000000 and a[5]==0
        if not good or mu.reg_read(UC_X86_REG_ESP)!=esp+24 or mu.reg_read(UC_X86_REG_EBX)!=0xabcd or mu.reg_read(UC_X86_REG_EDI)!=0xabcd:
            ok=False; print('FAST FAIL',cap,exp,hex(mu.reg_read(UC_X86_REG_ESP)),hex(esp+24))
    mu.hook_del(h)
    return ok
if __name__=='__main__':
    sys.path.insert(0,'/tmp/w/gen')
