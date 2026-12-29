// Looks for services in the local network, and offers one. In C because Windows answers on a thread of its own, on which no code of Blood may run.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <unknwn.h>
#include <windns.h>
#include <stdint.h>
#include <stdlib.h>

// Rings for the loop of `windowing`, from any thread.
void blood_windowing_tell(IUnknown *source, uint64_t token, int64_t value);

typedef struct {
    CRITICAL_SECTION lock;
    DNS_SERVICE_REGISTER_REQUEST asks;
    // 0: Windows has not answered. 1: it stands. Otherwise what went wrong.
    uint32_t state;
    int leaving, taken_back;
    wchar_t name[256];
    uint64_t token;
} Stand;

static void gone(Stand *s) {
    DnsServiceFreeInstance(s->asks.pServiceInstance);
    DeleteCriticalSection(&s->lock);
    free(s);
}

// With the lock held. True if nobody will answer any more.
static int take_back(Stand *s) {
    s->taken_back = 1;
    return DnsServiceDeRegister(&s->asks, NULL) != DNS_REQUEST_PENDING;
}

static VOID WINAPI answered(DWORD status, PVOID context, PDNS_SERVICE_INSTANCE one) {
    Stand *s = context;
    EnterCriticalSection(&s->lock);
    int over = s->taken_back;
    if (!over) {
        s->state = status == ERROR_SUCCESS ? 1 : status;
        // Windows gives it another name when the first is taken.
        if (one && one->pszInstanceName) lstrcpynW(s->name, one->pszInstanceName, 256);
        if (s->leaving) over = status != ERROR_SUCCESS || take_back(s);
        else blood_windowing_tell(NULL, s->token, 0);
    }
    LeaveCriticalSection(&s->lock);
    if (one) DnsServiceFreeInstance(one);
    if (over) gone(s);
}

// `notes` are names and values in turn, each with a zero at its end. NULL if Windows does not take it, and why.
void *blood_around_stand(const uint16_t *name, const uint16_t *host, uint16_t port, uint32_t count, const uint16_t *notes, uint64_t token, uint32_t *wrong) {
    const wchar_t **all = calloc(count * 2 + 1, sizeof *all);
    const wchar_t *at = (const wchar_t *)notes;
    for (uint32_t i = 0; i < count * 2; i++) {
        all[i % 2 ? count + i / 2 : i / 2] = at;
        at += lstrlenW(at) + 1;
    }
    Stand *s = calloc(1, sizeof *s);
    InitializeCriticalSection(&s->lock);
    s->token = token;
    s->asks.Version = DNS_QUERY_REQUEST_VERSION1;
    s->asks.pServiceInstance = DnsServiceConstructInstance((PCWSTR)name, (PCWSTR)host, NULL, NULL, port, 0, 0, count, (PCWSTR *)all, (PCWSTR *)(all + count));
    s->asks.pRegisterCompletionCallback = answered;
    s->asks.pQueryContext = s;
    free(all);
    uint32_t code = s->asks.pServiceInstance ? DnsServiceRegister(&s->asks, NULL) : GetLastError();
    if (code == DNS_REQUEST_PENDING) return s;
    *wrong = code ? code : ERROR_INVALID_PARAMETER;
    gone(s);
    return NULL;
}

uint32_t blood_around_standing(void *stand, uint16_t *name, uint32_t room) {
    Stand *s = stand;
    EnterCriticalSection(&s->lock);
    uint32_t state = s->state;
    lstrcpynW((wchar_t *)name, s->name, (int)room);
    LeaveCriticalSection(&s->lock);
    return state;
}

void blood_around_withdraw(void *stand) {
    Stand *s = stand;
    EnterCriticalSection(&s->lock);
    s->leaving = 1;
    // Before the first answer there is nothing to take back: that is done when it comes.
    int over = s->state > 1 || (s->state == 1 && take_back(s));
    LeaveCriticalSection(&s->lock);
    if (over) gone(s);
}
// What was heard of one kind, until the app takes it: texts, each with a zero at its end.
typedef struct News { struct News *next; uint32_t what, length; wchar_t text[]; } News;
enum { CAME = 1, WENT = 2, FOUND = 3, NOTED = 4 };

typedef struct {
    CRITICAL_SECTION lock;
    DNS_SERVICE_CANCEL cancel;
    wchar_t kind[80];
    News *first, **last;
    // How many answers are still to come from Windows.
    int waits, closed;
    uint64_t token;
} Look;

typedef struct { Look *look; DNS_SERVICE_CANCEL cancel; wchar_t name[256]; } Question;

// Lets go of the lock.
static void leave(Look *l) {
    int over = l->closed && l->waits == 0;
    LeaveCriticalSection(&l->lock);
    if (!over) return;
    for (News *n = l->first; n;) { News *next = n->next; free(n); n = next; }
    DeleteCriticalSection(&l->lock);
    free(l);
}

static void add(Look *l, uint32_t what, const wchar_t *text, uint32_t length) {
    if (l->closed) return;
    News *n = malloc(sizeof *n + length * sizeof *text);
    n->next = NULL;
    n->what = what;
    n->length = length;
    memcpy(n->text, text, length * sizeof *text);
    *l->last = n;
    l->last = &n->next;
    blood_windowing_tell(NULL, l->token, 0);
}

