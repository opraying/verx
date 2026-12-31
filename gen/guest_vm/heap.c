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
