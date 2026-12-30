// Small copies of large picture files, on the disk: the next time one is there without reading the large one. On any thread.
#define _CRT_SECURE_NO_WARNINGS
#include "shelf.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { NAME = 1024 };
// When there is more than MOST, the oldest go until there is no more than LESS.
#define MOST ((uint64_t)256 << 20)
#define LESS ((uint64_t)192 << 20)

// Seconds, on the clock the system has for files.
typedef struct { int64_t at; uint64_t part, size; } facts_of;
typedef struct { int64_t at; uint64_t size; char name[48]; } one;
// All that is on the shelf.
typedef struct { one *all; size_t n, room; uint64_t sum; } pile;

static void found(pile *p, const char *name);

#ifdef _WIN32
#include <windows.h>
#include <process.h>
static SRWLOCK lock = SRWLOCK_INIT;
#define LOCK() AcquireSRWLockExclusive(&lock)
#define UNLOCK() ReleaseSRWLockExclusive(&lock)

static int widened(const char *path, wchar_t *to) { return MultiByteToWideChar(CP_UTF8, 0, path, -1, to, NAME); }
static int narrowed(const wchar_t *path, char *to, int room) { return WideCharToMultiByte(CP_UTF8, 0, path, -1, to, room, 0, 0); }
static uint64_t ticks(FILETIME t) { return (uint64_t)t.dwHighDateTime << 32 | t.dwLowDateTime; }

static int64_t now(void) { FILETIME t; GetSystemTimeAsFileTime(&t); return (int64_t)(ticks(t) / 10000000); }

static int look(const char *path, facts_of *f) {
    wchar_t w[NAME];
    WIN32_FILE_ATTRIBUTE_DATA d;
    if (!widened(path, w) || !GetFileAttributesExW(w, GetFileExInfoStandard, &d) || d.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) return 0;
    *f = (facts_of){(int64_t)(ticks(d.ftLastWriteTime) / 10000000), ticks(d.ftLastWriteTime) % 10000000, (uint64_t)d.nFileSizeHigh << 32 | d.nFileSizeLow};
    return 1;
}

static void used_now(const char *path) {
    wchar_t w[NAME];
    if (!widened(path, w)) return;
    HANDLE h = CreateFileW(w, FILE_WRITE_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, 0, OPEN_EXISTING, 0, 0);
    if (h == INVALID_HANDLE_VALUE) return;
    FILETIME t;
    GetSystemTimeAsFileTime(&t);
    SetFileTime(h, 0, 0, &t);
    CloseHandle(h);
}

static int removed(const char *path) { wchar_t w[NAME]; return widened(path, w) && DeleteFileW(w); }
static int moved(const char *from, const char *to) { wchar_t a[NAME], b[NAME]; return widened(from, a) && widened(to, b) && MoveFileExW(a, b, MOVEFILE_REPLACE_EXISTING); }
static FILE *written(const char *path) { wchar_t w[NAME]; return widened(path, w) ? _wfopen(w, L"wb") : 0; }
static int process(void) { return _getpid(); }

static int made(const char *path) { wchar_t w[NAME]; return widened(path, w) && (CreateDirectoryW(w, 0) || GetLastError() == ERROR_ALREADY_EXISTS); }

static int each(const char *folder, pile *p) {
    char all[NAME + 8], name[NAME];
    wchar_t w[NAME];
    WIN32_FIND_DATAW d;
    snprintf(all, sizeof all, "%s/*", folder);
    if (!widened(all, w)) return 0;
    HANDLE h = FindFirstFileW(w, &d);
    if (h == INVALID_HANDLE_VALUE) return 0;
    do if (narrowed(d.cFileName, name, sizeof name)) found(p, name); while (FindNextFileW(h, &d));
    FindClose(h);
    return 1;
}

// In the profile of the user that stays on this computer.
static int around(char *to) {
    wchar_t w[NAME];
    DWORD n = GetEnvironmentVariableW(L"LOCALAPPDATA", w, NAME);
    return n && n < NAME && narrowed(w, to, NAME);
}

