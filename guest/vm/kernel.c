// Written by gen/guest_vm/gen.py: tail-call interpreter kernel (preserve_none + musttail).
// Allocates nothing; returns to Blood for lazy translation, memory.grow and cold instructions.
#include <stddef.h>
#include <stdint.h>

enum {
    STOP_DONE = 0,
    STOP_BAD_CODE = 1,
    STOP_OOB = 2,
    STOP_OVERFLOW = 3,
    STOP_INDIRECT = 4,
    STOP_UNREACHABLE = 5,
    STOP_TRAPPED = 6,
    STOP_INTERRUPTED = 7,
    STOP_ASKS = 8,
    STOP_PREPARE = 16,
    STOP_GROW = 17,
    STOP_COLD = 18,
    STOP_UNAVAILABLE = -1
};

#define GUESTVM_WINDOW 65540u

#if !defined(GUESTVM_NO_FAST) && defined(__clang__) && defined(__has_attribute)
#if __has_attribute(musttail) && __has_attribute(preserve_none) && (defined(__aarch64__) || defined(__x86_64__))
#define GUESTVM_FAST 1
#endif
#endif

#if defined(GUESTVM_FAST)

typedef struct {
    const uint64_t *code;
    const uint32_t *ent;
    uint64_t *stack;
    uint64_t *limit;
    const uint32_t *table;
    uint64_t table_len;
    const uint32_t *kind;
    uint64_t kind_len;
    uint64_t global;
    uint64_t heap;
    uint64_t drop_q;
    uint64_t out_pc;
    uint64_t out_base;
    uint64_t out_arg;
    uint64_t out_aux;
    uint64_t out_fuel;
    const uint8_t *put_ptr;
    uint64_t put_len;
    uint64_t take_import;
    uint64_t put_taken;
} GuestCtx;

#define ARGS const uint64_t *ip, uint64_t *fp, uint8_t *mem, uint64_t memlen, GuestCtx *ctx, const void *const *tb, uint64_t W, uint64_t fuel
typedef int32_t (*Handler)(ARGS) __attribute__((preserve_none));

static inline double f64_of(uint64_t u) { double d; __builtin_memcpy(&d, &u, 8); return d; }
static inline uint64_t f64_bits(double d) { uint64_t u; __builtin_memcpy(&u, &d, 8); return u; }
static inline float f32_of(uint64_t u) { uint32_t v = (uint32_t)u; float f; __builtin_memcpy(&f, &v, 4); return f; }
static inline uint64_t f32_bits(float f) { uint32_t u; __builtin_memcpy(&u, &f, 4); return u; }
static inline uint16_t ld16(const uint8_t *p) { uint16_t v; __builtin_memcpy(&v, p, 2); return v; }
static inline uint32_t ld32(const uint8_t *p) { uint32_t v; __builtin_memcpy(&v, p, 4); return v; }
static inline uint64_t ld64(const uint8_t *p) { uint64_t v; __builtin_memcpy(&v, p, 8); return v; }
static inline void st16(uint8_t *p, uint16_t v) { __builtin_memcpy(p, &v, 2); }
static inline void st32(uint8_t *p, uint32_t v) { __builtin_memcpy(p, &v, 4); }
static inline void st64(uint8_t *p, uint64_t v) { __builtin_memcpy(p, &v, 8); }

typedef uint8_t V8u __attribute__((vector_size(16)));
typedef int8_t V8i __attribute__((vector_size(16)));
typedef uint16_t V16u __attribute__((vector_size(16)));
typedef int16_t V16i __attribute__((vector_size(16)));
typedef uint32_t V32u __attribute__((vector_size(16)));
typedef int32_t V32i __attribute__((vector_size(16)));
typedef uint64_t V64u __attribute__((vector_size(16)));
typedef int64_t V64i __attribute__((vector_size(16)));
typedef double Vf64 __attribute__((vector_size(16)));
typedef uint8_t H8u __attribute__((vector_size(8)));
typedef int8_t H8i __attribute__((vector_size(8)));
typedef uint16_t H16u __attribute__((vector_size(8)));
typedef int16_t H16i __attribute__((vector_size(8)));
typedef uint32_t H32u __attribute__((vector_size(8)));
typedef int32_t H32i __attribute__((vector_size(8)));
/* As same8 and bits8 in guest.blood. */
static inline uint64_t same8(uint64_t x, uint64_t y) {
    uint64_t d = x ^ y, low = 0x7f7f7f7f7f7f7f7fULL;
    return (~(((d & low) + low) | d | low) >> 7) * 255u;
}
static inline uint64_t bits8(uint64_t x) { return ((x >> 7 & 0x0101010101010101ULL) * 0x0102040810204080ULL) >> 56; }

#define APART (~(uint64_t)0)
/* As compare in guest.blood: the difference of the first two bytes that differ, as an i32; APART if it would have read outside. */
static __attribute__((noinline)) uint64_t compare(const uint8_t *mem, uint64_t memlen, uint64_t a, uint64_t b, uint64_t n) {
    uint64_t far = a > b ? a : b, i = 0;
    for (; i + 8u <= n && far + i + 8u <= memlen; i += 8u) {
        uint64_t x = ld64(mem + a + i) ^ ld64(mem + b + i);
        if (x != 0u) {
            i += (uint64_t)__builtin_ctzll(x) >> 3;
            return (uint32_t)mem[a + i] - (uint32_t)mem[b + i];
        }
    }
    for (; i < n; i++) {
        if (far + i >= memlen) return APART;
        if (mem[a + i] != mem[b + i]) return (uint32_t)mem[a + i] - (uint32_t)mem[b + i];
    }
    return 0u;
}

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

static inline uint64_t heap_malloc(uint8_t *mem, uint64_t len, uint64_t at, uint32_t size) {
    if (__builtin_expect((int32_t)size < 0, 0)) return 0u;
    return heap_alloc(mem, len, at, size, 16u);
}

/* The address, or HEAP_BODY, or HEAP_TRAP. Sets *copied to bytes moved (for fuel). */
static __attribute__((noinline)) uint64_t heap_realloc(uint8_t *mem, uint64_t len, uint64_t at, uint32_t user, uint32_t size, uint64_t *copied) {
    *copied = 0u;
    if (__builtin_expect((int32_t)size < 0, 0)) return 0u;
    if (user == 0u) return heap_alloc(mem, len, at, size, 16u);
    Heap h = { mem, len, at, 0 };
    uint32_t start = hget(&h, at), top = hget(&h, at + 4u);
    if (user < 32u || (user & 15u) != 0u || user >= top || user - 16u < start) return HEAP_BODY;
    uint32_t head = user - 16u, block = head, least = 32u;
    if (hget(&h, (uint64_t)head + 12u) != HEAP_MAGIC) return HEAP_BODY;
    uint32_t tag = hget(&h, head);
    if (tag == 4u) {
        if (head <= start) return HEAP_BODY;
        block = head - 16u;
        tag = hget(&h, block);
        least = 48u;
    }
    uint32_t bsize = tag & ~15u;
    if (block == 0u || (tag & 13u) != 1u || bsize < least || bsize > top - block || h.bad) return HEAP_BODY;
    uint32_t lead = user - block;
    uint32_t old_pay = bsize - lead;
    if (__builtin_expect(size == 0u, 0)) return HEAP_BODY;
    if (__builtin_expect(size > 2147483631u, 0)) return 0u;
    uint32_t flags = tag & 3u;
    uint32_t pay = (size + 15u) & 2147483632u;
    uint32_t need = lead + pay;
    /* Case 1: shrink or fits in place */
    if (old_pay >= size) {
        uint32_t rem = bsize - need;
        if (rem < 32u) return user;
        hput(&h, block, need | flags);
        uint32_t split = user + pay;
        uint32_t end = block + bsize;
        if (end < hget(&h, at + 4u)) {
            uint32_t nt = hget(&h, end);
            if ((nt & 1u) == 0u) {
                uint32_t ns = nt & ~15u;
                heap_unlink(&h, end, ns);
                rem += ns;
            }
        }
        heap_insert(&h, split, rem);
        return h.bad ? HEAP_TRAP : user;
    }
    /* Case 2: grow in place into next free block */
    uint32_t next = block + bsize;
    uint32_t next_free = 0u;
    if (next < top) {
        uint32_t nt = hget(&h, next);
        if ((nt & 1u) == 0u) next_free = nt & ~15u;
    }
    uint32_t combined = bsize + next_free;
    if (combined >= need) {
        heap_unlink(&h, next, next_free);
        uint32_t rem = combined - need;
        if (rem >= 32u) {
            hput(&h, block, need | flags);
            heap_insert(&h, user + pay, rem);
        } else {
            hput(&h, block, combined | flags);
            heap_mark_next(&h, block + combined, 0u);
        }
        return h.bad ? HEAP_TRAP : user;
    }
    /* Case 3: grow at bump top without memory.grow */
    if (block + combined == top) {
        uint64_t new_end = (uint64_t)block + (uint64_t)need;
        if (new_end <= 4294967280ULL) {
            if (new_end > len) return HEAP_BODY;
            if (next_free != 0u) heap_unlink(&h, next, next_free);
            hput(&h, at + 4u, (uint32_t)new_end);
            hput(&h, at + 8u, 0u);
            hput(&h, block, need | flags);
            return h.bad ? HEAP_TRAP : user;
        }
    }
    /* Case 4: allocate new block, copy, free old */
    uint64_t dst = heap_alloc(mem, len, at, size, 16u);
    if (dst >= HEAP_BODY) return dst;
    uint32_t copy = old_pay < size ? old_pay : size;
    if (copy > 0u) {
        if ((uint64_t)dst + copy > len || (uint64_t)user + copy > len) return HEAP_TRAP;
        __builtin_memcpy(mem + dst, mem + user, (size_t)copy);
        *copied = copy;
    }
    uint64_t fr = heap_free(mem, len, at, user);
    if (fr == HEAP_TRAP) return HEAP_TRAP;
    return dst;
}

/* Fast path for blood$std.text.push_u64(s_ptr: i32, val: i64) -> i32.
   Writes decimal digits directly into Blood's str buffer when capacity suffices; else HEAP_BODY. */
static inline uint64_t text_push_u64(uint8_t *mem, uint64_t len, uint32_t s_ptr, uint64_t val) {
    if (__builtin_expect((uint64_t)s_ptr + 24u > len, 0)) return HEAP_BODY;
    uint32_t data = ld32(mem + s_ptr);
    uint64_t slen = ld64(mem + s_ptr + 8u);
    uint64_t cap = ld64(mem + s_ptr + 16u);
    if (__builtin_expect(data == 0u || (int64_t)cap < 1 || cap < slen, 0)) return HEAP_BODY;
    char tmp[20];
    uint32_t n = 0u;
    uint64_t v = val;
    do {
        tmp[n++] = (char)('0' + (v % 10u));
        v /= 10u;
    } while (v != 0u);
    if (__builtin_expect((uint64_t)n > cap - slen, 0)) return HEAP_BODY;
    uint64_t dst = (uint64_t)data + slen;
    if (__builtin_expect(dst + n > len, 0)) return HEAP_TRAP;
    for (uint32_t i = 0u; i < n; i++) mem[dst + i] = (uint8_t)tmp[n - 1u - i];
    st64(mem + s_ptr + 8u, slen + n);
    return 0u;
}

/* Fast path for blood$std.map_case(out_ptr: i32, in_ptr: i32, mode: i32) -> ().
   Handles pure-ASCII strings up to 23 bytes (SSO) in place with zero allocations; else HEAP_BODY. */
static inline uint64_t text_map_case(uint8_t *mem, uint64_t len, uint32_t out_ptr, uint32_t in_ptr, uint32_t mode, uint64_t *done) {
    *done = 0u;
    if (__builtin_expect((uint64_t)out_ptr + 24u > len || (uint64_t)in_ptr + 24u > len, 0)) return HEAP_BODY;
    uint64_t w2 = ld64(mem + in_ptr + 16u);
    int is_sso = (int64_t)w2 < -6917529027641081856LL;
    uint64_t slen = is_sso ? ((w2 >> 56) & 31u) : ld64(mem + in_ptr + 8u);
    if (__builtin_expect(slen == 0u || slen > 23u, 0)) return HEAP_BODY;
    uint32_t src = is_sso ? in_ptr : ld32(mem + in_ptr);
    if (__builtin_expect((uint64_t)src + slen > len, 0)) return HEAP_BODY;
    uint8_t buf[24];
    __builtin_memset(buf, 0, 24u);
    const uint8_t *sp = mem + src;
    uint32_t n = (uint32_t)slen;
    if (mode & 1u) {
        for (uint32_t i = 0u; i < n; i++) {
            uint8_t c = sp[i];
            if (__builtin_expect(c >= 128u, 0)) return HEAP_BODY;
            if ((uint8_t)(c - (uint8_t)'a') < 26u) c = (uint8_t)(c - 32u);
            buf[i] = c;
        }
    } else {
        for (uint32_t i = 0u; i < n; i++) {
            uint8_t c = sp[i];
            if (__builtin_expect(c >= 128u, 0)) return HEAP_BODY;
            if ((uint8_t)(c - (uint8_t)'A') < 26u) c = (uint8_t)(c + 32u);
            buf[i] = c;
        }
    }
    buf[23] = (uint8_t)(0x80u | n);
    __builtin_memcpy(mem + out_ptr, buf, 24u);
    *done = n;
    return 0u;
}

/* Fast path for __blood_schedule_drop(item_ptr: i32, drop_fn: i32) -> ().
   When the drop queue is already draining (re-entrant drop) and has room,
   enqueues the 24-byte item + 4-byte drop_fn directly in C without Wasm call overhead. */
static inline uint64_t drop_schedule(uint8_t *mem, uint64_t len, uint64_t q, uint32_t item, uint32_t fn_idx) {
    if (__builtin_expect(q == 0u || q + 2073u > len, 0)) return HEAP_BODY;
    if (__builtin_expect(mem[q + 2072u] == 0u, 0)) return HEAP_BODY;
    uint64_t qlen = ld64(mem + q + 8u);
    uint64_t cap = ld64(mem + q + 16u);
    uint64_t limit = cap == 0u ? 64u : cap;
    if (__builtin_expect(qlen >= limit || qlen >= (1ULL << 26), 0)) return HEAP_BODY;
    uint64_t buf = cap == 0u ? (q + 24u) : (uint64_t)ld32(mem + q);
    uint64_t dst = buf + (qlen << 5);
    if (__builtin_expect((uint64_t)item + 24u > len || dst + 28u > len, 0)) return HEAP_BODY;
    __builtin_memcpy(mem + dst, mem + item, 24u);
    st32(mem + dst + 24u, fn_idx);
    st64(mem + q + 8u, qlen + 1u);
    return 0u;
}

/* Fast path for blood$std.rt.str_copy_bytes(out_ptr: i32, src_ptr: i64, src_len: i64, flags: i64) -> ().
   Constructs 1..23 byte SSO str directly in C with zero Wasm overhead; len==0 or >23 falls back to HEAP_BODY. */
