#!/bin/sh
# Builds cm3text.dll (32 bit Windows) with mingw-w64 (apt install gcc-mingw-w64-i686).
set -e
cd "$(dirname "$0")"
i686-w64-mingw32-gcc -O2 -Wall -Wextra -mmmx -shared -static-libgcc -o cm3text.dll cm3text.c -lgdi32 -luser32 -Wl,--kill-at -Wl,--enable-stdcall-fixup
i686-w64-mingw32-strip cm3text.dll
ls -l cm3text.dll
