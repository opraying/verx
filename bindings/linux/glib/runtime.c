// What the bindings need besides the libraries themselves. The few declarations are written out, so that no headers are
// needed to build for another machine: all of it is the stable ABI of GLib 2.
#include <dlfcn.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

typedef struct { size_t type; union { int32_t i; uint32_t u; int64_t l; float f; double d; void *p; } data[2]; } Value;
typedef struct { uint32_t bits; void *marshal; void *data; void *notifiers; } Closure;
typedef struct { Closure closure; int64_t otherwise; void *with; } Heard;
typedef struct List { void *data; struct List *next; } List;

extern void g_free(void *);
extern void *g_malloc0(size_t);
extern char *g_strndup(const char *, size_t);
extern void g_strfreev(char **);
extern int g_utf8_validate(const char *, ptrdiff_t, const char **);
extern char *g_utf8_make_valid(const char *, ptrdiff_t);
extern void g_list_free(void *);
extern void g_slist_free(void *);
extern void g_error_free(void *);
extern const char *g_quark_to_string(uint32_t);
extern void *g_object_ref(void *);
extern void *g_object_ref_sink(void *);
extern void g_object_unref(void *);
extern int g_object_is_floating(void *);
extern void *g_boxed_copy(size_t, const void *);
extern void g_boxed_free(size_t, void *);
extern size_t g_type_from_name(const char *);
extern int g_type_check_instance_is_a(void *, size_t);
extern size_t g_type_fundamental(size_t);
extern Value *g_value_init(Value *, size_t);
extern void g_value_copy(const Value *, Value *);
extern void g_value_unset(Value *);
extern void g_value_set_object(Value *, void *);
extern size_t g_object_get_type(void);
extern void *g_closure_new_simple(uint32_t, void *);
extern void g_closure_set_marshal(void *, void *);
extern unsigned long g_signal_connect_closure(void *, const char *, void *, int);
extern int g_main_context_iteration(void *, int);
extern int g_main_context_is_owner(void *);
extern int g_main_context_acquire(void *);
extern void g_main_context_release(void *);
extern uint32_t g_timeout_add(uint32_t, void *, void *);
extern uint32_t g_timeout_add_full(int, uint32_t, void *, void *, void *);
extern uint32_t g_idle_add(void *, void *);
extern int g_source_remove(uint32_t);
extern int64_t g_get_monotonic_time(void);
extern void g_mutex_lock(void *);
extern void g_mutex_unlock(void *);

// How the references to a thing are counted: "o" as a GObject is, "b" and the name of the function that gives the type
// of a boxed one, "r" and the names of its own two functions, "r" and "g_variant_ref_sink,g_variant_unref".

typedef struct { const char *how; void *more; void *less; size_t type; } Counted;
static Counted known[1024];
static struct { void *p; uint32_t i[2]; } lock;

static Counted counted(const char *how) {
    size_t at = ((uintptr_t)how >> 2) % 1024;
    g_mutex_lock(&lock);
    while (known[at].how && strcmp(known[at].how, how) != 0) at = (at + 1) % 1024;
    if (!known[at].how) {
        Counted c = {how, 0, 0, 0};
        if (how[0] == 'b') {
            size_t (*type)(void) = (size_t (*)(void))dlsym(RTLD_DEFAULT, how + 1);
            c.type = type ? type() : 0;
        } else {
            char name[128];
            const char *comma = strchr(how, ',');
            size_t n = (size_t)(comma - how) - 1;
            memcpy(name, how + 1, n);
            name[n] = 0;
            c.more = dlsym(RTLD_DEFAULT, name);
            c.less = dlsym(RTLD_DEFAULT, comma + 1);
        }
        known[at] = c;
    }
    Counted c = known[at];
    g_mutex_unlock(&lock);
    return c;
}

// One more reference, or a copy where there is nothing to count. An object that floats still does then: while it is being
// made its class's own functions get to see it, and must not take it from whoever makes it.
void *blood_glib_retain(void *o, const char *how) {
    if (!o) return NULL;
    if (how[0] == 'o') return g_object_ref(o);
    Counted c = counted(how);
    if (how[0] == 'b') return g_boxed_copy(c.type, o);
    return ((void *(*)(void *))c.more)(o);
}

