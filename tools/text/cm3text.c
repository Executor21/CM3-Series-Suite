/*
 * cm3text.dll - Modern Text for Championship Manager 98/99, 99/00 and 00/01 (CM3 Series Suite).
 *
 * Own code, written from scratch. The idea (draw the game's text again with a TrueType font at the real screen
 * resolution, on top of the stretched 800x600 picture) was first used by Scottapotamus in CM3 Utils
 * (https://github.com/scottapotamus/CM3_Patcher); nothing of that program's code is used here.
 *
 * How it works
 *  - The exe is patched (src/patcher-core/modernText.js) so that every call of the game's DrawString routine goes through
 *    CmtPre (before the game draws) and CmtPost (after it has drawn). The game still draws its own soft bitmap text into its
 *    800x600 surface, so all of its bookkeeping keeps working.
 *  - Around every DrawString we keep the surface pixels under the text before the game drew it ("background") and after
 *    ("baked"), together with the text, its font, its colour and the position of every letter.
 *  - The game's picture is shown with IDirectDrawSurface::Blt of the 800x600 surface onto the primary surface. We hook that
 *    method: before the Blt every text whose baked pixels are still on the surface gets its clean background back
 *    (newest first, which also peels off drop shadows in the right order), the Blt stretches the clean picture, then the
 *    text is drawn again with a TrueType font at the real resolution, and finally the soft pixels are put back so the game's
 *    surface is exactly as it was.
 *  - Text that has been painted over no longer matches its baked pixels and is simply not drawn again.
 *
 * The letter positions come from the game's own font tables and its kerning routine, so the layout is the original one.
 */
#ifdef CM3TEXT_HOST_TEST
#include "host_mock.h"      /* tools/text/host_test.c: the same code on Linux with a fake DirectDraw and GDI */
#else
#define WIN32_LEAN_AND_MEAN
#define CINTERFACE
#define COBJMACROS
#include <windows.h>
#include <ddraw.h>
#define EXPORT __declspec(dllexport)
#endif
#ifndef CMT_EMMS
#define CMT_EMMS() __builtin_ia32_emms()
#endif
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

/* ---- what the patched exe hands over (see modernText.js: the block lives in the new section of the exe) ---- */
typedef struct {
  DWORD version;       /* 1 */
  DWORD fontTable;     /* address of the font table: 7 blocks of 0x1404 bytes */
  DWORD surfaceVar;    /* address of the variable that holds the 800x600 surface */
  DWORD primaryVar;    /* address of the variable that holds the primary surface */
  DWORD kernFn;        /* the game's routine for the gap between two letters: int kern(font, text, index), cdecl */
  DWORD postStub;      /* where the exe continues after DrawString returned (calls CmtPost) */
  DWORD reserved[2];
  DWORD pre;           /* out: void __cdecl CmtPre(int* args, DWORD* returnSlot) */
  DWORD post;          /* out: DWORD __cdecl CmtPost(void): the real return address */
} Block;

#define FONTS 7
#define FONT_STRIDE 0x1404
#define SRC_W 800
#define SRC_H 600
#define MAX_ITEMS 900
#define MAX_TEXT 400

typedef int (__cdecl *KernFn)(int font, const char* text, int index);

typedef struct Item {
  int x, y, font;
  WORD colour;
  int len;                 /* characters */
  char text[MAX_TEXT + 1];
  int pen[MAX_TEXT + 2];   /* pen position (game pixels) of every character, pen[len] = end */
  RECT r;                  /* area of the surface the text changed (game pixels, right/bottom exclusive) */
  WORD* bg;                /* the pixels of r before the game drew the text */
  WORD* baked;             /* ... and after */
  int alive;               /* this frame: its baked pixels are on the surface */
} Item;

static Block* g_blk;
static IDirectDrawSurface** g_surfVar;
static IDirectDrawSurface** g_primVar;
static BYTE* g_fonts;
static KernFn g_kern;

