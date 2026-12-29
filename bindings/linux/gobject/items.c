// What a list of one's own is made of: rows of the program's bytes, and the objects made for them, for as long as somebody
// else has them. An object that is asked for again has to be the same one while it lives.
#include <stdint.h>
#include <string.h>

typedef struct Items Items;
typedef struct { Items *items; uint64_t at; void *object; } Live;
struct Items {
    // Each row says how long it is, and then come its bytes.
    uint64_t **rows;
    uint64_t row_count, row_room;
    // By their place. One that has gone stays until there are many.
    Live **live;
    uint64_t live_count, live_room, gone;
};

extern void *g_malloc0(size_t);
extern void *g_realloc(void *, size_t);
extern void g_free(void *);
extern uint32_t g_quark_from_static_string(const char *);
extern void *g_object_get_qdata(void *, uint32_t);
extern void g_object_set_qdata_full(void *, uint32_t, void *, void *);
extern void *g_object_ref(void *);
extern void g_object_weak_ref(void *, void *, void *);
extern void g_object_weak_unref(void *, void *, void *);

static void sweep(Items *items) {
    uint64_t kept = 0;
    for (uint64_t i = 0; i < items->live_count; i++) {
        if (items->live[i]->object) items->live[kept++] = items->live[i];
        else g_free(items->live[i]);
    }
    items->live_count = kept;
    items->gone = 0;
}
static void went(Live *l, void *unused) {
    (void)unused;
    Items *items = l->items;
    l->object = NULL;
    if (++items->gone > 32 && items->gone > items->live_count / 2) sweep(items);
}
static void forget(Live *l) {
    if (l->object) g_object_weak_unref(l->object, (void *)went, l);
    g_free(l);
}
static void drop(Items *items) {
    for (uint64_t i = 0; i < items->row_count; i++) g_free(items->rows[i]);
    for (uint64_t i = 0; i < items->live_count; i++) forget(items->live[i]);
    g_free(items->rows);
    g_free(items->live);
    g_free(items);
}

static uint32_t mark(void) { static uint32_t q; return q ? q : (q = g_quark_from_static_string("blood-items")); }
static Items *look(void *object) { return g_object_get_qdata(object, mark()); }
static Items *items_of(void *object) {
    Items *items = look(object);
    if (items) return items;
    items = g_malloc0(sizeof(Items));
    g_object_set_qdata_full(object, mark(), items, (void *)drop);
    return items;
}

uint64_t blood_gobject_rows(void *object) { Items *items = look(object); return items ? items->row_count : 0; }

void *blood_gobject_row(void *object, uint64_t at, uint64_t *size) {
    Items *items = look(object);
    if (!items || at >= items->row_count) return NULL;
    *size = items->rows[at][0];
    return items->rows[at] + 1;
}

// `count` rows, whose bytes lie one after the other, in the place of `removed`.
void blood_gobject_splice_rows(void *object, uint64_t at, uint64_t removed, const uint8_t *bytes, const uint64_t *sizes, uint64_t count) {
    Items *items = items_of(object);
    uint64_t after = items->row_count - at - removed, all = items->row_count - removed + count;
    for (uint64_t i = 0; i < removed; i++) g_free(items->rows[at + i]);
    if (all > items->row_room) {
        items->row_room = all + all / 2;
        items->rows = g_realloc(items->rows, items->row_room * sizeof(uint64_t *));
    }
    if (after) memmove(items->rows + at + count, items->rows + at + removed, after * sizeof(uint64_t *));
    for (uint64_t i = 0; i < count; i++) {
        uint64_t *row = g_malloc0(8 + sizes[i]);
        row[0] = sizes[i];
        memcpy(row + 1, bytes, sizes[i]);
        bytes += sizes[i];
        items->rows[at + i] = row;
    }
    items->row_count = all;
}

// The first whose place is `at` or after it.
static uint64_t find(Items *items, uint64_t at) {
    uint64_t low = 0, high = items->live_count;
    while (low < high) {
        uint64_t middle = (low + high) / 2;
        if (items->live[middle]->at < at) low = middle + 1; else high = middle;
    }
    return low;
}

// The object at that place with a reference for the caller, if it still lives.
void *blood_gobject_live(void *object, uint64_t at) {
    Items *items = look(object);
    if (!items) return NULL;
    uint64_t i = find(items, at);
    return i < items->live_count && items->live[i]->at == at && items->live[i]->object ? g_object_ref(items->live[i]->object) : NULL;
}

void blood_gobject_set_live(void *object, uint64_t at, void *item) {
    Items *items = items_of(object);
    uint64_t i = find(items, at);
    Live *l;
    if (i < items->live_count && items->live[i]->at == at) {
        l = items->live[i];
        if (l->object) g_object_weak_unref(l->object, (void *)went, l); else items->gone--;
    } else {
        if (items->live_count == items->live_room) {
            items->live_room = items->live_room * 2 + 16;
            items->live = g_realloc(items->live, items->live_room * sizeof(Live *));
        }
        memmove(items->live + i + 1, items->live + i, (items->live_count - i) * sizeof(Live *));
        l = items->live[i] = g_malloc0(sizeof(Live));
        l->items = items;
        l->at = at;
        items->live_count++;
    }
    l->object = item;
    g_object_weak_ref(item, (void *)went, l);
}

// Those that were taken out are forgotten, and those behind them have another place.
void blood_gobject_move_live(void *object, uint64_t at, uint64_t removed, uint64_t added) {
    Items *items = look(object);
    if (!items) return;
    uint64_t from = find(items, at), to = find(items, at + removed);
    for (uint64_t i = from; i < to; i++) {
        if (!items->live[i]->object) items->gone--;
        forget(items->live[i]);
    }
    memmove(items->live + from, items->live + to, (items->live_count - to) * sizeof(Live *));
    items->live_count -= to - from;
    for (uint64_t i = from; i < items->live_count; i++) items->live[i]->at += added - removed;
}
