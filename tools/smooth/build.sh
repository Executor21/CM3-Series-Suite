#!/bin/sh
# Builds cm3smooth.dll (32 bit Windows) with clang + lld on Linux; needs clang, lld, llvm-dlltool.
set -e
cd "$(dirname "$0")"; mkdir -p build
printf 'LIBRARY kernel32.dll\nEXPORTS\n VirtualAlloc@16\n VirtualFree@12\n GetModuleHandleA@4\n GetProcAddress@8\n' > build/kernel32.def
printf 'LIBRARY user32.dll\nEXPORTS\n GetActiveWindow@0\n GetDC@4\n ReleaseDC@8\n ClientToScreen@8\n IsIconic@4\n GetWindowLongA@8\n' > build/user32.def
printf 'LIBRARY gdi32.dll\nEXPORTS\n SetDIBitsToDevice@48\n' > build/gdi32.def
for l in kernel32 user32 gdi32; do llvm-dlltool -m i386 -k -d build/$l.def -l build/$l.lib; done
clang --target=i686-pc-windows-msvc -march=i586 -O2 -ffreestanding -fno-builtin -fno-stack-protector -mno-sse -c cm3smooth.c -o build/cm3smooth.obj
lld-link /dll /nodefaultlib /noentry /subsystem:windows /out:build/cm3smooth.dll /export:SmoothBlt build/cm3smooth.obj build/kernel32.lib build/user32.lib build/gdi32.lib /merge:.rdata=.text /filealign:512 /opt:ref
ls -l build/cm3smooth.dll