static Item* g_items[MAX_ITEMS];
static int g_count;
static Item* g_pending[8];       /* DrawString calls that are in progress (normally 1) */
static int g_pendDepth;
static DWORD g_retStack[8];
static int g_off;                /* switched off (error or not 16 bit) */
static int g_busy;
static int g_hooked;
static int g_debug;
static int g_gameSpacing;      /* 1: every letter at the game's own pen position (ini: spacing=game) */
static int g_quality = ANTIALIASED_QUALITY;
static WCHAR g_face[LF_FACESIZE] = { 'A', 'r', 'i', 'a', 'l', 0 };
static DWORD g_rm, g_gm, g_bmask;   /* pixel format of the surface */
static int g_surfW = SRC_W, g_surfH = SRC_H;
static CRITICAL_SECTION g_cs;

typedef HRESULT (WINAPI *BltFn)(IDirectDrawSurface*, LPRECT, IDirectDrawSurface*, LPRECT, DWORD, LPDDBLTFX);
static BltFn g_origBlt;

static void Log(const char* f, ...) {
  if (!g_debug) return;
  char path[MAX_PATH], buf[512];
  GetModuleFileNameA(NULL, path, MAX_PATH);
  char* s = strrchr(path, '\\'); if (s) *s = 0;
  strcat(path, "\\cm3text.log");
  va_list a; va_start(a, f); vsnprintf(buf, sizeof buf, f, a); va_end(a);
  HANDLE h = CreateFileA(path, FILE_APPEND_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, OPEN_ALWAYS, 0, NULL);
  if (h != INVALID_HANDLE_VALUE) { DWORD n; WriteFile(h, buf, (DWORD)strlen(buf), &n, NULL); WriteFile(h, "\r\n", 2, &n, NULL); CloseHandle(h); }
}

/* ------------------------------------------------------------------ settings (cm3text.ini next to the exe) */
static void ReadIni(void) {
  char path[MAX_PATH], face[LF_FACESIZE];
  GetModuleFileNameA(NULL, path, MAX_PATH);
  char* s = strrchr(path, '\\'); if (s) *s = 0;
  strcat(path, "\\cm3text.ini");
  if (GetPrivateProfileStringA("text", "font", "Arial", face, sizeof face, path))
    MultiByteToWideChar(CP_ACP, 0, face, -1, g_face, LF_FACESIZE);
  g_quality = GetPrivateProfileIntA("text", "cleartype", 0, path) ? CLEARTYPE_QUALITY : ANTIALIASED_QUALITY;
  g_debug = GetPrivateProfileIntA("text", "debug", 0, path);
  g_gameSpacing = GetPrivateProfileIntA("text", "gamespacing", 0, path);
  if (!GetPrivateProfileIntA("text", "enabled", 1, path)) g_off = 1;
}

/* ------------------------------------------------------------------ the game's font tables */
static BYTE* FontBlock(int font) { return g_fonts + (size_t)font * FONT_STRIDE; }
static int FontHeight(int font) { return *(int*)FontBlock(font); }
static int GlyphWidth(int font, int c) { return *(int*)(FontBlock(font) + 4 + c * 20); }   /* the game stores 32 bit values */
static const BYTE* GlyphData(int font, int c) { return (const BYTE*)(DWORD_PTR) * (unsigned*)(FontBlock(font) + 20 + c * 20); }

/* Measured once per font: rows of the capital H in the game's bitmap (top, bottom) -> the baseline and the cap height */
typedef struct { int ready, capTop, capBottom; } BitmapInfo;
static BitmapInfo g_bm[FONTS];

static void MeasureBitmap(int font) {
  BitmapInfo* b = &g_bm[font];
  b->ready = 1;
  int h = FontHeight(font), w = GlyphWidth(font, 'H');
  const BYTE* d = GlyphData(font, 'H');
  b->capTop = h / 5; b->capBottom = h * 3 / 4;
  if (!d || w <= 0 || w > 200 || h <= 0 || h > 100) return;
  int rowBytes = (w + 1) / 2, top = -1, bottom = -1;
  for (int r = 0; r < h; r++) {
    int any = 0;
    for (int c = 0; c < w; c++) { BYTE v = d[r * rowBytes + c / 2]; if (((c & 1) ? v & 15 : v >> 4) > 7) { any = 1; break; } }
    if (any) { if (top < 0) top = r; bottom = r; }
  }
  if (top >= 0) { b->capTop = top; b->capBottom = bottom; }
}

