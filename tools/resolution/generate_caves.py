import json,struct
from keystone import Ks,KS_ARCH_X86,KS_MODE_32
ks=Ks(KS_ARCH_X86,KS_MODE_32)
P={n:0x7A7A7A00+i+1 for i,n in enumerate(['OX','OY','S','INV','W','H','RET','X','Y','HW','G','W0','H0','SM','N1','N2','LLA','GPA'])}
def asm(src,orig=None):
    """assemble; sentinels replaced by name later. 'ORIG' marker line = place for the original bytes (as 'int3' x n)."""
    for n,v in P.items(): src=src.replace('{'+n+'}',hex(v))
    enc,_=ks.asm(src)
    b=bytes(enc)
    pos={}
    for n,v in P.items():
        s=struct.pack('<I',v); i=0; lst=[]
        while True:
            i=b.find(s,i)
            if i<0:break
            lst.append(i); i+=4
        if lst: pos[n]=lst
    return b,pos
out={}
SRC={}
def add(name,src):
    SRC[name]=src
    b,pos=asm(src); out[name]={'hex':b.hex(),'params':pos}
# mark original bytes with 'ORIG' : handled by splitting source at ';ORIG'
def addsplit(name,src):
    pre,post=src.split(';ORIG')
    b1,p1=asm(pre);b2,p2=asm(post)
    out[name]={'pre':b1.hex(),'post':b2.hex(),'ppre':p1,'ppost':p2}

# Win1: real size for window creation, then the original `mov edx,[G]`
addsplit('win1','''mov ebx,{W}
mov ebp,{H}
;ORIG
push {RET}
ret''')
addsplit('win2','''mov ebx,{W0}
mov ebp,{H0}
;ORIG
push {RET}
ret''')
addsplit('togend','''mov ebx,{W0}
mov ebp,{H0}
;ORIG
push {RET}
ret''')
add('fsmode','''push 0x10
push {H}
push {W}
mov ecx,[eax]
push {RET}
ret''')
add('brush','''mov dword ptr [esp+0x34],9
mov dword ptr [esp+0x38],edi
push {RET}
ret''')
# windowed present: replaces `call [edx+0x14]; mov edi,[esp+0x40]; mov ebx,[esp+0x34]`
add('blt','''push esi
push edi
push eax
push ecx
mov esi,[esp+0x14]
mov edi,[esp+0x1c]
mov eax,[esi]
sub eax,[edi]
push eax
mov eax,[esi+4]
sub eax,[edi+4]
push eax
mov eax,[edi]
imul eax,eax,{S}
shr eax,16
add eax,{OX}
add eax,[esp+4]
mov [esi],eax
mov eax,[edi+4]
imul eax,eax,{S}
shr eax,16
add eax,{OY}
add eax,[esp]
mov [esi+4],eax
mov eax,[esi+8]
sub eax,[esp+4]
imul eax,eax,{S}
add eax,0xffff
shr eax,16
add eax,{OX}
add eax,[esp+4]
mov [esi+8],eax
mov eax,[esi+12]
sub eax,[esp]
imul eax,eax,{S}
add eax,0xffff
shr eax,16
add eax,{OY}
add eax,[esp]
mov [esi+12],eax
add esp,8
pop ecx
pop eax
pop edi
pop esi
call dword ptr [edx+0x14]
mov edi,[esp+0x40]
mov ebx,[esp+0x34]
push {RET}
ret''')
# fullscreen present: replaces `call [ecx+0x1c]; jmp X`
add('bltfast','''mov eax,[esp+0x10]
mov edx,[eax+12]
imul edx,edx,{S}
add edx,0xffff
shr edx,16
add edx,{OY}
push edx
mov edx,[eax+8]
imul edx,edx,{S}
add edx,0xffff
shr edx,16
add edx,{OX}
push edx
mov edx,[eax+4]
imul edx,edx,{S}
shr edx,16
add edx,{OY}
push edx
mov edx,[eax]
imul edx,edx,{S}
shr edx,16
add edx,{OX}
push edx
mov edx,esp
push 0
push 0x1000000
push dword ptr [esp+0x28]
push dword ptr [esp+0x28]
push edx
push dword ptr [esp+0x24]
mov ecx,[esp]
mov ecx,[ecx]
call dword ptr [ecx+0x14]
add esp,0x28
push {RET}
ret''')
# mouse: `mov eax,[esp+DISP]` is copied by JS (7 bytes) in front: part 1 = orig 7 bytes, then this
add('mouse','''movsx edx,ax
sar eax,16
sub edx,{OX}
jns l1
xor edx,edx
l1:
imul edx,edx,{INV}
shr edx,16
cmp edx,799
jbe l2
mov edx,799
l2:
sub eax,{OY}
jns l3
xor eax,eax
l3:
imul eax,eax,{INV}
shr eax,16
cmp eax,599
jbe l4
mov eax,599
l4:
mov [{X}],edx
mov [{Y}],eax
push {RET}
ret''')
# Smooth Scaling: the same two caves, but the final Blt goes through cm3smooth.dll (loaded the first time; if it is not there the game's own Blt is used)
def smooth_call(reg):
    return f'''mov eax,[{{SM}}]
cmp eax,1
je orig
test eax,eax
jnz go
push {reg}
push {{N1}}
call dword ptr [{{LLA}}]
pop {reg}
test eax,eax
jz fail
push {reg}
push {{N2}}
push eax
call dword ptr [{{GPA}}]
pop {reg}
test eax,eax
jz fail
mov [{{SM}}],eax
jmp go
fail:
mov dword ptr [{{SM}}],1
orig:
call dword ptr [{reg}+0x14]
jmp done
go:
call eax
done:
'''
for nm,reg in (('blt','edx'),('bltfast','ecx')):
    src=SRC[nm]
    old='call dword ptr [%s+0x14]\n'%reg if nm=='blt' else 'call dword ptr [ecx+0x14]\n'
    assert old in src
    add(nm+'_s',src.replace(old,smooth_call(reg),1))
json.dump(out,open('/tmp/w/gen/caves.json','w'),indent=1)
for k,v in out.items(): print(k,len(v.get('hex','')) //2 if 'hex' in v else (len(v['pre'])//2,len(v['post'])//2), v.get('params') or (v['ppre'],v['ppost']))
