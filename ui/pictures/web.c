// Pictures on the web that somebody shows: between the loader, on the thread of the windows, and whoever fetches them, on any other.
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "shelf.h"
#include "threads.h"
#ifdef __APPLE__
#include <TargetConditionals.h>
#endif

#ifdef _WIN32
#include <windows.h>
static SRWLOCK lock = SRWLOCK_INIT;
static CONDITION_VARIABLE more = CONDITION_VARIABLE_INIT;
#define LOCK() AcquireSRWLockExclusive(&lock)
#define UNLOCK() ReleaseSRWLockExclusive(&lock)
#define WAIT() SleepConditionVariableSRW(&more, &lock, INFINITE, 0)
#define TELL() WakeAllConditionVariable(&more)
#else
#include <pthread.h>
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t more = PTHREAD_COND_INITIALIZER;
#define LOCK() pthread_mutex_lock(&lock)
#define UNLOCK() pthread_mutex_unlock(&lock)
#define WAIT() pthread_cond_wait(&more, &lock)
#define TELL() pthread_cond_broadcast(&more)
#endif

// The numbers of these have it, and those of what is read from files do not.
#define WEB 0x80000000u

typedef struct want {
    struct want *next;
    uint32_t id;
    // Somebody fetches it; nothing more will come of it; something came that has not been taken.
    int given, over, news;
    // How many bytes there are so far and in all, 0 if nobody knows, and whether that was told since it was asked for last.
    int stride;
    uint64_t so_far, all;
    double away;
    // What came last: 0 for nothing, 1 for the path of a file, 2 for the picture itself.
    int kind;
    uint8_t *got;
    size_t size;
    time_t since;
    size_t url, only;
    // The address, and after it the places it may come from.
    uint8_t words[];
} want;

// Oldest first.
static want *wants;
static uint32_t last_id;
static int closed;
// Whether anybody ever fetched one, and whether it was said that nobody does.
static int opened, told;

static want *of(uint32_t id) { want *w = wants; while (w && w->id != id) w = w->next; return w; }

static void end(want *w) {
    want **at = &wants;
    while (*at != w) at = &(*at)->next;
    *at = w->next;
    free(w->got);
    free(w);
}

// 0 if there is no memory.
uint32_t blood_loads_web_ask(const uint8_t *url, size_t url_size, const uint8_t *only, size_t only_size) {
    want *w = calloc(1, sizeof *w + url_size + only_size);
    if (!w) return 0;
    w->url = url_size;
    w->only = only_size;
    w->since = time(0);
    if (url_size) memcpy(w->words, url, url_size);
    if (only_size) memcpy(w->words + url_size, only, only_size);
    LOCK();
    last_id = (last_id + 1) & ~WEB;
    if (!last_id) last_id = 1;
    const uint32_t id = w->id = last_id | WEB;
    want **at = &wants;
    while (*at) at = &(*at)->next;
    *at = w;
    TELL();
    UNLOCK();
    return id;
}

// Nobody shows it any more. Who fetches it learns that from `blood_loads_web_wanted`.
void blood_loads_web_drop(uint32_t id) { LOCK(); want *w = of(id); if (w) end(w); UNLOCK(); }

void blood_loads_web_away(uint32_t id, double away) { LOCK(); want *w = of(id); if (w) w->away = away; UNLOCK(); }

// The oldest of which something came, or 0. `last` is whether that was all.
uint32_t blood_loads_web_came(int32_t *kind, int32_t *last, uint64_t *size) {
    LOCK();
    want *w = wants;
    while (w && !w->news) w = w->next;
    const uint32_t id = w ? w->id : 0;
    if (w) { *kind = w->kind; *last = w->over; *size = w->size; }
    UNLOCK();
    return id;
}

// What came, after which it is gone if that was all. 0 if something else came meanwhile: ask again.
int32_t blood_loads_web_take(uint32_t id, uint8_t *to, size_t room) {
    LOCK();
    want *w = of(id);
    const int ok = w && w->news && w->size == room;
    if (ok) {
        if (room) memcpy(to, w->got, room);
        free(w->got);
        w->got = 0;
        w->size = 0;
        w->news = 0;
        if (w->over) end(w);
    }
    UNLOCK();
    return ok;
}

