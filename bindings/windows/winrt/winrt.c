// What the bindings of the Windows Runtime need in C: the parts of objects, the factories of classes, delegates, values in
// boxes, lists of a program's own to hand over, and waiting.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <objbase.h>
#include <roapi.h>
#include <roerrorapi.h>
#include <winstring.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <asyncinfo.h>

static const GUID UNKNOWN = {0, 0, 0, {0xC0, 0, 0, 0, 0, 0, 0, 0x46}};
static const GUID AGILE = {0x94EA2B94, 0xE9CC, 0x49E0, {0xC0, 0xFF, 0xEE, 0x64, 0xCA, 0x8F, 0x5B, 0x90}};
static const GUID ASYNC_INFO = {0x00000036, 0, 0, {0xC0, 0, 0, 0, 0, 0, 0, 0x46}};
static const GUID INSPECTABLE = {0xAF86E2E0, 0xB12D, 0x4C6A, {0x9C, 0x5A, 0xD7, 0xAA, 0x65, 0x10, 0x1E, 0x90}};
static const GUID PROPERTY_VALUE = {0x4BD682DD, 0x7554, 0x40E9, {0x9A, 0x9B, 0x82, 0x65, 0x4E, 0xDE, 0x7E, 0x62}};

static int is(const GUID *a, const GUID *b) { return !memcmp(a, b, sizeof *a); }
static void *must(void *p) { if (!p) abort(); return p; }

// The part of an object that has the methods of an interface, with a reference of its own.
int32_t blood_winrt_part(IUnknown *o, const GUID *iid, uint32_t n, IUnknown **out, uint64_t *at) {
    *out = NULL;
    if (!o) return E_POINTER;
    HRESULT code = o->lpVtbl->QueryInterface(o, iid, (void **)out);
    if (code < 0) return code;
    if (!*out) return E_NOINTERFACE;
    *at = (uint64_t)(*(void ***)*out)[n];
    return code;
}

void blood_winrt_done(IUnknown *o) { if (o) o->lpVtbl->Release(o); }

// None if it has no such interface, which cannot be if the types are right.
IUnknown *blood_winrt_given(IUnknown *o, const GUID *iid) {
    IUnknown *out = NULL;
    if (o) o->lpVtbl->QueryInterface(o, iid, (void **)&out);
    return out;
}
IUnknown *blood_winrt_given_object(IUnknown *o) { return blood_winrt_given(o, &INSPECTABLE); }

// Texts

HSTRING blood_winrt_text(const uint16_t *units, uint32_t count) {
    HSTRING out = NULL;
    if (count) WindowsCreateString((const wchar_t *)units, count, &out);
    return out;
}
void blood_winrt_free_text(HSTRING s) { WindowsDeleteString(s); }
const uint16_t *blood_winrt_units(HSTRING s, uint32_t *count) { return (const uint16_t *)WindowsGetStringRawBuffer(s, count); }

// Classes

typedef struct Factory {
    struct Factory *next;
    const char *name;
    GUID iid;
    IUnknown *it;
} Factory;
static Factory *factories;
static SRWLOCK factories_lock = SRWLOCK_INIT;

static HRESULT named(const char *name, HSTRING *out) {
    wchar_t wide[256];
    uint32_t n = 0;
    for (; name[n] && n < 255; n++) wide[n] = (wchar_t)name[n];
    return WindowsCreateString(wide, n, out);
}

