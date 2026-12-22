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
#endif
