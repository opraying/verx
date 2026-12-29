// How large the pictures in many files are, on threads that end when all is known.
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include "threads.h"

typedef struct sizing {
    struct sizing *next;
    uint32_t id;
    int threads, dropped;
    char *names;
    // Where each name begins; and width and height, 1 more than they are, so that 0 is one nobody has looked at.
    size_t *at;
    uint32_t *found;
    uint64_t count, begun, given;
} sizing;

static sizing *sizings;
static uint32_t last_id;

// Written in Blood.
extern int32_t blood_loads_look(const char *path, uint32_t *to, size_t room);

static void let_go(sizing *s) { free(s->names); free(s->at); free(s->found); free(s); }

static void unlink_sizing(sizing *s) {
    sizing **at = &sizings;
    while (*at && *at != s) at = &(*at)->next;
    if (*at) *at = s->next;
}

// With `dropped` whoever is last lets go of it.
static void serve(void *what) {
    sizing *s = what;
    blood_loads_lock();
    while (!s->dropped && s->begun < s->count) {
        // So many at once, as each takes less time than waiting for the lock may.
        uint64_t from = s->begun, to = from + 16 < s->count ? from + 16 : s->count;
        s->begun = to;
        blood_loads_unlock();
        uint32_t found[32] = {0};
        for (uint64_t i = from; i < to; i++) {
            const char *path = s->names + s->at[i];
            uint32_t *f = found + 2 * (i - from);
            uint64_t wide = 0, high = 0;
            if (!blood_loads_look(path, f, 2) && blood_loads_system_size(path, 0, 0, &wide, &high)) { f[0] = (uint32_t)wide; f[1] = (uint32_t)high; }
        }
        blood_loads_lock();
        for (uint64_t i = 0; i < 2 * (to - from); i++) s->found[2 * from + i] = found[i] + 1;
    }
    int last = !--s->threads && s->dropped;
    blood_loads_unlock();
    if (last) let_go(s);
}

// `names` are `count` paths, a zero after each. 0 if there is no memory or no thread.
uint32_t blood_loads_size(const uint8_t *names, size_t size, uint64_t count) {
    sizing *s = calloc(1, sizeof *s);
    if (!s) return 0;
    s->names = malloc(size ? size : 1);
    s->at = malloc((count ? count : 1) * sizeof *s->at);
    s->found = calloc(count ? count : 1, 2 * sizeof *s->found);
    if (!s->names || !s->at || !s->found) { let_go(s); return 0; }
    memcpy(s->names, names, size);
    size_t at = 0;
    for (; s->count < count && at < size; s->count++) {
        s->at[s->count] = at;
        while (at < size && s->names[at]) at++;
        if (at++ == size) break;
    }
    int most = blood_loads_most_threads();
    if ((uint64_t)most > s->count / 16 + 1) most = (int)(s->count / 16 + 1);
    blood_loads_lock();
    if (!++last_id) ++last_id;
    uint32_t id = s->id = last_id;
    s->next = sizings;
    sizings = s;
    for (int i = 0; i < most; i++) if (blood_loads_start(serve, s)) s->threads++;
    int none = !s->threads;
    if (none) unlink_sizing(s);
    blood_loads_unlock();
    if (none) { let_go(s); return 0; }
    return id;
}

static sizing *sizing_of(uint32_t id) { sizing *s = sizings; while (s && s->id != id) s = s->next; return s; }

// The next ones that are known, in the order of the names: two numbers for each, 0 if it is no picture. `over` after the last one.
uint64_t blood_loads_sized(uint32_t id, uint32_t *to, size_t room, int32_t *over) {
    blood_loads_lock();
    sizing *s = sizing_of(id);
    uint64_t n = 0;
    while (s && n < room / 2 && s->given < s->count && s->found[2 * s->given]) {
        to[2 * n] = s->found[2 * s->given] - 1;
        to[2 * n + 1] = s->found[2 * s->given + 1] - 1;
        n++;
        s->given++;
    }
    *over = !s || s->given == s->count;
    blood_loads_unlock();
    return n;
}

void blood_loads_unsize(uint32_t id) {
    blood_loads_lock();
    sizing *s = sizing_of(id);
    int last = 0;
    if (s) { unlink_sizing(s); s->dropped = 1; last = !s->threads; }
    blood_loads_unlock();
    if (last) let_go(s);
}
