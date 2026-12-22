#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "core.h"
static void *blk[12]; static u32 cap[12];
static void *core_alloc(u32 b, int s) { if (b > cap[s]) { free(blk[s]); blk[s] = malloc(b); cap[s] = b; } return blk[s]; }
int main(void) {
  int W = 80, H = 60, bad = 0; u16 *s = malloc(W * H * 2);
  for (int f = 0; f < 6; f++) {
    for (int i = 0; i < W * H; i++) s[i] = 0xf800;
    int dw = 128, dh = 96; u32 *o = malloc(dw * dh * 4); int xi[256], xw[256];
    scale_with(f, (u8 *)s, W * 2, 16, 0x07e0, W, H, 0, 0, W, H, o, dw, dh, xi, xw);
    int flat = 1; for (int i = 0; i < dw * dh; i++) if ((o[i] & 0xffffff) != 0xff0000 && (o[i] & 0xffffff) != 0xf80000) flat = 0;
    /* a vertical edge: left half black, right half white: output must stay monotone enough and reach both ends */
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) s[y * W + x] = x < W / 2 ? 0 : 0xffff;
    scale_with(f, (u8 *)s, W * 2, 16, 0x07e0, W, H, 0, 0, W, H, o, dw, dh, xi, xw);
    u32 a = o[5 * dw + 2] & 255, b = o[5 * dw + dw - 3] & 255;
    /* sub-rectangle and downscale must not crash */
    scale_with(f, (u8 *)s, W * 2, 16, 0x07e0, W, H, 10, 8, 40, 30, o, 32, 24, xi, xw);
    scale_with(f, (u8 *)s, W * 2, 16, 0x07e0, W, H, 0, 0, W, H, o, 60, 40, xi, xw);
    printf("filter %d: flat=%d left=%u right=%u\n", f, flat, a, b);
    if (!flat || a > 3 || b < 252) bad++;
  }
  printf(bad ? "FAIL\n" : "ALL OK\n"); return bad;
}