static inline uint64_t text_str_copy_bytes(uint8_t *mem, uint64_t len, uint32_t out_ptr, uint64_t src_ptr, uint64_t src_len, uint64_t *done) {
    *done = 0u;
    if (__builtin_expect(src_len == 0u || src_len > 23u, 0)) return HEAP_BODY;
    uint64_t sp = (uint32_t)src_ptr;
    if (__builtin_expect((uint64_t)out_ptr + 24u > len || sp + src_len > len, 0)) return HEAP_BODY;
    uint8_t buf[24];
    __builtin_memset(buf, 0, 24u);
    __builtin_memcpy(buf, mem + sp, (size_t)src_len);
    buf[23] = (uint8_t)(0x80u | src_len);
    __builtin_memcpy(mem + out_ptr, buf, 24u);
    *done = src_len;
    return 0u;
}

/* Fast path for blood$std.push_f64_ryu(s_ptr: i32, val: f64, mode: i32) -> i32.
   Handles exact 0, exact integers < 1e6, and exact eighths (.125/.25/.375/.5/.625/.75/.875)
   when the target str buffer has sufficient unique capacity; everything else falls back to HEAP_BODY. */
static inline uint64_t text_push_f64_ryu(uint8_t *mem, uint64_t len, uint32_t s_ptr, uint64_t bits, uint32_t mode) {
    uint32_t m = mode & 255u;
    if (__builtin_expect(m > 1u || (uint64_t)s_ptr + 24u > len, 0)) return HEAP_BODY;
    uint32_t data = ld32(mem + s_ptr);
    uint64_t slen = ld64(mem + s_ptr + 8u);
    uint64_t cap = ld64(mem + s_ptr + 16u);
    if (__builtin_expect(data == 0u || (int64_t)cap < 1 || cap < slen, 0)) return HEAP_BODY;
    uint64_t sign = bits >> 63;
    uint64_t abs_bits = bits & 0x7fffffffffffffffULL;
    if (__builtin_expect((abs_bits >> 52) == 2047u, 0)) return HEAP_BODY;
    char tmp[32];
    uint32_t n = 0u;
    if (abs_bits == 0u) {
        if (sign) tmp[n++] = '-';
        tmp[n++] = '0';
        if (m == 0u) { tmp[n++] = '.'; tmp[n++] = '0'; }
    } else {
        double a = f64_of(abs_bits);
        if (__builtin_expect(a >= 1000000.0, 0)) return HEAP_BODY;
        double a8 = a * 8.0;
        uint64_t i8 = (uint64_t)a8;
        if (__builtin_expect((double)i8 != a8, 0)) return HEAP_BODY;
        uint64_t iv = i8 >> 3;
        uint32_t frac = (uint32_t)(i8 & 7u);
        if (sign) tmp[n++] = '-';
        char d[16];
        uint32_t dn = 0u;
        do { d[dn++] = (char)('0' + (iv % 10u)); iv /= 10u; } while (iv != 0u);
        for (uint32_t i = 0u; i < dn; i++) tmp[n++] = d[dn - 1u - i];
        if (frac == 0u) {
            if (m == 0u) { tmp[n++] = '.'; tmp[n++] = '0'; }
        } else {
            static const char *const FRAC[8] = {"", ".125", ".25", ".375", ".5", ".625", ".75", ".875"};
            const char *fs = FRAC[frac];
            while (*fs) tmp[n++] = *fs++;
        }
    }
    if (__builtin_expect((uint64_t)n > cap - slen, 0)) return HEAP_BODY;
    uint64_t dst = (uint64_t)data + slen;
    if (__builtin_expect(dst + n > len, 0)) return HEAP_TRAP;
    __builtin_memcpy(mem + dst, tmp, n);
    st64(mem + s_ptr + 8u, slen + n);
    return 0u;
}
/* Two functions of Blood's library that read JSON (std/json/parse.blood and std/json/derive_runtime.blood), on the guest's own memory. Written by hand; gen.py puts
   them into kernel.c. As in heap.c, only what happens often is here: a mistake in the text, a key with an escape or a table with long names answers HEAP_BODY before
   anything was changed, and the guest's own function runs. The packer has compared those functions with the ones these were written after, see scripts/guest_pack.py. */

/* The first byte from i on that ends a plain piece of a string, or n. */
static inline uint64_t json_stop(const uint8_t *b, uint64_t n, uint64_t i) {
    while (i < n && n - i >= 16u) {
        V8u x;
        __builtin_memcpy(&x, b + i, 16);
        V8u hit = (V8u)(x < 32) | (V8u)(x == 34) | (V8u)(x == 92) | (V8u)(x >= 128);
        uint64_t z[2];
        __builtin_memcpy(z, &hit, 16);
        if (z[0] != 0u) return i + ((uint64_t)__builtin_ctzll(z[0]) >> 3);
        if (z[1] != 0u) return i + 8u + ((uint64_t)__builtin_ctzll(z[1]) >> 3);
        i += 16u;
    }
    while (i < n && b[i] >= 32u && b[i] < 128u && b[i] != 34u && b[i] != 92u) i++;
    return i < n ? i : n;
}
static inline uint64_t json_space(const uint8_t *b, uint64_t n, uint64_t i) {
    while (i < n && (b[i] == 32u || b[i] == 10u || b[i] == 13u || b[i] == 9u)) i++;
    return i;
}
static inline int json_same(const uint8_t *x, const uint8_t *y, uint64_t n) {
    for (; n >= 8u; n -= 8u, x += 8, y += 8) if (ld64(x) != ld64(y)) return 0;
    for (; n != 0u; n--, x++, y++) if (*x != *y) return 0;
    return 1;
}
/* As json_derive_table_find: 1 and the place, 0 if there is none, 2 if this has to be left to the guest. The table begins with a byte n. If it is not 0, 2^n numbers of two bytes
   come next, by which the guest finds a name without reading all of them; reading them all finds the same one, and here is faster while they are few. Then one entry
   behind the other: the length of a name, its place, the name. A number from 64 on takes several bytes. */
static inline int json_find(const uint8_t *t, uint64_t total, const uint8_t *key, uint64_t n, uint64_t *slot) {
    if (total < 3u || t[0] > 6u) return 2;
    uint64_t at = t[0] == 0u ? 1u : 1u + ((uint64_t)2u << t[0]);
    if (at > total - 2u) return 2;
    while (at < total) {
        if (total - at < 2u) return 2;
        uint64_t l = t[at], s = t[at + 1u];
        at += 2u;
        if ((l | s) >= 64u || l > total - at) return 2;
        if (l == n && json_same(t + at, key, n)) { *slot = s; return 1; }
        at += l;
    }
    return 0;
}
static __attribute__((noinline)) uint64_t json_stop_at(uint8_t *mem, uint64_t len, const uint64_t *q, uint64_t *out) {
    uint64_t b = (uint32_t)q[0], n = q[1];
    if (n > len || b > len - n) return HEAP_BODY;
    *out = q[2] >= n ? n : json_stop(mem + b, n, q[2]);
    return 0;
}
/* json_derive_next_field: answer, text, its length, where in it, whether this is the first, table, its length, where the key began. `read`: how many bytes it may have gone over. */
static __attribute__((noinline)) uint64_t json_next(uint8_t *mem, uint64_t len, const uint64_t *q, uint64_t *read) {
    uint64_t ret = (uint32_t)q[0], n = q[2], at = (uint32_t)q[3], total = q[6], start = (uint32_t)q[7];
    if (n > len || (uint32_t)q[1] > len - n || total > len || (uint32_t)q[5] > len - total || ret + 32u > len || at + 8u > len || start + 8u > len) return HEAP_BODY;
    const uint8_t *b = mem + (uint32_t)q[1];
    uint64_t from = ld64(mem + at), i = json_space(b, n, from);
    // Also if the guest's own function has to do it after all.
    *read = total + (i > from ? i - from : 0u);
    if (i >= n) return HEAP_BODY;
    int first = (int)(q[4] & 1u);
    if (b[i] == '}') {
        st64(mem + at, i + 1u);
        mem[ret + 8u] = 0;
        mem[ret] = 0;
        return 0;
    }
    if (b[i] == ',' && !first) { i = json_space(b, n, i + 1u); *read = total + (i - from); }
    else if (b[i] != '"' || !first) return HEAP_BODY;
    if (i >= n || b[i] != '"') return HEAP_BODY;
    uint64_t end = json_stop(b, n, i + 1u), slot = 0;
    *read = total + (end - from);
    if (end >= n || b[end] != '"' || end + 1u >= n || b[end + 1u] != ':') return HEAP_BODY;
    int found = json_find(mem + (uint32_t)q[5], total, b + i + 1u, end - i - 1u, &slot);
    if (found == 2) return HEAP_BODY;
    st64(mem + start, i);
    st64(mem + at, end + 2u);
    st64(mem + ret + 24u, slot);
    st64(mem + ret + 16u, (uint64_t)found);
    mem[ret + 8u] = 1;
    mem[ret] = 0;
    return 0;
}

#define GOTO(p) do { \
    const uint64_t *q_ = (p); \
    uint64_t w_ = *q_; \
    __attribute__((musttail)) return ((Handler)tb[w_ & 255u])(q_, fp, mem, memlen, ctx, tb, w_, fuel); \
} while (0)
#define NEXT(n) GOTO(ip + (n))

#define DEF_TRAP(fn_, code_) static __attribute__((noinline, cold, preserve_none)) int32_t fn_(ARGS) { \
    (void)mem; (void)memlen; (void)tb; (void)W; \
    ctx->out_pc = (uint64_t)(ip - ctx->code); \
    ctx->out_base = (uint64_t)(fp - ctx->stack);     ctx->out_fuel = fuel; \
    return (code_); \
}
DEF_TRAP(exit_done, STOP_DONE)
DEF_TRAP(exit_bad_code, STOP_BAD_CODE)
DEF_TRAP(exit_oob, STOP_OOB)
DEF_TRAP(exit_overflow, STOP_OVERFLOW)
DEF_TRAP(exit_indirect, STOP_INDIRECT)
DEF_TRAP(exit_unreachable, STOP_UNREACHABLE)
DEF_TRAP(exit_trapped, STOP_TRAPPED)
DEF_TRAP(exit_interrupted, STOP_INTERRUPTED)

#define DEF_YIELD(fn_, why_) static __attribute__((noinline, cold, preserve_none)) int32_t fn_(ARGS) { \
    (void)ip; (void)mem; (void)memlen; (void)tb; (void)W; \
    ctx->out_base = (uint64_t)(fp - ctx->stack);     ctx->out_fuel = fuel; \
    return (why_); \
}
DEF_YIELD(exit_prepare, STOP_PREPARE)
DEF_YIELD(exit_grow, STOP_GROW)
DEF_YIELD(exit_cold, STOP_COLD)
static __attribute__((noinline, preserve_none)) int32_t exit_asks(ARGS) {
    (void)ip; (void)mem; (void)memlen; (void)tb; (void)W;
    ctx->out_base = (uint64_t)(fp - ctx->stack);
    ctx->out_fuel = fuel;
    return STOP_ASKS;
}

#define TRAP(fn_) do { __attribute__((musttail)) return fn_(ip, fp, mem, memlen, ctx, tb, W, fuel); } while (0)
/* As spent in guest.blood: n bytes were read or written in one instruction. */
#define SPEND(n_) SPEND_TO(n_, 1u)
/* 2 are left where a call may follow at once: with 1 it would pause, do the same again and never get on. */
#define SPEND_TO(n_, least_) do { uint64_t cost_ = (uint64_t)(n_) >> 8; if (fuel > (least_)) fuel = cost_ < fuel - (least_) ? fuel - cost_ : (least_); } while (0)
/* Out of fuel: p_ is where it goes on. */
#define PAUSE(p_) do { const uint64_t *to_ = (p_); __attribute__((musttail)) return exit_interrupted(to_, fp, mem, memlen, ctx, tb, W, fuel); } while (0)
#define YIELD(fn_, pc_idx_, arg_, aux_) do { \
    ctx->out_pc = (pc_idx_); \
    ctx->out_arg = (arg_); \
    ctx->out_aux = (aux_); \
    __attribute__((musttail)) return fn_(ip, fp, mem, memlen, ctx, tb, W, fuel); \
} while (0)

#define DEF_OP(name_) static __attribute__((preserve_none)) int32_t h_##name_(ARGS)
#define COLD_ARGS uint64_t a = (uint16_t)(W >> 16), b = (uint16_t)(W >> 32), c = W >> 48; \
    uint64_t x0 = fp[b], x1 = fp[b + 1], y0 = fp[c], y1 = fp[c + 1]; \
    (void)a; (void)c; (void)x0; (void)x1; (void)y0; (void)y1
#define more (ip[1])
#define UNUSED_ARGS (void)ip; (void)fp; (void)mem; (void)memlen; (void)ctx; (void)tb; (void)W; (void)fuel