// Factories that may be used from any thread are kept, for asking the system each time takes long.
int32_t blood_winrt_statics(const char *name, const GUID *iid, uint32_t n, IUnknown **out, uint64_t *at) {
    IUnknown *it = NULL;
    *out = NULL;
    AcquireSRWLockShared(&factories_lock);
    for (Factory *f = factories; f; f = f->next) if (is(&f->iid, iid) && !strcmp(f->name, name)) { it = f->it; break; }
    if (it) it->lpVtbl->AddRef(it);
    ReleaseSRWLockShared(&factories_lock);
    if (!it) {
        HSTRING s;
        HRESULT code = named(name, &s);
        if (code < 0) return code;
        code = RoGetActivationFactory(s, iid, (void **)&it);
        WindowsDeleteString(s);
        if (code < 0) return code;
        IUnknown *agile = blood_winrt_given(it, &AGILE);
        if (agile) {
            agile->lpVtbl->Release(agile);
            Factory *f = must(malloc(sizeof *f));
            *f = (Factory){NULL, _strdup(name), *iid, it};
            it->lpVtbl->AddRef(it);
            AcquireSRWLockExclusive(&factories_lock);
            f->next = factories;
            factories = f;
            ReleaseSRWLockExclusive(&factories_lock);
        }
    }
    *out = it;
    *at = (uint64_t)(*(void ***)it)[n];
    return S_OK;
}

// Before the system's libraries of the classes go away.
void blood_winrt_forget(void) {
    AcquireSRWLockExclusive(&factories_lock);
    Factory *f = factories;
    factories = NULL;
    ReleaseSRWLockExclusive(&factories_lock);
    while (f) {
        Factory *next = f->next;
        f->it->lpVtbl->Release(f->it);
        free((void *)f->name);
        free(f);
        f = next;
    }
}

int32_t blood_winrt_activate(const char *name, const GUID *iid, void **out) {
    *out = NULL;
    HSTRING s;
    HRESULT code = named(name, &s);
    if (code < 0) return code;
    IInspectable *o = NULL;
    code = RoActivateInstance(s, &o);
    WindowsDeleteString(s);
    if (code < 0) return code;
    code = o->lpVtbl->QueryInterface(o, iid, out);
    o->lpVtbl->Release(o);
    return code;
}

int32_t blood_winrt_start(int32_t many_threads) { return RoInitialize(many_threads ? RO_INIT_MULTITHREADED : RO_INIT_SINGLETHREADED); }
void blood_winrt_stop(void) { blood_winrt_forget(); RoUninitialize(); }

HSTRING blood_winrt_class_of(IInspectable *o) {
    HSTRING out = NULL;
    IInspectable *it = (IInspectable *)blood_winrt_given_object((IUnknown *)o);
    if (it) { it->lpVtbl->GetRuntimeClassName(it, &out); it->lpVtbl->Release(it); }
    return out;
}

// What went wrong last on this thread, in words that are often better than those for its number.
HSTRING blood_winrt_why(void) {
    IRestrictedErrorInfo *info = NULL;
    HSTRING out = NULL;
    if (GetRestrictedErrorInfo(&info) != S_OK || !info) return NULL;
    BSTR text = NULL, more = NULL, id = NULL;
    HRESULT code;
    if (info->lpVtbl->GetErrorDetails(info, &text, &code, &more, &id) >= 0) {
        BSTR best = more && *more ? more : text;
        if (best) WindowsCreateString(best, (UINT32)wcslen(best), &out);
    }
    SysFreeString(text);
    SysFreeString(more);
    SysFreeString(id);
    info->lpVtbl->Release(info);
    return out;
}

// Delegates. What is called is the fourth in the table, behind those of IUnknown.

void blood_windowing_tell_of(IUnknown *source, IUnknown *about, uint64_t token, int64_t value);

typedef struct {
    void **table;
    void *own[4];
    volatile LONG refs;
    GUID iid;
    uint64_t token;
    uint32_t count, objects;
    HANDLE done;
} Delegate;

