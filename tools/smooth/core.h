/* Pixel work of Smooth Scaling (own code): no Windows calls in here, so it can be tested on any computer. */
#ifndef CM3SMOOTH_CORE_H
#define CM3SMOOTH_CORE_H
typedef unsigned int u32;
typedef unsigned short u16;
typedef unsigned char u8;

/* One pixel of the game's surface as 0x00RRGGBB. bits = 16 (565 or 555 by the green mask) or 32. */
static inline u32 px_to_rgb(const u8 *row, int x, int bits, u32 gmask) {
  if (bits == 32) { return *(const u32 *)(row + x * 4) & 0xffffff; }
  u32 v = *(const u16 *)(row + x * 2), r, g, b;
  if (gmask == 0x03e0) { r = (v >> 10) & 31; g = (v >> 5) & 31; b = v & 31; r = (r << 3) | (r >> 2); g = (g << 3) | (g >> 2); b = (b << 3) | (b >> 2); }
  else { r = (v >> 11) & 31; g = (v >> 5) & 63; b = v & 31; r = (r << 3) | (r >> 2); g = (g << 2) | (g >> 4); b = (b << 3) | (b >> 2); }
  return (r << 16) | (g << 8) | b;
}

/*
 * Bilinear stretch of the source rectangle (sl,st,sw,sh) of a surface (width W, height H, pitch bytes) into
 * out (dw x dh, 32 bit, no padding). Samples outside the surface are clamped to its edge.
 * xi/xw: scratch arrays with dw entries each (index and weight 0..256 of the pixel on the right).
 */
static void smooth_scale(const u8 *surf, int pitch, int bits, u32 gmask, int W, int H,
                         int sl, int st, int sw, int sh, u32 *out, int dw, int dh, int *xi, int *xw) {
  u32 stepx = ((u32)sw << 16) / (u32)dw, stepy = ((u32)sh << 16) / (u32)dh;
  for (int x = 0; x < dw; x++) {
    int pos = (int)(stepx * (u32)x + stepx / 2) - 32768 + (sl << 16);
    if (pos < 0) pos = 0;
    if (pos > ((W - 1) << 16)) pos = (W - 1) << 16;
    xi[x] = pos >> 16; xw[x] = (pos & 0xffff) >> 8;
  }
  for (int y = 0; y < dh; y++) {
    int pos = (int)(stepy * (u32)y + stepy / 2) - 32768 + (st << 16);
    if (pos < 0) pos = 0;
    if (pos > ((H - 1) << 16)) pos = (H - 1) << 16;
    int y0 = pos >> 16, y1 = y0 + 1 < H ? y0 + 1 : y0, wy = (pos & 0xffff) >> 8;
    const u8 *r0 = surf + (long)y0 * pitch, *r1 = surf + (long)y1 * pitch;
    u32 *o = out + (long)y * dw;
    for (int x = 0; x < dw; x++) {
      int x0 = xi[x], x1 = x0 + 1 < W ? x0 + 1 : x0, wx = xw[x];
      u32 a = px_to_rgb(r0, x0, bits, gmask), b = px_to_rgb(r0, x1, bits, gmask);
      u32 c = px_to_rgb(r1, x0, bits, gmask), d = px_to_rgb(r1, x1, bits, gmask);
      u32 res = 0;
      for (int sh2 = 0; sh2 < 24; sh2 += 8) {
        u32 pa = (a >> sh2) & 255, pb = (b >> sh2) & 255, pc = (c >> sh2) & 255, pd = (d >> sh2) & 255;
        u32 top = pa * (256 - wx) + pb * wx, bot = pc * (256 - wx) + pd * wx;
        u32 v = (top * (256 - wy) + bot * wy) >> 16;
        res |= (v > 255 ? 255 : v) << sh2;
      }
      o[x] = res;
    }
  }
}

#include "filters_tab.h"
/* The caller gives the scratch memory: core_alloc(bytes, slot) returns a block of at least that size, kept for the slot. */
static void *core_alloc(u32 bytes, int slot);

