#!/bin/sh
# Compiles and runs host_test.c: cm3text.c on Linux with a fake DirectDraw surface and a fake GDI.
set -e
cd "$(dirname "$0")"
gcc -g -O1 -Wall -Wno-unused-function -DCM3TEXT_HOST_TEST -o /tmp/cm3text_host_test host_test.c -lm
/tmp/cm3text_host_test
