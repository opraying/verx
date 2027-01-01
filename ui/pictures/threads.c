// Threads of the system that call Blood. In C because Blood starts threads only inside a scope, and an app that asks for no background
// work has none around its event loop.
#define _CRT_SECURE_NO_WARNINGS
#ifdef __linux__
// For pthread_setname_np.
#define _GNU_SOURCE
#endif
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "shelf.h"
#include "threads.h"

#ifdef _WIN32
#include <windows.h>
static SRWLOCK lock = SRWLOCK_INIT;
static CONDITION_VARIABLE more = CONDITION_VARIABLE_INIT, fewer = CONDITION_VARIABLE_INIT;
#define LOCK() AcquireSRWLockExclusive(&lock)
#define UNLOCK() ReleaseSRWLockExclusive(&lock)
#define WAIT(c) SleepConditionVariableSRW(&c, &lock, INFINITE, 0)
#define TELL(c) WakeAllConditionVariable(&c)
#else
#include <pthread.h>
#if defined(__APPLE__)
#include <malloc/malloc.h>
#elif defined(__GLIBC__)
#include <malloc.h>
#endif
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>
#ifdef __APPLE__
#include <TargetConditionals.h>
#include <pthread/qos.h>
#endif
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t more = PTHREAD_COND_INITIALIZER, fewer = PTHREAD_COND_INITIALIZER;
#define LOCK() pthread_mutex_lock(&lock)
#define UNLOCK() pthread_mutex_unlock(&lock)
#define WAIT(c) pthread_cond_wait(&c, &lock)
#define TELL(c) pthread_cond_broadcast(&c)
#endif

enum { WAITS, RUNS, DONE, FAILED };
typedef struct job {
    struct job *next;
    uint32_t id;
    int state, dropped, system, p3;
    uint32_t lacks;
    // What the system draws, if it reads this one or takes our pixels.
    void *made;
    // How far it is from what is in sight.
    double away;
    char *path;
    uint8_t *file, *dots;
    size_t size, room;
    // How many pixels to read, and how many there are.
    uint64_t wide, high, own;
} job;

// A drawing that has more in it than was drawn, until somebody asks.
typedef struct fault { struct fault *next; uint32_t lacks; char path[]; } fault;
static fault *faults;

// Oldest first.
static job *jobs;
static uint32_t last_id;
static int threads, resting, shelving;
// What reading has cost so far.
static uint64_t spent, reads;
// Pixels read since memory was given back, and how many are enough to do it again.
static uint64_t untidy;
#define MUCH 200000000u

// How long the thread that asks was busy, in nanoseconds, whatever else the computer does.
uint64_t blood_loads_busy(void) {
#ifdef _WIN32
    FILETIME a, b, kernel, user;
    if (!GetThreadTimes(GetCurrentThread(), &a, &b, &kernel, &user)) return 0;
    return (((uint64_t)kernel.dwHighDateTime << 32 | kernel.dwLowDateTime) + ((uint64_t)user.dwHighDateTime << 32 | user.dwLowDateTime)) * 100;
#else
    struct timespec t;
    return clock_gettime(CLOCK_THREAD_CPUTIME_ID, &t) ? 0 : (uint64_t)t.tv_sec * 1000000000u + (uint64_t)t.tv_nsec;
#endif
}

uint64_t blood_loads_spent(uint64_t *count) { LOCK(); uint64_t s = spent; *count = reads; UNLOCK(); return s; }
static void (*wake)(void);

// Written in Blood.
extern int32_t blood_loads_work(const uint8_t *file, size_t size, uint64_t wide, uint64_t high, int32_t more, uint8_t *dots, size_t room);