// What a constructor gives without giving it away: a new widget, which floats and becomes the caller's, or a new window,
// which GTK keeps as well.
void *blood_glib_made(void *o, const char *how) { return o && how[0] == 'o' ? g_object_ref_sink(o) : blood_glib_retain(o, how); }

void blood_glib_release(void *o, const char *how) {
    if (how[0] == 'o') { g_object_unref(o); return; }
    Counted c = counted(how);
    if (how[0] == 'b') g_boxed_free(c.type, o);
    else ((void (*)(void *))c.less)(o);
}

// A result that is the caller's already, though a new widget still floats.
void *blood_glib_take(void *o, const char *how) {
    if (o && how[0] == 'o' && g_object_is_floating(o)) g_object_ref_sink(o);
    return o;
}

int blood_glib_is_a(void *o, const char *type) {
    size_t (*get)(void) = (size_t (*)(void))dlsym(RTLD_DEFAULT, type);
    return get && g_type_check_instance_is_a(o, get());
}

// Text. Blood stops at bytes that are not UTF-8, and file names may have some.

char *blood_glib_text(const char *p, size_t n) { return g_strndup(n ? p : "", n); }

const char *blood_glib_read(const char *p) {
    static _Thread_local char *fixed;
    if (!p || g_utf8_validate(p, -1, NULL)) return p;
    g_free(fixed);
    fixed = g_utf8_make_valid(p, -1);
    return fixed;
}

void *blood_glib_texts(uint64_t n) { return g_malloc0((n + 1) * sizeof(char *)); }
void blood_glib_texts_set(char **v, uint64_t i, char *text) { v[i] = text; }
const char *blood_glib_texts_at(char **v, uint64_t i) { return v ? blood_glib_read(v[i]) : NULL; }

// GList and GSList begin alike.

uint64_t blood_glib_list_len(List *l) { uint64_t n = 0; for (; l; l = l->next) n++; return n; }
void blood_glib_list_read(List *l, uint64_t *out, uint64_t n) { for (uint64_t i = 0; l && i < n; l = l->next) out[i++] = (uint64_t)l->data; }
extern void *g_list_prepend(void *, void *);
void *blood_glib_list_of(void *const *all, uint64_t n) { void *l = NULL; while (n) l = g_list_prepend(l, all[--n]); return l; }
void blood_glib_list_free(void *l, int single) { if (single) g_slist_free(l); else g_list_free(l); }

// { quark, code, message }
typedef struct { uint32_t domain; int32_t code; char *message; } Error;
const char *blood_glib_error_domain(Error *e) { return g_quark_to_string(e->domain); }
int32_t blood_glib_error_code(Error *e) { return e->code; }
const char *blood_glib_error_message(Error *e) { return blood_glib_read(e->message); }
extern uint32_t g_quark_from_string(const char *);
extern void g_set_error_literal(Error **, uint32_t, int32_t, const char *);
// The other way round, for a function of the program's that C called. An error has to be of some domain.
void blood_glib_error_put(Error **to, const char *domain, int32_t code, const char *message) {
    g_set_error_literal(to, g_quark_from_string(domain[0] ? domain : "g-io-error-quark"), code, message);
}

// Signals. A closure of Blood's lives no longer than the call it is given to, so there is one for all signals, given to
// the call that runs the loop. Each signal comes with the number it was connected with.

typedef struct { uint64_t token; const Value *args; uint64_t count; Value *answer; } Signal;
typedef void (*Hear)(const Signal *);
typedef struct Waiting { struct Waiting *next; uint64_t token, count; Value args[]; } Waiting;

static _Thread_local Hear hear;
static _Thread_local int busy;
static struct { void *p; uint32_t i[2]; } gate;
static Waiting *first, **last = &first;

static Waiting *next_waiting(void) {
    g_mutex_lock(&gate);
    Waiting *w = first;
    if (w) { first = w->next; if (!first) last = &first; }
    g_mutex_unlock(&gate);
    return w;
}

// Those that came while the closure was at work, in their order.
static void drain(void) {
    Waiting *w;
    while (hear && !busy && (w = next_waiting())) {
        Signal s = {w->token, w->args, w->count, NULL};
        busy = 1;
        hear(&s);
        busy = 0;
        for (uint64_t i = 0; i < w->count; i++) g_value_unset(&w->args[i]);
        g_free(w);
    }
}