static ULONG STDMETHODCALLTYPE delegate_add(Delegate *d) { return (ULONG)InterlockedIncrement(&d->refs); }
static ULONG STDMETHODCALLTYPE delegate_release(Delegate *d) {
    LONG left = InterlockedDecrement(&d->refs);
    if (!left) { if (d->done) CloseHandle(d->done); free(d); }
    return (ULONG)left;
}
static HRESULT STDMETHODCALLTYPE delegate_query(Delegate *d, const GUID *iid, void **out) {
    if (!out) return E_POINTER;
    *out = is(iid, &d->iid) || is(iid, &UNKNOWN) || is(iid, &AGILE) ? d : NULL;
    if (!*out) return E_NOINTERFACE;
    delegate_add(d);
    return S_OK;
}

static HRESULT STDMETHODCALLTYPE delegate_tell(Delegate *d, uint64_t a, uint64_t b, uint64_t c) {
    uint64_t args[3] = {a, b, c};
    IUnknown *objects[2] = {NULL, NULL};
    int found = 0;
    int64_t value = 0;
    int has_value = 0;
    for (uint32_t i = 0; i < d->count && i < 3; i++) {
        if (d->objects >> i & 1) { if (found < 2) objects[found++] = (IUnknown *)args[i]; }
        // Whatever is above a number of 32 bits is not part of it.
        else if (!has_value) { value = (int32_t)args[i]; has_value = 1; }
    }
    blood_windowing_tell_of(objects[0], objects[1], d->token, value);
    return S_OK;
}

static HRESULT STDMETHODCALLTYPE delegate_ring(Delegate *d, void *of, int32_t status) {
    (void)of; (void)status;
    SetEvent(d->done);
    return S_OK;
}

static Delegate *delegate(const GUID *iid, void *function) {
    Delegate *d = must(calloc(1, sizeof *d));
    d->own[0] = (void *)delegate_query;
    d->own[1] = (void *)delegate_add;
    d->own[2] = (void *)delegate_release;
    d->own[3] = function;
    d->table = d->own;
    d->refs = 1;
    d->iid = *iid;
    return d;
}

void *blood_winrt_doer(const GUID *iid, void *function) { return delegate(iid, function); }

void *blood_winrt_teller(const GUID *iid, uint64_t token, uint32_t count, uint32_t objects) {
    Delegate *d = delegate(iid, (void *)delegate_tell);
    d->token = token;
    d->count = count;
    d->objects = objects;
    return d;
}

typedef HRESULT (STDMETHODCALLTYPE *Put)(void *, void *);

// Whoever takes time has one place for whom to tell when it is done: `at`.
int32_t blood_winrt_tell_done(IUnknown *o, Put at, const GUID *handler, uint64_t token) {
    void *d = blood_winrt_teller(handler, token, 2, 1);
    HRESULT code = at(o, d);
    delegate_release(d);
    return code;
}

// Who waits already, or NULL. The method that gives it is the one after `at`.
static Delegate *waiting(IUnknown *o, Put at) {
    void **table = *(void ***)o, *d = NULL;
    int i = 6;
    while (i < 9 && table[i] != (void *)at) i++;
    if (table[i] != (void *)at || ((Put)table[i + 1])(o, &d) < 0 || !d) return NULL;
    if (((Delegate *)d)->table[3] == (void *)delegate_ring) return d;
    ((IUnknown *)d)->lpVtbl->Release(d);
    return NULL;
}

// 1 if it is done, 0 if not yet: then one may wait again. Calls that others make to objects of this thread go on meanwhile.
int32_t blood_winrt_wait_done(IUnknown *o, Put at, const GUID *handler, uint32_t ms) {
    Delegate *d = delegate(handler, (void *)delegate_ring);
    d->done = CreateEventW(NULL, TRUE, FALSE, NULL);
    HRESULT code = at(o, d);
    // Windows takes only one.
    if (code == E_ILLEGAL_DELEGATE_ASSIGNMENT) {
        Delegate *first = waiting(o, at);
        if (first) { delegate_release(d); d = first; code = S_OK; }
        else {
            // Some let go of it as soon as they are done.
            IAsyncInfo *info = NULL;
            AsyncStatus status = Started;
            if (o->lpVtbl->QueryInterface(o, &ASYNC_INFO, (void **)&info) >= 0) { info->lpVtbl->get_Status(info, &status); info->lpVtbl->Release(info); }
            if (status != Started) { delegate_release(d); return 1; }
        }
    }
    if (code >= 0) {
        DWORD which;
        code = CoWaitForMultipleHandles(COWAIT_DISPATCH_CALLS | COWAIT_DISPATCH_WINDOW_MESSAGES, ms, 1, &d->done, &which);
        code = code == RPC_S_CALLPENDING ? 0 : code < 0 ? code : 1;
    }
    delegate_release(d);
    return code;
}