extern void *blood_loads_system_read(const char *path, const uint8_t *file, size_t size, uint64_t wide, uint64_t high);
// The same as pixels, where the system makes no image of its own on a thread.
extern int blood_loads_system_dots(const char *path, const uint8_t *file, size_t size, uint64_t wide, uint64_t high, uint8_t *dots);
extern void *blood_loads_system_wrap(uint8_t *dots, uint64_t wide, uint64_t high, int p3);
extern const int blood_loads_system_wraps;
extern void blood_loads_system_free(void *made);
extern void *blood_loads_system_keep(void *made);
extern uint8_t *blood_loads_system_pack(void *made, size_t *size);
extern int blood_loads_system_solid(void *made);
// Written in Blood: a JPEG of pixels nothing shows through. How long it is, or 0 if there is no room for it.
extern uint64_t blood_loads_pack(const uint8_t *dots, size_t size, uint64_t wide, uint64_t high, uint8_t *to, size_t room);

// Each may need a hundred megabytes for a photo, so a phone has fewer.
#if defined(__ANDROID__) || (defined(__APPLE__) && TARGET_OS_IPHONE)
enum { MOST_THREADS = 4 };
#else
enum { MOST_THREADS = 8 };
#endif
#define LARGEST ((size_t)512 << 20)
// Of the main thread an iPhone has 1 MB, and of others half of that.
#define STACK ((size_t)8 << 20)

static FILE *opened(const char *path) {
#ifdef _WIN32
    wchar_t name[4096];
    if (!MultiByteToWideChar(CP_UTF8, 0, path, -1, name, 4096)) return 0;
    return _wfopen(name, L"rb");
#else
    return fopen(path, "rb");
#endif
}

static uint8_t *whole(const char *path, size_t *size) {
    FILE *f = opened(path);
    if (!f) return 0;
    size_t room = 1 << 16, n = 0;
    uint8_t *all = malloc(room);
    while (all) {
        n += fread(all + n, 1, room - n, f);
        if (n < room) break;
        uint8_t *larger = room < LARGEST ? realloc(all, room * 2) : 0;
        if (!larger) { free(all); all = 0; } else { all = larger; room *= 2; }
    }
    if (all && ferror(f)) { free(all); all = 0; }
    fclose(f);
    *size = n;
    return all;
}

// Written in Blood: a large photo in pieces, in three steps, each for all of its numbers in any order. What `plan` says: how many pieces
// the first step has, the bytes of each and of all, then pieces and bytes of the other two, and what `work` would return.
extern int32_t blood_loads_plan(const uint8_t *file, size_t size, uint64_t wide, uint64_t high, int32_t more, uint64_t *plan, size_t count);
extern int32_t blood_loads_piece(const uint8_t *file, size_t size, uint64_t wide, uint64_t high, int32_t more, int32_t step, uint64_t i, const uint8_t *from, size_t many, uint8_t *to, size_t room);

// One step of such a photo. Its thread and all that have nothing better to do take one piece after the other.
typedef struct crew {
    struct crew *next;
    const job *j;
    int step, bad;
    uint64_t count, given, left;
    const uint8_t *from;
    uint8_t *to;
    size_t many, each, all;
} crew;
static crew *crews;
static void serve(void *none);

// With the lock, which it lets go of meanwhile.
static void help(crew *c) {
    const uint64_t i = c->given++;
    // Nobody waits for the rest of one that failed, or that was dropped.
    if (!c->bad && !c->j->dropped) {
        UNLOCK();
        const size_t at = (size_t)i * c->each;
        const int ok = blood_loads_piece(c->j->file, c->j->size, c->j->wide, c->j->high, blood_loads_system_wraps, c->step, i, c->from, c->many, c->to + at, c->all - at < c->each ? c->all - at : c->each);
        LOCK();
        if (!ok) c->bad = 1;
    } else c->bad = 1;
    if (!--c->left) TELL(fewer);
}

