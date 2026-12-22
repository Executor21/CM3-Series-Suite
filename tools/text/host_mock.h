/* A tiny fake of the Windows / DirectDraw / GDI calls that cm3text.c uses, so that the same code can run on Linux in host_test.c. */
#ifndef HOST_MOCK_H
#define HOST_MOCK_H
#include <stdint.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>
#define EXPORT
#define WINAPI
#define __stdcall
#define __cdecl
#define CMT_EMMS()
typedef uint8_t BYTE; typedef uint16_t WORD; typedef unsigned long DWORD; typedef uintptr_t DWORD_PTR; typedef int BOOL; typedef long LONG; typedef long HRESULT;
typedef uint16_t WCHAR; typedef int INT; typedef unsigned UINT; typedef unsigned COLORREF; typedef void* LPVOID; typedef void* HANDLE;
typedef void* HDC; typedef void* HFONT; typedef void* HWND; typedef void* HGDIOBJ; typedef void* HBITMAP; typedef void* HINSTANCE; typedef int CRITICAL_SECTION;
typedef struct { LONG left, top, right, bottom; } RECT; typedef RECT* LPRECT;
typedef struct { LONG x, y; } POINT; typedef struct { LONG cx, cy; } SIZE;
typedef struct { WORD fract; short value; } FIXED; typedef struct { FIXED eM11, eM12, eM21, eM22; } MAT2;
typedef struct { UINT gmBlackBoxX, gmBlackBoxY; POINT gmptGlyphOrigin; short gmCellIncX, gmCellIncY; } GLYPHMETRICS;
typedef struct { LONG tmAveCharWidth; } TEXTMETRICW;
typedef struct { DWORD biSize; LONG biWidth, biHeight; WORD biPlanes, biBitCount; DWORD biCompression; } BITMAPINFOHEADER;
typedef struct { BITMAPINFOHEADER bmiHeader; } BITMAPINFO;
typedef struct { DWORD dwRGBBitCount, dwRBitMask, dwGBitMask, dwBBitMask; } DDPIXELFORMAT;
typedef struct { DWORD dwSize, dwWidth, dwHeight; LONG lPitch; void* lpSurface; DDPIXELFORMAT ddpfPixelFormat; } DDSURFACEDESC;
typedef struct { int dummy; } DDBLTFX; typedef DDBLTFX* LPDDBLTFX;
typedef struct IDirectDrawSurface { struct { void* slots[40]; }* lpVtbl; } IDirectDrawSurface;
#define DD_OK 0
#define DDLOCK_WAIT 1
#define DDLOCK_READONLY 0x10
#define IDirectDrawSurface_Lock(p,a,b,c,d) ((HRESULT(*)(IDirectDrawSurface*,RECT*,DDSURFACEDESC*,DWORD,void*))(p)->lpVtbl->slots[25])(p,a,b,c,d)
#define IDirectDrawSurface_Unlock(p,a) ((HRESULT(*)(IDirectDrawSurface*,void*))(p)->lpVtbl->slots[32])(p,a)
#define IDirectDrawSurface_GetDC(p,a) ((HRESULT(*)(IDirectDrawSurface*,HDC*))(p)->lpVtbl->slots[17])(p,a)
#define IDirectDrawSurface_ReleaseDC(p,a) ((HRESULT(*)(IDirectDrawSurface*,HDC))(p)->lpVtbl->slots[26])(p,a)
#define TRUE 1
#define FALSE 0
typedef LONG LPARAM; typedef BOOL (*WNDENUMPROC)(HWND, LPARAM);
#define CALLBACK
#define GW_OWNER 4
#define LF_FACESIZE 32
#define MAX_PATH 260
#define CP_ACP 0
#define GWL_STYLE (-16)
#define WS_CAPTION 0xC00000
#define GDI_ERROR 0xFFFFFFFFu
#define GGO_METRICS 0
#define FW_NORMAL 400
#define FW_BOLD 700
#define ANTIALIASED_QUALITY 4
#define CLEARTYPE_QUALITY 5
#define TA_LEFT 0
#define TA_BASELINE 24
#define TA_NOUPDATECP 0
#define ETO_CLIPPED 4
#define TRANSPARENT 1
#define BI_RGB 0
#define DIB_RGB_COLORS 0
#define PAGE_READWRITE 4
#define DEFAULT_CHARSET 1
#define OUT_TT_PRECIS 4
#define CLIP_DEFAULT_PRECIS 0
#define DEFAULT_PITCH 0
#define FF_DONTCARE 0
#define FILE_APPEND_DATA 4
#define FILE_SHARE_READ 1
#define FILE_SHARE_WRITE 2
#define OPEN_ALWAYS 4
#define INVALID_HANDLE_VALUE ((HANDLE)(intptr_t)-1)
#define RGB(r,g,b) ((COLORREF)((r) | ((g) << 8) | ((b) << 16)))
#define LOBYTE(x) ((BYTE)(x))
/* the calls: implemented in host_test.c */
DWORD GetModuleFileNameA(HINSTANCE, char*, DWORD);
DWORD GetPrivateProfileStringA(const char*, const char*, const char*, char*, DWORD, const char*);
UINT GetPrivateProfileIntA(const char*, const char*, int, const char*);
int MultiByteToWideChar(UINT, DWORD, const char*, int, WCHAR*, int);
HANDLE CreateFileA(const char*, DWORD, DWORD, void*, DWORD, DWORD, HANDLE);
BOOL WriteFile(HANDLE, const void*, DWORD, DWORD*, void*);
BOOL CloseHandle(HANDLE);
void ExitProcess(UINT);
BOOL VirtualProtect(void*, size_t, DWORD, DWORD*);
HFONT CreateFontW(int, int, int, int, int, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, const WCHAR*);
HGDIOBJ SelectObject(HDC, HGDIOBJ);
BOOL DeleteObject(HGDIOBJ);
DWORD GetGlyphOutlineW(HDC, UINT, UINT, GLYPHMETRICS*, DWORD, void*, const MAT2*);
BOOL GetTextMetricsW(HDC, TEXTMETRICW*);
BOOL GetTextExtentPoint32W(HDC, const WCHAR*, int, SIZE*);
int SaveDC(HDC); BOOL RestoreDC(HDC, int); int IntersectClipRect(HDC, int, int, int, int);
int SetBkMode(HDC, int); UINT SetTextAlign(HDC, UINT); COLORREF SetTextColor(HDC, COLORREF);
BOOL ExtTextOutW(HDC, int, int, UINT, const RECT*, const WCHAR*, UINT, const INT*);
HWND GetForegroundWindow(void); DWORD GetWindowThreadProcessId(HWND, DWORD*); DWORD GetCurrentProcessId(void); HWND GetActiveWindow(void);
LONG GetWindowLong(HWND, int); HDC GetDC(HWND); int ReleaseDC(HWND, HDC); BOOL ClientToScreen(HWND, POINT*);
HDC CreateCompatibleDC(HDC); HBITMAP CreateDIBSection(HDC, const BITMAPINFO*, UINT, void**, HANDLE, DWORD);
BOOL GdiFlush(void);
void InitializeCriticalSection(CRITICAL_SECTION*);
#define InitializeCriticalSection InitializeCriticalSection
typedef int BOOL_DLLMAIN;
#endif
BOOL IsWindow(HWND); BOOL IsWindowVisible(HWND); HWND GetWindow(HWND, UINT); BOOL GetClientRect(HWND, RECT*); BOOL EnumWindows(WNDENUMPROC, LPARAM);