// Values in boxes: IReference, and IPropertyValue, which says what is in it.

typedef struct { void **table; } Face;
typedef struct {
    Face reference, value;
    volatile LONG refs;
    GUID iid;
    int32_t sort;
    uint32_t size;
    int32_t is_object;
    uint8_t bytes[64];
} Boxed;

static Boxed *boxed_of(void *this);
static ULONG STDMETHODCALLTYPE boxed_add(void *this) { return (ULONG)InterlockedIncrement(&boxed_of(this)->refs); }
static ULONG STDMETHODCALLTYPE boxed_release(void *this) {
    Boxed *b = boxed_of(this);
    LONG left = InterlockedDecrement(&b->refs);
    if (!left) {
        if (b->is_object) { IUnknown *o = *(IUnknown **)b->bytes; o->lpVtbl->Release(o); }
        free(b);
    }
    return (ULONG)left;
}
static HRESULT STDMETHODCALLTYPE boxed_query(void *this, const GUID *iid, void **out) {
    if (!out) return E_POINTER;
    Boxed *b = boxed_of(this);
    *out = is(iid, &b->iid) || is(iid, &UNKNOWN) || is(iid, &INSPECTABLE) || is(iid, &AGILE) ? &b->reference : is(iid, &PROPERTY_VALUE) ? &b->value : NULL;
    if (!*out) return E_NOINTERFACE;
    boxed_add(this);
    return S_OK;
}
static HRESULT STDMETHODCALLTYPE no_iids(void *this, ULONG *count, GUID **iids) { (void)this; *count = 0; *iids = NULL; return S_OK; }
static HRESULT STDMETHODCALLTYPE no_name(void *this, HSTRING *name) { (void)this; *name = NULL; return S_OK; }
static HRESULT STDMETHODCALLTYPE base_trust(void *this, TrustLevel *level) { (void)this; *level = BaseTrust; return S_OK; }
static HRESULT STDMETHODCALLTYPE boxed_get(void *this, void *to) {
    Boxed *b = boxed_of(this);
    memcpy(to, b->bytes, b->size);
    if (b->is_object) { IUnknown *o = *(IUnknown **)b->bytes; o->lpVtbl->AddRef(o); }
    return S_OK;
}
static HRESULT STDMETHODCALLTYPE boxed_sort(void *this, int32_t *sort) { *sort = boxed_of(this)->sort; return S_OK; }
static HRESULT STDMETHODCALLTYPE boxed_is_number(void *this, uint8_t *is_it) { int32_t s = boxed_of(this)->sort; *is_it = s >= 1 && s <= 9; return S_OK; }
static HRESULT STDMETHODCALLTYPE boxed_not(void) { return TYPE_E_TYPEMISMATCH; }

// The methods for a value of one sort give it if it is of that. XAML asks this way.
#define OF_SORT(sort_) static HRESULT STDMETHODCALLTYPE boxed_get_##sort_(void *this, void *to) { return boxed_of(this)->sort == sort_ ? boxed_get(this, to) : TYPE_E_TYPEMISMATCH; }
OF_SORT(1) OF_SORT(2) OF_SORT(3) OF_SORT(4) OF_SORT(5) OF_SORT(6) OF_SORT(7) OF_SORT(8) OF_SORT(9) OF_SORT(10) OF_SORT(11)
OF_SORT(14) OF_SORT(15) OF_SORT(16) OF_SORT(17) OF_SORT(18) OF_SORT(19)