static int share(const job *j, int step, uint64_t count, const uint8_t *from, size_t many, uint8_t *to, size_t each, size_t all) {
    crew c = {0, j, step, 0, count, 0, count, from, to, many, each, all};
    LOCK();
    c.next = crews;
    crews = &c;
    for (uint64_t n = (uint64_t)resting + 1; n < count && threads < blood_loads_most_threads() && blood_loads_start(serve, 0); n++) threads++;
    TELL(more);
    while (c.given < count) help(&c);
    while (c.left) WAIT(fewer);
    crew **at = &crews;
    while (*at != &c) at = &(*at)->next;
    *at = c.next;
    UNLOCK();
    return !c.bad;
}

// What `blood_loads_work` returns, or -1 if it is not one for several threads.
static int read_shared(const job *j) {
    uint64_t p[8];
    if (blood_loads_most_threads() < 2 || !blood_loads_plan(j->file, j->size, j->wide, j->high, blood_loads_system_wraps, p, 8)) return -1;
    const size_t all = (size_t)p[2];
    uint8_t *tiles = malloc(all), *rows = p[5] ? malloc(j->room) : j->dots;
    int ok = tiles && rows && share(j, 0, p[0], 0, 0, tiles, (size_t)p[1], all) && share(j, 1, p[3], tiles, all, rows, (size_t)p[4], j->room);
    free(tiles);
    ok = ok && (!p[5] || share(j, 2, p[5], rows, j->room, j->dots, (size_t)p[6], j->room));
    if (rows != j->dots) free(rows);
    return ok ? (int)p[7] : 0;
}

static void let_go(job *j) { if (j->made) blood_loads_system_free(j->made); free(j->path); free(j->file); free(j->dots); free(j); }

static void unlink_job(job *j) {
    job **at = &jobs;
    while (*at && *at != j) at = &(*at)->next;
    if (*at) *at = j->next;
}

// Whether reading a small copy is so much less than reading the file that it is worth the room.
static int worth(const job *j) { return j->path && j->own >= 1000000 && j->own >= j->wide * j->high * 4; }

static int solid(const uint8_t *dots, size_t size) {
    uint8_t all = 255;
    for (size_t i = 3; i < size; i += 4) all &= dots[i];
    return all == 255;
}

static int read_job(job *j, const char *path) {
    if (j->system) {
        if (blood_loads_system_wraps) return (j->made = blood_loads_system_read(path, j->file, j->size, j->wide, j->high)) != 0;
        if (!j->dots) j->dots = malloc(j->room);
        return j->dots && blood_loads_system_dots(path, j->file, j->size, j->wide, j->high, j->dots);
    }
    if (path) j->file = whole(path, &j->size);
    if (!j->dots) j->dots = j->file ? malloc(j->room) : 0;
    // Where the system makes an image of the pixels, they may have the colors of a wide screen.
    int ok = j->dots && j->file ? read_shared(j) : 0;
    if (ok < 0) ok = blood_loads_work(j->file, j->size, j->wide, j->high, blood_loads_system_wraps, j->dots, j->room);
    j->p3 = (ok & 255) == 2;
    j->lacks = (uint32_t)ok >> 8;
    // HEIC and AVIF have more kinds than we read. The system may know this one.
    const int film = !ok && j->file && j->size > 8 && !memcmp(j->file + 4, "ftyp", 4);
    if (path) { free(j->file); j->file = 0; }
    if (film) { free(j->dots); j->dots = 0; j->system = 1; return read_job(j, path); }
    return ok;
}

// A photo of twelve megapixels takes fifty megabytes for a moment, and what is freed stays with the app until somebody says that it may go.
static void tidy(void) {
#if defined(__APPLE__)
    malloc_zone_pressure_relief(0, 0);
#elif defined(__GLIBC__)
    malloc_trim(0);
#endif
}

