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