/* ------------------------------------------------------------------ the surface */
static int LockSurface(IDirectDrawSurface* s, DDSURFACEDESC* d, DWORD flags) {
  memset(d, 0, sizeof *d); d->dwSize = sizeof *d;
  if (IDirectDrawSurface_Lock(s, NULL, d, flags, NULL) != DD_OK) return 0;
  if (d->ddpfPixelFormat.dwRGBBitCount != 16) { IDirectDrawSurface_Unlock(s, NULL); g_off = 1; Log("not a 16 bit surface"); return 0; }
  g_rm = d->ddpfPixelFormat.dwRBitMask; g_gm = d->ddpfPixelFormat.dwGBitMask; g_bmask = d->ddpfPixelFormat.dwBBitMask;
  g_surfW = d->dwWidth; g_surfH = d->dwHeight;
  return 1;
}
static void UnlockSurface(IDirectDrawSurface* s) { IDirectDrawSurface_Unlock(s, NULL); }
static WORD* Row(DDSURFACEDESC* d, int y, int x) { return (WORD*)((BYTE*)d->lpSurface + (size_t)y * d->lPitch) + x; }

static WORD* CopyPixels(DDSURFACEDESC* d, const RECT* r) {
  int w = r->right - r->left, h = r->bottom - r->top;
  WORD* p = (WORD*)malloc((size_t)w * h * 2); if (!p) return NULL;
  for (int y = 0; y < h; y++) memcpy(p + y * w, Row(d, r->top + y, r->left), (size_t)w * 2);
  return p;
}

/* ------------------------------------------------------------------ items */
static void FreeItem(Item* it) { if (!it) return; free(it->bg); free(it->baked); free(it); }

static void RemoveAt(int i) { FreeItem(g_items[i]); memmove(&g_items[i], &g_items[i + 1], (size_t)(g_count - i - 1) * sizeof(Item*)); g_count--; }

static void AddItem(Item* it) {
  /* older texts that lie completely under this one are gone from the screen */
  for (int i = g_count - 1; i >= 0; i--) {
    const RECT* o = &g_items[i]->r;
    if (o->left >= it->r.left && o->top >= it->r.top && o->right <= it->r.right && o->bottom <= it->r.bottom) RemoveAt(i);
  }
  while (g_count >= MAX_ITEMS) RemoveAt(0);
  g_items[g_count++] = it;
}

/* ------------------------------------------------------------------ before / after the game's DrawString */
static void InstallBltHook(void);

EXPORT void __cdecl CmtPre(int* a, DWORD* retSlot) {
  CMT_EMMS();
  if (g_off || g_pendDepth >= 8) return;
  IDirectDrawSurface* s = *g_surfVar;
  if (!s) return;
  int font = (short)a[2];
  const char* text = (const char*)(DWORD_PTR)a[4];
  if (font < 0 || font >= FONTS || !text || !*text) return;
  if (!g_hooked) InstallBltHook();

  Item* it = (Item*)calloc(1, sizeof(Item));
  if (!it) return;
  it->x = a[0]; it->y = a[1]; it->font = font; it->colour = (WORD)a[3];
  int len = (int)strlen(text); if (len > MAX_TEXT) len = MAX_TEXT;
  memcpy(it->text, text, len); it->text[len] = 0; it->len = len;

  /* the position of every letter, exactly as the game computes it */
  int pen = it->x;
  for (int j = 0; j < len; j++) {
    unsigned char c = (unsigned char)text[j];
    it->pen[j] = pen;
    if (c == '|') c = ' ';
    if (c < 0x20) continue;
    pen += GlyphWidth(font, c) + g_kern(font, text, j + 1);
  }
  it->pen[len] = pen;

  RECT r = { it->x - 1, it->y - 1, pen + 2, it->y + FontHeight(font) + 1 };
  if (r.left < 0) r.left = 0;
  if (r.top < 0) r.top = 0;
  if (r.right > g_surfW) r.right = g_surfW;
  if (r.bottom > g_surfH) r.bottom = g_surfH;
  if (r.right <= r.left || r.bottom <= r.top) { FreeItem(it); return; }
  it->r = r;

  DDSURFACEDESC d;
  if (!LockSurface(s, &d, DDLOCK_WAIT | DDLOCK_READONLY)) { FreeItem(it); return; }
  it->bg = CopyPixels(&d, &r);
  UnlockSurface(s);
  if (!it->bg) { FreeItem(it); return; }

  g_pending[g_pendDepth] = it;
  g_retStack[g_pendDepth] = *retSlot;
  g_pendDepth++;
  *retSlot = g_blk->postStub;
}