static void serve(void *none) {
    (void)none;
    LOCK();
    for (;;) {
        // What others have begun comes first: so it is there sooner, and fewer large ones are in memory at once.
        crew *c = crews;
        while (c && c->given == c->count) c = c->next;
        if (c) {
            const uint64_t since = blood_loads_busy();
            help(c);
            spent += blood_loads_busy() - since;
            continue;
        }
        // The nearest, and of those the oldest.
        job *j = 0;
        for (job *o = jobs; o; o = o->next) if (o->state == WAITS && (!j || o->away < j->away)) j = o;
        if (!j) {
            // The last one of them to rest.
            if (++resting == threads && untidy) { untidy = 0; UNLOCK(); tidy(); LOCK(); } else WAIT(more);
            resting--;
            continue;
        }
        j->state = RUNS;
        UNLOCK();
        const uint64_t began = blood_loads_busy();
        char name[1200];
        int kept = worth(j) && blood_shelf_name(name, sizeof name, j->path, j->wide, j->high), ok = 0, put = 0;
        if (kept && (ok = read_job(j, name))) blood_shelf_seen(name);
        if (!ok) {
            ok = read_job(j, j->path);
            put = ok && kept && (j->made ? blood_loads_system_solid(j->made) : solid(j->dots, j->room));
        }
        // What is put on the shelf after the picture has been shown. The other one is let go of by whoever got it.
        void *image = 0;
        uint8_t *dots = 0;
        const uint64_t wide = j->wide, high = j->high;
        if (put && !blood_loads_system_wraps && (dots = malloc(j->room))) memcpy(dots, j->dots, j->room);
        if (ok && !j->system && blood_loads_system_wraps) {
            j->made = blood_loads_system_wrap(j->dots, j->wide, j->high, j->p3);
            j->dots = 0;
            ok = j->made != 0;
        }
        if (put && ok && j->made) image = blood_loads_system_keep(j->made);
        const uint64_t took = blood_loads_busy() - began;
        LOCK();
        spent += took;
        untidy += j->own;
        const int much = untidy > MUCH;
        if (much) untidy = 0;
        reads++;
        if (ok && j->lacks) {
            const size_t n = j->path ? strlen(j->path) + 1 : 1;
            fault *f = malloc(sizeof *f + n);
            if (f) { f->next = faults; f->lacks = j->lacks; memcpy(f->path, j->path ? j->path : "", n); faults = f; }
        }
        free(j->file);
        j->file = 0;
        j->state = ok ? DONE : FAILED;
        int heard = !j->dropped;
        if (!heard) { unlink_job(j); let_go(j); }
        TELL(fewer);
        void (*call)(void) = heard ? wake : 0;
        if (!call && !image && !dots && !much) continue;
        shelving++;
        UNLOCK();
        if (call) call();
        if (much) tidy();
        size_t size = 0, room = (size_t)(wide * high * 4);
        uint8_t *packed = 0;
        if (image) {
            packed = blood_loads_system_pack(image, &size);
            blood_loads_system_free(image);
        } else if (dots) {
            if ((packed = malloc(room))) size = (size_t)blood_loads_pack(dots, room, wide, high, packed, room);
            free(dots);
        }
        if (packed && size) blood_shelf_put(name, packed, size);
        free(packed);
        LOCK();
        shelving--;
        TELL(fewer);
    }
}