DEF_OP(i32_eq_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x == y));
    NEXT(1);
}
DEF_OP(i32_eq_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x == y));
    NEXT(1);
}
DEF_OP(i32_ne_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x != y));
    NEXT(1);
}
DEF_OP(i32_ne_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x != y));
    NEXT(1);
}
DEF_OP(i32_lt_s_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int32_t)x < (int32_t)y));
    NEXT(1);
}
DEF_OP(i32_lt_s_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int32_t)x < (int32_t)y));
    NEXT(1);
}
DEF_OP(i32_lt_u_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x < y));
    NEXT(1);
}
DEF_OP(i32_lt_u_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x < y));
    NEXT(1);
}
DEF_OP(i32_gt_s_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int32_t)x > (int32_t)y));
    NEXT(1);
}
DEF_OP(i32_gt_s_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int32_t)x > (int32_t)y));
    NEXT(1);
}
DEF_OP(i32_gt_u_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x > y));
    NEXT(1);
}
DEF_OP(i32_gt_u_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x > y));
    NEXT(1);
}
DEF_OP(i32_le_s_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int32_t)x <= (int32_t)y));
    NEXT(1);
}
DEF_OP(i32_le_s_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int32_t)x <= (int32_t)y));
    NEXT(1);
}
DEF_OP(i32_le_u_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x <= y));
    NEXT(1);
}
DEF_OP(i32_le_u_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x <= y));
    NEXT(1);
}
DEF_OP(i32_ge_s_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int32_t)x >= (int32_t)y));
    NEXT(1);
}
DEF_OP(i32_ge_s_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int32_t)x >= (int32_t)y));
    NEXT(1);
}
DEF_OP(i32_ge_u_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x >= y));
    NEXT(1);
}
DEF_OP(i32_ge_u_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x >= y));
    NEXT(1);
}
DEF_OP(i64_eq_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x == y));
    NEXT(1);
}
DEF_OP(i64_eq_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x == y));
    NEXT(1);
}
DEF_OP(i64_ne_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x != y));
    NEXT(1);
}
DEF_OP(i64_ne_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x != y));
    NEXT(1);
}
DEF_OP(i64_lt_s_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int64_t)x < (int64_t)y));
    NEXT(1);
}
DEF_OP(i64_lt_s_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int64_t)x < (int64_t)y));
    NEXT(1);
}
DEF_OP(i64_lt_u_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x < y));
    NEXT(1);
}
DEF_OP(i64_lt_u_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x < y));
    NEXT(1);
}
DEF_OP(i64_gt_s_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int64_t)x > (int64_t)y));
    NEXT(1);
}
DEF_OP(i64_gt_s_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int64_t)x > (int64_t)y));
    NEXT(1);
}
DEF_OP(i64_gt_u_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x > y));
    NEXT(1);
}
DEF_OP(i64_gt_u_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x > y));
    NEXT(1);
}
DEF_OP(i64_le_s_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int64_t)x <= (int64_t)y));
    NEXT(1);
}
DEF_OP(i64_le_s_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int64_t)x <= (int64_t)y));
    NEXT(1);
}
DEF_OP(i64_le_u_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x <= y));
    NEXT(1);
}
DEF_OP(i64_le_u_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x <= y));
    NEXT(1);
}
DEF_OP(i64_ge_s_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int64_t)x >= (int64_t)y));
    NEXT(1);
}
DEF_OP(i64_ge_s_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int64_t)x >= (int64_t)y));
    NEXT(1);
}
DEF_OP(i64_ge_u_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x >= y));
    NEXT(1);
}
DEF_OP(i64_ge_u_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x >= y));
    NEXT(1);
}
DEF_OP(f64_eq) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x == y));
    NEXT(1);
}
DEF_OP(f64_ne) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x != y));
    NEXT(1);
}
DEF_OP(f64_lt) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x < y));
    NEXT(1);
}
DEF_OP(f64_gt) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x > y));
    NEXT(1);
}
DEF_OP(f64_le) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x <= y));
    NEXT(1);
}
DEF_OP(f64_ge) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(x >= y));
    NEXT(1);
}
DEF_OP(f64_nlt) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(!(x < y)));
    NEXT(1);
}
DEF_OP(f64_ngt) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(!(x > y)));
    NEXT(1);
}
DEF_OP(f64_nle) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(!(x <= y)));
    NEXT(1);
}
DEF_OP(f64_nge) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(!(x >= y)));
    NEXT(1);
}
DEF_OP(br_i32_eq_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if (x == y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_eq_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
    if (x == y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_ne_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if (x != y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_ne_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
    if (x != y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_lt_s_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if ((int32_t)x < (int32_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_lt_s_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
    if ((int32_t)x < (int32_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_lt_u_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if (x < y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_lt_u_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
    if (x < y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_gt_s_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if ((int32_t)x > (int32_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_gt_s_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
    if ((int32_t)x > (int32_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_gt_u_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if (x > y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_gt_u_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
    if (x > y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_le_s_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if ((int32_t)x <= (int32_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_le_s_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
    if ((int32_t)x <= (int32_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_le_u_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if (x <= y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_le_u_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
    if (x <= y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_ge_s_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if ((int32_t)x >= (int32_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_ge_s_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
    if ((int32_t)x >= (int32_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_ge_u_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if (x >= y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i32_ge_u_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
    if (x >= y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_eq_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = fp[((uint16_t)(W >> 32))];
    if (x == y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_eq_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(W >> 32);
    if (x == y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_ne_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = fp[((uint16_t)(W >> 32))];
    if (x != y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_ne_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(W >> 32);
    if (x != y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_lt_s_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = fp[((uint16_t)(W >> 32))];
    if ((int64_t)x < (int64_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_lt_s_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(W >> 32);
    if ((int64_t)x < (int64_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_lt_u_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = fp[((uint16_t)(W >> 32))];
    if (x < y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_lt_u_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(W >> 32);
    if (x < y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_gt_s_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = fp[((uint16_t)(W >> 32))];
    if ((int64_t)x > (int64_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_gt_s_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(W >> 32);
    if ((int64_t)x > (int64_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_gt_u_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = fp[((uint16_t)(W >> 32))];
    if (x > y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_gt_u_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(W >> 32);
    if (x > y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_le_s_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = fp[((uint16_t)(W >> 32))];
    if ((int64_t)x <= (int64_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_le_s_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(W >> 32);
    if ((int64_t)x <= (int64_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_le_u_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = fp[((uint16_t)(W >> 32))];
    if (x <= y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_le_u_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(W >> 32);
    if (x <= y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_ge_s_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = fp[((uint16_t)(W >> 32))];
    if ((int64_t)x >= (int64_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_ge_s_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(W >> 32);
    if ((int64_t)x >= (int64_t)y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_ge_u_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = fp[((uint16_t)(W >> 32))];
    if (x >= y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_i64_ge_u_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 16))];
    uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(W >> 32);
    if (x >= y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_f64_eq) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 16))]);
    double y = f64_of(fp[((uint16_t)(W >> 32))]);
    if (x == y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_f64_ne) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 16))]);
    double y = f64_of(fp[((uint16_t)(W >> 32))]);
    if (x != y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_f64_lt) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 16))]);
    double y = f64_of(fp[((uint16_t)(W >> 32))]);
    if (x < y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_f64_gt) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 16))]);
    double y = f64_of(fp[((uint16_t)(W >> 32))]);
    if (x > y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_f64_le) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 16))]);
    double y = f64_of(fp[((uint16_t)(W >> 32))]);
    if (x <= y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_f64_ge) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 16))]);
    double y = f64_of(fp[((uint16_t)(W >> 32))]);
    if (x >= y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_f64_nlt) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 16))]);
    double y = f64_of(fp[((uint16_t)(W >> 32))]);
    if (!(x < y)) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_f64_ngt) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 16))]);
    double y = f64_of(fp[((uint16_t)(W >> 32))]);
    if (!(x > y)) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_f64_nle) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 16))]);
    double y = f64_of(fp[((uint16_t)(W >> 32))]);
    if (!(x <= y)) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_f64_nge) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 16))]);
    double y = f64_of(fp[((uint16_t)(W >> 32))]);
    if (!(x >= y)) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(i32_add_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    NEXT(1);
}
DEF_OP(i32_add_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    NEXT(1);
}
DEF_OP(i32_sub_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x - y));
    NEXT(1);
}
DEF_OP(i32_sub_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x - y));
    NEXT(1);
}
DEF_OP(i32_mul_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x * y));
    NEXT(1);
}
DEF_OP(i32_mul_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x * y));
    NEXT(1);
}
DEF_OP(i32_and_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x & y));
    NEXT(1);
}
DEF_OP(i32_and_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x & y));
    NEXT(1);
}
DEF_OP(i32_or_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x | y));
    NEXT(1);
}
DEF_OP(i32_or_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x | y));
    NEXT(1);
}
DEF_OP(i32_xor_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x ^ y));
    NEXT(1);
}
DEF_OP(i32_xor_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x ^ y));
    NEXT(1);
}
DEF_OP(i32_shl_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x << (y & 31)));
    NEXT(1);
}
DEF_OP(i32_shl_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x << (y & 31)));
    NEXT(1);
}
DEF_OP(i32_shr_s_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)((uint32_t)((int32_t)x >> (y & 31u))));
    NEXT(1);
}
DEF_OP(i32_shr_s_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)((uint32_t)((int32_t)x >> (y & 31u))));
    NEXT(1);
}
DEF_OP(i32_shr_u_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x >> (y & 31)));
    NEXT(1);
}
DEF_OP(i32_shr_u_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x >> (y & 31)));
    NEXT(1);
}
DEF_OP(i32_rotl_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)((x << (y & 31u)) | (x >> ((0u - y) & 31u))));
    NEXT(1);
}
DEF_OP(i32_rotl_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)((x << (y & 31u)) | (x >> ((0u - y) & 31u))));
    NEXT(1);
}
DEF_OP(i32_rotr_rr) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)((x >> (y & 31u)) | (x << ((0u - y) & 31u))));
    NEXT(1);
}
DEF_OP(i32_rotr_ri) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    uint32_t y = (uint32_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)((x >> (y & 31u)) | (x << ((0u - y) & 31u))));
    NEXT(1);
}
DEF_OP(i64_add_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x + y);
    NEXT(1);
}
DEF_OP(i64_add_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x + y);
    NEXT(1);
}
DEF_OP(i64_sub_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x - y);
    NEXT(1);
}
DEF_OP(i64_sub_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x - y);
    NEXT(1);
}
DEF_OP(i64_mul_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x * y);
    NEXT(1);
}
DEF_OP(i64_mul_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x * y);
    NEXT(1);
}
DEF_OP(i64_and_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x & y);
    NEXT(1);
}
DEF_OP(i64_and_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x & y);
    NEXT(1);
}
DEF_OP(i64_or_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x | y);
    NEXT(1);
}
DEF_OP(i64_or_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x | y);
    NEXT(1);
}
DEF_OP(i64_xor_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x ^ y);
    NEXT(1);
}
DEF_OP(i64_xor_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x ^ y);
    NEXT(1);
}
DEF_OP(i64_shl_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x << (y & 63));
    NEXT(1);
}
DEF_OP(i64_shl_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x << (y & 63));
    NEXT(1);
}
DEF_OP(i64_shr_s_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int64_t)x >> (y & 63u)));
    NEXT(1);
}
DEF_OP(i64_shr_s_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)((int64_t)x >> (y & 63u)));
    NEXT(1);
}
DEF_OP(i64_shr_u_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x >> (y & 63));
    NEXT(1);
}
DEF_OP(i64_shr_u_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x >> (y & 63));
    NEXT(1);
}
DEF_OP(i64_rotl_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((x << (y & 63u)) | (x >> ((0ull - y) & 63u)));
    NEXT(1);
}
DEF_OP(i64_rotl_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((x << (y & 63u)) | (x >> ((0ull - y) & 63u)));
    NEXT(1);
}
DEF_OP(i64_rotr_rr) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = fp[(W >> 48)];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((x >> (y & 63u)) | (x << ((0ull - y) & 63u)));
    NEXT(1);
}
DEF_OP(i64_rotr_ri) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    uint64_t y = (uint64_t)((int64_t)W >> 48);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((x >> (y & 63u)) | (x << ((0ull - y) & 63u)));
    NEXT(1);
}
DEF_OP(i32_clz) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x ? (uint32_t)__builtin_clz(x) : 32u);
    NEXT(1);
}
DEF_OP(i64_clz) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x ? (uint64_t)__builtin_clzll(x) : 64ull);
    NEXT(1);
}
DEF_OP(i32_ctz) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x ? (uint32_t)__builtin_ctz(x) : 32u);
    NEXT(1);
}
DEF_OP(i64_ctz) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x ? (uint64_t)__builtin_ctzll(x) : 64ull);
    NEXT(1);
}
DEF_OP(i32_popcnt) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)__builtin_popcount(x));
    NEXT(1);
}
DEF_OP(i64_popcnt) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)__builtin_popcountll(x));
    NEXT(1);
}
DEF_OP(i32_extend8_s) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(uint32_t)(int32_t)(int8_t)x);
    NEXT(1);
}
DEF_OP(i64_extend8_s) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(int64_t)(int8_t)x);
    NEXT(1);
}
DEF_OP(i32_extend16_s) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(uint32_t)(int32_t)(int16_t)x);
    NEXT(1);
}
DEF_OP(i64_extend16_s) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(int64_t)(int16_t)x);
    NEXT(1);
}
DEF_OP(i64_extend32_s) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(int64_t)(int32_t)x);
    NEXT(1);
}
DEF_OP(copy) {
    UNUSED_ARGS;
    fp[((uint16_t)(W >> 16))] = (uint64_t)(fp[((uint16_t)(W >> 32))]);
    NEXT(1);
}
DEF_OP(copy32) {
    UNUSED_ARGS;
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)((uint32_t)(fp[((uint16_t)(W >> 32))])));
    NEXT(1);
}
DEF_OP(copy128) {
    UNUSED_ARGS;
    uint64_t d_ = ((uint16_t)(W >> 16)), s_ = ((uint16_t)(W >> 32));
    uint64_t l = fp[s_], h = fp[s_ + 1];
    fp[d_] = l;
    fp[d_ + 1] = h;
    NEXT(1);
}
DEF_OP(const32) {
    UNUSED_ARGS;
    fp[((uint16_t)(W >> 16))] = (uint64_t)(W >> 32);
    NEXT(1);
}
DEF_OP(const32s) {
    UNUSED_ARGS;
    fp[((uint16_t)(W >> 16))] = (uint64_t)((int64_t)W >> 32);
    NEXT(1);
}
DEF_OP(const64) {
    UNUSED_ARGS;
    fp[((uint16_t)(W >> 16))] = (uint64_t)(ip[1]);
    NEXT(2);
}
DEF_OP(const128) {
    UNUSED_ARGS;
    uint64_t d_ = ((uint16_t)(W >> 16));
    fp[d_] = ip[1];
    fp[d_ + 1] = ip[2];
    NEXT(3);
}
DEF_OP(select) {
    UNUSED_ARGS;
    uint64_t l = fp[((uint16_t)(W >> 32))], h = fp[(W >> 48)];
    uint32_t y = (uint32_t)fp[ip[1] & 65535u];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(y ? l : h);
    NEXT(2);
}
DEF_OP(select128) {
    UNUSED_ARGS;
    uint64_t k = (uint32_t)fp[ip[1] & 65535u] ? ((uint16_t)(W >> 32)) : (W >> 48);
    uint64_t l = fp[k], h = fp[k + 1];
    uint64_t d_ = ((uint16_t)(W >> 16));
    fp[d_] = l;
    fp[d_ + 1] = h;
    NEXT(2);
}
DEF_OP(load32) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 4u > memlen, 0)) TRAP(exit_oob);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)ld32(mem + e));
    NEXT(1);
}
DEF_OP(load64) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(ld64(mem + e));
    NEXT(1);
}
DEF_OP(load8u) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 1u > memlen, 0)) TRAP(exit_oob);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)mem[e]);
    NEXT(1);
}
DEF_OP(load16u) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 2u > memlen, 0)) TRAP(exit_oob);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)ld16(mem + e));
    NEXT(1);
}
DEF_OP(i32_load8s) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 1u > memlen, 0)) TRAP(exit_oob);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(uint32_t)(int32_t)(int8_t)mem[e]);
    NEXT(1);
}
DEF_OP(i32_load16s) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 2u > memlen, 0)) TRAP(exit_oob);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(uint32_t)(int32_t)(int16_t)ld16(mem + e));
    NEXT(1);
}
DEF_OP(i64_load8s) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 1u > memlen, 0)) TRAP(exit_oob);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(uint64_t)(int64_t)(int8_t)mem[e]);
    NEXT(1);
}
DEF_OP(i64_load16s) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 2u > memlen, 0)) TRAP(exit_oob);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(uint64_t)(int64_t)(int16_t)ld16(mem + e));
    NEXT(1);
}
DEF_OP(i64_load32s) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 4u > memlen, 0)) TRAP(exit_oob);
    fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)(int64_t)(int32_t)ld32(mem + e));
    NEXT(1);
}
DEF_OP(load128) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 16u > memlen, 0)) TRAP(exit_oob);
    uint64_t l = ld64(mem + e);
    uint64_t h = ld64(mem + e + 8);
    uint64_t d_ = ((uint16_t)(W >> 16));
    fp[d_] = l;
    fp[d_ + 1] = h;
    NEXT(1);
}
DEF_OP(store8) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 1u > memlen, 0)) TRAP(exit_oob);
    uint64_t v = fp[((uint16_t)(W >> 16))];
    mem[e] = (uint8_t)v;
    NEXT(1);
}
DEF_OP(store16) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 2u > memlen, 0)) TRAP(exit_oob);
    uint64_t v = fp[((uint16_t)(W >> 16))];
    st16(mem + e, (uint16_t)v);
    NEXT(1);
}
DEF_OP(store32) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 4u > memlen, 0)) TRAP(exit_oob);
    uint64_t v = fp[((uint16_t)(W >> 16))];
    st32(mem + e, (uint32_t)v);
    NEXT(1);
}
DEF_OP(store64) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
    uint64_t v = fp[((uint16_t)(W >> 16))];
    st64(mem + e, v);
    NEXT(1);
}
DEF_OP(store128) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
    if (__builtin_expect(e + 16u > memlen, 0)) TRAP(exit_oob);
    uint64_t s_ = ((uint16_t)(W >> 16));
    st64(mem + e, fp[s_]);
    st64(mem + e + 8, fp[s_ + 1]);
    NEXT(1);
}
DEF_OP(ea) {
    UNUSED_ARGS;
    uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + ip[1];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(e > 0xffffffffull ? 0xffffffffull : e);
    NEXT(2);
}
DEF_OP(br) {
    UNUSED_ARGS;
    int64_t _d = (int64_t)((int64_t)W >> 32); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d);
}
DEF_OP(br_nez) {
    UNUSED_ARGS;
    if ((uint32_t)(fp[((uint16_t)(W >> 16))]) != 0u) { int64_t _d = (int64_t)((int64_t)W >> 32); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_eqz) {
    UNUSED_ARGS;
    if ((uint32_t)(fp[((uint16_t)(W >> 16))]) == 0u) { int64_t _d = (int64_t)((int64_t)W >> 32); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    NEXT(1);
}
DEF_OP(br_table) {
    UNUSED_ARGS;
    uint64_t i = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    uint64_t n = W >> 32;
    if (i > n) i = n;
    uint64_t d = ip[1 + (i >> 1)] >> ((i & 1u) << 5);
    int64_t _d = (int64_t)((int64_t)(int32_t)d); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d);
}
DEF_OP(call) {
    UNUSED_ARGS;
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(call_indirect) {
    UNUSED_ARGS;
    uint64_t i = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    if (__builtin_expect(i >= ctx->table_len, 0)) TRAP(exit_indirect);
    uint64_t f = ctx->table[i];
    if (__builtin_expect(f >= ctx->kind_len || ctx->kind[f] != (W >> 48), 0)) TRAP(exit_indirect);
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(ret) {
    UNUSED_ARGS;
    uint64_t p = ((uint16_t)(W >> 16));
    const uint64_t *rp = ctx->code + fp[p];
    fp = ctx->stack + fp[p + 1];
    GOTO(rp);
}
DEF_OP(ret1) {
    UNUSED_ARGS;
    uint64_t p = ((uint16_t)(W >> 16));
    uint64_t v = fp[((uint16_t)(W >> 32))];
    const uint64_t *rp = ctx->code + fp[p];
    uint64_t *back = ctx->stack + fp[p + 1];
    fp[0] = v;
    fp = back;
    GOTO(rp);
}
DEF_OP(retn) {
    UNUSED_ARGS;
    uint64_t p = ((uint16_t)(W >> 16)), s = ((uint16_t)(W >> 32)), n = (W >> 48);
    const uint64_t *rp = ctx->code + fp[p];
    uint64_t *back = ctx->stack + fp[p + 1];
    for (uint64_t i = 0; i < n; i++) fp[i & 65535u] = fp[(s + i) & 65535u];
    fp = back;
    GOTO(rp);
}
DEF_OP(halt) {
    UNUSED_ARGS;
    TRAP(exit_done);
}
DEF_OP(unreachable) {
    UNUSED_ARGS;
    TRAP(exit_unreachable);
}
DEF_OP(gget) {
    UNUSED_ARGS;
    fp[((uint16_t)(W >> 16))] = (uint64_t)(ctx->global);
    NEXT(1);
}
DEF_OP(gset) {
    UNUSED_ARGS;
    ctx->global = (uint32_t)(fp[((uint16_t)(W >> 16))]);
    NEXT(1);
}
DEF_OP(memory_size) {
    UNUSED_ARGS;
    fp[((uint16_t)(W >> 16))] = (uint64_t)(memlen >> 16);
    NEXT(1);
}
DEF_OP(memory_grow) {
    UNUSED_ARGS;
    uint64_t n = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    YIELD(exit_grow, (uint64_t)(ip + 1 - ctx->code), n, ((uint16_t)(W >> 16)));
}
DEF_OP(memory_copy) {
    UNUSED_ARGS;
    uint64_t d = (uint32_t)(fp[((uint16_t)(W >> 16))]), s = (uint32_t)(fp[((uint16_t)(W >> 32))]), n = (uint32_t)(fp[(W >> 48)]);
    if (__builtin_expect(n > memlen || d > memlen - n || s > memlen - n, 0)) TRAP(exit_oob);
    if (n) __builtin_memmove(mem + d, mem + s, (size_t)n);
    SPEND(n);
    NEXT(1);
}
DEF_OP(memory_fill) {
    UNUSED_ARGS;
    uint64_t d = (uint32_t)(fp[((uint16_t)(W >> 16))]), n = (uint32_t)(fp[(W >> 48)]);
    uint8_t v = (uint8_t)(fp[((uint16_t)(W >> 32))]);
    if (__builtin_expect(n > memlen || d > memlen - n, 0)) TRAP(exit_oob);
    if (n) __builtin_memset(mem + d, (int)v, (size_t)n);
    SPEND(n);
    NEXT(1);
}
DEF_OP(native_memcmp) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))];
    uint64_t d = compare(mem, memlen, (uint32_t)q[0], (uint32_t)q[1], (uint32_t)q[2]);
    if (__builtin_expect(d == APART, 0)) TRAP(exit_oob);
    SPEND((uint32_t)q[2]);
    q[0] = d;
    NEXT(1);
}
DEF_OP(native_multi3) {
    UNUSED_ARGS;
    const uint64_t *q = &fp[((uint16_t)(W >> 16))];
    uint64_t e = (uint32_t)q[0];
    if (__builtin_expect(e + 16u > memlen, 0)) TRAP(exit_oob);
    unsigned __int128 whole = (unsigned __int128)q[1] * q[3];
    st64(mem + e, (uint64_t)whole);
    st64(mem + e + 8, (uint64_t)(whole >> 64) + q[2] * q[3] + q[4] * q[1]);
    NEXT(1);
}
DEF_OP(native_alloc) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = heap_alloc(mem, memlen, ctx->heap, (uint32_t)q[0], (uint32_t)q[1]);
    SPEND_TO(0u, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = got;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(native_free) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = heap_free(mem, memlen, ctx->heap, (uint32_t)q[0]);
    SPEND_TO(0u, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = got;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(native_malloc) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = heap_malloc(mem, memlen, ctx->heap, (uint32_t)q[0]);
    SPEND_TO(0u, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = got;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(native_realloc) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = heap_realloc(mem, memlen, ctx->heap, (uint32_t)q[0], (uint32_t)q[1], &stop);
    SPEND_TO(stop, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = got;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(native_json_next) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = json_next(mem, memlen, q, &stop);
    SPEND_TO(stop, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = got;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(native_json_stop) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = json_stop_at(mem, memlen, q, &stop);
    SPEND_TO(stop > q[2] ? stop - q[2] : 0u, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = stop;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(native_push_u64) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = text_push_u64(mem, memlen, (uint32_t)q[0], q[1]);
    SPEND_TO(0u, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = got;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(native_map_case) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = text_map_case(mem, memlen, (uint32_t)q[0], (uint32_t)q[1], (uint32_t)q[2], &stop);
    SPEND_TO(stop, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = got;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(native_schedule_drop) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = drop_schedule(mem, memlen, ctx->drop_q, (uint32_t)q[0], (uint32_t)q[1]);
    SPEND_TO(0u, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = got;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(native_str_copy) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = text_str_copy_bytes(mem, memlen, (uint32_t)q[0], q[1], q[2], &stop);
    SPEND_TO(stop, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = got;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(native_push_f64) {
    UNUSED_ARGS;
    uint64_t *q = &fp[((uint16_t)(W >> 16))], stop = 0;
    (void)stop;
    uint64_t got = text_push_f64_ryu(mem, memlen, (uint32_t)q[0], q[1], (uint32_t)q[2]);
    SPEND_TO(0u, 2u);
    if (__builtin_expect(got < HEAP_BODY, 1)) {
        q[0] = got;
        NEXT(1);
    }
    if (got == HEAP_TRAP) TRAP(exit_oob);
    uint64_t f = W >> 32;
    if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 0);
    uint32_t t = ctx->ent[f];
    uint64_t slot = ((uint16_t)(W >> 16));
    if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 1 - ctx->code), f, slot);
    const uint64_t *target = ctx->code + t;
    uint64_t h = *target;
    uint64_t *nf = fp + slot;
    if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
    uint64_t p = h & 65535u;
    nf[p] = (uint64_t)(ip + 1 - ctx->code);
    nf[p + 1] = (uint64_t)(fp - ctx->stack);
    uint64_t z = (h >> 32) & 65535u;
    uint64_t k = h >> 48;
    while (k--) { nf[z & 65535u] = 0; z++; }
    fp = nf;
    GOTO(target + 1);
}
DEF_OP(f64_add) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(f64_bits(x + y));
    NEXT(1);
}
DEF_OP(f64_sub) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(f64_bits(x - y));
    NEXT(1);
}
DEF_OP(f64_mul) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(f64_bits(x * y));
    NEXT(1);
}
DEF_OP(f64_div) {
    UNUSED_ARGS;
    double x = f64_of(fp[((uint16_t)(W >> 32))]);
    double y = f64_of(fp[(W >> 48)]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(f64_bits(x / y));
    NEXT(1);
}
DEF_OP(f64_abs) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x & 0x7fffffffffffffffULL);
    NEXT(1);
}
DEF_OP(f64_neg) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(x ^ 0x8000000000000000ULL);
    NEXT(1);
}
DEF_OP(f64_convert_i32_s) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(f64_bits((double)(int32_t)x));
    NEXT(1);
}
DEF_OP(f64_convert_i32_u) {
    UNUSED_ARGS;
    uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
    fp[((uint16_t)(W >> 16))] = (uint64_t)(f64_bits((double)(uint32_t)x));
    NEXT(1);
}
DEF_OP(f64_convert_i64_s) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(f64_bits((double)(int64_t)x));
    NEXT(1);
}
DEF_OP(f64_convert_i64_u) {
    UNUSED_ARGS;
    uint64_t x = fp[((uint16_t)(W >> 32))];
    fp[((uint16_t)(W >> 16))] = (uint64_t)(f64_bits((double)(uint64_t)x));
    NEXT(1);
}
DEF_OP(f_i32_add_ri__i32_add_ri) {
    UNUSED_ARGS;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
        uint32_t y = (uint32_t)((int64_t)W >> 48);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w1 = ip[1];
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(w1 >> 32))]);
        uint32_t y = (uint32_t)((int64_t)w1 >> 48);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    NEXT(2);
}
DEF_OP(f_copy__copy) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(fp[((uint16_t)(W >> 32))]);
    }
    uint64_t w1 = ip[1];
    {
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(fp[((uint16_t)(w1 >> 32))]);
    }
    NEXT(2);
}
DEF_OP(f_const32__const32) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(W >> 32);
    }
    uint64_t w1 = ip[1];
    {
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(w1 >> 32);
    }
    NEXT(2);
}
DEF_OP(f_const32__store64) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(W >> 32);
    }
    uint64_t w1 = ip[1];
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(w1 >> 32))]) + (w1 >> 48);
        if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
        uint64_t v = fp[((uint16_t)(w1 >> 16))];
        st64(mem + e, v);
    }
    NEXT(2);
}
DEF_OP(f_i32_add_ri__gset) {
    UNUSED_ARGS;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
        uint32_t y = (uint32_t)((int64_t)W >> 48);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w1 = ip[1];
    {
        ctx->global = (uint32_t)(fp[((uint16_t)(w1 >> 16))]);
    }
    NEXT(2);
}
DEF_OP(f_i64_xor_rr__const64__i64_mul_rr) {
    UNUSED_ARGS;
    uint64_t t = 0;
    {
        uint64_t x = fp[((uint16_t)(W >> 32))];
        uint64_t y = fp[(W >> 48)];
        fp[((uint16_t)(W >> 16))] = (uint64_t)(x ^ y);
    }
    {
        t = (uint64_t)(ip[2]);
    }
    uint64_t w2 = ip[3];
    {
        uint64_t x = fp[((uint16_t)(w2 >> 32))];
        uint64_t y = t;
        fp[((uint16_t)(w2 >> 16))] = (uint64_t)(x * y);
    }
    NEXT(4);
}
DEF_OP(f_const32__select) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(W >> 32);
    }
    uint64_t w1 = ip[1];
    {
        uint64_t l = fp[((uint16_t)(w1 >> 32))], h = fp[(w1 >> 48)];
        uint32_t y = (uint32_t)fp[ip[2] & 65535u];
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(y ? l : h);
    }
    NEXT(3);
}
DEF_OP(f_i32_add_rr__load8u) {
    UNUSED_ARGS;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
        uint32_t y = (uint32_t)(fp[(W >> 48)]);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w1 = ip[1];
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(w1 >> 32))]) + (w1 >> 48);
        if (__builtin_expect(e + 1u > memlen, 0)) TRAP(exit_oob);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)((uint64_t)mem[e]);
    }
    NEXT(2);
}
DEF_OP(f_const32__store32) {
    UNUSED_ARGS;
    uint64_t t = 0;
    {
        t = (uint64_t)(W >> 32);
    }
    uint64_t w1 = ip[1];
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(w1 >> 32))]) + (w1 >> 48);
        if (__builtin_expect(e + 4u > memlen, 0)) TRAP(exit_oob);
        uint64_t v = t;
        st32(mem + e, (uint32_t)v);
    }
    NEXT(2);
}
DEF_OP(f_load128__store128) {
    UNUSED_ARGS;
    uint64_t t = 0;
    uint64_t th = 0;
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
        if (__builtin_expect(e + 16u > memlen, 0)) TRAP(exit_oob);
        uint64_t l = ld64(mem + e);
        uint64_t h = ld64(mem + e + 8);
        t = l;
        th = h;
    }
    uint64_t w1 = ip[1];
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(w1 >> 32))]) + (w1 >> 48);
        if (__builtin_expect(e + 16u > memlen, 0)) TRAP(exit_oob);
        st64(mem + e, t);
        st64(mem + e + 8, th);
    }
    NEXT(2);
}
DEF_OP(f_copy__call) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(fp[((uint16_t)(W >> 32))]);
    }
    uint64_t w1 = ip[1];
    {
        uint64_t f = w1 >> 32;
        if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1);
        uint32_t t = ctx->ent[f];
        uint64_t slot = ((uint16_t)(w1 >> 16));
        if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 2 - ctx->code), f, slot);
        const uint64_t *target = ctx->code + t;
        uint64_t h = *target;
        uint64_t *nf = fp + slot;
        if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
        uint64_t p = h & 65535u;
        nf[p] = (uint64_t)(ip + 2 - ctx->code);
        nf[p + 1] = (uint64_t)(fp - ctx->stack);
        uint64_t z = (h >> 32) & 65535u;
        uint64_t k = h >> 48;
        while (k--) { nf[z & 65535u] = 0; z++; }
        fp = nf;
        GOTO(target + 1);
    }
}
DEF_OP(f_load8u__i32_add_ri__br_table) {
    UNUSED_ARGS;
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
        if (__builtin_expect(e + 1u > memlen, 0)) TRAP(exit_oob);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)mem[e]);
    }
    uint64_t w1 = ip[1];
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(w1 >> 32))]);
        uint32_t y = (uint32_t)((int64_t)w1 >> 48);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w2 = ip[2];
    {
        uint64_t i = (uint32_t)(fp[((uint16_t)(w2 >> 16))]);
        uint64_t n = w2 >> 32;
        if (i > n) i = n;
        uint64_t d = ip[3 + (i >> 1)] >> ((i & 1u) << 5);
        int64_t _d = (int64_t)((int64_t)(int32_t)d); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 3 + _d); GOTO(ip + 3 + _d);
    }
}
DEF_OP(f_store64__store64) {
    UNUSED_ARGS;
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
        if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
        uint64_t v = fp[((uint16_t)(W >> 16))];
        st64(mem + e, v);
    }
    uint64_t w1 = ip[1];
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(w1 >> 32))]) + (w1 >> 48);
        if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
        uint64_t v = fp[((uint16_t)(w1 >> 16))];
        st64(mem + e, v);
    }
    NEXT(2);
}
DEF_OP(f_const64__i64_lt_s_rr__select) {
    UNUSED_ARGS;
    uint64_t t = 0;
    {
        t = (uint64_t)(ip[1]);
    }
    uint64_t w1 = ip[2];
    {
        uint64_t x = fp[((uint16_t)(w1 >> 32))];
        uint64_t y = t;
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)((uint64_t)((int64_t)x < (int64_t)y));
    }
    uint64_t w2 = ip[3];
    {
        uint64_t l = fp[((uint16_t)(w2 >> 32))], h = fp[(w2 >> 48)];
        uint32_t y = (uint32_t)fp[ip[4] & 65535u];
        fp[((uint16_t)(w2 >> 16))] = (uint64_t)(y ? l : h);
    }
    NEXT(5);
}
DEF_OP(f_copy__const32__call) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(fp[((uint16_t)(W >> 32))]);
    }
    uint64_t w1 = ip[1];
    {
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(w1 >> 32);
    }
    uint64_t w2 = ip[2];
    {
        uint64_t f = w2 >> 32;
        if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 2);
        uint32_t t = ctx->ent[f];
        uint64_t slot = ((uint16_t)(w2 >> 16));
        if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 3 - ctx->code), f, slot);
        const uint64_t *target = ctx->code + t;
        uint64_t h = *target;
        uint64_t *nf = fp + slot;
        if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
        uint64_t p = h & 65535u;
        nf[p] = (uint64_t)(ip + 3 - ctx->code);
        nf[p + 1] = (uint64_t)(fp - ctx->stack);
        uint64_t z = (h >> 32) & 65535u;
        uint64_t k = h >> 48;
        while (k--) { nf[z & 65535u] = 0; z++; }
        fp = nf;
        GOTO(target + 1);
    }
}
DEF_OP(f_br_i32_eq_ri__br) {
    UNUSED_ARGS;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 16))]);
        uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(W >> 32);
        if (x == y) { int64_t _d = (int64_t)((int64_t)W >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 1 + _d); GOTO(ip + 1 + _d); }
    }
    uint64_t w1 = ip[1];
    {
        int64_t _d = (int64_t)((int64_t)w1 >> 32); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 2 + _d); GOTO(ip + 2 + _d);
    }
    NEXT(2);
}
DEF_OP(f_load64__load64) {
    UNUSED_ARGS;
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
        if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
        fp[((uint16_t)(W >> 16))] = (uint64_t)(ld64(mem + e));
    }
    uint64_t w1 = ip[1];
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(w1 >> 32))]) + (w1 >> 48);
        if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(ld64(mem + e));
    }
    NEXT(2);
}
DEF_OP(f_load64__store64) {
    UNUSED_ARGS;
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
        if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
        fp[((uint16_t)(W >> 16))] = (uint64_t)(ld64(mem + e));
    }
    uint64_t w1 = ip[1];
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(w1 >> 32))]) + (w1 >> 48);
        if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
        uint64_t v = fp[((uint16_t)(w1 >> 16))];
        st64(mem + e, v);
    }
    NEXT(2);
}
DEF_OP(f_const32__store8) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(W >> 32);
    }
    uint64_t w1 = ip[1];
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(w1 >> 32))]) + (w1 >> 48);
        if (__builtin_expect(e + 1u > memlen, 0)) TRAP(exit_oob);
        uint64_t v = fp[((uint16_t)(w1 >> 16))];
        mem[e] = (uint8_t)v;
    }
    NEXT(2);
}
DEF_OP(f_gget__i32_add_ri__gset) {
    UNUSED_ARGS;
    uint64_t t = 0;
    {
        t = (uint64_t)(ctx->global);
    }
    uint64_t w1 = ip[1];
    {
        uint32_t x = (uint32_t)(t);
        uint32_t y = (uint32_t)((int64_t)w1 >> 48);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w2 = ip[2];
    {
        ctx->global = (uint32_t)(fp[((uint16_t)(w2 >> 16))]);
    }
    NEXT(3);
}
DEF_OP(f_const32__load64) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(W >> 32);
    }
    uint64_t w1 = ip[1];
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(w1 >> 32))]) + (w1 >> 48);
        if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(ld64(mem + e));
    }
    NEXT(2);
}
DEF_OP(f_i64_shr_u_ri__i64_and_ri) {
    UNUSED_ARGS;
    {
        uint64_t x = fp[((uint16_t)(W >> 32))];
        uint64_t y = (uint64_t)((int64_t)W >> 48);
        fp[((uint16_t)(W >> 16))] = (uint64_t)(x >> (y & 63));
    }
    uint64_t w1 = ip[1];
    {
        uint64_t x = fp[((uint16_t)(w1 >> 32))];
        uint64_t y = (uint64_t)((int64_t)w1 >> 48);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(x & y);
    }
    NEXT(2);
}
DEF_OP(f_i32_add_ri__i64_add_ri) {
    UNUSED_ARGS;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
        uint32_t y = (uint32_t)((int64_t)W >> 48);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w1 = ip[1];
    {
        uint64_t x = fp[((uint16_t)(w1 >> 32))];
        uint64_t y = (uint64_t)((int64_t)w1 >> 48);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(x + y);
    }
    NEXT(2);
}
DEF_OP(f_i32_add_ri__load64) {
    UNUSED_ARGS;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
        uint32_t y = (uint32_t)((int64_t)W >> 48);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w1 = ip[1];
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(w1 >> 32))]) + (w1 >> 48);
        if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(ld64(mem + e));
    }
    NEXT(2);
}
DEF_OP(f_i32_add_rr__i32_add_ri) {
    UNUSED_ARGS;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
        uint32_t y = (uint32_t)(fp[(W >> 48)]);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w1 = ip[1];
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(w1 >> 32))]);
        uint32_t y = (uint32_t)((int64_t)w1 >> 48);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    NEXT(2);
}
DEF_OP(f_load64__br_i64_eq_ri) {
    UNUSED_ARGS;
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
        if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
        fp[((uint16_t)(W >> 16))] = (uint64_t)(ld64(mem + e));
    }
    uint64_t w1 = ip[1];
    {
        uint64_t x = fp[((uint16_t)(w1 >> 16))];
        uint64_t y = (uint64_t)(int64_t)(int16_t)(uint16_t)(w1 >> 32);
        if (x == y) { int64_t _d = (int64_t)((int64_t)w1 >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 2 + _d); GOTO(ip + 2 + _d); }
    }
    NEXT(2);
}
DEF_OP(f_load8u__br_i32_ne_ri) {
    UNUSED_ARGS;
    {
        uint64_t e = (uint64_t)(uint32_t)(fp[((uint16_t)(W >> 32))]) + (W >> 48);
        if (__builtin_expect(e + 1u > memlen, 0)) TRAP(exit_oob);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint64_t)mem[e]);
    }
    uint64_t w1 = ip[1];
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(w1 >> 16))]);
        uint32_t y = (uint32_t)(int32_t)(int16_t)(uint16_t)(w1 >> 32);
        if (x != y) { int64_t _d = (int64_t)((int64_t)w1 >> 48); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 2 + _d); GOTO(ip + 2 + _d); }
    }
    NEXT(2);
}
DEF_OP(f_i32_add_rr__i32_xor_rr__i32_rotl_ri) {
    UNUSED_ARGS;
    uint64_t t = 0;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
        uint32_t y = (uint32_t)(fp[(W >> 48)]);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w1 = ip[1];
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(w1 >> 32))]);
        uint32_t y = (uint32_t)(fp[(w1 >> 48)]);
        t = (uint64_t)((uint32_t)(x ^ y));
    }
    uint64_t w2 = ip[2];
    {
        uint32_t x = (uint32_t)(t);
        uint32_t y = (uint32_t)((int64_t)w2 >> 48);
        fp[((uint16_t)(w2 >> 16))] = (uint64_t)((uint32_t)((x << (y & 31u)) | (x >> ((0u - y) & 31u))));
    }
    NEXT(3);
}
DEF_OP(f_i32_mul_ri__i32_add_rr) {
    UNUSED_ARGS;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
        uint32_t y = (uint32_t)((int64_t)W >> 48);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x * y));
    }
    uint64_t w1 = ip[1];
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(w1 >> 32))]);
        uint32_t y = (uint32_t)(fp[(w1 >> 48)]);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    NEXT(2);
}
DEF_OP(f_i32_add_ri__i32_add_ri__i64_add_ri) {
    UNUSED_ARGS;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
        uint32_t y = (uint32_t)((int64_t)W >> 48);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w1 = ip[1];
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(w1 >> 32))]);
        uint32_t y = (uint32_t)((int64_t)w1 >> 48);
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w2 = ip[2];
    {
        uint64_t x = fp[((uint16_t)(w2 >> 32))];
        uint64_t y = (uint64_t)((int64_t)w2 >> 48);
        fp[((uint16_t)(w2 >> 16))] = (uint64_t)(x + y);
    }
    NEXT(3);
}
DEF_OP(f_i32_add_ri__gset__ret) {
    UNUSED_ARGS;
    {
        uint32_t x = (uint32_t)(fp[((uint16_t)(W >> 32))]);
        uint32_t y = (uint32_t)((int64_t)W >> 48);
        fp[((uint16_t)(W >> 16))] = (uint64_t)((uint32_t)(x + y));
    }
    uint64_t w1 = ip[1];
    {
        ctx->global = (uint32_t)(fp[((uint16_t)(w1 >> 16))]);
    }
    uint64_t w2 = ip[2];
    {
        uint64_t p = ((uint16_t)(w2 >> 16));
        const uint64_t *rp = ctx->code + fp[p];
        fp = ctx->stack + fp[p + 1];
        GOTO(rp);
    }
}
DEF_OP(f_copy__copy__call) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(fp[((uint16_t)(W >> 32))]);
    }
    uint64_t w1 = ip[1];
    {
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(fp[((uint16_t)(w1 >> 32))]);
    }
    uint64_t w2 = ip[2];
    {
        uint64_t f = w2 >> 32;
        if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 2);
        uint32_t t = ctx->ent[f];
        uint64_t slot = ((uint16_t)(w2 >> 16));
        if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 3 - ctx->code), f, slot);
        const uint64_t *target = ctx->code + t;
        uint64_t h = *target;
        uint64_t *nf = fp + slot;
        if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
        uint64_t p = h & 65535u;
        nf[p] = (uint64_t)(ip + 3 - ctx->code);
        nf[p + 1] = (uint64_t)(fp - ctx->stack);
        uint64_t z = (h >> 32) & 65535u;
        uint64_t k = h >> 48;
        while (k--) { nf[z & 65535u] = 0; z++; }
        fp = nf;
        GOTO(target + 1);
    }
}
DEF_OP(f_copy__br) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(fp[((uint16_t)(W >> 32))]);
    }
    uint64_t w1 = ip[1];
    {
        int64_t _d = (int64_t)((int64_t)w1 >> 32); if (_d < 0 && __builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 2 + _d); GOTO(ip + 2 + _d);
    }
}
DEF_OP(f_const32__const32__call) {
    UNUSED_ARGS;
    {
        fp[((uint16_t)(W >> 16))] = (uint64_t)(W >> 32);
    }
    uint64_t w1 = ip[1];
    {
        fp[((uint16_t)(w1 >> 16))] = (uint64_t)(w1 >> 32);
    }
    uint64_t w2 = ip[2];
    {
        uint64_t f = w2 >> 32;
        if (__builtin_expect(--fuel == 0u, 0)) PAUSE(ip + 2);
        uint32_t t = ctx->ent[f];
        uint64_t slot = ((uint16_t)(w2 >> 16));
        if (__builtin_expect(t == 0u, 0)) YIELD(exit_prepare, (uint64_t)(ip + 3 - ctx->code), f, slot);
        const uint64_t *target = ctx->code + t;
        uint64_t h = *target;
        uint64_t *nf = fp + slot;
        if (__builtin_expect(nf + ((h >> 16) & 65535u) > ctx->limit, 0)) TRAP(exit_overflow);
        uint64_t p = h & 65535u;
        nf[p] = (uint64_t)(ip + 3 - ctx->code);
        nf[p + 1] = (uint64_t)(fp - ctx->stack);
        uint64_t z = (h >> 32) & 65535u;
        uint64_t k = h >> 48;
        while (k--) { nf[z & 65535u] = 0; z++; }
        fp = nf;
        GOTO(target + 1);
    }
}
DEF_OP(c_f32_demote_f64) {
    UNUSED_ARGS;
    COLD_ARGS;
    float s = (float)f64_of(x0);
    uint32_t u;
    __builtin_memcpy(&u, &s, 4);
    fp[a] = u;
    NEXT(1);
}
DEF_OP(c_i32_div_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint32_t x = (uint32_t)x0, y = (uint32_t)y0;
    if (y == 0u || (x == 0x80000000u && y == 0xffffffffu)) TRAP(exit_trapped);
    fp[a] = (uint32_t)((int32_t)x / (int32_t)y);
    NEXT(1);
}
DEF_OP(c_i32_div_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    if ((uint32_t)y0 == 0u) TRAP(exit_trapped);
    fp[a] = (uint32_t)x0 / (uint32_t)y0;
    NEXT(1);
}
DEF_OP(c_i32_rem_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    if ((uint32_t)y0 == 0u) TRAP(exit_trapped);
    fp[a] = (uint32_t)x0 % (uint32_t)y0;
    NEXT(1);
}
DEF_OP(c_i64_div_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    if (y0 == 0u) TRAP(exit_trapped);
    fp[a] = x0 / y0;
    NEXT(1);
}
DEF_OP(c_i64_rem_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    if (y0 == 0u) TRAP(exit_trapped);
    fp[a] = x0 % y0;
    NEXT(1);
}
DEF_OP(c_i8x16_eq) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(x == y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_ne) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(x != y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_lt_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8i z = (V8i)(x < y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_lt_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(x < y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_gt_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8i z = (V8i)(x > y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_gt_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(x > y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_ge_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(x >= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_eq) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(x == y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_gt_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32i z = (V32i)(x > y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_gt_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(x > y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_eq) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V64u z = (V64u)(x == y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_lt_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V64i z = (V64i)(x < y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_gt_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V64i z = (V64i)(x > y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_v128_and) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = x0 & y0;
    fp[a + 1] = x1 & y1;
    NEXT(1);
}
DEF_OP(c_v128_or) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = x0 | y0;
    fp[a + 1] = x1 | y1;
    NEXT(1);
}
DEF_OP(c_v128_xor) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = x0 ^ y0;
    fp[a + 1] = x1 ^ y1;
    NEXT(1);
}
DEF_OP(c_v128_andnot) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = x0 & ~y0;
    fp[a + 1] = x1 & ~y1;
    NEXT(1);
}
DEF_OP(c_i8x16_add) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(x + y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_sub) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(x - y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_add) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(x + y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_mul) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(x * y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_add) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(x + y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_mul) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(x * y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_add_sat_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(__builtin_elementwise_add_sat(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_sub_sat_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(__builtin_elementwise_sub_sat(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_min_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(__builtin_elementwise_min(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_max_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(__builtin_elementwise_max(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_add) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V64u z = (V64u)(x + y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_sub) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V64u z = (V64u)(x - y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_f64x2_add) {
    UNUSED_ARGS;
    COLD_ARGS;
    Vf64 x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    Vf64 z = (Vf64)(x + y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_f64x2_sub) {
    UNUSED_ARGS;
    COLD_ARGS;
    Vf64 x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    Vf64 z = (Vf64)(x - y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_f64x2_mul) {
    UNUSED_ARGS;
    COLD_ARGS;
    Vf64 x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    Vf64 z = (Vf64)(x * y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_f64x2_div) {
    UNUSED_ARGS;
    COLD_ARGS;
    Vf64 x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    Vf64 z = (Vf64)(x / y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_neg) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x;
    __builtin_memcpy(&x, fp + b, 16);
    V8u z = (V8u)(0 - x);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_swizzle) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint8_t x[16], y[16], z[16];
    __builtin_memcpy(x, fp + b, 16);
    __builtin_memcpy(y, fp + c, 16);
    for (int i = 0; i < 16; i++) z[i] = y[i] < 16u ? x[y[i]] : 0u;
    __builtin_memcpy(fp + a, z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_shuffle) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint8_t x[32], y[16], z[16];
    __builtin_memcpy(x, fp + b, 16);
    __builtin_memcpy(x + 16, fp + c, 16);
    __builtin_memcpy(y, ip + 1, 16);
    for (int i = 0; i < 16; i++) z[i] = x[y[i] & 31u];
    __builtin_memcpy(fp + a, z, 16);
    NEXT(3);
}
DEF_OP(c_i16x8_extend_low_i8x16_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    H8i x;
    __builtin_memcpy(&x, fp + b + 0, 8);
    V16i z = __builtin_convertvector(x, V16i);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_extend_low_i8x16_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    H8u x;
    __builtin_memcpy(&x, fp + b + 0, 8);
    V16u z = __builtin_convertvector(x, V16u);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_extend_high_i8x16_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    H8u x;
    __builtin_memcpy(&x, fp + b + 1, 8);
    V16u z = __builtin_convertvector(x, V16u);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_extend_low_i16x8_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    H16i x;
    __builtin_memcpy(&x, fp + b + 0, 8);
    V32i z = __builtin_convertvector(x, V32i);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_extend_low_i16x8_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    H16u x;
    __builtin_memcpy(&x, fp + b + 0, 8);
    V32u z = __builtin_convertvector(x, V32u);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_extend_low_i32x4_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    H32i x;
    __builtin_memcpy(&x, fp + b + 0, 8);
    V64i z = __builtin_convertvector(x, V64i);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_extend_low_i32x4_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    H32u x;
    __builtin_memcpy(&x, fp + b + 0, 8);
    V64u z = __builtin_convertvector(x, V64u);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_shl) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x;
    __builtin_memcpy(&x, fp + b, 16);
    V8u z = (V8u)(x << (int8_t)(y0 & 7u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_shr_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8i x;
    __builtin_memcpy(&x, fp + b, 16);
    V8i z = (V8i)(x >> (int8_t)(y0 & 7u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_shr_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x;
    __builtin_memcpy(&x, fp + b, 16);
    V8u z = (V8u)(x >> (int8_t)(y0 & 7u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_shr_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x;
    __builtin_memcpy(&x, fp + b, 16);
    V16u z = (V16u)(x >> (int16_t)(y0 & 15u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_shl) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x;
    __builtin_memcpy(&x, fp + b, 16);
    V32u z = (V32u)(x << (int32_t)(y0 & 31u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_shr_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x;
    __builtin_memcpy(&x, fp + b, 16);
    V32u z = (V32u)(x >> (int32_t)(y0 & 31u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_shl) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64u x;
    __builtin_memcpy(&x, fp + b, 16);
    V64u z = (V64u)(x << (int64_t)(y0 & 63u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_shr_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64u x;
    __builtin_memcpy(&x, fp + b, 16);
    V64u z = (V64u)(x >> (int64_t)(y0 & 63u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_shr_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64i x;
    __builtin_memcpy(&x, fp + b, 16);
    V64i z = (V64i)(x >> (int64_t)(y0 & 63u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_v128_any_true) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = (x0 | x1) != 0u;
    NEXT(1);
}
DEF_OP(c_i8x16_all_true) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x;
    __builtin_memcpy(&x, fp + b, 16);
    x = (V8u)(x == 0);
    uint64_t z[2];
    __builtin_memcpy(z, &x, 16);
    fp[a] = (z[0] | z[1]) == 0u;
    NEXT(1);
}
DEF_OP(c_i8x16_bitmask) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = bits8(x0) | bits8(x1) << 8;
    NEXT(1);
}
DEF_OP(c_v128_bitselect) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint64_t m0 = fp[more & 65535u], m1 = fp[(more & 65535u) + 1];
    fp[a] = (x0 & m0) | (y0 & ~m0);
    fp[a + 1] = (x1 & m1) | (y1 & ~m1);
    NEXT(2);
}
DEF_OP(c_i8x16_splat) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = fp[a + 1] = (x0 & 255u) * 0x0101010101010101ULL;
    NEXT(1);
}
DEF_OP(c_i16x8_splat) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = fp[a + 1] = (x0 & 65535u) * 0x0001000100010001ULL;
    NEXT(1);
}
DEF_OP(c_i32x4_splat) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = fp[a + 1] = (x0 & 0xffffffffu) * 0x0000000100000001ULL;
    NEXT(1);
}
DEF_OP(c_i64x2_splat) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = fp[a + 1] = x0;
    NEXT(1);
}
DEF_OP(c_i8x16_extract_lane_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = (c >> 3 == 0u ? x0 : x1) >> ((c & 7u) * 8u) & 255u;
    NEXT(1);
}
DEF_OP(c_i16x8_extract_lane_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = (c >> 2 == 0u ? x0 : x1) >> ((c & 3u) * 16u) & 65535u;
    NEXT(1);
}
DEF_OP(c_i32x4_extract_lane) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = (uint32_t)((c >> 1 == 0u ? x0 : x1) >> ((c & 1u) * 32u));
    NEXT(1);
}
DEF_OP(c_i64x2_extract_lane) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = c == 0u ? x0 : x1;
    NEXT(1);
}
DEF_OP(c_i32x4_replace_lane) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint64_t s = (more & 1u) * 32u;
    uint64_t keep = ~(0xffffffffULL << s), v = (y0 & 0xffffffffu) << s;
    if (more >> 1 == 0u) x0 = (x0 & keep) | v; else x1 = (x1 & keep) | v;
    fp[a] = x0;
    fp[a + 1] = x1;
    NEXT(2);
}
DEF_OP(c_i64x2_replace_lane) {
    UNUSED_ARGS;
    COLD_ARGS;
    if (more == 0u) x0 = y0; else x1 = y0;
    fp[a] = x0;
    fp[a + 1] = x1;
    NEXT(2);
}
DEF_OP(c_v128_load64_zero) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint64_t e = (uint64_t)(uint32_t)x0 + c, v = 0;
    if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
    __builtin_memcpy(&v, mem + e, 8);
    fp[a] = v;
    fp[a + 1] = 0;
    NEXT(1);
}
DEF_OP(c_v128_load32_zero) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint64_t e = (uint64_t)(uint32_t)x0 + c, v = 0;
    if (__builtin_expect(e + 4u > memlen, 0)) TRAP(exit_oob);
    __builtin_memcpy(&v, mem + e, 4);
    fp[a] = v;
    fp[a + 1] = 0;
    NEXT(1);
}
DEF_OP(c_v128_load64_splat) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint64_t e = (uint64_t)(uint32_t)x0 + c, v = 0;
    if (__builtin_expect(e + 8u > memlen, 0)) TRAP(exit_oob);
    __builtin_memcpy(&v, mem + e, 8);
    fp[a] = v;
    fp[a + 1] = v;
    NEXT(1);
}
DEF_OP(c_v128_load8_splat) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint64_t e = (uint64_t)(uint32_t)x0 + c, v = 0;
    if (__builtin_expect(e + 1u > memlen, 0)) TRAP(exit_oob);
    __builtin_memcpy(&v, mem + e, 1);
    fp[a] = v * 0x0101010101010101ULL;
    fp[a + 1] = v * 0x0101010101010101ULL;
    NEXT(1);
}
DEF_OP(c_f32_eq) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_of(x0) == f32_of(y0);
    NEXT(1);
}
DEF_OP(c_f32_ne) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_of(x0) != f32_of(y0);
    NEXT(1);
}
DEF_OP(c_f32_lt) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_of(x0) < f32_of(y0);
    NEXT(1);
}
DEF_OP(c_f32_gt) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_of(x0) > f32_of(y0);
    NEXT(1);
}
DEF_OP(c_f32_le) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_of(x0) <= f32_of(y0);
    NEXT(1);
}
DEF_OP(c_f32_ge) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_of(x0) >= f32_of(y0);
    NEXT(1);
}
DEF_OP(c_f32_add) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits(f32_of(x0) + f32_of(y0));
    NEXT(1);
}
DEF_OP(c_f32_sub) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits(f32_of(x0) - f32_of(y0));
    NEXT(1);
}
DEF_OP(c_f32_mul) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits(f32_of(x0) * f32_of(y0));
    NEXT(1);
}
DEF_OP(c_f32_div) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits(f32_of(x0) / f32_of(y0));
    NEXT(1);
}
DEF_OP(c_f32_abs) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = x0 & 0x7fffffffu;
    NEXT(1);
}
DEF_OP(c_f32_neg) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = (uint32_t)x0 ^ 0x80000000u;
    NEXT(1);
}
DEF_OP(c_f64_promote_f32) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f64_bits((double)f32_of(x0));
    NEXT(1);
}
DEF_OP(c_f32_convert_i32_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits((float)(int32_t)x0);
    NEXT(1);
}
DEF_OP(c_f32_convert_i32_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits((float)(uint32_t)x0);
    NEXT(1);
}
DEF_OP(c_f32_convert_i64_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits((float)(int64_t)x0);
    NEXT(1);
}
DEF_OP(c_f32_convert_i64_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits((float)x0);
    NEXT(1);
}
DEF_OP(c_i8x16_le_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8i z = (V8i)(x <= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_le_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8u z = (V8u)(x <= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_ge_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8i z = (V8i)(x >= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_min_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8i z = (V8i)(__builtin_elementwise_min(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_max_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8i z = (V8i)(__builtin_elementwise_max(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_add_sat_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8i z = (V8i)(__builtin_elementwise_add_sat(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i8x16_sub_sat_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V8i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V8i z = (V8i)(__builtin_elementwise_sub_sat(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_eq) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(x == y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_ne) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(x != y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_lt_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16i z = (V16i)(x < y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_lt_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(x < y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_gt_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16i z = (V16i)(x > y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_gt_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(x > y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_le_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16i z = (V16i)(x <= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_le_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(x <= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_ge_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16i z = (V16i)(x >= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_ge_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(x >= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_neg) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x;
    __builtin_memcpy(&x, fp + b, 16);
    V16u z = (V16u)(0 - x);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_sub) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(x - y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_min_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16i z = (V16i)(__builtin_elementwise_min(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_min_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(__builtin_elementwise_min(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_max_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16i z = (V16i)(__builtin_elementwise_max(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_max_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(__builtin_elementwise_max(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_add_sat_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16i z = (V16i)(__builtin_elementwise_add_sat(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_sub_sat_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16i z = (V16i)(__builtin_elementwise_sub_sat(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_add_sat_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(__builtin_elementwise_add_sat(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_sub_sat_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V16u z = (V16u)(__builtin_elementwise_sub_sat(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_shl) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x;
    __builtin_memcpy(&x, fp + b, 16);
    V16u z = (V16u)(x << (int16_t)(y0 & 15u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_shr_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16i x;
    __builtin_memcpy(&x, fp + b, 16);
    V16i z = (V16i)(x >> (int16_t)(y0 & 15u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i16x8_all_true) {
    UNUSED_ARGS;
    COLD_ARGS;
    V16u x;
    __builtin_memcpy(&x, fp + b, 16);
    x = (V16u)(x == 0);
    uint64_t z[2];
    __builtin_memcpy(z, &x, 16);
    fp[a] = (z[0] | z[1]) == 0u;
    NEXT(1);
}
DEF_OP(c_i32x4_ne) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(x != y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_lt_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32i z = (V32i)(x < y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_lt_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(x < y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_le_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32i z = (V32i)(x <= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_le_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(x <= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_ge_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32i z = (V32i)(x >= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_ge_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(x >= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_neg) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x;
    __builtin_memcpy(&x, fp + b, 16);
    V32u z = (V32u)(0 - x);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_sub) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(x - y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_min_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32i z = (V32i)(__builtin_elementwise_min(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_min_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(__builtin_elementwise_min(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_max_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32i z = (V32i)(__builtin_elementwise_max(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_max_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V32u z = (V32u)(__builtin_elementwise_max(x, y));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_shr_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32i x;
    __builtin_memcpy(&x, fp + b, 16);
    V32i z = (V32i)(x >> (int32_t)(y0 & 31u));
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_all_true) {
    UNUSED_ARGS;
    COLD_ARGS;
    V32u x;
    __builtin_memcpy(&x, fp + b, 16);
    x = (V32u)(x == 0);
    uint64_t z[2];
    __builtin_memcpy(z, &x, 16);
    fp[a] = (z[0] | z[1]) == 0u;
    NEXT(1);
}
DEF_OP(c_v128_not) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = ~x0;
    fp[a + 1] = ~x1;
    NEXT(1);
}
DEF_OP(c_i16x8_extend_high_i8x16_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    H8i x;
    __builtin_memcpy(&x, fp + b + 1, 8);
    V16i z = __builtin_convertvector(x, V16i);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_extend_high_i16x8_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    H16i x;
    __builtin_memcpy(&x, fp + b + 1, 8);
    V32i z = __builtin_convertvector(x, V32i);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i32x4_extend_high_i16x8_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    H16u x;
    __builtin_memcpy(&x, fp + b + 1, 8);
    V32u z = __builtin_convertvector(x, V32u);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_extend_high_i32x4_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    H32i x;
    __builtin_memcpy(&x, fp + b + 1, 8);
    V64i z = __builtin_convertvector(x, V64i);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_extend_high_i32x4_u) {
    UNUSED_ARGS;
    COLD_ARGS;
    H32u x;
    __builtin_memcpy(&x, fp + b + 1, 8);
    V64u z = __builtin_convertvector(x, V64u);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_neg) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64u x;
    __builtin_memcpy(&x, fp + b, 16);
    V64u z = (V64u)(0 - x);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_mul) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V64u z = (V64u)(x * y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_all_true) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64u x;
    __builtin_memcpy(&x, fp + b, 16);
    x = (V64u)(x == 0);
    uint64_t z[2];
    __builtin_memcpy(z, &x, 16);
    fp[a] = (z[0] | z[1]) == 0u;
    NEXT(1);
}
DEF_OP(c_i64x2_ne) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64u x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V64u z = (V64u)(x != y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_le_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V64i z = (V64i)(x <= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_i64x2_ge_s) {
    UNUSED_ARGS;
    COLD_ARGS;
    V64i x, y;
    __builtin_memcpy(&x, fp + b, 16);
    __builtin_memcpy(&y, fp + c, 16);
    V64i z = (V64i)(x >= y);
    __builtin_memcpy(fp + a, &z, 16);
    NEXT(1);
}
DEF_OP(c_v128_load16_splat) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint64_t e = (uint64_t)(uint32_t)x0 + c, v = 0;
    if (__builtin_expect(e + 2u > memlen, 0)) TRAP(exit_oob);
    __builtin_memcpy(&v, mem + e, 2);
    fp[a] = v * 0x0001000100010001ULL;
    fp[a + 1] = v * 0x0001000100010001ULL;
    NEXT(1);
}
DEF_OP(c_v128_load32_splat) {
    UNUSED_ARGS;
    COLD_ARGS;
    uint64_t e = (uint64_t)(uint32_t)x0 + c, v = 0;
    if (__builtin_expect(e + 4u > memlen, 0)) TRAP(exit_oob);
    __builtin_memcpy(&v, mem + e, 4);
    fp[a] = v * 0x0000000100000001ULL;
    fp[a + 1] = v * 0x0000000100000001ULL;
    NEXT(1);
}
DEF_OP(c_global_get) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = ctx->stack[W >> 32];
    NEXT(1);
}
DEF_OP(c_global_set) {
    UNUSED_ARGS;
    COLD_ARGS;
    ctx->stack[W >> 32] = fp[a];
    NEXT(1);
}
#if defined(__aarch64__)
DEF_OP(c_f64_ceil) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f64_bits(__builtin_ceil(f64_of(x0)));
    NEXT(1);
}
DEF_OP(c_f64_floor) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f64_bits(__builtin_floor(f64_of(x0)));
    NEXT(1);
}
DEF_OP(c_f64_trunc) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f64_bits(__builtin_trunc(f64_of(x0)));
    NEXT(1);
}
DEF_OP(c_f64_sqrt) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f64_bits(__builtin_sqrt(f64_of(x0)));
    NEXT(1);
}
DEF_OP(c_f32_ceil) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits(__builtin_ceilf(f32_of(x0)));
    NEXT(1);
}
DEF_OP(c_f32_floor) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits(__builtin_floorf(f32_of(x0)));
    NEXT(1);
}
DEF_OP(c_f32_trunc) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits(__builtin_truncf(f32_of(x0)));
    NEXT(1);
}
DEF_OP(c_f32_sqrt) {
    UNUSED_ARGS;
    COLD_ARGS;
    fp[a] = f32_bits(__builtin_sqrtf(f32_of(x0)));
    NEXT(1);
}
#define ON_ARM(h) h
#else
#define ON_ARM(h) h_back
#endif

DEF_OP(bad_code) { UNUSED_ARGS; TRAP(exit_bad_code); }
DEF_OP(back) { UNUSED_ARGS; YIELD(exit_cold, (uint64_t)(ip + 1 - ctx->code), W, 0u); }
DEF_OP(ask) {
    UNUSED_ARGS;
    uint64_t f = W >> 32;
    if (__builtin_expect(f == ctx->take_import, 1)) {
        uint64_t at = fp[0] & 0xffffffffu;
        uint64_t n = fp[1] & 0xffffffffu;
        if (__builtin_expect(n == ctx->put_len && n <= memlen && at <= memlen - n, 1)) {
            if (n > 0u) __builtin_memcpy(mem + at, ctx->put_ptr, (size_t)n);
            ctx->take_import = UINT64_MAX;
            ctx->put_len = 0u;
            ctx->put_taken = 1u;
            uint64_t ret_pc = fp[2];
            uint64_t ret_base = fp[3];
            ip = ctx->code + ret_pc;
            fp = ctx->stack + ret_base;
            W = *ip;
            __attribute__((musttail)) return ((Handler)tb[W & 255u])(ip, fp, mem, memlen, ctx, tb, W, fuel);
        }
    }
    YIELD(exit_asks, 0u, f, 0u);
}
DEF_OP(cold) { UNUSED_ARGS; __attribute__((musttail)) return ((Handler)tb[256u + (W >> 8 & 255u)])(ip, fp, mem, memlen, ctx, tb, W, fuel); }
DEF_OP(cold2) { UNUSED_ARGS; __attribute__((musttail)) return ((Handler)tb[512u + (W >> 8 & 255u)])(ip, fp, mem, memlen, ctx, tb, W, fuel); }

/* By the low byte of a word; behind these, by the next byte, those with 255 and then those with 254 in the low one. */
static const void *const HANDLERS[768] = {
    (const void *)h_i32_eq_rr,
    (const void *)h_i32_eq_ri,
    (const void *)h_i32_ne_rr,
    (const void *)h_i32_ne_ri,
    (const void *)h_i32_lt_s_rr,
    (const void *)h_i32_lt_s_ri,
    (const void *)h_i32_lt_u_rr,
    (const void *)h_i32_lt_u_ri,
    (const void *)h_i32_gt_s_rr,
    (const void *)h_i32_gt_s_ri,
    (const void *)h_i32_gt_u_rr,
    (const void *)h_i32_gt_u_ri,
    (const void *)h_i32_le_s_rr,
    (const void *)h_i32_le_s_ri,
    (const void *)h_i32_le_u_rr,
    (const void *)h_i32_le_u_ri,
    (const void *)h_i32_ge_s_rr,
    (const void *)h_i32_ge_s_ri,
    (const void *)h_i32_ge_u_rr,
    (const void *)h_i32_ge_u_ri,
    (const void *)h_i64_eq_rr,
    (const void *)h_i64_eq_ri,
    (const void *)h_i64_ne_rr,
    (const void *)h_i64_ne_ri,
    (const void *)h_i64_lt_s_rr,
    (const void *)h_i64_lt_s_ri,
    (const void *)h_i64_lt_u_rr,
    (const void *)h_i64_lt_u_ri,
    (const void *)h_i64_gt_s_rr,
    (const void *)h_i64_gt_s_ri,
    (const void *)h_i64_gt_u_rr,
    (const void *)h_i64_gt_u_ri,
    (const void *)h_i64_le_s_rr,
    (const void *)h_i64_le_s_ri,
    (const void *)h_i64_le_u_rr,
    (const void *)h_i64_le_u_ri,
    (const void *)h_i64_ge_s_rr,
    (const void *)h_i64_ge_s_ri,
    (const void *)h_i64_ge_u_rr,
    (const void *)h_i64_ge_u_ri,
    (const void *)h_f64_eq,
    (const void *)h_f64_ne,
    (const void *)h_f64_lt,
    (const void *)h_f64_gt,
    (const void *)h_f64_le,
    (const void *)h_f64_ge,
    (const void *)h_f64_nlt,
    (const void *)h_f64_ngt,
    (const void *)h_f64_nle,
    (const void *)h_f64_nge,
    (const void *)h_br_i32_eq_rr,
    (const void *)h_br_i32_eq_ri,
    (const void *)h_br_i32_ne_rr,
    (const void *)h_br_i32_ne_ri,
    (const void *)h_br_i32_lt_s_rr,
    (const void *)h_br_i32_lt_s_ri,
    (const void *)h_br_i32_lt_u_rr,
    (const void *)h_br_i32_lt_u_ri,
    (const void *)h_br_i32_gt_s_rr,
    (const void *)h_br_i32_gt_s_ri,
    (const void *)h_br_i32_gt_u_rr,
    (const void *)h_br_i32_gt_u_ri,
    (const void *)h_br_i32_le_s_rr,
    (const void *)h_br_i32_le_s_ri,
    (const void *)h_br_i32_le_u_rr,
    (const void *)h_br_i32_le_u_ri,
    (const void *)h_br_i32_ge_s_rr,
    (const void *)h_br_i32_ge_s_ri,
    (const void *)h_br_i32_ge_u_rr,
    (const void *)h_br_i32_ge_u_ri,
    (const void *)h_br_i64_eq_rr,
    (const void *)h_br_i64_eq_ri,
    (const void *)h_br_i64_ne_rr,
    (const void *)h_br_i64_ne_ri,
    (const void *)h_br_i64_lt_s_rr,
    (const void *)h_br_i64_lt_s_ri,
    (const void *)h_br_i64_lt_u_rr,
    (const void *)h_br_i64_lt_u_ri,
    (const void *)h_br_i64_gt_s_rr,
    (const void *)h_br_i64_gt_s_ri,
    (const void *)h_br_i64_gt_u_rr,
    (const void *)h_br_i64_gt_u_ri,
    (const void *)h_br_i64_le_s_rr,
    (const void *)h_br_i64_le_s_ri,
    (const void *)h_br_i64_le_u_rr,
    (const void *)h_br_i64_le_u_ri,
    (const void *)h_br_i64_ge_s_rr,
    (const void *)h_br_i64_ge_s_ri,
    (const void *)h_br_i64_ge_u_rr,
    (const void *)h_br_i64_ge_u_ri,
    (const void *)h_br_f64_eq,
    (const void *)h_br_f64_ne,
    (const void *)h_br_f64_lt,
    (const void *)h_br_f64_gt,
    (const void *)h_br_f64_le,
    (const void *)h_br_f64_ge,
    (const void *)h_br_f64_nlt,
    (const void *)h_br_f64_ngt,
    (const void *)h_br_f64_nle,
    (const void *)h_br_f64_nge,
    (const void *)h_i32_add_rr,
    (const void *)h_i32_add_ri,
    (const void *)h_i32_sub_rr,
    (const void *)h_i32_sub_ri,
    (const void *)h_i32_mul_rr,
    (const void *)h_i32_mul_ri,
    (const void *)h_i32_and_rr,
    (const void *)h_i32_and_ri,
    (const void *)h_i32_or_rr,
    (const void *)h_i32_or_ri,
    (const void *)h_i32_xor_rr,
    (const void *)h_i32_xor_ri,
    (const void *)h_i32_shl_rr,
    (const void *)h_i32_shl_ri,
    (const void *)h_i32_shr_s_rr,
    (const void *)h_i32_shr_s_ri,
    (const void *)h_i32_shr_u_rr,
    (const void *)h_i32_shr_u_ri,
    (const void *)h_i32_rotl_rr,
    (const void *)h_i32_rotl_ri,
    (const void *)h_i32_rotr_rr,
    (const void *)h_i32_rotr_ri,
    (const void *)h_i64_add_rr,
    (const void *)h_i64_add_ri,
    (const void *)h_i64_sub_rr,
    (const void *)h_i64_sub_ri,
    (const void *)h_i64_mul_rr,
    (const void *)h_i64_mul_ri,
    (const void *)h_i64_and_rr,
    (const void *)h_i64_and_ri,
    (const void *)h_i64_or_rr,
    (const void *)h_i64_or_ri,
    (const void *)h_i64_xor_rr,
    (const void *)h_i64_xor_ri,
    (const void *)h_i64_shl_rr,
    (const void *)h_i64_shl_ri,
    (const void *)h_i64_shr_s_rr,
    (const void *)h_i64_shr_s_ri,
    (const void *)h_i64_shr_u_rr,
    (const void *)h_i64_shr_u_ri,
    (const void *)h_i64_rotl_rr,
    (const void *)h_i64_rotl_ri,
    (const void *)h_i64_rotr_rr,
    (const void *)h_i64_rotr_ri,
    (const void *)h_i32_clz,
    (const void *)h_i64_clz,
    (const void *)h_i32_ctz,
    (const void *)h_i64_ctz,
    (const void *)h_i32_popcnt,
    (const void *)h_i64_popcnt,
    (const void *)h_i32_extend8_s,
    (const void *)h_i64_extend8_s,
    (const void *)h_i32_extend16_s,
    (const void *)h_i64_extend16_s,
    (const void *)h_i64_extend32_s,
    (const void *)h_copy,
    (const void *)h_copy32,
    (const void *)h_copy128,
    (const void *)h_const32,
    (const void *)h_const32s,
    (const void *)h_const64,
    (const void *)h_const128,
    (const void *)h_select,
    (const void *)h_select128,
    (const void *)h_load32,
    (const void *)h_load64,
    (const void *)h_load8u,
    (const void *)h_load16u,
    (const void *)h_i32_load8s,
    (const void *)h_i32_load16s,
    (const void *)h_i64_load8s,
    (const void *)h_i64_load16s,
    (const void *)h_i64_load32s,
    (const void *)h_load128,
    (const void *)h_store8,
    (const void *)h_store16,
    (const void *)h_store32,
    (const void *)h_store64,
    (const void *)h_store128,
    (const void *)h_ea,
    (const void *)h_br,
    (const void *)h_br_nez,
    (const void *)h_br_eqz,
    (const void *)h_br_table,
    (const void *)h_call,
    (const void *)h_call_indirect,
    (const void *)h_ret,
    (const void *)h_ret1,
    (const void *)h_retn,
    (const void *)h_halt,
    (const void *)h_unreachable,
    (const void *)h_gget,
    (const void *)h_gset,
    (const void *)h_memory_size,
    (const void *)h_memory_grow,
    (const void *)h_memory_copy,
    (const void *)h_memory_fill,
    (const void *)h_native_memcmp,
    (const void *)h_native_multi3,
    (const void *)h_native_alloc,
    (const void *)h_native_free,
    (const void *)h_native_malloc,
    (const void *)h_native_realloc,
    (const void *)h_native_json_next,
    (const void *)h_native_json_stop,
    (const void *)h_native_push_u64,
    (const void *)h_native_map_case,
    (const void *)h_native_schedule_drop,
    (const void *)h_native_str_copy,
    (const void *)h_native_push_f64,
    (const void *)h_f64_add,
    (const void *)h_f64_sub,
    (const void *)h_f64_mul,
    (const void *)h_f64_div,
    (const void *)h_f64_abs,
    (const void *)h_f64_neg,
    (const void *)h_f64_convert_i32_s,
    (const void *)h_f64_convert_i32_u,
    (const void *)h_f64_convert_i64_s,
    (const void *)h_f64_convert_i64_u,
    (const void *)h_f_i32_add_ri__i32_add_ri,
    (const void *)h_f_copy__copy,
    (const void *)h_f_const32__const32,
    (const void *)h_f_const32__store64,
    (const void *)h_f_i32_add_ri__gset,
    (const void *)h_f_i64_xor_rr__const64__i64_mul_rr,
    (const void *)h_f_const32__select,
    (const void *)h_f_i32_add_rr__load8u,
    (const void *)h_f_const32__store32,
    (const void *)h_f_load128__store128,
    (const void *)h_f_copy__call,
    (const void *)h_f_load8u__i32_add_ri__br_table,
    (const void *)h_f_store64__store64,
    (const void *)h_f_const64__i64_lt_s_rr__select,
    (const void *)h_f_copy__const32__call,
    (const void *)h_f_br_i32_eq_ri__br,
    (const void *)h_f_load64__load64,
    (const void *)h_f_load64__store64,
    (const void *)h_f_const32__store8,
    (const void *)h_f_gget__i32_add_ri__gset,
    (const void *)h_f_const32__load64,
    (const void *)h_f_i64_shr_u_ri__i64_and_ri,
    (const void *)h_f_i32_add_ri__i64_add_ri,
    (const void *)h_f_i32_add_ri__load64,
    (const void *)h_f_i32_add_rr__i32_add_ri,
    (const void *)h_f_load64__br_i64_eq_ri,
    (const void *)h_f_load8u__br_i32_ne_ri,
    (const void *)h_f_i32_add_rr__i32_xor_rr__i32_rotl_ri,
    (const void *)h_f_i32_mul_ri__i32_add_rr,
    (const void *)h_f_i32_add_ri__i32_add_ri__i64_add_ri,
    (const void *)h_f_i32_add_ri__gset__ret,
    (const void *)h_f_copy__copy__call,
    (const void *)h_f_copy__br,
    (const void *)h_f_const32__const32__call,
    (const void *)h_cold2,
    (const void *)h_cold,
    (const void *)ON_ARM(h_c_f64_ceil),
    (const void *)ON_ARM(h_c_f64_floor),
    (const void *)ON_ARM(h_c_f64_trunc),
    (const void *)ON_ARM(h_c_f64_sqrt),
    (const void *)h_back,
    (const void *)h_c_f32_demote_f64,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_i32_div_s,
    (const void *)h_c_i32_div_u,
    (const void *)h_back,
    (const void *)h_c_i32_rem_u,
    (const void *)h_back,
    (const void *)h_c_i64_div_u,
    (const void *)h_back,
    (const void *)h_c_i64_rem_u,
    (const void *)h_c_i8x16_eq,
    (const void *)h_c_i8x16_ne,
    (const void *)h_c_i8x16_lt_s,
    (const void *)h_c_i8x16_lt_u,
    (const void *)h_c_i8x16_gt_s,
    (const void *)h_c_i8x16_gt_u,
    (const void *)h_c_i8x16_ge_u,
    (const void *)h_c_i32x4_eq,
    (const void *)h_c_i32x4_gt_s,
    (const void *)h_c_i32x4_gt_u,
    (const void *)h_c_i64x2_eq,
    (const void *)h_c_i64x2_lt_s,
    (const void *)h_c_i64x2_gt_s,
    (const void *)h_back,
    (const void *)h_c_v128_and,
    (const void *)h_c_v128_or,
    (const void *)h_c_v128_xor,
    (const void *)h_c_v128_andnot,
    (const void *)h_c_i8x16_add,
    (const void *)h_c_i8x16_sub,
    (const void *)h_c_i16x8_add,
    (const void *)h_c_i16x8_mul,
    (const void *)h_c_i32x4_add,
    (const void *)h_c_i32x4_mul,
    (const void *)h_c_i8x16_add_sat_u,
    (const void *)h_c_i8x16_sub_sat_u,
    (const void *)h_c_i8x16_min_u,
    (const void *)h_c_i8x16_max_u,
    (const void *)h_c_i64x2_add,
    (const void *)h_c_i64x2_sub,
    (const void *)h_c_f64x2_add,
    (const void *)h_c_f64x2_sub,
    (const void *)h_c_f64x2_mul,
    (const void *)h_c_f64x2_div,
    (const void *)h_back,
    (const void *)h_c_i8x16_neg,
    (const void *)h_c_i8x16_swizzle,
    (const void *)h_c_i8x16_shuffle,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_i16x8_extend_low_i8x16_s,
    (const void *)h_c_i16x8_extend_low_i8x16_u,
    (const void *)h_c_i16x8_extend_high_i8x16_u,
    (const void *)h_c_i32x4_extend_low_i16x8_s,
    (const void *)h_c_i32x4_extend_low_i16x8_u,
    (const void *)h_c_i64x2_extend_low_i32x4_s,
    (const void *)h_c_i64x2_extend_low_i32x4_u,
    (const void *)h_c_i8x16_shl,
    (const void *)h_c_i8x16_shr_s,
    (const void *)h_c_i8x16_shr_u,
    (const void *)h_c_i16x8_shr_u,
    (const void *)h_c_i32x4_shl,
    (const void *)h_c_i32x4_shr_u,
    (const void *)h_c_i64x2_shl,
    (const void *)h_c_i64x2_shr_u,
    (const void *)h_c_i64x2_shr_s,
    (const void *)h_c_v128_any_true,
    (const void *)h_c_i8x16_all_true,
    (const void *)h_c_i8x16_bitmask,
    (const void *)h_c_v128_bitselect,
    (const void *)h_c_i8x16_splat,
    (const void *)h_c_i16x8_splat,
    (const void *)h_c_i32x4_splat,
    (const void *)h_c_i64x2_splat,
    (const void *)h_c_i8x16_extract_lane_u,
    (const void *)h_c_i16x8_extract_lane_u,
    (const void *)h_c_i32x4_extract_lane,
    (const void *)h_c_i64x2_extract_lane,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_i32x4_replace_lane,
    (const void *)h_c_i64x2_replace_lane,
    (const void *)h_c_v128_load64_zero,
    (const void *)h_c_v128_load32_zero,
    (const void *)h_c_v128_load64_splat,
    (const void *)h_c_v128_load8_splat,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_f32_eq,
    (const void *)h_c_f32_ne,
    (const void *)h_c_f32_lt,
    (const void *)h_c_f32_gt,
    (const void *)h_c_f32_le,
    (const void *)h_c_f32_ge,
    (const void *)h_c_f32_add,
    (const void *)h_c_f32_sub,
    (const void *)h_c_f32_mul,
    (const void *)h_c_f32_div,
    (const void *)ON_ARM(h_c_f32_ceil),
    (const void *)ON_ARM(h_c_f32_floor),
    (const void *)ON_ARM(h_c_f32_trunc),
    (const void *)h_back,
    (const void *)ON_ARM(h_c_f32_sqrt),
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_f32_abs,
    (const void *)h_c_f32_neg,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_f64_promote_f32,
    (const void *)h_c_f32_convert_i32_s,
    (const void *)h_c_f32_convert_i32_u,
    (const void *)h_c_f32_convert_i64_s,
    (const void *)h_c_f32_convert_i64_u,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_i8x16_le_s,
    (const void *)h_c_i8x16_le_u,
    (const void *)h_c_i8x16_ge_s,
    (const void *)h_back,
    (const void *)h_c_i8x16_min_s,
    (const void *)h_c_i8x16_max_s,
    (const void *)h_c_i8x16_add_sat_s,
    (const void *)h_c_i8x16_sub_sat_s,
    (const void *)h_back,
    (const void *)h_c_i16x8_eq,
    (const void *)h_c_i16x8_ne,
    (const void *)h_c_i16x8_lt_s,
    (const void *)h_c_i16x8_lt_u,
    (const void *)h_c_i16x8_gt_s,
    (const void *)h_c_i16x8_gt_u,
    (const void *)h_c_i16x8_le_s,
    (const void *)h_c_i16x8_le_u,
    (const void *)h_c_i16x8_ge_s,
    (const void *)h_c_i16x8_ge_u,
    (const void *)h_back,
    (const void *)h_c_i16x8_neg,
    (const void *)h_c_i16x8_sub,
    (const void *)h_c_i16x8_min_s,
    (const void *)h_c_i16x8_min_u,
    (const void *)h_c_i16x8_max_s,
    (const void *)h_c_i16x8_max_u,
    (const void *)h_c_i16x8_add_sat_s,
    (const void *)h_c_i16x8_sub_sat_s,
    (const void *)h_c_i16x8_add_sat_u,
    (const void *)h_c_i16x8_sub_sat_u,
    (const void *)h_back,
    (const void *)h_c_i16x8_shl,
    (const void *)h_c_i16x8_shr_s,
    (const void *)h_c_i16x8_all_true,
    (const void *)h_back,
    (const void *)h_c_i32x4_ne,
    (const void *)h_c_i32x4_lt_s,
    (const void *)h_c_i32x4_lt_u,
    (const void *)h_c_i32x4_le_s,
    (const void *)h_c_i32x4_le_u,
    (const void *)h_c_i32x4_ge_s,
    (const void *)h_c_i32x4_ge_u,
    (const void *)h_back,
    (const void *)h_c_i32x4_neg,
    (const void *)h_c_i32x4_sub,
    (const void *)h_c_i32x4_min_s,
    (const void *)h_c_i32x4_min_u,
    (const void *)h_c_i32x4_max_s,
    (const void *)h_c_i32x4_max_u,
    (const void *)h_c_i32x4_shr_s,
    (const void *)h_c_i32x4_all_true,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_v128_not,
    (const void *)h_back,
    (const void *)h_c_i16x8_extend_high_i8x16_s,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_i32x4_extend_high_i16x8_s,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_i32x4_extend_high_i16x8_u,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_i64x2_extend_high_i32x4_s,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_i64x2_extend_high_i32x4_u,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_i64x2_neg,
    (const void *)h_c_i64x2_mul,
    (const void *)h_c_i64x2_all_true,
    (const void *)h_back,
    (const void *)h_c_i64x2_ne,
    (const void *)h_c_i64x2_le_s,
    (const void *)h_c_i64x2_ge_s,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_c_v128_load16_splat,
    (const void *)h_c_v128_load32_splat,
    (const void *)h_back,
    (const void *)h_c_global_get,
    (const void *)h_back,
    (const void *)h_c_global_set,
    (const void *)h_back,
    (const void *)h_ask,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
    (const void *)h_back,
};

int32_t guest_vm_available(void) { return 1; }

int32_t guest_vm_run(
    const uint64_t *code, size_t code_len,
    const uint32_t *ent, size_t ent_len,
    uint64_t *stack, size_t stack_len,
    uint8_t *mem, size_t mem_len,
    const uint32_t *table, size_t table_len,
    const uint32_t *kind, size_t kind_len,
    const uint8_t *put, size_t put_len,
    uint64_t *state, size_t state_len
) {
    (void)ent_len;
    if (state_len < 8u || code_len == 0u || stack_len < GUESTVM_WINDOW || kind_len > ent_len) return STOP_BAD_CODE;
    uint64_t pc = state[0];
    uint64_t base = state[1];
    if (pc >= code_len || base > stack_len - GUESTVM_WINDOW) return STOP_BAD_CODE;
    GuestCtx ctx;
    ctx.code = code;
    ctx.ent = ent;
    ctx.stack = stack;
    ctx.limit = stack + (stack_len - GUESTVM_WINDOW);
    ctx.table = table;
    ctx.table_len = (uint64_t)table_len;
    ctx.kind = kind;
    ctx.kind_len = (uint64_t)kind_len;
    ctx.global = state[2];
    ctx.heap = state[5] & 0xffffffffULL;
    ctx.drop_q = state[5] >> 32;
    ctx.out_pc = pc;
    ctx.out_base = base;
    ctx.out_arg = 0u;
    ctx.out_aux = 0u;
    ctx.put_ptr = put;
    ctx.put_len = (uint64_t)put_len;
    ctx.take_import = state[7];
    ctx.put_taken = 0u;
    const uint64_t *ip = code + pc;
    uint64_t *fp = stack + base;
    uint64_t w = *ip;
    int32_t rc = ((Handler)HANDLERS[w & 255u])(ip, fp, mem, (uint64_t)mem_len, &ctx, HANDLERS, w, state[6]);
    state[0] = ctx.out_pc;
    state[1] = ctx.out_base;
    state[2] = ctx.global;
    state[3] = ctx.out_arg;
    state[4] = ctx.out_aux;
    state[6] = ctx.out_fuel;
    state[7] = ctx.put_taken;
    return rc;
}

#else

int32_t guest_vm_available(void) { return 0; }

int32_t guest_vm_run(
    const uint64_t *code, size_t code_len,
    const uint32_t *ent, size_t ent_len,
    uint64_t *stack, size_t stack_len,
    uint8_t *mem, size_t mem_len,
    const uint32_t *table, size_t table_len,
    const uint32_t *kind, size_t kind_len,
    const uint8_t *put, size_t put_len,
    uint64_t *state, size_t state_len
) {
    (void)code; (void)code_len; (void)ent; (void)ent_len;
    (void)stack; (void)stack_len; (void)mem; (void)mem_len;
    (void)table; (void)table_len; (void)kind; (void)kind_len;
    (void)put; (void)put_len;
    (void)state; (void)state_len;
    return STOP_UNAVAILABLE;
}

#endif