/* Separable bicubic (ntap 4) or Lanczos3 (ntap 6) stretch; the picture must be enlarged in both directions. */
static void kern_weights(int *idx0, short *wt, int n, int ntap, int lanczos, u32 step, int srcN, int base) {
  for (int x = 0; x < n; x++) {
    int pos = (int)(step * (u32)x + step / 2) - 32768 + (base << 16);
    if (pos < 0) pos = 0;
    if (pos > ((srcN - 1) << 16)) pos = (srcN - 1) << 16;
    int i0 = pos >> 16, fr = pos & 0xffff, half = ntap / 2, sum = 0, lim = lanczos ? 768 : 512;
    idx0[x] = i0 - (half - 1);
    for (int k = -(half - 1); k <= half; k++) {
      int d = k * 65536 - fr; if (d < 0) d = -d;
      int ti = d >> 8; int w = ti >= lim ? 0 : (lanczos ? TAB_LANCZOS[ti] : TAB_CUBIC[ti]);
      wt[x * ntap + (k + half - 1)] = (short)w; sum += w;
    }
    wt[x * ntap + (half - 1)] += (short)(16384 - sum);
  }
}
static void kern_scale(const u8 *surf, int pitch, int bits, u32 gmask, int W, int H,
                       int sl, int st, int sw, int sh, u32 *out, int dw, int dh, int lanczos) {
  int ntap = lanczos ? 6 : 4, half = ntap / 2;
  int r0 = st - half; if (r0 < 0) r0 = 0;
  int r1 = st + sh + half + 1; if (r1 > H) r1 = H;
  int rows = r1 - r0;
  int *xi = (int *)core_alloc((u32)dw * 8, 1), *yi = xi + dw;
  short *xw = (short *)core_alloc((u32)dw * ntap * 2, 2), *yw = (short *)core_alloc((u32)dh * ntap * 2, 3);
  int *yi2 = (int *)core_alloc((u32)dh * 4, 4);
  u32 *rowrgb = (u32 *)core_alloc((u32)W * 4, 5);
  short *mid = (short *)core_alloc((u32)rows * (u32)dw * 6, 6);
  if (!xi || !xw || !yw || !yi2 || !rowrgb || !mid) return;
  u32 stepx = ((u32)sw << 16) / (u32)dw, stepy = ((u32)sh << 16) / (u32)dh;
  kern_weights(xi, xw, dw, ntap, lanczos, stepx, W, sl);
  kern_weights(yi2, yw, dh, ntap, lanczos, stepy, H, st);
  for (int r = 0; r < rows; r++) {
    const u8 *row = surf + (long)(r0 + r) * pitch;
    for (int x = 0; x < W; x++) rowrgb[x] = px_to_rgb(row, x, bits, gmask);
    short *m = mid + (long)r * dw * 3;
    for (int x = 0; x < dw; x++) {
      int a0 = 0, a1 = 0, a2 = 0;
      for (int k = 0; k < ntap; k++) {
        int ix = xi[x] + k; if (ix < 0) ix = 0; if (ix > W - 1) ix = W - 1;
        u32 p = rowrgb[ix]; int w = xw[x * ntap + k];
        a0 += (int)(p & 255) * w; a1 += (int)((p >> 8) & 255) * w; a2 += (int)((p >> 16) & 255) * w;
      }
      a0 >>= 10; a1 >>= 10; a2 >>= 10;
      if (a0 < 0) a0 = 0; if (a1 < 0) a1 = 0; if (a2 < 0) a2 = 0;
      if (a0 > 4080) a0 = 4080; if (a1 > 4080) a1 = 4080; if (a2 > 4080) a2 = 4080;
      m[x * 3] = (short)a0; m[x * 3 + 1] = (short)a1; m[x * 3 + 2] = (short)a2;
    }
  }
  (void)yi;
  for (int y = 0; y < dh; y++) {
    u32 *o = out + (long)y * dw;
    int rr[6];
    for (int k = 0; k < ntap; k++) { int r = yi2[y] + k; if (r < r0) r = r0; if (r > r1 - 1) r = r1 - 1; rr[k] = r - r0; }
    for (int x = 0; x < dw; x++) {
      int a0 = 0, a1 = 0, a2 = 0;
      for (int k = 0; k < ntap; k++) {
        const short *m = mid + ((long)rr[k] * dw + x) * 3; int w = yw[y * ntap + k];
        a0 += m[0] * w; a1 += m[1] * w; a2 += m[2] * w;
      }
      a0 = (a0 + (1 << 17)) >> 18; a1 = (a1 + (1 << 17)) >> 18; a2 = (a2 + (1 << 17)) >> 18;
      if (a0 < 0) a0 = 0; if (a1 < 0) a1 = 0; if (a2 < 0) a2 = 0;
      if (a0 > 255) a0 = 255; if (a1 > 255) a1 = 255; if (a2 > 255) a2 = 255;
      o[x] = (u32)a0 | ((u32)a1 << 8) | ((u32)a2 << 16);
    }
  }
}

