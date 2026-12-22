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

__declspec(dllimport) HANDLE __stdcall GetModuleHandleA(const char *);
__declspec(dllimport) void *__stdcall GetProcAddress(HANDLE, const char *);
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

/* Optional hooks of cm3text.dll (Modern Text, written in another part of this project). They are looked up each time until
 * the dll is loaded; when it is not there nothing is called. */
typedef int(__stdcall *BeginFn)(void *);
typedef int(__stdcall *BeginRectFn)(void *, const RECT *);
typedef u32 *(__stdcall *GetBufFn)(int, int);
typedef void(__stdcall *DrawFn)(int, int);
typedef void(__stdcall *EndFn)(void *);
static BeginRectFn t_beginrect; static BeginFn t_begin; static GetBufFn t_buf; static DrawFn t_draw; static EndFn t_end;
static void find_text(void) {
  if (t_begin && t_buf && t_draw && t_end) return;
  HANDLE m = GetModuleHandleA("cm3text.dll"); if (!m) return;
  BeginFn b = (BeginFn)GetProcAddress(m, "CmtBeginStretch"); GetBufFn g = (GetBufFn)GetProcAddress(m, "CmtGetBuffer");
  DrawFn d = (DrawFn)GetProcAddress(m, "CmtDrawText"); EndFn e = (EndFn)GetProcAddress(m, "CmtEndStretch");
  if (b && g && d && e) { t_beginrect = (BeginRectFn)GetProcAddress(m, "CmtBeginStretchRect"); t_begin = b; t_buf = g; t_draw = d; t_end = e; }
}

/* The patcher writes the chosen filter digit into this text inside the dll file (see main.js). */
static volatile char g_cfg[] = "CM3FILTER=0";
static void *g_blk[12]; static u32 g_blkCap[12];
static void *core_alloc(u32 bytes, int slot) {
  if (bytes > g_blkCap[slot]) {
    if (g_blk[slot]) VirtualFree(g_blk[slot], 0, 0x8000);
    g_blk[slot] = VirtualAlloc(0, bytes, 0x3000, 4); g_blkCap[slot] = g_blk[slot] ? bytes : 0;
  }
  return g_blk[slot];
}
static u32 *g_draw;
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
  find_text();
  int began = t_begin ? (t_beginrect ? t_beginrect(src, sr) : t_begin(src)) : 0;
  if (((LockFn)svt[25])(src, 0, d, 1 | 0x10, 0) != 0) { if (began) t_end(src); return 0; } /* DDLOCK_WAIT | DDLOCK_READONLY */
  u32 W = d[3], H = d[2], pitch = d[4]; u8 *surf = (u8 *)d[9]; u32 bits = d[21], gmask = d[23];
  int ok = surf && (bits == 16 || bits == 32) && W >= 2 && H >= 2 && sr->left >= 0 && sr->top >= 0 && sr->right <= (long)W && sr->bottom <= (long)H;
  if (ok) {
    u32 need = (u32)dw * (u32)dh * 4;
    if (need > g_outCap) { if (g_out) VirtualFree(g_out, 0, 0x8000); g_out = (u32 *)VirtualAlloc(0, need, 0x3000, 4); g_outCap = g_out ? need : 0; }
    if ((int)(dw * 2) > g_idxCap) { if (g_idx) VirtualFree(g_idx, 0, 0x8000); g_idx = (int *)VirtualAlloc(0, (u32)dw * 8, 0x3000, 4); g_idxCap = g_idx ? dw * 2 : 0; }
    u32 *out = g_out;
    if (began) { u32 *tb = t_buf(dw, dh); if (tb) out = tb; else began |= 2; } /* bit 2: the text dll gave no buffer, so no text is drawn */
    if (out && g_idx) {
      scale_with(g_cfg[10] - '0', surf, (int)pitch, (int)bits, gmask, (int)W, (int)H, sr->left, sr->top, sw, sh, out, dw, dh, g_idx, g_idx + dw);
      if (began == 1) t_draw(dw, dh);
      g_draw = out;
    } else ok = 0;
  }
  ((UnlockFn)svt[32])(src, (void *)d[9]);
  if (began) t_end(src);
  if (!ok) return 0;
  /* draw */
  BMIH bi; bi.size = 40; bi.w = (u32)dw; bi.h = (u32)(-dh); bi.planes = 1; bi.bits = 32; bi.comp = 0; bi.sizeImage = 0; bi.xppm = bi.yppm = 0; bi.used = bi.important = 0;
  int windowed = (GetWindowLongA(hw, -16) & 0xC00000) != 0; /* GWL_STYLE & WS_CAPTION */
  if (windowed) {
    HANDLE dc = GetDC(hw); if (!dc) return 0;
    POINT p = {0, 0}; ClientToScreen(hw, &p);
    int n = SetDIBitsToDevice(dc, dr->left - p.x, dr->top - p.y, (u32)dw, (u32)dh, 0, 0, 0, (u32)dh, g_draw, &bi, 0);
    ReleaseDC(hw, dc); if (!n) return 0;
  } else {
    void **dvt = *(void ***)dst; HANDLE dc = 0;
    if (((GetDCFn)dvt[17])(dst, &dc) != 0 || !dc) return 0;
    int n = SetDIBitsToDevice(dc, dr->left, dr->top, (u32)dw, (u32)dh, 0, 0, 0, (u32)dh, g_draw, &bi, 0);
    ((RelDCFn)dvt[26])(dst, dc); if (!n) return 0;
  }
  *done = 1; return 0;
}

__declspec(dllexport) HRESULT __stdcall SmoothBlt(void *dst, RECT *dr, void *src, RECT *sr, DWORD flags, void *fx) {
  int done = 0; HRESULT r = do_smooth(dst, dr, src, sr, flags, fx, &done);
  if (done) return r;
  return real_blt(dst, dr, src, sr, flags, fx);
}