typedef struct { void (*call)(void *); void *what; } begun;
#ifdef _WIN32
static DWORD WINAPI begin(void *of) { begun b = *(begun *)of; free(of); b.call(b.what); return 0; }
int blood_loads_start(void (*call)(void *), void *what) {
    begun *b = malloc(sizeof *b);
    if (!b) return 0;
    *b = (begun){call, what};
    HANDLE t = CreateThread(0, STACK, begin, b, STACK_SIZE_PARAM_IS_A_RESERVATION, 0);
    if (t) CloseHandle(t); else free(b);
    return t != 0;
}
static int processors(void) { SYSTEM_INFO i; GetSystemInfo(&i); return (int)i.dwNumberOfProcessors; }
#else
static void *begin(void *of) {
    begun b = *(begun *)of;
    free(of);
    // `core/ending` knows them by it: a trap here spoils one picture and does not end an app for a phone.
#ifdef __APPLE__
    pthread_setname_np("blood pictures");
#else
    pthread_setname_np(pthread_self(), "blood pictures");
#endif
    b.call(b.what);
    return 0;
}
int blood_loads_start(void (*call)(void *), void *what) {
    begun *b = malloc(sizeof *b);
    if (!b) return 0;
    *b = (begun){call, what};
    pthread_attr_t a;
    pthread_t t;
    pthread_attr_init(&a);
    pthread_attr_setstacksize(&a, STACK);
    pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
#ifdef __APPLE__
    pthread_attr_set_qos_class_np(&a, QOS_CLASS_USER_INITIATED, 0);
#endif
    int bad = pthread_create(&t, &a, begin, b);
    pthread_attr_destroy(&a);
    if (bad) free(b);
    return !bad;
}
static int processors(void) { return (int)sysconf(_SC_NPROCESSORS_ONLN); }
#endif

void blood_loads_lock(void) { LOCK(); }
void blood_loads_unlock(void) { UNLOCK(); }

// One processor stays for whoever draws, and one for the others.
int blood_loads_most_threads(void) {
    int most = processors() - 2;
    return most > MOST_THREADS ? MOST_THREADS : most < 1 ? 1 : most;
}

void blood_loads_wakes(void (*call)(void)) { LOCK(); wake = call; UNLOCK(); }
void blood_loads_call(void) { LOCK(); void (*call)(void) = wake; UNLOCK(); if (call) call(); }

static void settle_heap(void) {
#if defined(__GLIBC__)
    // Otherwise the limit rises with every large block that is let go of, and what is below it stays with the app: 140 MB after some hundred photos.
    static int set;
    if (!set) set = mallopt(M_MMAP_THRESHOLD, 1 << 20) + 1;
#endif
}

// 0 if there is no memory or no thread. `path` or `file`, whose bytes are copied. With `system` the system reads it. `own` is how many
// pixels it has.
uint32_t blood_loads_ask(const char *path, const uint8_t *file, size_t size, uint64_t wide, uint64_t high, uint64_t own, int32_t system) {
    job *j = calloc(1, sizeof *j);
    if (!j) return 0;
    size_t n = path ? strlen(path) + 1 : size;
    void *copy = malloc(n ? n : 1);
    if (!copy) { free(j); return 0; }
    memcpy(copy, path ? (const void *)path : file, n);
    if (path) j->path = copy; else { j->file = copy; j->size = size; }
    j->wide = wide;
    j->high = high;
    j->own = own;
    j->system = system;
    j->room = (size_t)(wide * high * 4);
    LOCK();
    settle_heap();
    const int most = blood_loads_most_threads();
    int waiting = 1;
    for (job *o = jobs; o; o = o->next) waiting += o->state == WAITS;
    if (waiting > resting && threads < most && blood_loads_start(serve, 0)) threads++;
    if (!threads) { UNLOCK(); let_go(j); return 0; }
    // The upper half is for those on the web.
    if (++last_id >> 31) last_id = 1;
    uint32_t id = j->id = last_id;
    job **at = &jobs;
    while (*at) at = &(*at)->next;
    *at = j;
    TELL(more);
    UNLOCK();
    return id;
}

// Nobody wants it any more.
void blood_loads_drop(uint32_t id) {
    LOCK();
    job *j = jobs;
    while (j && j->id != id) j = j->next;
    if (j && j->state == RUNS) j->dropped = 1; else if (j) { unlink_job(j); let_go(j); }
    UNLOCK();
}

// What was not drawn of one, and its path, cut off if there is no room. 0 if there is none left.
uint32_t blood_loads_fault(char *path, size_t room) {
    LOCK();
    fault *f = faults;
    if (f) faults = f->next;
    UNLOCK();
    if (!f) return 0;
    if (room) { strncpy(path, f->path, room - 1); path[room - 1] = 0; }
    const uint32_t lacks = f->lacks;
    free(f);
    return lacks;
}