static int drain_later(void *unused) { (void)unused; drain(); return 0; }

void blood_glib_answer(Value *answer, int64_t v);

// For the packages above as well. What is not to come late, as a drawing, is only for `blood_glib_now`.
void blood_glib_deliver(uint64_t token, const Value *args, uint64_t count, Value *answer) {
    if (hear && !busy) {
        Signal s = {token, args, count, answer};
        busy = 1;
        hear(&s);
        busy = 0;
        drain();
        return;
    }
    // The closure is changing what is around it right now, or it is another thread's: it hears of this afterwards.
    Waiting *w = g_malloc0(sizeof(Waiting) + count * sizeof(Value));
    w->token = token;
    w->count = count;
    for (uint64_t i = 0; i < count; i++) { g_value_init(&w->args[i], args[i].type); g_value_copy(&args[i], &w->args[i]); }
    g_mutex_lock(&gate);
    *last = w;
    last = &w->next;
    g_mutex_unlock(&gate);
    if (!hear) g_idle_add(drain_later, NULL);
}

int blood_glib_now(uint64_t token, const Value *args, uint64_t count) {
    if (!hear || busy) return 0;
    blood_glib_deliver(token, args, count, NULL);
    return 1;
}

static void marshal(Closure *c, Value *answer, uint32_t n, const Value *args, void *hint, void *data) {
    (void)hint; (void)data;
    // What holds if the closure says nothing, or cannot be asked now.
    if (answer) blood_glib_answer(answer, ((Heard *)c)->otherwise);
    void *with = ((Heard *)c)->with;
    if (!with || n > 15) { blood_glib_deliver((uint64_t)c->data, args, n, answer); return; }
    Value all[16];
    memset(all, 0, sizeof all);
    memcpy(all, args, n * sizeof(Value));
    all[n].type = **(size_t **)with;
    all[n].data[0].p = with;
    blood_glib_deliver((uint64_t)c->data, all, n + 1, answer);
}

// For GTK to connect. `with` comes as the last value; whoever asks sees to it that the closure does not outlive it.
void *blood_glib_closure(uint64_t token, void *with) {
    Heard *c = g_closure_new_simple(sizeof(Heard), (void *)token);
    c->with = with;
    g_closure_set_marshal(c, marshal);
    return c;
}

uint64_t blood_glib_connect_answering(void *o, const char *name, uint64_t token, int64_t otherwise) {
    Heard *c = g_closure_new_simple(sizeof(Heard), (void *)token);
    c->otherwise = otherwise;
    g_closure_set_marshal(c, marshal);
    return g_signal_connect_closure(o, name, c, 0);
}
uint64_t blood_glib_connect(void *o, const char *name, uint64_t token) { return blood_glib_connect_answering(o, name, token, 0); }

// What an `…_async` call answers with: the object that was asked, and the result to give to `…_finish`.
static void ready(void *source, void *result, void *token) {
    Value args[2];
    memset(args, 0, sizeof args);
    for (int i = 0; i < 2; i++) { g_value_init(&args[i], g_object_get_type()); g_value_set_object(&args[i], i ? result : source); }
    blood_glib_deliver((uint64_t)token, args, 2, NULL);
    for (int i = 0; i < 2; i++) g_value_unset(&args[i]);
}
uint64_t blood_glib_ready(void) { return (uint64_t)ready; }

static int once(void *token) { blood_glib_deliver((uint64_t)token, NULL, 0, NULL); return 0; }
static int again(void *token) { blood_glib_deliver((uint64_t)token, NULL, 0, NULL); return 1; }
uint32_t blood_glib_after(uint32_t ms, uint64_t token) { return ms ? g_timeout_add(ms, once, (void *)token) : g_idle_add(once, (void *)token); }
uint32_t blood_glib_every(uint32_t ms, uint64_t token) { return g_timeout_add(ms, again, (void *)token); }

static _Thread_local int running;
void blood_glib_quit(void) { running = 0; }