/* 3x3-cross sharpening of a finished 0x00RRGGBB picture (in place). */
static void sharpen(u32 *img, int w, int h) {
  u32 *prev = (u32 *)core_alloc((u32)w * 4, 7), *cur = (u32 *)core_alloc((u32)w * 4, 8);
  if (!prev || !cur) return;
  for (int x = 0; x < w; x++) prev[x] = img[x];
  for (int y = 0; y < h; y++) {
    u32 *row = img + (long)y * w; const u32 *down = y + 1 < h ? row + w : row;
    for (int x = 0; x < w; x++) cur[x] = row[x];
    for (int x = 0; x < w; x++) {
      u32 c = cur[x], l = cur[x > 0 ? x - 1 : x], r = cur[x + 1 < w ? x + 1 : x], u = prev[x], d = down[x], res = 0;
      for (int sh2 = 0; sh2 < 24; sh2 += 8) {
        int cv = (int)((c >> sh2) & 255), sum = (int)((l >> sh2) & 255) + (int)((r >> sh2) & 255) + (int)((u >> sh2) & 255) + (int)((d >> sh2) & 255);
        int v = cv + (((cv * 4 - sum) * 5) >> 5);
        if (v < 0) v = 0; if (v > 255) v = 255;
        res |= (u32)v << sh2;
      }
      row[x] = res;
    }
    for (int x = 0; x < w; x++) prev[x] = cur[x];
  }
}

/* The region (sl,st,sw,sh) as a 32 bit picture n times as big. n == 1 copies; edge != 0 does Scale2x (n must be 2), else repeats pixels. */
static u32 *prescale(const u8 *surf, int pitch, int bits, u32 gmask, int sl, int st, int sw, int sh, int n, int edge) {
  u32 *src = (u32 *)core_alloc((u32)sw * (u32)sh * 4, 9), *big = (u32 *)core_alloc((u32)sw * (u32)sh * (u32)n * (u32)n * 4, 10);
  if (!src || !big) return 0;
  for (int y = 0; y < sh; y++) for (int x = 0; x < sw; x++) src[y * sw + x] = px_to_rgb(surf + (long)(st + y) * pitch, sl + x, bits, gmask);
  int bw = sw * n;
  for (int y = 0; y < sh; y++) for (int x = 0; x < sw; x++) {
    u32 P = src[y * sw + x];
    if (edge) {
      u32 A = src[(y > 0 ? y - 1 : y) * sw + x], D = src[(y + 1 < sh ? y + 1 : y) * sw + x];
      u32 C = src[y * sw + (x > 0 ? x - 1 : x)], B = src[y * sw + (x + 1 < sw ? x + 1 : x)];
      u32 *o = big + (long)(y * 2) * bw + x * 2;
      o[0] = (C == A && C != D && A != B) ? A : P;
      o[1] = (A == B && A != C && B != D) ? B : P;
      o[bw] = (D == C && D != B && C != A) ? C : P;
      o[bw + 1] = (B == D && B != A && D != C) ? D : P;
    } else {
      for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) big[(long)(y * n + j) * bw + x * n + i] = P;
    }
  }
  return big;
}

/* filter: 0 bilinear, 1 bicubic, 2 Lanczos, 3 bilinear + sharpen, 4 Scale2x edge smoothing, 5 sharp bilinear (integer pixels).
 * The ones that need an enlargement fall back to bilinear when the picture is made smaller. */
static void scale_with(int filter, const u8 *surf, int pitch, int bits, u32 gmask, int W, int H,
                       int sl, int st, int sw, int sh, u32 *out, int dw, int dh, int *xi, int *xw) {
  int up = dw >= sw && dh >= sh && !(dw == sw && dh == sh);
  if (filter < 0 || filter > 5 || !up) filter = 0;
  if (filter == 1 || filter == 2) { kern_scale(surf, pitch, bits, gmask, W, H, sl, st, sw, sh, out, dw, dh, filter == 2); return; }
  if (filter == 4 || filter == 5) {
    int n = 2;
    if (filter == 5) { n = (dw + sw - 1) / sw; int n2 = (dh + sh - 1) / sh; if (n2 > n) n = n2; if (n > 4) n = 4; }
    if (n >= 2) {
      u32 *big = prescale(surf, pitch, bits, gmask, sl, st, sw, sh, n, filter == 4);
      if (big) { smooth_scale((const u8 *)big, sw * n * 4, 32, 0, sw * n, sh * n, 0, 0, sw * n, sh * n, out, dw, dh, xi, xw); return; }
    }
  }
  smooth_scale(surf, pitch, bits, gmask, W, H, sl, st, sw, sh, out, dw, dh, xi, xw);
  if (filter == 3) sharpen(out, dw, dh);
}
#endif
