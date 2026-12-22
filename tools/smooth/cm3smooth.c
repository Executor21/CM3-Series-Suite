/*
 * cm3smooth.dll (own code, part of CM3 Series Suite): "Smooth Scaling" for the Resolution patch.
 * The patched game calls SmoothBlt() in place of the DirectDraw Blt that stretches its 800x600 picture to the window.
 * SmoothBlt reads the picture, stretches it with a bilinear filter and draws it with GDI. When anything is not as
 * expected it hands the call to the real Blt, so the game still shows its picture.
 * Built with clang (freestanding, no C library): see build.sh.
 */
#include "core.h"
typedef void *HANDLE; typedef long HRESULT; typedef unsigned long DWORD; typedef int BOOL;
typedef struct { long left, top, right, bottom; } RECT;
typedef struct { long x, y; } POINT;
typedef struct { u32 size, w, h; u16 planes, bits; u32 comp, sizeImage; long xppm, yppm; u32 used, important; } BMIH;

__declspec(dllimport) void *__stdcall VirtualAlloc(void *, u32, u32, u32);
__declspec(dllimport) BOOL __stdcall VirtualFree(void *, u32, u32);
__declspec(dllimport) HANDLE __stdcall GetActiveWindow(void);
__declspec(dllimport) HANDLE __stdcall GetDC(HANDLE);
__declspec(dllimport) int __stdcall ReleaseDC(HANDLE, HANDLE);
__declspec(dllimport) BOOL __stdcall ClientToScreen(HANDLE, POINT *);
__declspec(dllimport) BOOL __stdcall IsIconic(HANDLE);
__declspec(dllimport) long __stdcall GetWindowLongA(HANDLE, int);
__declspec(dllimport) int __stdcall SetDIBitsToDevice(HANDLE, int, int, u32, u32, int, int, u32, u32, const void *, const void *, u32);

typedef HRESULT(__stdcall *BltFn)(void *, RECT *, void *, RECT *, DWORD, void *);
typedef HRESULT(__stdcall *LockFn)(void *, RECT *, void *, DWORD, HANDLE);
typedef HRESULT(__stdcall *UnlockFn)(void *, void *);
typedef HRESULT(__stdcall *GetDCFn)(void *, HANDLE *);
typedef HRESULT(__stdcall *RelDCFn)(void *, HANDLE);

static u32 *g_out; static u32 g_outCap; static int *g_idx; static int g_idxCap;

static HRESULT real_blt(void *dst, RECT *dr, void *src, RECT *sr, DWORD flags, void *fx) {
  void **vt = *(void ***)dst; return ((BltFn)vt[5])(dst, dr, src, sr, flags, fx);
}

static HRESULT __stdcall do_smooth(void *dst, RECT *dr, void *src, RECT *sr, DWORD flags, void *fx, int *done) {
  *done = 0;
  if (!dr || !sr) return 0;
  int dw = dr->right - dr->left, dh = dr->bottom - dr->top, sw = sr->right - sr->left, sh = sr->bottom - sr->top;
  if (dw < 1 || dh < 1 || sw < 1 || sh < 1 || dw > 8192 || dh > 8192) return 0;
  HANDLE hw = GetActiveWindow(); if (!hw || IsIconic(hw)) return 0;
  /* the source surface */
  struct { u32 words[27]; } desc; u32 *d = desc.words; for (int i = 0; i < 27; i++) d[i] = 0; d[0] = 108;
  void **svt = *(void ***)src;
  if (((LockFn)svt[25])(src, 0, d, 1 | 0x10, 0) != 0) return 0; /* DDLOCK_WAIT | DDLOCK_READONLY */
  u32 W = d[3], H = d[2], pitch = d[4]; u8 *surf = (u8 *)d[9]; u32 bits = d[21], gmask = d[23];
  int ok = surf && (bits == 16 || bits == 32) && W >= 2 && H >= 2 && sr->left >= 0 && sr->top >= 0 && sr->right <= (long)W && sr->bottom <= (long)H;
  if (ok) {
    u32 need = (u32)dw * (u32)dh * 4;
    if (need > g_outCap) { if (g_out) VirtualFree(g_out, 0, 0x8000); g_out = (u32 *)VirtualAlloc(0, need, 0x3000, 4); g_outCap = g_out ? need : 0; }
    if ((int)(dw * 2) > g_idxCap) { if (g_idx) VirtualFree(g_idx, 0, 0x8000); g_idx = (int *)VirtualAlloc(0, (u32)dw * 8, 0x3000, 4); g_idxCap = g_idx ? dw * 2 : 0; }
    if (g_out && g_idx) smooth_scale(surf, (int)pitch, (int)bits, gmask, (int)W, (int)H, sr->left, sr->top, sw, sh, g_out, dw, dh, g_idx, g_idx + dw);
    else ok = 0;
  }
  ((UnlockFn)svt[32])(src, (void *)d[9]);
  if (!ok) return 0;
  /* draw */
  BMIH bi; bi.size = 40; bi.w = (u32)dw; bi.h = (u32)(-dh); bi.planes = 1; bi.bits = 32; bi.comp = 0; bi.sizeImage = 0; bi.xppm = bi.yppm = 0; bi.used = bi.important = 0;
  int windowed = (GetWindowLongA(hw, -16) & 0xC00000) != 0; /* GWL_STYLE & WS_CAPTION */
  if (windowed) {
    HANDLE dc = GetDC(hw); if (!dc) return 0;
    POINT p = {0, 0}; ClientToScreen(hw, &p);
    int n = SetDIBitsToDevice(dc, dr->left - p.x, dr->top - p.y, (u32)dw, (u32)dh, 0, 0, 0, (u32)dh, g_out, &bi, 0);
    ReleaseDC(hw, dc); if (!n) return 0;
  } else {
    void **dvt = *(void ***)dst; HANDLE dc = 0;
    if (((GetDCFn)dvt[17])(dst, &dc) != 0 || !dc) return 0;
    int n = SetDIBitsToDevice(dc, dr->left, dr->top, (u32)dw, (u32)dh, 0, 0, 0, (u32)dh, g_out, &bi, 0);
    ((RelDCFn)dvt[26])(dst, dc); if (!n) return 0;
  }
  *done = 1; return 0;
}

__declspec(dllexport) HRESULT __stdcall SmoothBlt(void *dst, RECT *dr, void *src, RECT *sr, DWORD flags, void *fx) {
  int done = 0; HRESULT r = do_smooth(dst, dr, src, sr, flags, fx, &done);
  if (done) return r;
  return real_blt(dst, dr, src, sr, flags, fx);
}