static int program(char *to, size_t room) {
    wchar_t w[NAME];
    char all[NAME];
    DWORD n = GetModuleFileNameW(0, w, NAME);
    if (!n || n >= NAME || !narrowed(w, all, sizeof all)) return 0;
    char *last = strrchr(all, '\\');
    last = last ? last + 1 : all;
    size_t long_ = strlen(last);
    if (long_ > 4 && !_stricmp(last + long_ - 4, ".exe")) last[long_ - 4] = 0;
    return snprintf(to, room, "%s", last) < (int)room;
}
#else
#include <dirent.h>
#include <errno.h>
#include <pthread.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>
#include <utime.h>
#ifdef __APPLE__
#include <CoreFoundation/CoreFoundation.h>
#endif
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
#define LOCK() pthread_mutex_lock(&lock)
#define UNLOCK() pthread_mutex_unlock(&lock)

static int64_t now(void) { return (int64_t)time(0); }

static int look(const char *path, facts_of *f) {
    struct stat s;
    if (stat(path, &s) || !S_ISREG(s.st_mode)) return 0;
#ifdef __APPLE__
    uint64_t part = (uint64_t)s.st_mtimespec.tv_nsec;
#else
    uint64_t part = (uint64_t)s.st_mtim.tv_nsec;
#endif
    *f = (facts_of){(int64_t)s.st_mtime, part, (uint64_t)s.st_size};
    return 1;
}

static void used_now(const char *path) { utime(path, 0); }
static int removed(const char *path) { return !unlink(path); }
static int moved(const char *from, const char *to) { return !rename(from, to); }
static FILE *written(const char *path) { return fopen(path, "wb"); }
static int process(void) { return (int)getpid(); }
// Only the user may look into it.
static int made(const char *path) { return !mkdir(path, 0700) || errno == EEXIST; }

static int each(const char *folder, pile *p) {
    DIR *d = opendir(folder);
    if (!d) return 0;
    for (struct dirent *e; (e = readdir(d));) found(p, e->d_name);
    closedir(d);
    return 1;
}

#ifdef __APPLE__
static int around(char *to) { size_t n = confstr(_CS_DARWIN_USER_CACHE_DIR, to, NAME); return n && n <= NAME; }

static int program(char *to, size_t room) {
    CFBundleRef b = CFBundleGetMainBundle();
    CFStringRef name = b ? CFBundleGetIdentifier(b) : 0;
    if (!name || !CFStringGetCString(name, to, (CFIndex)room, kCFStringEncodingUTF8)) snprintf(to, room, "%s", getprogname());
    return 1;
}
#else
static int around(char *to) {
    const char *set = getenv("XDG_CACHE_HOME"), *home = getenv("HOME");
    if (set && *set == '/') return snprintf(to, NAME, "%s", set) < NAME;
    return home && *home == '/' && snprintf(to, NAME, "%s/.cache", home) < NAME;
}

static int program(char *to, size_t room) {
    ssize_t n = readlink("/proc/self/exe", to, room - 1);
    if (n <= 0) return 0;
    to[n] = 0;
    char *last = strrchr(to, '/');
    if (last) memmove(to, last + 1, strlen(last));
    return 1;
}
#endif
#endif

// "" while nothing is kept.
static char shelf[NAME];
// How much there is, as far as is known; -1 before anyone has looked.
static int64_t held = -1;

// Folders on the way that are missing are made.
static int have_folder(char *path) {
#ifdef _WIN32
    for (char *p = path; *p; p++) if (*p == '\\') *p = '/';
#endif
    for (char *p = path + 1; *p; p++) if (*p == '/') { *p = 0; made(path); *p = '/'; }
    return made(path);
}

static int usual(char *to, const char *id) {
    char own[256] = "", all[NAME];
    if (id && *id) snprintf(own, sizeof own, "%s", id);
    if (!around(all) || (!*own && !program(own, sizeof own))) return 0;
    if (!*own || strpbrk(own, "/\\:") || own[0] == '.') return 0;
    return snprintf(to, NAME, "%s/%s/blood-pictures", all, own) < NAME;
}

// Into the folder `path`, or without one into that of the system for such things, under the name of the app or of its program.
// "" as the path: from now on nothing is kept, and what there is stays.
void blood_loads_shelve(const char *path, const char *id) {
    char to[NAME] = "";
    int ok = path ? *path && snprintf(to, sizeof to, "%s", path) < NAME : usual(to, id);
    if (ok) ok = have_folder(to);
    LOCK();
    snprintf(shelf, sizeof shelf, "%s", ok ? to : "");
    held = -1;
    UNLOCK();
}