#define N (void *)boxed_not
static void *reference_table[] = {(void *)boxed_query, (void *)boxed_add, (void *)boxed_release, (void *)no_iids, (void *)no_name, (void *)base_trust, (void *)boxed_get};
static void *value_table[] = {
    (void *)boxed_query, (void *)boxed_add, (void *)boxed_release, (void *)no_iids, (void *)no_name, (void *)base_trust, (void *)boxed_sort, (void *)boxed_is_number,
    (void *)boxed_get_1, (void *)boxed_get_2, (void *)boxed_get_3, (void *)boxed_get_4, (void *)boxed_get_5, (void *)boxed_get_6, (void *)boxed_get_7, (void *)boxed_get_8,
    (void *)boxed_get_9, (void *)boxed_get_10, (void *)boxed_get_11, N, (void *)boxed_get_16, (void *)boxed_get_14, (void *)boxed_get_15, (void *)boxed_get_17, (void *)boxed_get_18, (void *)boxed_get_19,
    // The arrays.
    N, N, N, N, N, N, N, N, N, N, N, N, N, N, N, N, N, N, N,
};
#undef N

static Boxed *boxed_of(void *this) { return ((Face *)this)->table == reference_table ? (Boxed *)this : (Boxed *)((uint8_t *)this - offsetof(Boxed, value)); }

void *blood_winrt_boxed(const void *value, uint32_t size, const GUID *iid, int32_t sort) {
    Boxed *b = must(calloc(1, sizeof *b));
    if (size > sizeof b->bytes) abort();
    b->reference.table = reference_table;
    b->value.table = value_table;
    b->refs = 1;
    b->iid = *iid;
    b->sort = sort;
    b->size = size;
    memcpy(b->bytes, value, size);
    return b;
}

// A delegate in a box, for whoever takes a handler as just any object.
void *blood_winrt_boxed_teller(const GUID *handler, const GUID *iid, uint64_t token, uint32_t count, uint32_t objects) {
    void *d = blood_winrt_teller(handler, token, count, objects);
    Boxed *b = blood_winrt_boxed(&d, sizeof d, iid, 20 /* of no sort that has a number */);
    b->is_object = 1;
    return b;
}

static int32_t opened(IUnknown *o, const GUID *iid, void *to) {
    IUnknown *it = blood_winrt_given(o, iid);
    if (!it) return 0;
    HRESULT code = ((HRESULT (STDMETHODCALLTYPE *)(void *, void *))(*(void ***)it)[6])(it, to);
    it->lpVtbl->Release(it);
    return code >= 0;
}

// Takes the value out of a box and lets it go. 0 if there is none, or no box.
int32_t blood_winrt_unboxed(IUnknown *o, const GUID *iid, void *to) {
    int32_t is_there = opened(o, iid, to);
    blood_winrt_done(o);
    return is_there;
}

// Where the value is until the next call, for a box that is lent.
uint64_t blood_winrt_unboxed_at(IUnknown *o, const GUID *iid) {
    static __declspec(thread) uint8_t room[64];
    return opened(o, iid, room) ? (uint64_t)room : 0;
}

// A list to go through, of objects or texts that it owns from then on.

typedef struct {
    Face iterable;
    volatile LONG refs;
    GUID iid, each;
    uint32_t count;
    int32_t is_text;
    uint64_t items[];
} List;
typedef struct { Face iterator; volatile LONG refs; List *list; uint32_t at; } Walk;

