/* The allocator of Blood's Wasm runtime (compiler/llvm/runtime/freestanding.blood), on the guest's own memory and with its own layout: the guest and
   this code may take turns. Written by hand; gen.py puts it into kernel.c. Only what happens often is here. Whatever else there is (no block fits,
   a pointer that was not allocated, a strange alignment) answers HEAP_BODY before anything was changed, and the guest's own function runs.
   At `heap` lie: start, bump, top_free, 54 bins, and at 232 the map of the bins that are not empty. The packer has compared the whole function
   with the one this was written after, see scripts/guest_pack.py. */
#define HEAP_BODY (1ULL << 32)
#define HEAP_TRAP (1ULL << 33)
#define HEAP_MAGIC 1110589772u

typedef struct { uint8_t *mem; uint64_t len; uint64_t at; int bad; } Heap;

static inline uint32_t hget(Heap *h, uint64_t e) {
    if (__builtin_expect(e + 4u > h->len, 0)) { h->bad = 1; return 0u; }
    return ld32(h->mem + e);
}
static inline void hput(Heap *h, uint64_t e, uint32_t v) {
    if (__builtin_expect(h->bad || e + 4u > h->len, 0)) { h->bad = 1; return; }
    st32(h->mem + e, v);
}
static inline uint32_t heap_bin(uint32_t size) {
    uint32_t lz = size == 0u ? 32u : (uint32_t)__builtin_clz(size);
    return (size >> ((30u - lz) & 31u) & 1u) - (lz << 1) + 52u;
}
static inline uint64_t heap_slot(const Heap *h, uint32_t bin) { return (uint32_t)(h->at + 12u + (bin << 2)); }
static inline void heap_map(Heap *h, uint32_t bin, int full) {
    uint64_t e = h->at + 232u, bit = 1ULL << (bin & 63u);
    if (e + 8u > h->len) { h->bad = 1; return; }
    uint64_t map = ld64(h->mem + e);
    st64(h->mem + e, full ? map | bit : map & ~bit);
}
static inline void heap_unlink(Heap *h, uint32_t block, uint32_t size) {
    uint32_t prev = hget(h, (uint64_t)block + 16u), next = hget(h, (uint64_t)block + 20u);
    if (next != 0u) hput(h, (uint64_t)next + 16u, prev);
    if (prev != 0u) { hput(h, (uint64_t)prev + 20u, next); return; }
    uint32_t bin = heap_bin(size);
    hput(h, heap_slot(h, bin), next);
    if (next == 0u) heap_map(h, bin, 0);
}
static inline void heap_mark_next(Heap *h, uint32_t end, uint32_t free_block) {
    if (end == hget(h, h->at + 4u)) { hput(h, h->at + 8u, free_block); return; }
    uint32_t tag = hget(h, end);
    hput(h, end, free_block != 0u ? tag & ~2u : tag | 2u);
}
static inline void heap_insert(Heap *h, uint32_t block, uint32_t size) {
    uint32_t bin = heap_bin(size);
    uint64_t slot = heap_slot(h, bin);
    hput(h, block, size | 2u);
    hput(h, (uint64_t)block + 12u, 0u);
    hput(h, (uint32_t)(block + size - 4u), size);
    uint32_t old = hget(h, slot);
    hput(h, (uint64_t)block + 16u, 0u);
    hput(h, (uint64_t)block + 20u, old);
    hput(h, slot, block);
    if (old != 0u) hput(h, (uint64_t)old + 16u, block);
    heap_map(h, bin, 1);
    heap_mark_next(h, block + size, block);
}

/* The address, or HEAP_BODY, or HEAP_TRAP. */
static __attribute__((noinline)) uint64_t heap_alloc(uint8_t *mem, uint64_t len, uint64_t at, uint32_t size, uint32_t align) {
    Heap h = { mem, len, at, 0 };
    if (align == 0u || (align & (align - 1u)) != 0u || align > 1u << 30 || at + 240u > len) return HEAP_BODY;
    uint64_t req = size == 0u ? 1u : size, mask = (align < 16u ? 16u : align) - 1u;
    if (req + mask + 1u >= 1ULL << 31) return HEAP_BODY;
    uint32_t pay = ((uint32_t)req + 15u) & ~15u, least = pay + 16u;
    uint64_t open = ld64(mem + at + 232u) & (~0ULL << (heap_bin(least) & 63u));
    uint32_t block = 0u, whole = 0u;
    uint64_t user = 0u;
    for (; open != 0u; open &= open - 1u) {
        uint32_t seen = hget(&h, heap_slot(&h, (uint32_t)__builtin_ctzll(open)));
        for (uint32_t steps = 0u; seen != 0u && steps < 64u; steps++) {
            whole = hget(&h, seen) & ~15u;
            user = ((uint64_t)seen + 16u + mask) & ~mask;
            if (whole >= least && user + pay <= (uint64_t)seen + whole) { block = seen; break; }
            seen = hget(&h, (uint64_t)seen + 20u);
        }
        if (block != 0u) break;
    }
    if (block == 0u || h.bad) return HEAP_BODY;
    heap_unlink(&h, block, whole);
    uint32_t head = (uint32_t)user - 16u, before = head - block, end = block + whole;
    int cut = before >= 32u;
    uint32_t first = cut ? head : block, used = (uint32_t)user + pay, after = end - used;
    hput(&h, first, ((after >= 32u ? used : end) - first) | (cut ? 1u : 3u));
    if (before == 16u) {
        hput(&h, (uint64_t)first + 12u, 0u);
        hput(&h, head, 4u);
    }
    hput(&h, (uint64_t)head + 12u, HEAP_MAGIC);
    if (cut) heap_insert(&h, block, before);
    if (after >= 32u) heap_insert(&h, used, after); else heap_mark_next(&h, end, 0u);
    return h.bad ? HEAP_TRAP : user;
}

/* 0, or HEAP_BODY, or HEAP_TRAP. */
static __attribute__((noinline)) uint64_t heap_free(uint8_t *mem, uint64_t len, uint64_t at, uint32_t user) {
    if (user == 0u) return 0u;
    Heap h = { mem, len, at, 0 };
    uint32_t start = hget(&h, at), top = hget(&h, at + 4u);
    if (user < 32u || (user & 15u) != 0u || user >= top || user - 16u < start) return HEAP_BODY;
    uint32_t head = user - 16u, block = head, least = 32u;
    if (hget(&h, (uint64_t)head + 12u) != HEAP_MAGIC) return HEAP_BODY;
    if (hget(&h, head) == 4u) {
        if (head <= start) return HEAP_BODY;
        block = head - 16u;
        least = 48u;
    }
    uint32_t tag = hget(&h, block), size = tag & ~15u;
    if (block == 0u || (tag & 13u) != 1u || size < least || size > top - block || h.bad) return HEAP_BODY;
    hput(&h, (uint64_t)head + 12u, 0u);
    hput(&h, head, 0u);
    hput(&h, block, 0u);
    if ((tag & 2u) == 0u) {
        uint32_t before = hget(&h, (uint32_t)(block - 4u));
        block -= before;
        heap_unlink(&h, block, before);
        size += before;
    }
    uint32_t next = block + size;
    // Read again: with a list that is destroyed, heap_unlink may have written over it.
    if (next < hget(&h, at + 4u)) {
        uint32_t other = hget(&h, next);
        if ((other & 1u) == 0u) {
            heap_unlink(&h, next, other & ~15u);
            size += other & ~15u;
        }
    }
    heap_insert(&h, block, size);
    return h.bad ? HEAP_TRAP : 0u;
}