static uint64_t mixed(uint64_t h, const void *bytes, size_t n) {
    for (const uint8_t *b = bytes; n--; b++) h = (h ^ *b) * 0x100000001b3u;
    return h;
}

// Where the copy of a file in this size is, or would be. Another one once the file has been changed.
int blood_shelf_name(char *to, size_t room, const char *path, uint64_t wide, uint64_t high) {
    char at[NAME];
    LOCK();
    memcpy(at, shelf, sizeof at);
    UNLOCK();
    facts_of s;
    if (!*at || !look(path, &s)) return 0;
    uint64_t facts[] = {1, s.size, (uint64_t)s.at, s.part, wide, high};
    uint64_t a = mixed(mixed(0xcbf29ce484222325u, path, strlen(path)), facts, sizeof facts);
    uint64_t b = mixed(mixed(0x9e3779b97f4a7c15u, facts, sizeof facts), path, strlen(path));
    return snprintf(to, room, "%s/%016llx%016llx.jpg", at, (unsigned long long)a, (unsigned long long)b) < (int)room;
}

int blood_shelf_folder(char *to, size_t room) {
    LOCK();
    const int ok = *shelf && snprintf(to, room, "%s", shelf) < (int)room;
    UNLOCK();
    return ok;
}

// It was of use: it goes later than others. Once a day is enough.
void blood_shelf_seen(const char *name) {
    facts_of s;
    if (look(name, &s) && now() - s.at > 86400) used_now(name);
}

static int older(const void *a, const void *b) { int64_t x = ((const one *)a)->at, y = ((const one *)b)->at; return (x > y) - (x < y); }

// One more name in the folder.
static void found(pile *p, const char *name) {
    size_t long_ = strlen(name);
    // Only what was put here.
    if (long_ < 36 || long_ >= sizeof p->all->name || (strcmp(name + 32, ".jpg") && strncmp(name + 32, ".jpg.", 5))) return;
    char path[NAME + 64];
    facts_of s;
    snprintf(path, sizeof path, "%s/%s", shelf, name);
    if (!look(path, &s)) return;
    // Left by one that was ended while it wrote.
    if (long_ > 36) { if (now() - s.at > 3600) removed(path); return; }
    if (p->n == p->room) {
        const size_t room = p->room ? p->room * 2 : 256;
        one *larger = realloc(p->all, room * sizeof *larger);
        if (!larger) return;
        p->all = larger;
        p->room = room;
    }
    one *o = &p->all[p->n++];
    o->at = s.at;
    o->size = s.size;
    memcpy(o->name, name, long_ + 1);
    p->sum += s.size;
}

// How much there is, after the oldest went if it was too much. With the lock.
static int64_t swept(void) {
    pile p = {0};
    if (!each(shelf, &p)) return 0;
    if (p.sum > MOST) {
        char path[NAME + 64];
        qsort(p.all, p.n, sizeof *p.all, older);
        for (size_t i = 0; i < p.n && p.sum > LESS; i++) {
            snprintf(path, sizeof path, "%s/%s", shelf, p.all[i].name);
            if (removed(path)) p.sum -= p.all[i].size;
        }
    }
    free(p.all);
    return (int64_t)p.sum;
}

// There as a whole or not at all.
void blood_shelf_put(const char *name, const uint8_t *bytes, size_t size) {
    static unsigned turn;
    char part[NAME + 32];
    LOCK();
    unsigned mine = ++turn % 1000;
    UNLOCK();
    snprintf(part, sizeof part, "%s.%d%u", name, process() % 1000000, mine);
    FILE *f = written(part);
    if (!f) return;
    int ok = fwrite(bytes, 1, size, f) == size;
    ok = !fclose(f) && ok;
    if (!ok || !moved(part, name)) { removed(part); return; }
    LOCK();
    if (held >= 0) held += (int64_t)size;
    if (*shelf && (held < 0 || (uint64_t)held > MOST)) held = swept();
    UNLOCK();
}
