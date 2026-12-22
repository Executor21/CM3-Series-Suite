/* Runs cm3text.c on Linux against a fake DirectDraw surface and a fake GDI (see run_host_test.sh).
 * Checks the bookkeeping that cannot be checked without Windows: letter positions, the lift and the restore of the surface,
 * painted over texts, repeated texts, partial stretches and the calls for cm3smooth.dll. */
#define CM3TEXT_HOST_TEST 1
#include <sys/mman.h>
#include <assert.h>
#include <stdio.h>
#include <math.h>
#include "cm3text.c"

/* ---------------------------------------------------------------- fake Windows */
#define SW 800
#define SH 600
static WORD g_pix[SW * SH];                 /* the game surface */
static WORD g_snapshot[SW * SH];            /* what the surface looked like while the (fake) Blt ran */
static int g_locked;
static struct { int x, y, flags; RECT clip; int n; WCHAR text[64]; INT dx[64]; COLORREF col; HDC dc; } g_calls[200];
static int g_nCalls;
static int g_bltCalls;
static COLORREF g_curColour; static HGDIOBJ g_curFont;
static struct FontRec { int em, width, weight; } g_fontRecs[64]; static int g_nFontRecs;
static char memdc_tag, windc_tag;

DWORD GetModuleFileNameA(HINSTANCE h, char* p, DWORD n) { (void)h; strncpy(p, "/nonexistent/game.exe", n); return 1; }
DWORD GetPrivateProfileStringA(const char* a, const char* k, const char* d, char* o, DWORD n, const char* f) { (void)a; (void)k; (void)f; strncpy(o, d, n); return 1; }
UINT GetPrivateProfileIntA(const char* a, const char* k, int d, const char* f) { (void)a; (void)k; (void)f; return d; }
int MultiByteToWideChar(UINT cp, DWORD fl, const char* s, int n, WCHAR* o, int m) { (void)cp; (void)fl; int len = n < 0 ? (int)strlen(s) + 1 : n; for (int i = 0; i < len && i < m; i++) o[i] = (unsigned char)s[i]; return len; }
HANDLE CreateFileA(const char* a, DWORD b, DWORD c, void* d, DWORD e, DWORD f, HANDLE g) { (void)a; (void)b; (void)c; (void)d; (void)e; (void)f; (void)g; return INVALID_HANDLE_VALUE; }
BOOL WriteFile(HANDLE a, const void* b, DWORD c, DWORD* d, void* e) { (void)a; (void)b; (void)c; (void)d; (void)e; return 1; }
BOOL CloseHandle(HANDLE a) { (void)a; return 1; }
void ExitProcess(UINT c) { fprintf(stderr, "ExitProcess(%u)\n", c); abort(); }
BOOL VirtualProtect(void* a, size_t b, DWORD c, DWORD* d) { (void)a; (void)b; (void)c; *d = 2; return 1; }
HFONT CreateFontW(int h, int w, int a, int b, int wt, DWORD c, DWORD d, DWORD e, DWORD f, DWORD g, DWORD hh, DWORD i, DWORD j, const WCHAR* face) {
  (void)a; (void)b; (void)c; (void)d; (void)e; (void)f; (void)g; (void)hh; (void)i; (void)j; (void)face;
  g_fontRecs[g_nFontRecs] = (struct FontRec){ -h, w, wt }; return &g_fontRecs[g_nFontRecs++];
}
HGDIOBJ SelectObject(HDC dc, HGDIOBJ o) { (void)dc; HGDIOBJ old = g_curFont; g_curFont = o; return old; }
BOOL DeleteObject(HGDIOBJ o) { (void)o; return 1; }
DWORD GetGlyphOutlineW(HDC dc, UINT c, UINT f, GLYPHMETRICS* g, DWORD n, void* b, const MAT2* m) { (void)dc; (void)c; (void)f; (void)n; (void)b; (void)m; g->gmptGlyphOrigin.y = 72; return 0; }
BOOL GetTextMetricsW(HDC dc, TEXTMETRICW* t) { (void)dc; struct FontRec* r = (struct FontRec*)g_curFont; t->tmAveCharWidth = r->width ? r->width : r->em / 2; return 1; }
BOOL GetTextExtentPoint32W(HDC dc, const WCHAR* s, int n, SIZE* z) { (void)dc; (void)s; struct FontRec* r = (struct FontRec*)g_curFont; z->cx = n * (r->width ? r->width : r->em * 6 / 10); z->cy = r->em; return 1; }
int SaveDC(HDC d) { (void)d; return 1; } BOOL RestoreDC(HDC d, int i) { (void)d; (void)i; return 1; }
int IntersectClipRect(HDC d, int a, int b, int c, int e) { (void)d; (void)a; (void)b; (void)c; (void)e; return 1; }
int SetBkMode(HDC d, int m) { (void)d; (void)m; return 1; } UINT SetTextAlign(HDC d, UINT m) { (void)d; (void)m; return 0; }
COLORREF SetTextColor(HDC d, COLORREF c) { (void)d; g_curColour = c; return 0; }
BOOL ExtTextOutW(HDC dc, int x, int y, UINT fl, const RECT* clip, const WCHAR* s, UINT n, const INT* dx) {
  assert(g_nCalls < 200 && n < 64);
  g_calls[g_nCalls].x = x; g_calls[g_nCalls].y = y; g_calls[g_nCalls].flags = fl; g_calls[g_nCalls].clip = *clip; g_calls[g_nCalls].n = n;
  memcpy(g_calls[g_nCalls].text, s, n * sizeof(WCHAR)); if (dx) memcpy(g_calls[g_nCalls].dx, dx, n * sizeof(INT)); else g_calls[g_nCalls].dx[0] = -12345; g_calls[g_nCalls].col = g_curColour; g_calls[g_nCalls].dc = dc;
  g_nCalls++; return 1;
}
HWND GetForegroundWindow(void) { return &windc_tag; } DWORD GetWindowThreadProcessId(HWND h, DWORD* p) { (void)h; *p = 1; return 1; }
DWORD GetCurrentProcessId(void) { return 1; } HWND GetActiveWindow(void) { return &windc_tag; }
LONG GetWindowLong(HWND h, int i) { (void)h; (void)i; return WS_CAPTION; }
HDC GetDC(HWND h) { (void)h; return &windc_tag; } int ReleaseDC(HWND h, HDC d) { (void)h; (void)d; return 1; }
BOOL ClientToScreen(HWND h, POINT* p) { (void)h; p->x = 10; p->y = 20; return 1; }     /* the client area starts at (10,20) of the screen */
HDC CreateCompatibleDC(HDC d) { (void)d; return &memdc_tag; }
HBITMAP CreateDIBSection(HDC d, const BITMAPINFO* b, UINT u, void** bits, HANDLE h, DWORD o) { (void)d; (void)u; (void)h; (void)o; *bits = calloc((size_t)b->bmiHeader.biWidth * -b->bmiHeader.biHeight, 4); return *bits; }
BOOL IsWindow(HWND h) { (void)h; return 1; } BOOL IsWindowVisible(HWND h) { (void)h; return 1; } HWND GetWindow(HWND h, UINT c) { (void)h; (void)c; return NULL; }
BOOL GetClientRect(HWND h, RECT* r) { (void)h; *r = (RECT){ 0, 0, 1000, 800 }; return 1; } BOOL EnumWindows(WNDENUMPROC f, LPARAM l) { f(&windc_tag, l); return 1; }
BOOL GdiFlush(void) { return 1; }
void InitializeCriticalSection(CRITICAL_SECTION* c) { (void)c; }

