// COM objects whose methods are functions in Blood. A class is a list of interfaces with a table of methods for each; an
// object has one part for every interface, each of which starts with the address of such a table, as COM wants it.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <inspectable.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    GUID iid, above;
    // With the three of IUnknown.
    uint32_t count;
    void **table;
    // What answers where the program does not.
    void **otherwise;
} Face;

// An interface that another object answers for.
typedef struct { GUID iid; IUnknown *by; } Other;

typedef struct {
    Face *faces;
    uint32_t count;
    Other *others;
    uint32_t other_count;
    int32_t any_thread;
    void (*gone)(void *);
} Plan;

typedef struct Object Object;
typedef struct { void **table; Object *of; } Part;
struct Object {
    volatile LONG refs;
    const Plan *plan;
    // The object of Windows's that it is wrapped around, if any.
    IInspectable *inner;
    SRWLOCK lock;
    void *state;
    uint64_t size;
    Part parts[];
};

static const GUID UNKNOWN = {0, 0, 0, {0xC0, 0, 0, 0, 0, 0, 0, 0x46}};
static const GUID AGILE = {0x94EA2B94, 0xE9CC, 0x49E0, {0xC0, 0xFF, 0xEE, 0x64, 0xCA, 0x8F, 0x5B, 0x90}};
static const GUID INSPECTABLE = {0xAF86E2E0, 0xB12D, 0x4C6A, {0x9C, 0x5A, 0xD7, 0xAA, 0x65, 0x10, 0x1E, 0x90}};
// Only objects of these classes know it: how one is found behind the interfaces of what it is wrapped around.
static const GUID OWN = {0x7C1D0B6E, 0x52C4, 0x4B0B, {0x9E, 0x3B, 0x1F, 0x6A, 0xD3, 0x58, 0x40, 0xC7}};
static volatile LONG alive;

static int is(const GUID *a, const GUID *b) { return !memcmp(a, b, sizeof *a); }

static ULONG STDMETHODCALLTYPE add(void *this) { return (ULONG)InterlockedIncrement(&((Part *)this)->of->refs); }

static HRESULT STDMETHODCALLTYPE query(void *this, const GUID *iid, void **out) {
    if (!out) return E_POINTER;
    *out = NULL;
    if (!iid) return E_INVALIDARG;
    Object *o = ((Part *)this)->of;
    // Whether two are one object is told by this one, so it has to be the same each time.
    if (is(iid, &UNKNOWN) || (o->plan->any_thread && is(iid, &AGILE)) || is(iid, &OWN)) *out = &o->parts[0];
    for (uint32_t i = 0; !*out && i < o->plan->count; i++) if (is(iid, &o->plan->faces[i].iid) || (is(iid, &INSPECTABLE) && is(&o->plan->faces[i].above, &INSPECTABLE))) *out = &o->parts[i];
    if (!*out) {
        IUnknown *by = (IUnknown *)o->inner;
        for (uint32_t i = 0; i < o->plan->other_count; i++) if (is(iid, &o->plan->others[i].iid)) by = o->plan->others[i].by;
        // What comes from inside counts its references here.
        return by ? by->lpVtbl->QueryInterface(by, iid, out) : E_NOINTERFACE;
    }
    add(this);
    return S_OK;
}

static ULONG STDMETHODCALLTYPE release(void *this) {
    Object *o = ((Part *)this)->of;
    LONG left = InterlockedDecrement(&o->refs);
    if (left) return (ULONG)left;
    // It may be lent to others meanwhile, whose references must not end it a second time.
    o->refs = 1 << 30;
    if (o->plan->gone) o->plan->gone(&o->parts[0]);
    if (o->inner) o->inner->lpVtbl->Release(o->inner);
    free(o->state);
    free(o);
    InterlockedDecrement(&alive);
    return 0;
}

// The caller clears the stack in all of Windows's 64-bit conventions, so it does for any arguments.
static HRESULT STDMETHODCALLTYPE missing(void) { return E_NOTIMPL; }

// What every interface of the Windows Runtime has besides.

static HRESULT STDMETHODCALLTYPE iids(void *this, ULONG *count, GUID **out) {
    const Plan *p = ((Part *)this)->of->plan;
    *count = 0;
    *out = CoTaskMemAlloc(p->count * sizeof(GUID));
    if (!*out) return E_OUTOFMEMORY;
    for (uint32_t i = 0; i < p->count; i++) if (is(&p->faces[i].above, &INSPECTABLE)) (*out)[(*count)++] = p->faces[i].iid;
    return S_OK;
}

static HRESULT STDMETHODCALLTYPE name(void *this, void **out) {
    IInspectable *inner = ((Part *)this)->of->inner;
    *out = NULL;
    return inner ? inner->lpVtbl->GetRuntimeClassName(inner, (HSTRING *)out) : S_OK;
}

static HRESULT STDMETHODCALLTYPE trust(void *this, int32_t *out) { (void)this; *out = 0; return S_OK; }

static Face *face(Plan *p, const GUID *iid) {
    for (uint32_t i = 0; i < p->count; i++) if (is(&p->faces[i].iid, iid)) return &p->faces[i];
    return NULL;
}

static void *must(void *p) { if (!p) abort(); return p; }

Plan *blood_win32_class_new(void) { return must(calloc(1, sizeof(Plan))); }