// How far it is from what is in sight, in points: the nearest is read first.
void blood_loads_far(uint32_t id, double away) {
    if (id >> 31) { blood_loads_web_away(id, away); return; }
    LOCK();
    for (job *j = jobs; j; j = j->next) if (j->id == id) j->away = away;
    UNLOCK();
}

// Whether `blood_loads_made` gives what is drawn for every picture, and not only for those the system read.
int32_t blood_loads_wraps(void) { return blood_loads_system_wraps; }

// The oldest that is done, or 0. `good` is whether there are pixels.
uint32_t blood_loads_done(int32_t *good) {
    LOCK();
    job *j = jobs;
    while (j && (j->state < DONE || j->dropped)) j = j->next;
    uint32_t id = j ? j->id : 0;
    *good = j && j->state == DONE;
    UNLOCK();
    return id;
}

// Its pixels, after which it is gone.
int32_t blood_loads_take(uint32_t id, uint8_t *to, size_t room) {
    LOCK();
    job *j = jobs;
    while (j && j->id != id) j = j->next;
    if (j) unlink_job(j);
    UNLOCK();
    if (!j) return 0;
    int ok = j->state == DONE && j->room == room;
    if (ok) memcpy(to, j->dots, room);
    let_go(j);
    return ok;
}

// What the system made of it, after which the job is gone. It belongs to whoever asked.
void *blood_loads_made(uint32_t id) {
    LOCK();
    job *j = jobs;
    while (j && j->id != id) j = j->next;
    if (j) unlink_job(j);
    UNLOCK();
    if (!j) return 0;
    void *made = j->made;
    j->made = 0;
    let_go(j);
    return made;
}

// Returns when none is waiting or running, and the shelf has what it is to have.
void blood_loads_settle(void) {
    LOCK();
    for (;;) {
        job *j = jobs;
        while (j && j->state >= DONE) j = j->next;
        if (!j && !shelving) break;
        WAIT(fewer);
    }
    UNLOCK();
}

// The beginning of a file. Its length and when it was changed tell it from another one of that name. -1 if it cannot be read.
int64_t blood_loads_head(const char *path, uint64_t from, uint8_t *to, size_t room, uint64_t *length, uint64_t *changed) {
#ifdef _WIN32
    wchar_t name[4096];
    WIN32_FILE_ATTRIBUTE_DATA d;
    if (!MultiByteToWideChar(CP_UTF8, 0, path, -1, name, 4096) || !GetFileAttributesExW(name, GetFileExInfoStandard, &d)) return -1;
    if (d.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) return -1;
    *length = (uint64_t)d.nFileSizeHigh << 32 | d.nFileSizeLow;
    *changed = (uint64_t)d.ftLastWriteTime.dwHighDateTime << 32 | d.ftLastWriteTime.dwLowDateTime;
#else
    struct stat s;
    if (stat(path, &s) || !S_ISREG(s.st_mode)) return -1;
    *length = (uint64_t)s.st_size;
#ifdef __APPLE__
    *changed = (uint64_t)s.st_mtimespec.tv_sec * 1000000000u + (uint64_t)s.st_mtimespec.tv_nsec;
#else
    *changed = (uint64_t)s.st_mtim.tv_sec * 1000000000u + (uint64_t)s.st_mtim.tv_nsec;
#endif
#endif
    if (!room) return 0;
    FILE *f = opened(path);
    if (!f) return -1;
#ifdef _WIN32
    int bad = from && _fseeki64(f, (long long)from, SEEK_SET);
#else
    int bad = from && fseeko(f, (off_t)from, SEEK_SET);
#endif
    size_t n = bad ? 0 : fread(to, 1, room, f);
    bad = bad || ferror(f);
    fclose(f);
    return bad ? -1 : (int64_t)n;
}