/* ---------------------------------------------------------------- fake DirectDraw */
static HRESULT fakeLock(IDirectDrawSurface* s, RECT* r, DDSURFACEDESC* d, DWORD fl, void* ev) {
  (void)s; (void)fl; (void)ev; assert(!g_locked); assert(!r);
  g_locked = 1; d->dwWidth = SW; d->dwHeight = SH; d->lPitch = SW * 2; d->lpSurface = g_pix;
  d->ddpfPixelFormat.dwRGBBitCount = 16; d->ddpfPixelFormat.dwRBitMask = 0xf800; d->ddpfPixelFormat.dwGBitMask = 0x07e0; d->ddpfPixelFormat.dwBBitMask = 0x001f;
  return 0;
}
static HRESULT fakeUnlock(IDirectDrawSurface* s, void* p) { (void)s; (void)p; assert(g_locked); g_locked = 0; return 0; }
static HRESULT fakeGetDC(IDirectDrawSurface* s, HDC* d) { (void)s; *d = &windc_tag; return 0; }
static HRESULT fakeRelDC(IDirectDrawSurface* s, HDC d) { (void)s; (void)d; return 0; }
static HRESULT fakeBlt(IDirectDrawSurface* t, RECT* d, IDirectDrawSurface* s, RECT* sr, DWORD f, DDBLTFX* x) {
  (void)t; (void)d; (void)s; (void)sr; (void)f; (void)x; g_bltCalls++;
  memcpy(g_snapshot, g_pix, sizeof g_pix); return 0;
}
static void* g_slotsSurf[40], *g_slotsPrim[40];
static IDirectDrawSurface g_surfObj, g_primObj;
static IDirectDrawSurface* g_surfPtr, *g_primPtr;

