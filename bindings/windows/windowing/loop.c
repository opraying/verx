// The procedure of windows whose messages go to a closure in Blood, and the loop that they come from.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <windowsx.h>
#include <objbase.h>
#include <stdint.h>
#include <stdlib.h>

typedef struct {
    HWND hwnd;
    uint32_t id;
    // Whether it has been dealt with already, and comes to be known of only.
    int32_t is_late;
    uint64_t wparam;
    int64_t lparam;
    int64_t *answer;
    int32_t *answered;
    // The object that tells something, and what it tells it with, both lent.
    IUnknown *source, *about;
} Message;

// What `tell` sends. No window gets it.
#define TOLD 0xFFFFFFFF

typedef void (*Hear)(const Message *);

typedef struct Waiting {
    struct Waiting *next;
    Message m;
    RECT rect;
} Waiting;

static __declspec(thread) Hear hear;
static __declspec(thread) int busy, running;
static __declspec(thread) Waiting *first, **last;
static __declspec(thread) HWND tabbed;

// What other threads tell goes to the first that had a loop, whose window here wakes it, also while a menu is open.
static SRWLOCK others = SRWLOCK_INIT;
static Waiting *foreign, **foreign_last = &foreign;
static HWND bell;
static __declspec(thread) int has_bell;

// What may be told of afterwards: that something has happened. The others ask something, or lead to what is gone by then.
static int may_wait(UINT id) {
    switch (id) {
        case WM_DESTROY: case WM_SIZE: case WM_MOVE: case WM_ACTIVATE: case WM_ACTIVATEAPP: case WM_SETFOCUS: case WM_KILLFOCUS:
        case WM_ENABLE: case WM_SHOWWINDOW: case WM_CLOSE: case WM_QUERYOPEN: case WM_ENTERSIZEMOVE: case WM_EXITSIZEMOVE:
        case WM_TIMER: case WM_COMMAND: case WM_HSCROLL: case WM_VSCROLL: case WM_HOTKEY: case WM_CAPTURECHANGED:
        case WM_DISPLAYCHANGE: case WM_DPICHANGED: case WM_THEMECHANGED: case WM_SYSCOLORCHANGE: case WM_FONTCHANGE:
        case WM_DWMCOMPOSITIONCHANGED: case WM_DWMCOLORIZATIONCOLORCHANGED: case WM_CLIPBOARDUPDATE: case WM_INPUTLANGCHANGE:
        case WM_MENUCOMMAND: case WM_EXITMENULOOP: case WM_ENTERMENULOOP: case WM_POWERBROADCAST: case WM_WTSSESSION_CHANGE:
        case WM_MOUSELEAVE: case WM_NCMOUSELEAVE: case WM_SETTINGCHANGE:
            return 1;
        default:
            return (id >= WM_KEYFIRST && id <= WM_UNICHAR) || (id >= WM_MOUSEFIRST && id <= WM_MOUSELAST) || (id >= WM_POINTERUPDATE && id <= WM_POINTERUP) || id >= WM_USER;
    }
}

static void wait_with(HWND hwnd, UINT id, WPARAM w, LPARAM l) {
    Waiting *it = calloc(1, sizeof *it);
    if (!it) return;
    it->m = (Message){.hwnd = hwnd, .id = id, .is_late = 1, .wparam = w, .lparam = l};
    // The name of what was set is in memory of whoever sent it, and gone by then. Which it is is in `w` too.
    if (id == WM_SETTINGCHANGE) it->m.lparam = 0;
    // Where the window should go is in memory of whoever sent it.
    if (id == WM_DPICHANGED && l) { it->rect = *(const RECT *)l; it->m.lparam = (LPARAM)&it->rect; }
    if (!last) last = &first;
    *last = it;
    last = &it->next;
}

static void hear_foreign(void) {
    if (!has_bell) return;
    AcquireSRWLockExclusive(&others);
    if (foreign) {
        if (!last) last = &first;
        *last = foreign;
        last = foreign_last;
        foreign = NULL;
        foreign_last = &foreign;
    }
    ReleaseSRWLockExclusive(&others);
}

static void drain(void) {
    hear_foreign();
    while (hear && !busy && first) {
        Waiting *it = first;
        first = it->next;
        if (!first) last = &first;
        int64_t answer = 0;
        int32_t answered = 0;
        it->m.answer = &answer;
        it->m.answered = &answered;
        if (it->m.id == WM_PAINT) {
            InvalidateRect(it->m.hwnd, NULL, FALSE);
        } else {
            busy = 1;
            hear(&it->m);
            busy = 0;
            // A window that is asked to close and gets no answer closes, now as at any time.
            if (it->m.id == WM_CLOSE && !answered) DefWindowProcW(it->m.hwnd, WM_CLOSE, it->m.wparam, it->m.lparam);
        }
        if (it->m.source) it->m.source->lpVtbl->Release(it->m.source);
        if (it->m.about) it->m.about->lpVtbl->Release(it->m.about);
        free(it);
        hear_foreign();
    }
}

static LRESULT CALLBACK ring(HWND hwnd, UINT id, WPARAM w, LPARAM l) {
    if (id == WM_APP) drain();
    return DefWindowProcW(hwnd, id, w, l);
}