// Lets `f` hear while `body` runs. A loop within a loop has its own closure until it ends.
void blood_glib_while(Hear f, void (*body)(void *), void *with) {
    Hear was_hear = hear;
    int was_busy = busy, was_running = running;
    hear = f;
    busy = 0;
    running = 1;
    drain();
    body(with);
    hear = was_hear;
    busy = was_busy;
    running = was_running;
}

static void until_quit(void *unused) { (void)unused; while (running) g_main_context_iteration(NULL, 1); }
void blood_glib_run(Hear f) { blood_glib_while(f, until_quit, NULL); }

static int wake(void *unused) { (void)unused; return 1; }
static void until_time(void *ms) {
    int64_t end = g_get_monotonic_time() + (int64_t)(uintptr_t)ms * 1000;
    uint32_t alarm = g_timeout_add(5, wake, NULL);
    while (running && g_get_monotonic_time() < end) g_main_context_iteration(NULL, 1);
    g_source_remove(alarm);
}
void blood_glib_run_for(uint32_t ms, Hear f) { blood_glib_while(f, until_time, (void *)(uintptr_t)ms); }

static void until_idle(void *unused) { (void)unused; while (running && g_main_context_iteration(NULL, 0)) {} }
void blood_glib_settle(Hear f) { blood_glib_while(f, until_idle, NULL); }

// What came with a signal. The fundamental types are numbered by fours: 5 is a boolean, 6 an int…
static const Value *at(const Value *args, uint64_t count, uint64_t i) { return i < count ? &args[i] : NULL; }
static uint64_t kind(const Value *v) { return v ? g_type_fundamental(v->type) >> 2 : 0; }

int64_t blood_glib_value_i64(const Value *args, uint64_t count, uint64_t i) {
    const Value *v = at(args, count, i);
    switch (kind(v)) {
        case 3: return (int8_t)v->data[0].i;
        case 4: return (uint8_t)v->data[0].u;
        case 5: case 6: return v->data[0].i;
        case 7: case 13: return v->data[0].u;
        case 8: case 9: case 10: case 11: case 12: return v->data[0].l;
        default: return 0;
    }
}
double blood_glib_value_f64(const Value *args, uint64_t count, uint64_t i) {
    const Value *v = at(args, count, i);
    switch (kind(v)) { case 14: return v->data[0].f; case 15: return v->data[0].d; default: return (double)blood_glib_value_i64(args, count, i); }
}
const char *blood_glib_value_text(const Value *args, uint64_t count, uint64_t i) {
    const Value *v = at(args, count, i);
    return kind(v) == 16 ? blood_glib_read(v->data[0].p) : NULL;
}
void *blood_glib_value_pointer(const Value *args, uint64_t count, uint64_t i) {
    const Value *v = at(args, count, i);
    return kind(v) > 16 || kind(v) == 2 ? v->data[0].p : NULL;
}
void blood_glib_value_copy(const Value *args, uint64_t count, uint64_t i, void *out, uint64_t size) {
    const void *from = blood_glib_value_pointer(args, count, i);
    if (from) memcpy(out, from, size);
}
void blood_glib_answer(Value *answer, int64_t v) {
    switch (kind(answer)) {
        case 5: case 6: case 13: case 7: answer->data[0].i = (int32_t)v; break;
        case 8: case 9: case 10: case 11: case 12: answer->data[0].l = v; break;
        default: break;
    }
}

// Whether the libraries are those of that GNOME, as in releases.blood. GTK and the others are only asked if they are here.
extern const uint32_t glib_minor_version;
static int has_minor(const char *function, uint32_t least) {
    uint32_t (*minor)(void) = (uint32_t (*)(void))dlsym(RTLD_DEFAULT, function);
    return !minor || minor() >= least;
}
int blood_glib_released_with(uint64_t gnome) {
    if (gnome < 43) return 1;
    uint32_t since = (uint32_t)(gnome - 43);
    int (*pango)(void) = (int (*)(void))dlsym(RTLD_DEFAULT, "pango_version");
    return glib_minor_version >= 74 + 2 * since && has_minor("gtk_get_minor_version", 8 + 2 * since) &&
           has_minor("adw_get_minor_version", 2 + since) && (!pango || pango() >= (gnome < 46 ? 15000 : 15200));
}