/* ---------------------------------------------------------------- the fake game */
static BYTE* g_fontMem; static int g_heights[FONTS] = { 21, 24, 27, 15, 18, 39, 45 };
static int fakeKern(int font, const char* text, int idx) { (void)font; return text[idx] == 'j' ? 1 : 0; }
static void* lowAlloc(size_t n) { void* p = mmap(NULL, (n + 4095) & ~4095UL, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_32BIT, -1, 0); assert(p != MAP_FAILED); return p; }
static const char* lowStr(const char* s) { char* p = lowAlloc(strlen(s) + 1); strcpy(p, s); return p; }
static Block g_block;

static void gamePaint(int x, int y, int font, int colour, const char* text) {       /* what the real DrawString does to the surface */
  int pen = x, h = g_heights[font];
  for (int j = 0; text[j]; j++) {
    unsigned char c = (unsigned char)text[j]; if (c == '|') c = ' ';
    if (c < 0x20) continue;
    int w = GlyphWidth(font, c);
    if (c > 0x20) for (int r = 3; r < h - 4; r++) for (int cc = 1; cc < w - 1; cc++) { int px = pen + cc, py = y + r; if (px >= 0 && px < SW && py >= 0 && py < SH) g_pix[py * SW + px] = (WORD)colour; }
    pen += w + fakeKern(font, text, j + 1);
  }
}
static void gameDrawString(int x, int y, int font, int colour, const char* text) {
  int args[6] = { x, y, font, colour, (int)(intptr_t)lowStr(text), -1 };
  DWORD slot = 0x401234;
  CmtPre(args, &slot);
  gamePaint(x, y, font, colour, text);
  if (slot != 0x401234) { assert(slot == g_block.postStub); DWORD r = CmtPost(); assert(r == 0x401234); }
}
static void present(RECT* dst, RECT* src) {
  HRESULT (*blt)(IDirectDrawSurface*, RECT*, IDirectDrawSurface*, RECT*, DWORD, DDBLTFX*) = (void*)g_primPtr->lpVtbl->slots[5];
  blt(g_primPtr, dst, g_surfPtr, src, 1, NULL);
}
static void fillBg(void) { for (int i = 0; i < SW * SH; i++) g_pix[i] = (WORD)(((i % SW) * 7 + (i / SW) * 3) & 0x7bef) | 0x0841; }
static int differs(const WORD* a, const WORD* b) { int n = 0; for (int i = 0; i < SW * SH; i++) n += a[i] != b[i]; return n; }
static int rnd(double v) { return (int)floor(v + 0.5); }