// The nearest that nobody fetches yet, and of those the oldest. Waits until there is one; 0 after `blood_loads_web_close`.
uint32_t blood_loads_web_next(uint64_t *url, uint64_t *only) {
    LOCK();
    for (;;) {
        want *w = 0;
        for (want *o = wants; o && !closed; o = o->next) if (!o->given && (!w || o->away < w->away)) w = o;
        if (w || closed) {
            const uint32_t id = w ? w->id : 0;
            if (w) { w->given = 1; *url = w->url; *only = w->only; }
            UNLOCK();
            return id;
        }
        WAIT();
    }
}

// Its address, and then the places. 0 if nobody shows it any more.
int32_t blood_loads_web_words(uint32_t id, uint8_t *to, size_t room) {
    LOCK();
    want *w = of(id);
    const int ok = w && w->url + w->only == room;
    if (ok && room) memcpy(to, w->words, room);
    UNLOCK();
    return ok;
}

int32_t blood_loads_web_wanted(uint32_t id) { LOCK(); const int is = !closed && of(id); UNLOCK(); return is; }

// `kind` as above. What came before and was not taken is forgotten.
void blood_loads_web_give(uint32_t id, int32_t kind, const uint8_t *got, size_t size, int32_t last) {
    uint8_t *copy = malloc(size ? size : 1);
    if (copy && size) memcpy(copy, got, size);
    LOCK();
    want *w = of(id);
    const int heard = w != 0;
    if (w) {
        free(w->got);
        w->got = copy;
        w->size = copy ? size : 0;
        w->kind = copy ? kind : 0;
        w->over = last;
        w->news = 1;
        w->stride = 0;
        copy = 0;
    }
    UNLOCK();
    free(copy);
    if (heard) blood_loads_call();
}

// So much of it is there.
void blood_loads_web_tell(uint32_t id, uint64_t so_far, uint64_t all) {
    LOCK();
    want *w = of(id);
    const int heard = w != 0;
    if (w) { w->so_far = so_far; w->all = all; w->stride = 1; }
    UNLOCK();
    if (heard) blood_loads_call();
}

// One of which more has come since the last call, or 0.
uint32_t blood_loads_web_stride(uint64_t *so_far, uint64_t *all) {
    LOCK();
    want *w = wants;
    while (w && !w->stride) w = w->next;
    const uint32_t id = w ? w->id : 0;
    if (w) { w->stride = 0; *so_far = w->so_far; *all = w->all; }
    UNLOCK();
    return id;
}

// From now on they are fetched, or no longer: then nobody is left waiting for the next one, and what was begun may be asked for again.
void blood_loads_web_open(void) { LOCK(); closed = 0; opened = 1; for (want *w = wants; w; w = w->next) if (!w->over) w->given = 0; UNLOCK(); }
void blood_loads_web_close(void) { LOCK(); closed = 1; TELL(); UNLOCK(); }

// Whether one has waited for a while in an app that fetches none at all. True only once.
int32_t blood_loads_web_forgotten(void) {
    LOCK();
    const int is = !opened && !told && wants && time(0) - wants->since > 3;
    if (is) told = 1;
    UNLOCK();
    return is;
}

// How many bytes of them may be on the disk.
uint64_t blood_loads_web_most(void) {
#if defined(__ANDROID__) || (defined(__APPLE__) && TARGET_OS_IPHONE)
    return (uint64_t)128 << 20;
#else
    return (uint64_t)256 << 20;
#endif
}

// Beside the shelf, so there is none where nothing is to be kept. How long its name is, or 0.
uint64_t blood_loads_web_folder(uint8_t *to, size_t room) {
    char name[1100];
    const size_t n = blood_shelf_folder(name, sizeof name) ? strlen(name) : 0;
    if (!n || n + 4 > room) return 0;
    memcpy(to, name, n);
    memcpy(to + n, "-web", 4);
    return n + 4;
}
