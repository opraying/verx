// Code that was kept: its sum, and running it where it lies in the file that was read. See kept.blood.
#include <stddef.h>
#include <stdint.h>
#include <string.h>

extern int32_t guest_vm_run(
    const uint64_t *code, size_t code_len,
    const uint32_t *ent, size_t ent_len,
    uint64_t *stack, size_t stack_len,
    uint8_t *mem, size_t mem_len,
    const uint32_t *table, size_t table_len,
    const uint32_t *kind, size_t kind_len,
    const uint8_t *put, size_t put_len,
    uint64_t *state, size_t state_len
);

/* Whether code can be run where it lies: a word has to begin at a multiple of its size. */
int32_t guest_vm_lies_well(const uint8_t *buf, size_t buf_len, uint64_t off) {
    return off <= (uint64_t)buf_len && (((uintptr_t)buf + (uintptr_t)off) & 7u) == 0u;
}

int32_t guest_vm_copy_u32(const uint8_t *src, size_t src_len, uint64_t off, uint32_t *dst, size_t dst_len) {
    uint64_t bytes = (uint64_t)dst_len * 4u;
    if (off > (uint64_t)src_len || (uint64_t)src_len - off < bytes) return 0;
    if (bytes > 0u) memcpy(dst, src + off, (size_t)bytes);
    return 1;
}

int32_t guest_vm_copy_u64(const uint8_t *src, size_t src_len, uint64_t off, uint64_t *dst, size_t dst_len) {
    uint64_t bytes = (uint64_t)dst_len * 8u;
    if (off > (uint64_t)src_len || (uint64_t)src_len - off < bytes) return 0;
    if (bytes > 0u) memcpy(dst, src + off, (size_t)bytes);
    return 1;
}

int32_t guest_vm_run_kept(
    const uint8_t *buf, size_t buf_len,
    uint64_t code_off, uint64_t words,
    const uint32_t *ent, size_t ent_len,
    uint64_t *stack, size_t stack_len,
    uint8_t *mem, size_t mem_len,
    const uint32_t *table, size_t table_len,
    const uint32_t *kind, size_t kind_len,
    const uint8_t *put, size_t put_len,
    uint64_t *state, size_t state_len
) {
    if (!guest_vm_lies_well(buf, buf_len, code_off) || words > ((uint64_t)buf_len - code_off) / 8u) return 1;
    return guest_vm_run(
        (const uint64_t *)(const void *)(buf + code_off), (size_t)words,
        ent, ent_len, stack, stack_len, mem, mem_len, table, table_len, kind, kind_len, put, put_len, state, state_len
    );
}

/* The same as `sum` in kept.blood. */
static inline uint64_t stir(uint64_t h, uint64_t w) {
    uint64_t x = (h ^ w) * 0x9e3779b97f4a7c15ULL;
    return x ^ (x >> 29);
}

static inline uint64_t word(const uint8_t *p) {
    uint64_t v;
    memcpy(&v, p, 8u);
    return v;
}

uint64_t guest_vm_sum(const uint8_t *d, size_t d_len, uint64_t from, uint64_t to) {
    if (from > to || to > (uint64_t)d_len) return 0u;
    uint64_t a = 1u, b = 2u, c = 3u, e = 4u, p = from;
    for (; to - p >= 32u; p += 32u) {
        a = stir(a, word(d + p));
        b = stir(b, word(d + p + 8u));
        c = stir(c, word(d + p + 16u));
        e = stir(e, word(d + p + 24u));
    }
    for (; p < to; p++) a = stir(a, d[p]);
    return stir(stir(stir(stir(to - from, a), b), c), e);
}