// 1 if the class did not have it yet.
int32_t blood_win32_class_implement(Plan *p, const GUID *iid, const GUID *above, uint32_t count) {
    if (face(p, iid)) return 0;
    p->faces = must(realloc(p->faces, (p->count + 1) * sizeof(Face)));
    Face *f = &p->faces[p->count++];
    *f = (Face){*iid, *above, count, must(calloc(count, sizeof(void *))), must(calloc(count, sizeof(void *)))};
    f->table[0] = (void *)query;
    f->table[1] = (void *)add;
    f->table[2] = (void *)release;
    if (is(above, &INSPECTABLE)) {
        f->table[3] = (void *)iids;
        f->table[4] = (void *)name;
        f->table[5] = (void *)trust;
    }
    return 1;
}

int32_t blood_win32_class_when(Plan *p, const GUID *iid, uint32_t at, void *function) {
    Face *f = face(p, iid);
    if (!f || at >= f->count || f->table[at]) return 0;
    f->table[at] = function;
    return 1;
}

int32_t blood_win32_class_otherwise(Plan *p, const GUID *iid, uint32_t at, void *function) {
    Face *f = face(p, iid);
    if (!f || at >= f->count) return 0;
    f->otherwise[at] = function;
    return 1;
}

// The reference to it is the class's from then on, which lasts as long as the process.
void blood_win32_class_hand_on(Plan *p, const GUID *iid, IUnknown *by) {
    p->others = must(realloc(p->others, (p->other_count + 1) * sizeof(Other)));
    p->others[p->other_count++] = (Other){*iid, by};
}

void blood_win32_class_when_gone(Plan *p, void (*function)(void *)) { p->gone = function; }
void blood_win32_class_any_thread(Plan *p) { p->any_thread = 1; }

int32_t blood_win32_class_has(Plan *p, const GUID *iid, uint32_t at) {
    Face *f = face(p, iid);
    return f && at < f->count && f->table[at] && f->table[at] != (void *)missing;
}

// An interface begins with the methods of the one it is made from: they are answered in both alike. False if there is nothing.
int32_t blood_win32_class_finish(Plan *p) {
    for (uint32_t i = 0; i < p->count; i++)
        for (uint32_t n = 3; n < p->faces[i].count; n++) if (!p->faces[i].table[n]) p->faces[i].table[n] = p->faces[i].otherwise[n];
    // Those made from others were noted after them.
    for (uint32_t i = 0; i < p->count; i++) {
        Face *f = &p->faces[i], *above = face(p, &f->above);
        for (uint32_t n = 3; above && n < above->count && n < f->count; n++) if (!f->table[n]) f->table[n] = above->table[n];
    }
    for (uint32_t i = 0; i < p->count; i++)
        for (uint32_t n = 3; n < p->faces[i].count; n++) if (!p->faces[i].table[n]) p->faces[i].table[n] = (void *)missing;
    return p->count > 0;
}

int32_t blood_win32_class_make(const Plan *p, const GUID *iid, void **out) {
    Object *o = calloc(1, sizeof(Object) + p->count * sizeof(Part));
    if (!o) return E_OUTOFMEMORY;
    InterlockedIncrement(&alive);
    o->refs = 1;
    o->plan = p;
    InitializeSRWLock(&o->lock);
    for (uint32_t i = 0; i < p->count; i++) o->parts[i] = (Part){p->faces[i].table, o};
    HRESULT code = query(&o->parts[0], iid, out);
    // Without one to give there would be nobody to end it, and it was never used.
    if (code < 0) { free(o); InterlockedDecrement(&alive); return code; }
    release(&o->parts[0]);
    return code;
}

uint32_t blood_win32_class_alive(void) { return (uint32_t)alive; }

// Another's object has its state elsewhere, if any.
static Object *own(void *this) {
    if (!this) return NULL;
    if ((*(void ***)this)[0] == (void *)query) return ((Part *)this)->of;
    Part *part = NULL;
    IUnknown *o = this;
    if (o->lpVtbl->QueryInterface(o, &OWN, (void **)&part) < 0 || !part) return NULL;
    release(part);
    return part->of;
}

// Wraps an object around another, which counts its references by that one: `outer` is what `make` gave.
void blood_win32_class_set_inner(void *outer, IInspectable *inner) {
    Object *o = own(outer);
    if (o) o->inner = inner;
}

// What a method does without the program's answer: that of the object inside.
int32_t blood_win32_class_base(IUnknown *this, const GUID *iid, uint32_t n, IUnknown **out, uint64_t *at) {
    Object *o = own(this);
    IUnknown *from = o ? (IUnknown *)o->inner : this;
    *out = NULL;
    if (!from) return E_NOTIMPL;
    HRESULT code = from->lpVtbl->QueryInterface(from, iid, (void **)out);
    if (code >= 0) *at = (uint64_t)(*(void ***)*out)[n];
    return code;
}

int32_t blood_win32_class_set_state(void *this, const void *bytes, uint64_t size) {
    Object *o = own(this);
    if (!o) return 0;
    void *copy = must(malloc(size ? size : 1));
    if (size) memcpy(copy, bytes, size);
    AcquireSRWLockExclusive(&o->lock);
    void *before = o->state;
    o->state = copy;
    o->size = size;
    ReleaseSRWLockExclusive(&o->lock);
    free(before);
    return 1;
}

// How large it is, copied if there is room for it. -1 if there is none.
int64_t blood_win32_class_state(void *this, void *to, uint64_t room) {
    Object *o = own(this);
    if (!o) return -1;
    AcquireSRWLockShared(&o->lock);
    int64_t size = o->state ? (int64_t)o->size : -1;
    if (size > 0 && (uint64_t)size <= room) memcpy(to, o->state, (size_t)size);
    ReleaseSRWLockShared(&o->lock);
    return size;
}

uint64_t blood_win32_class_place(const void *of) { return (uint64_t)of; }