static uint32_t put(wchar_t *to, uint32_t at, uint32_t room, const wchar_t *text) {
    uint32_t n = text ? lstrlenW(text) : 0;
    if (at + n + 1 > room) return at;
    memcpy(to + at, text, n * sizeof *text);
    to[at + n] = 0;
    return at + n + 1;
}

// `DnsServiceResolve` cuts a note at its second "=", so they are taken from here.
static void noted(Look *l, PDNS_RECORDW r) {
    uint32_t room = 16384, at = 0;
    wchar_t *text = malloc(room * sizeof *text);
    at = put(text, at, room, r->pName);
    for (DWORD i = 0; i < r->Data.TXT.dwStringCount; i++) at = put(text, at, room, r->Data.TXT.pStringArray[i]);
    add(l, NOTED, text, at);
    free(text);
}

static VOID WINAPI browsed(DWORD status, PVOID context, PDNS_RECORD records) {
    Look *l = context;
    EnterCriticalSection(&l->lock);
    // It comes once more after the end, and never again.
    if (status == ERROR_CANCELLED) l->waits--;
    else for (PDNS_RECORDW r = (PDNS_RECORDW)records; r; r = r->pNext) {
        if (r->wType == DNS_TYPE_PTR && r->Data.PTR.pNameHost) add(l, r->dwTtl ? CAME : WENT, r->Data.PTR.pNameHost, lstrlenW(r->Data.PTR.pNameHost) + 1);
        if (r->wType == DNS_TYPE_TEXT) noted(l, r);
    }
    leave(l);
    if (records) DnsRecordListFree(records, DnsFreeRecordList);
}

void *blood_around_look(const uint16_t *kind, uint64_t token, uint32_t *wrong) {
    Look *l = calloc(1, sizeof *l);
    InitializeCriticalSection(&l->lock);
    lstrcpynW(l->kind, (const wchar_t *)kind, 80);
    l->last = &l->first;
    l->waits = 1;
    l->token = token;
    DNS_SERVICE_BROWSE_REQUEST asks = { .Version = DNS_QUERY_REQUEST_VERSION1, .QueryName = l->kind, .pBrowseCallback = browsed, .pQueryContext = l };
    uint32_t code = DnsServiceBrowse(&asks, &l->cancel);
    if (code == DNS_REQUEST_PENDING) return l;
    *wrong = code ? code : ERROR_INVALID_PARAMETER;
    DeleteCriticalSection(&l->lock);
    free(l);
    return NULL;
}

static VOID WINAPI resolved(DWORD status, PVOID context, PDNS_SERVICE_INSTANCE one) {
    Question *q = context;
    Look *l = q->look;
    EnterCriticalSection(&l->lock);
    l->waits--;
    if (status == ERROR_SUCCESS && one) {
        uint32_t room = 16384, at = 0;
        wchar_t *text = malloc(room * sizeof *text), number[48];
        at = put(text, at, room, q->name);
        if (one->ip4Address) {
            const uint8_t *b = (const uint8_t *)one->ip4Address;
            wsprintfW(number, L"%u.%u.%u.%u", b[0], b[1], b[2], b[3]);
            at = put(text, at, room, number);
        } else at = put(text, at, room, one->pszHostName);
        wsprintfW(number, L"%u", one->wPort);
        at = put(text, at, room, number);
        add(l, FOUND, text, at);
        free(text);
    }
    leave(l);
    if (one) DnsServiceFreeInstance(one);
    free(q);
}

// `name` is what `CAME` said.
void blood_around_find(void *look, const uint16_t *name) {
    Look *l = look;
    Question *q = calloc(1, sizeof *q);
    q->look = l;
    lstrcpynW(q->name, (const wchar_t *)name, 256);
    EnterCriticalSection(&l->lock);
    l->waits++;
    LeaveCriticalSection(&l->lock);
    DNS_SERVICE_RESOLVE_REQUEST asks = { .Version = DNS_QUERY_REQUEST_VERSION1, .QueryName = q->name, .pResolveCompletionCallback = resolved, .pQueryContext = q };
    if (DnsServiceResolve(&asks, &q->cancel) == DNS_REQUEST_PENDING) return;
    EnterCriticalSection(&l->lock);
    l->waits--;
    leave(l);
    free(q);
}

// What is next, or 0. What does not fit is cut.
uint32_t blood_around_next(void *look, uint16_t *text, uint32_t room, uint32_t *length) {
    Look *l = look;
    EnterCriticalSection(&l->lock);
    News *n = l->first;
    if (n && !(l->first = n->next)) l->last = &l->first;
    LeaveCriticalSection(&l->lock);
    if (!n) return 0;
    uint32_t what = n->what;
    *length = n->length < room ? n->length : room;
    memcpy(text, n->text, *length * sizeof *text);
    free(n);
    return what;
}

void blood_around_look_away(void *look) {
    Look *l = look;
    // It may answer before it is back, on this thread or another.
    DNS_STATUS code = DnsServiceBrowseCancel(&l->cancel);
    EnterCriticalSection(&l->lock);
    l->closed = 1;
    if (code != ERROR_SUCCESS) l->waits--;
    leave(l);
}