int main(void) {
  g_fontMem = lowAlloc(FONTS * FONT_STRIDE);
  for (int f = 0; f < FONTS; f++) {
    BYTE* b = g_fontMem + f * FONT_STRIDE; *(int*)b = g_heights[f];
    for (int c = 0x20; c < 256; c++) *(int*)(b + 4 + c * 20) = (c == 0x20) ? 4 : 5 + (c % 4) + f / 3;
    BYTE* g = lowAlloc(4096); int w = *(int*)(b + 4 + 'H' * 20), rb = (w + 1) / 2;
    for (int r = 5; r < g_heights[f] - 6; r++) for (int cc = 0; cc < rb; cc++) g[r * rb + cc] = 0xff;      /* H: rows 5 .. h-7 */
    *(unsigned*)(b + 20 + 'H' * 20) = (unsigned)(uintptr_t)g;
  }
  g_slotsSurf[25] = (void*)fakeLock; g_slotsSurf[32] = (void*)fakeUnlock; g_slotsPrim[5] = (void*)fakeBlt; g_slotsPrim[17] = (void*)fakeGetDC; g_slotsPrim[26] = (void*)fakeRelDC;
  g_surfObj.lpVtbl = (void*)g_slotsSurf; g_primObj.lpVtbl = (void*)g_slotsPrim; g_surfPtr = &g_surfObj; g_primPtr = &g_primObj;
  g_block.fontTable = (DWORD)(DWORD_PTR)g_fontMem; g_block.surfaceVar = (DWORD)(DWORD_PTR)&g_surfPtr; g_block.primaryVar = (DWORD)(DWORD_PTR)&g_primPtr;
  g_block.kernFn = (DWORD)(DWORD_PTR)fakeKern; g_block.postStub = 0x00acb120;
  Cm3TextInit(&g_block);
  assert(g_block.pre == (DWORD)(DWORD_PTR)CmtPre && g_block.post == (DWORD)(DWORD_PTR)CmtPost);

  /* ---- 1. two texts (a shadow and the text itself), full stretch */
  fillBg();
  static WORD clean[SW * SH]; memcpy(clean, g_pix, sizeof clean);
  gameDrawString(101, 51, 0, 0x0000, "Hello|World jj");
  gameDrawString(100, 50, 0, 0xffff, "Hello|World jj");
  assert(g_count == 2);
  static WORD soft[SW * SH]; memcpy(soft, g_pix, sizeof soft);
  assert(g_hooked && g_primPtr->lpVtbl->slots[5] == (void*)MyBlt);
  RECT dst = { 0, 0, 1600, 1200 }, src = { 0, 0, 800, 600 };
  present(&dst, &src);
  assert(g_bltCalls == 1 && g_nCalls == 2);
  assert(differs(g_pix, soft) == 0);                                        /* the soft pixels are back */
  assert(differs(g_snapshot, clean) == 0);                                  /* while the stretch ran the surface was clean */
  /* the shadow is drawn first (oldest), the text second; "Hello World jj" with the | as a space */
  assert(g_calls[0].col == RGB(0, 0, 0) && g_calls[1].col == RGB(255, 255, 255));
  assert(g_calls[1].n == 14);
  {
    int pen = 100, pens[16]; const char* t = "Hello|World jj";
    for (int j = 0; t[j]; j++) { pens[j] = pen; int c = t[j] == '|' ? ' ' : t[j]; pen += GlyphWidth(0, c) + fakeKern(0, t, j + 1); }
    pens[14] = pen;
    /* the DC is the window, whose client area starts at screen (10,20); the stretched picture starts at screen (0,0) */
    assert(g_calls[1].x == -10 + rnd(100 * 2.0));
    int sum = 0;
    if (g_calls[1].dx[0] == -12345) { printf("natural spacing used\n"); sum = rnd((pen - 100) * 2.0); } else
    for (int j = 0; j < 14; j++) { assert(g_calls[1].dx[j] == rnd((pens[j + 1] - 100) * 2.0) - rnd((pens[j] - 100) * 2.0)); sum += g_calls[1].dx[j]; }
    assert(sum == rnd((pen - 100) * 2.0));
  }
  assert(g_calls[1].y == -20 + rnd((50 + (g_heights[0] - 7) + 1) * 2.0));
  assert(g_calls[1].flags == ETO_CLIPPED);
  printf("1 ok. font records:"); for (int i = 0; i < g_nFontRecs; i++) printf(" [em %d width %d weight %d]", g_fontRecs[i].em, g_fontRecs[i].width, g_fontRecs[i].weight); printf("\n");

  /* ---- 2. a text that was painted over is not drawn; the surface is still as it was */
  g_nCalls = 0;
  for (int y = 48; y < 80; y++) for (int x = 98; x < 140; x++) g_pix[y * SW + x] = 0x1234;   /* a box covers the start of both texts */
  memcpy(soft, g_pix, sizeof soft);
  present(&dst, &src);
  assert(g_nCalls == 0); assert(differs(g_pix, soft) == 0);
  printf("2 ok\n");

  /* ---- 3. the same text drawn again at the same place replaces the old one */
  g_count = 0;
  for (int k = 0; k < 5; k++) { fillBg(); gameDrawString(300, 300, 1, 0xf800, "Repeat"); }
  assert(g_count == 1);
  printf("3 ok\n");

  /* ---- 4. partial stretch: only the texts of that part are drawn, positions relative to the part */
  fillBg(); g_count = 0; g_nCalls = 0;
  gameDrawString(100, 50, 0, 0xffff, "Inside"); gameDrawString(500, 400, 2, 0x07e0, "Outside");
  memcpy(soft, g_pix, sizeof soft);
  RECT s2 = { 80, 40, 280, 100 }, d2 = { 160, 80, 560, 200 };
  present(&d2, &s2);
  assert(g_nCalls == 1 && g_calls[0].text[0] == 'I'); assert(differs(g_pix, soft) == 0);
  assert(g_calls[0].x == -10 + 160 + rnd((100 - 80) * 2.0));
  printf("4 ok\n");

  /* ---- 5. the calls for cm3smooth.dll */
  g_nCalls = 0; memcpy(soft, g_pix, sizeof soft);
  assert(CmtBeginStretchRect(g_surfPtr, &s2) == 1);
  assert(CmtBeginStretchRect(g_surfPtr, &s2) == 0);                       /* not twice */
  unsigned* buf = CmtGetBuffer(400, 120); assert(buf);
  assert(CmtGetBuffer(400, 120) == buf);
  CmtDrawText(400, 120);
  assert(g_nCalls == 1 && g_calls[0].dc == &memdc_tag && g_calls[0].x == rnd((100 - 80) * 2.0));
  CmtEndStretch(g_surfPtr); assert(differs(g_pix, soft) == 0);
  assert(CmtGetBuffer(400, 120) == NULL);                                  /* closed */
  g_nCalls = 0;
  present(&d2, &s2); assert(g_nCalls == 1);                                /* the Blt hook works again afterwards */
  printf("5 ok\n");

  /* ---- 6. at 800x600 nothing is drawn again */
  g_nCalls = 0; RECT same = { 0, 0, 800, 600 }; present(&same, &src); assert(g_nCalls == 0);
  printf("ALL OK\n");
  return 0;
}