EXPORT DWORD __cdecl CmtPost(void) {
  CMT_EMMS();
  DWORD ret = 0;
  if (g_pendDepth <= 0) { Log("post without pre"); ExitProcess(1); }
  g_pendDepth--;
  Item* it = g_pending[g_pendDepth];
  ret = g_retStack[g_pendDepth];
  IDirectDrawSurface* s = *g_surfVar;
  DDSURFACEDESC d;
  if (!s || !LockSurface(s, &d, DDLOCK_WAIT | DDLOCK_READONLY)) { FreeItem(it); return ret; }
  WORD* now = CopyPixels(&d, &it->r);
  UnlockSurface(s);
  if (!now) { FreeItem(it); return ret; }

  /* the part of the area that the game really changed */
  int w = it->r.right - it->r.left, h = it->r.bottom - it->r.top;
  int x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++)
    if (now[y * w + x] != it->bg[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) { free(now); FreeItem(it); return ret; }

  int nw = x1 - x0 + 1, nh = y1 - y0 + 1;
  WORD* bg = (WORD*)malloc((size_t)nw * nh * 2), *baked = (WORD*)malloc((size_t)nw * nh * 2);
  if (!bg || !baked) { free(bg); free(baked); free(now); FreeItem(it); return ret; }
  for (int y = 0; y < nh; y++) {
    memcpy(bg + y * nw, it->bg + (y0 + y) * w + x0, (size_t)nw * 2);
    memcpy(baked + y * nw, now + (y0 + y) * w + x0, (size_t)nw * 2);
  }
  free(now); free(it->bg);
  it->bg = bg; it->baked = baked;
  it->r.left += x0; it->r.top += y0; it->r.right = it->r.left + nw; it->r.bottom = it->r.top + nh;
  AddItem(it);
  return ret;
}

/* ------------------------------------------------------------------ TrueType fonts */
typedef struct { HFONT f; double scale; int weight; } FontCache;
static FontCache g_fc[FONTS];

static HFONT MakeFont(int em, int width, int weight) {
  return CreateFontW(-em, width, 0, 0, weight, 0, 0, 0, DEFAULT_CHARSET, OUT_TT_PRECIS, CLIP_DEFAULT_PRECIS, g_quality, DEFAULT_PITCH | FF_DONTCARE, g_face);
}