static HRESULT copied(const List *l, uint32_t i, uint64_t *out) {
    if (l->is_text) return WindowsDuplicateString((HSTRING)l->items[i], (HSTRING *)out);
    IUnknown *o = (IUnknown *)l->items[i];
    if (o) o->lpVtbl->AddRef(o);
    *out = (uint64_t)o;
    return S_OK;
}
static ULONG STDMETHODCALLTYPE list_add(List *l) { return (ULONG)InterlockedIncrement(&l->refs); }
static ULONG STDMETHODCALLTYPE list_release(List *l) {
    LONG left = InterlockedDecrement(&l->refs);
    if (left) return (ULONG)left;
    for (uint32_t i = 0; i < l->count; i++) if (l->is_text) WindowsDeleteString((HSTRING)l->items[i]); else blood_winrt_done((IUnknown *)l->items[i]);
    free(l);
    return 0;
}
static HRESULT STDMETHODCALLTYPE list_query(List *l, const GUID *iid, void **out) {
    if (!out) return E_POINTER;
    *out = is(iid, &l->iid) || is(iid, &UNKNOWN) || is(iid, &INSPECTABLE) || is(iid, &AGILE) ? l : NULL;
    if (!*out) return E_NOINTERFACE;
    list_add(l);
    return S_OK;
}
static ULONG STDMETHODCALLTYPE walk_add(Walk *w) { return (ULONG)InterlockedIncrement(&w->refs); }
static ULONG STDMETHODCALLTYPE walk_release(Walk *w) {
    LONG left = InterlockedDecrement(&w->refs);
    if (!left) { list_release(w->list); free(w); }
    return (ULONG)left;
}
static HRESULT STDMETHODCALLTYPE walk_query(Walk *w, const GUID *iid, void **out) {
    if (!out) return E_POINTER;
    *out = is(iid, &w->list->each) || is(iid, &UNKNOWN) || is(iid, &INSPECTABLE) || is(iid, &AGILE) ? w : NULL;
    if (!*out) return E_NOINTERFACE;
    walk_add(w);
    return S_OK;
}
static HRESULT STDMETHODCALLTYPE walk_current(Walk *w, uint64_t *out) { return w->at < w->list->count ? copied(w->list, w->at, out) : E_BOUNDS; }
static HRESULT STDMETHODCALLTYPE walk_has(Walk *w, uint8_t *has) { *has = w->at < w->list->count; return S_OK; }
static HRESULT STDMETHODCALLTYPE walk_next(Walk *w, uint8_t *has) { if (w->at < w->list->count) w->at++; return walk_has(w, has); }
static HRESULT STDMETHODCALLTYPE walk_many(Walk *w, uint32_t room, uint64_t *out, uint32_t *n) {
    for (*n = 0; *n < room && w->at < w->list->count; ++*n, w->at++) copied(w->list, w->at, &out[*n]);
    return S_OK;
}
static void *walk_table[] = {(void *)walk_query, (void *)walk_add, (void *)walk_release, (void *)no_iids, (void *)no_name, (void *)base_trust, (void *)walk_current, (void *)walk_has, (void *)walk_next, (void *)walk_many};
static HRESULT STDMETHODCALLTYPE list_first(List *l, void **out) {
    Walk *w = calloc(1, sizeof *w);
    if (!w) return E_OUTOFMEMORY;
    w->iterator.table = walk_table;
    w->refs = 1;
    w->list = l;
    list_add(l);
    *out = w;
    return S_OK;
}
static void *list_table[] = {(void *)list_query, (void *)list_add, (void *)list_release, (void *)no_iids, (void *)no_name, (void *)base_trust, (void *)list_first};

void *blood_winrt_list(const uint64_t *items, uint64_t count, int32_t is_text, const GUID *iid, const GUID *each) {
    List *l = must(malloc(sizeof *l + count * sizeof *items));
    *l = (List){.iterable = {list_table}, .refs = 1, .iid = *iid, .each = *each, .count = (uint32_t)count, .is_text = is_text};
    memcpy(l->items, items, count * sizeof *items);
    return l;
}