static void hang_bell(void) {
    static volatile LONG taken;
    if (has_bell || InterlockedCompareExchange(&taken, 1, 0)) return;
    WNDCLASSW c = {.lpfnWndProc = ring, .hInstance = GetModuleHandleW(NULL), .lpszClassName = L"BloodBell"};
    RegisterClassW(&c);
    HWND h = CreateWindowExW(0, c.lpszClassName, NULL, 0, 0, 0, 0, 0, HWND_MESSAGE, NULL, c.hInstance, NULL);
    has_bell = 1;
    AcquireSRWLockExclusive(&others);
    bell = h;
    ReleaseSRWLockExclusive(&others);
}

// At once if the closure can hear it, or else as soon as it can.
void blood_windowing_tell_of(IUnknown *source, IUnknown *about, uint64_t token, int64_t value) {
    if (hear && !busy) {
        int64_t answer = 0;
        int32_t answered = 0;
        Message m = {NULL, TOLD, 0, token, value, &answer, &answered, source, about};
        busy = 1;
        hear(&m);
        busy = 0;
        drain();
        return;
    }
    Waiting *it = calloc(1, sizeof *it);
    if (!it) return;
    it->m = (Message){.id = TOLD, .is_late = 1, .wparam = token, .lparam = value, .source = source, .about = about};
    if (source) source->lpVtbl->AddRef(source);
    if (about) about->lpVtbl->AddRef(about);
    if (hear || has_bell) {
        if (!last) last = &first;
        *last = it;
        last = &it->next;
        return;
    }
    AcquireSRWLockExclusive(&others);
    *foreign_last = it;
    foreign_last = &it->next;
    if (bell) PostMessageW(bell, WM_APP, 0, 0);
    ReleaseSRWLockExclusive(&others);
}

void blood_windowing_tell(IUnknown *source, uint64_t token, int64_t value) { blood_windowing_tell_of(source, NULL, token, value); }

IUnknown *blood_windowing_source(const Message *m) { return m->source; }
IUnknown *blood_windowing_about(const Message *m) { return m->about; }

static LRESULT CALLBACK procedure(HWND hwnd, UINT id, WPARAM w, LPARAM l) {
    if (hear && !busy) {
        int64_t answer = 0;
        int32_t answered = 0;
        Message m = {hwnd, id, 0, w, l, &answer, &answered, NULL, NULL};
        busy = 1;
        hear(&m);
        busy = 0;
        // What Windows does by itself comes after the closure, which can hear of what comes of that.
        if (!answered) answer = DefWindowProcW(hwnd, id, w, l);
        drain();
        return answer;
    }
    // The closure is at work and has caused this itself, or there is none yet.
    if (id == WM_PAINT) {
        // Painting has to wait, and Windows would ask again and again until it is done.
        ValidateRect(hwnd, NULL);
        wait_with(hwnd, id, w, l);
        return 0;
    }
    if (may_wait(id)) wait_with(hwnd, id, w, l);
    return id == WM_CLOSE ? 0 : DefWindowProcW(hwnd, id, w, l);
}

uint64_t blood_windowing_procedure(void) { return (uint64_t)procedure; }

void blood_windowing_answer(const Message *m, int64_t v) {
    if (m->answer) { *m->answer = v; *m->answered = 1; }
}

static void pass(MSG *m) {
    if (tabbed && IsWindow(tabbed) && (m->hwnd == tabbed || IsChild(tabbed, m->hwnd)) && IsDialogMessageW(tabbed, m)) { drain(); return; }
    TranslateMessage(m);
    DispatchMessageW(m);
    drain();
}

// A loop within a loop has its own closure until it ends.
static void while_hearing(Hear f, uint32_t ms, int only_waiting) {
    Hear was_hear = hear;
    int was_busy = busy, was_running = running;
    hear = f;
    busy = 0;
    running = 1;
    hang_bell();
    drain();
    uint64_t end = GetTickCount64() + ms;
    while (running) {
        MSG m;
        if (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) {
            if (m.message == WM_QUIT) {
                // It is for all loops of the thread.
                if (was_hear) PostQuitMessage((int)m.wParam);
                break;
            }
            pass(&m);
            continue;
        }
        if (only_waiting) break;
        DWORD left = INFINITE;
        if (ms) {
            uint64_t now = GetTickCount64();
            if (now >= end) break;
            left = (DWORD)(end - now);
        }
        MsgWaitForMultipleObjectsEx(0, NULL, left, QS_ALLINPUT, MWMO_INPUTAVAILABLE | MWMO_ALERTABLE);
    }
    hear = was_hear;
    busy = was_busy;
    running = was_running;
}

void blood_windowing_run(Hear f) { while_hearing(f, 0, 0); }
void blood_windowing_run_for(uint32_t ms, Hear f) { while_hearing(f, ms ? ms : 1, 0); }
void blood_windowing_settle(Hear f) { while_hearing(f, 0, 1); }
// While another's loop runs, within `body`.
void blood_windowing_during(void (*body)(void), Hear f) {
    Hear was_hear = hear;
    int was_busy = busy;
    hear = f;
    busy = 0;
    hang_bell();
    drain();
    body();
    drain();
    hear = was_hear;
    busy = was_busy;
}

void blood_windowing_quit(void) { running = 0; }
void blood_windowing_tab_through(HWND hwnd) { tabbed = hwnd; }

HCURSOR blood_windowing_cursor(uint64_t id) { return LoadCursorW(NULL, (LPCWSTR)id); }
HICON blood_windowing_icon(uint64_t id) { return LoadIconW(NULL, (LPCWSTR)id); }