static HFONT GetFont(HDC dc, int font, double scale) {
  FontCache* c = &g_fc[font];
  if (c->f && fabs(c->scale - scale) < 0.002) return c->f;
  if (c->f) { DeleteObject(c->f); c->f = NULL; }
  if (!g_bm[font].ready) MeasureBitmap(font);
  int h = FontHeight(font);
  int weight = h >= 36 ? FW_BOLD : FW_NORMAL;
  double cap = (g_bm[font].capBottom - g_bm[font].capTop + 1) * scale;

  /* the cap height of the chosen face relative to its em size */
  HFONT probe = MakeFont(100, 0, weight);
  HGDIOBJ old = SelectObject(dc, probe);
  GLYPHMETRICS gm; MAT2 m = { {0, 1}, {0, 0}, {0, 0}, {0, 1} };
  double ratio = 0.716;
  if (GetGlyphOutlineW(dc, 'H', GGO_METRICS, &gm, 0, NULL, &m) != GDI_ERROR && gm.gmptGlyphOrigin.y > 10) ratio = gm.gmptGlyphOrigin.y / 100.0;
  SelectObject(dc, old); DeleteObject(probe);

  int em = (int)floor(cap / ratio + 0.5); if (em < 6) em = 6;
  HFONT f = MakeFont(em, 0, weight);

  /* squeeze the letters if they are wider than the game's (the narrow and the condensed fonts) */
  static const char sample[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  double gameW = 0; for (const char* p = sample; *p; p++) gameW += GlyphWidth(font, (unsigned char)*p);
  gameW *= scale;
  old = SelectObject(dc, f);
  SIZE sz; WCHAR ws[64]; int n = MultiByteToWideChar(CP_ACP, 0, sample, -1, ws, 64) - 1;
  TEXTMETRICW tm; GetTextMetricsW(dc, &tm);
  if (GetTextExtentPoint32W(dc, ws, n, &sz) && sz.cx > gameW * 1.01 && gameW > 0) {
    int wdt = (int)floor(tm.tmAveCharWidth * gameW / sz.cx + 0.5); if (wdt < 1) wdt = 1;
    HFONT f2 = MakeFont(em, wdt, weight);
    if (f2) { SelectObject(dc, old); DeleteObject(f); f = f2; old = SelectObject(dc, f); }
  }
  SelectObject(dc, old);
  c->f = f; c->scale = scale; c->weight = weight;
  Log("font %d: height %d em %d scale %.3f", font, h, em, scale);
  return f;
}

static COLORREF ColourOf(WORD v) {
  int r = 0, g = 0, b = 0, sh;
  DWORD m;
  m = g_rm; for (sh = 0; m && !(m & 1); m >>= 1) sh++; r = m ? ((v & g_rm) >> sh) * 255 / m : 0;
  m = g_gm; for (sh = 0; m && !(m & 1); m >>= 1) sh++; g = m ? ((v & g_gm) >> sh) * 255 / m : 0;
  m = g_bmask; for (sh = 0; m && !(m & 1); m >>= 1) sh++; b = m ? ((v & g_bmask) >> sh) * 255 / m : 0;
  return RGB(r, g, b);
}

/* ------------------------------------------------------------------ the stretch */
static int Meets(const Item* it, const RECT* sr) {
  return !sr || (it->r.left < sr->right && it->r.right > sr->left && it->r.top < sr->bottom && it->r.bottom > sr->top);
}

/* lift = 1: the clean background goes back under every text that is on the surface (newest first);
 * lift = 0: the soft pixels go back (oldest first). Only the texts that touch the part of the surface that is stretched. */
static void LiftAndRestore(IDirectDrawSurface* s, int lift, const RECT* sr) {
  DDSURFACEDESC d;
  if (!LockSurface(s, &d, DDLOCK_WAIT)) { if (lift) for (int i = 0; i < g_count; i++) g_items[i]->alive = 0; return; }
  if (lift) {
    for (int i = g_count - 1; i >= 0; i--) {
      Item* it = g_items[i];
      it->alive = 0;
      if (!Meets(it, sr)) continue;
      int w = it->r.right - it->r.left, h = it->r.bottom - it->r.top, same = 1;
      for (int y = 0; y < h && same; y++) if (memcmp(Row(&d, it->r.top + y, it->r.left), it->baked + y * w, (size_t)w * 2)) same = 0;
      it->alive = same;
      if (same) for (int y = 0; y < h; y++) memcpy(Row(&d, it->r.top + y, it->r.left), it->bg + y * w, (size_t)w * 2);
    }
  } else {
    for (int i = 0; i < g_count; i++) {
      Item* it = g_items[i];
      if (!it->alive) continue;
      int w = it->r.right - it->r.left, h = it->r.bottom - it->r.top;
      for (int y = 0; y < h; y++) memcpy(Row(&d, it->r.top + y, it->r.left), it->baked + y * w, (size_t)w * 2);
    }
  }
  UnlockSurface(s);
}

static HWND g_hwnd;
static HWND g_best; static long g_bestArea;
static BOOL CALLBACK FindWin(HWND h, LPARAM lp) {
  (void)lp; DWORD pid = 0;
  GetWindowThreadProcessId(h, &pid);
  if (pid != GetCurrentProcessId() || !IsWindowVisible(h) || GetWindow(h, GW_OWNER)) return TRUE;
  RECT r; if (!GetClientRect(h, &r)) return TRUE;
  long area = (long)(r.right - r.left) * (r.bottom - r.top);
  if (area > g_bestArea) { g_bestArea = area; g_best = h; }
  return TRUE;
}
/* the game's main window: the biggest visible top-level window of this process (a small loading window must not get the text) */
static HWND GameWindow(void) {
  if (g_hwnd && IsWindow(g_hwnd) && IsWindowVisible(g_hwnd)) return g_hwnd;
  g_best = NULL; g_bestArea = 0;
  EnumWindows(FindWin, 0);
  g_hwnd = g_best ? g_best : GetActiveWindow();
  return g_hwnd;
}

/* Draws every alive text onto dc. The part sr of the game's surface (game pixels) was stretched to the rectangle that starts at
 * (ox, oy) in dc and is dw x dh big; nothing is drawn outside that rectangle. */
static void DrawItemsDC(HDC dc, int ox, int oy, int dw, int dh, const RECT* sr) {
  int srcL = sr ? sr->left : 0, srcT = sr ? sr->top : 0, srcW = sr ? sr->right - sr->left : g_surfW, srcH = sr ? sr->bottom - sr->top : g_surfH;
  if (srcW < 1 || srcH < 1) return;
  double sx = (double)dw / srcW, sy = (double)dh / srcH;
  double scale = sx < sy ? sx : sy;
  int saved = SaveDC(dc);
  IntersectClipRect(dc, ox, oy, ox + dw, oy + dh);
  SetBkMode(dc, TRANSPARENT);
  SetTextAlign(dc, TA_LEFT | TA_BASELINE | TA_NOUPDATECP);
  for (int i = 0; i < g_count; i++) {
    Item* it = g_items[i];
    if (!it->alive) continue;
    HFONT f = GetFont(dc, it->font, scale);
    if (!f) continue;
    HGDIOBJ old = SelectObject(dc, f);
    SetTextColor(dc, ColourOf(it->colour));

    /* the letters (the game skips control characters and draws '|' as a space) */
    WCHAR ws[MAX_TEXT + 1]; INT dx[MAX_TEXT + 1]; int n = 0;
    int startPen = it->pen[0];
    for (int j = 0; j < it->len; j++) {
      unsigned char c = (unsigned char)it->text[j];
      if (c < 0x20) continue;
      if (c == '|') c = ' ';
      WCHAR wc; MultiByteToWideChar(1252, 0, (char*)&c, 1, &wc, 1);   /* the game's texts are Windows-1252 whatever the system code page is */
      ws[n] = wc;
      /* the advance of this letter = the distance to the pen of the next letter that is drawn */
      int k = j + 1; while (k < it->len && (unsigned char)it->text[k] < 0x20) k++;
      dx[n] = (int)floor((it->pen[k] - startPen) * sx + 0.5) - (int)floor((it->pen[j] - startPen) * sx + 0.5);
      n++;
    }
    if (n) {
      if (!g_bm[it->font].ready) MeasureBitmap(it->font);
      RECT clip = { ox + (int)floor((it->r.left - 4 - srcL) * sx + 0.5), oy + (int)floor((it->r.top - 2 - srcT) * sy + 0.5),
                    ox + (int)floor((it->r.right + 4 - srcL) * sx + 0.5), oy + (int)floor((it->r.bottom + 2 - srcT) * sy + 0.5) };
      int x = ox + (int)floor((startPen - srcL) * sx + 0.5);
      int base = oy + (int)floor((it->y + g_bm[it->font].capBottom + 1 - srcT) * sy + 0.5);
      /* The game's letters are spaced wider (and unevenly) than a TrueType font: the text keeps its start, the font's own spacing is used,
       * and only a text that would come out wider than the game's is squeezed to the game's letter positions. */
      const INT* useDx = dx;
      if (!g_gameSpacing) {
        SIZE sz; int gameW = (int)floor((it->pen[it->len] - startPen) * sx + 0.5);
        if (GetTextExtentPoint32W(dc, ws, n, &sz) && sz.cx <= gameW) useDx = NULL;
      }
      ExtTextOutW(dc, x, base, ETO_CLIPPED, &clip, ws, n, useDx);
    }
    SelectObject(dc, old);
  }
  RestoreDC(dc, saved);
}

/* Draws the texts straight onto the screen (the DirectDraw Blt has just stretched the picture to dst) */
static void DrawItems(IDirectDrawSurface* primary, const RECT* dst, const RECT* sr) {
  int dw = dst->right - dst->left, dh = dst->bottom - dst->top;
  int sw = sr ? sr->right - sr->left : g_surfW, sh = sr ? sr->bottom - sr->top : g_surfH;
  if (dw == sw && dh == sh) return;                                  /* nothing gained at 800x600 */
  HWND hw = GameWindow();
  HDC dc = NULL; int viaWindow = 0; POINT org = { 0, 0 };
  if (hw && (GetWindowLong(hw, GWL_STYLE) & WS_CAPTION)) {          /* windowed: draw through the window so that other windows clip us */
    dc = GetDC(hw); viaWindow = dc != NULL;
    if (viaWindow) ClientToScreen(hw, &org);
  }
  if (!dc) { if (IDirectDrawSurface_GetDC(primary, &dc) != DD_OK) return; }
  DrawItemsDC(dc, dst->left - org.x, dst->top - org.y, dw, dh, sr);
  if (viaWindow) ReleaseDC(hw, dc); else IDirectDrawSurface_ReleaseDC(primary, dc);
}

static HRESULT WINAPI MyBlt(IDirectDrawSurface* This, LPRECT dst, IDirectDrawSurface* src, LPRECT sr, DWORD fl, LPDDBLTFX fx) {
  if (g_off || g_busy || !dst || !g_count || This != *g_primVar || src != *g_surfVar) return g_origBlt(This, dst, src, sr, fl, fx);
  g_busy = 1;
  RECT s2, d2 = *dst; if (sr) s2 = *sr;
  LiftAndRestore(src, 1, sr ? &s2 : NULL);
  HRESULT hr = g_origBlt(This, dst, src, sr, fl, fx);
  if (g_debug) { int alive = 0; for (int i = 0; i < g_count; i++) alive += g_items[i]->alive; Log("Blt hr=%lx items=%d alive=%d dst=%ld,%ld,%ld,%ld", (long)hr, g_count, alive, d2.left, d2.top, d2.right, d2.bottom); }
  if (hr == DD_OK) DrawItems(This, &d2, sr ? &s2 : NULL);
  LiftAndRestore(src, 0, sr ? &s2 : NULL);
  g_busy = 0;
  return hr;
}

static void InstallBltHook(void) {
  IDirectDrawSurface* p = *g_primVar;
  if (!p) return;
  void** vt = *(void***)p;
  if (vt[5] == (void*)MyBlt) { g_hooked = 1; return; }
  DWORD old;
  if (!VirtualProtect(&vt[5], sizeof(void*), PAGE_READWRITE, &old)) { Log("cannot unprotect vtable"); g_off = 1; return; }
  g_origBlt = (BltFn)vt[5];
  vt[5] = (void*)MyBlt;
  VirtualProtect(&vt[5], sizeof(void*), old, &old);
  g_hooked = 1;
  Log("Blt hooked");
}

/* ------------------------------------------------------------------ for cm3smooth.dll (Smooth Scaling)
 * The smooth stretch does not call the DirectDraw Blt, so it asks us to do the same steps itself, around its own work:
 *   CmtBeginStretch(src)        before it reads the 800x600 surface: the clean backgrounds are put under the texts
 *   CmtBeginStretchRect(src,sr) the same when only the part sr of the surface is stretched (use this one)
 *   CmtGetBuffer(w, h)          a 32 bit top-down buffer (a DIB section) for the stretched picture, or NULL
 *   CmtDrawText(w, h)           the texts are drawn onto the stretched picture in that buffer
 *   CmtEndStretch(src)          after it has read the surface (also when it gives up): the soft pixels go back
 * All of them are optional for the caller and do nothing when the texts are switched off. */
static HDC g_memDC; static HBITMAP g_dib, g_dibOld; static void* g_dibBits; static int g_dibW, g_dibH;
static int g_stretchOpen; static RECT g_stretchSrc; static int g_hasStretchSrc;

static int BeginStretch(IDirectDrawSurface* src, const RECT* sr) {
  if (g_off || g_busy || !g_count || !src || src != *g_surfVar) return 0;
  g_busy = 1; g_stretchOpen = 1;
  g_hasStretchSrc = sr != NULL; if (sr) g_stretchSrc = *sr;
  LiftAndRestore(src, 1, g_hasStretchSrc ? &g_stretchSrc : NULL);
  return 1;
}

/* the whole surface is stretched */
EXPORT int __stdcall CmtBeginStretch(IDirectDrawSurface* src) { return BeginStretch(src, NULL); }
/* a part of the surface (sr, game pixels) is stretched, as with a Blt that has a source rectangle */
EXPORT int __stdcall CmtBeginStretchRect(IDirectDrawSurface* src, const RECT* sr) { return BeginStretch(src, sr); }

EXPORT unsigned* __stdcall CmtGetBuffer(int w, int h) {
  if (!g_stretchOpen || w < 1 || h < 1 || w > 8192 || h > 8192) return NULL;
  if (g_dib && (g_dibW != w || g_dibH != h)) {
    SelectObject(g_memDC, g_dibOld); DeleteObject(g_dib); g_dib = NULL;
  }
  if (!g_dib) {
    if (!g_memDC) g_memDC = CreateCompatibleDC(NULL);
    BITMAPINFO bi; memset(&bi, 0, sizeof bi);
    bi.bmiHeader.biSize = sizeof bi.bmiHeader; bi.bmiHeader.biWidth = w; bi.bmiHeader.biHeight = -h;
    bi.bmiHeader.biPlanes = 1; bi.bmiHeader.biBitCount = 32; bi.bmiHeader.biCompression = BI_RGB;
    g_dib = CreateDIBSection(g_memDC, &bi, DIB_RGB_COLORS, &g_dibBits, NULL, 0);
    if (!g_dib) return NULL;
    g_dibOld = (HBITMAP)SelectObject(g_memDC, g_dib);
    g_dibW = w; g_dibH = h;
  }
  return (unsigned*)g_dibBits;
}

EXPORT void __stdcall CmtDrawText(int w, int h) {
  if (!g_stretchOpen || !g_dib || w != g_dibW || h != g_dibH) return;
  int sw = g_hasStretchSrc ? g_stretchSrc.right - g_stretchSrc.left : g_surfW, sh = g_hasStretchSrc ? g_stretchSrc.bottom - g_stretchSrc.top : g_surfH;
  if (w == sw && h == sh) return;
  GdiFlush();
  DrawItemsDC(g_memDC, 0, 0, w, h, g_hasStretchSrc ? &g_stretchSrc : NULL);
  GdiFlush();
}

EXPORT void __stdcall CmtEndStretch(IDirectDrawSurface* src) {
  if (!g_stretchOpen) return;
  g_stretchOpen = 0;
  if (src) LiftAndRestore(src, 0, g_hasStretchSrc ? &g_stretchSrc : NULL);
  g_busy = 0;
}

/* ------------------------------------------------------------------ entry point */
EXPORT void __cdecl Cm3TextInit(Block* b) {
  InitializeCriticalSection(&g_cs);
  g_blk = b;
  ReadIni();
  g_fonts = (BYTE*)(DWORD_PTR)b->fontTable;
  g_surfVar = (IDirectDrawSurface**)(DWORD_PTR)b->surfaceVar;
  g_primVar = (IDirectDrawSurface**)(DWORD_PTR)b->primaryVar;
  g_kern = (KernFn)(DWORD_PTR)b->kernFn;
  b->pre = (DWORD)(DWORD_PTR)CmtPre;
  b->post = (DWORD)(DWORD_PTR)CmtPost;
  Log("init");
}

BOOL WINAPI DllMain(HINSTANCE h, DWORD why, LPVOID r) { (void)h; (void)why; (void)r; return TRUE; }
