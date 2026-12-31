// Zero-copy mmap and aligned kept-bytecode helpers for guest_vm.
#include <stddef.h>
#include <stdint.h>
#include <string.h>

#if defined(__unix__) || defined(__APPLE__)
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#define GUESTVM_HAS_MMAP 1
#else
#define GUESTVM_HAS_MMAP 0
#endif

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

int32_t guest_vm_mmap_open(const uint8_t *path, size_t path_len, uint64_t *out, size_t out_len) {
#if GUESTVM_HAS_MMAP
    if (out_len < 2u || path_len == 0u || path_len >= 4096u) return 0;
    char buf[4096];
    memcpy(buf, path, path_len);
    buf[path_len] = '\0';
    int fd = open(buf, O_RDONLY);
    if (fd < 0) return 0;
    struct stat st;
    if (fstat(fd, &st) != 0 || st.st_size <= 0) {
        close(fd);
        return 0;
    }
    size_t sz = (size_t)st.st_size;
    void *p = mmap(NULL, sz, PROT_READ, MAP_PRIVATE, fd, 0);
    close(fd);
    if (p == MAP_FAILED) return 0;
    out[0] = (uint64_t)(uintptr_t)p;
    out[1] = (uint64_t)sz;
    return 1;
#else
    (void)path; (void)path_len; (void)out; (void)out_len;
    return 0;
#endif
}

void guest_vm_mmap_close(uint64_t ptr, uint64_t len) {
#if GUESTVM_HAS_MMAP
    if (ptr != 0u && len != 0u) {
        munmap((void *)(uintptr_t)ptr, (size_t)len);
    }
#else
    (void)ptr; (void)len;
#endif
}

uint64_t guest_vm_mmap_u64(uint64_t ptr, uint64_t len, uint64_t off) {
    if (ptr == 0u || off > len || len - off < 8u) return 0u;
    uint64_t v = 0u;
    memcpy(&v, (const uint8_t *)(uintptr_t)ptr + off, 8u);
    return v;
}

int32_t guest_vm_mmap_copy_u32(uint64_t ptr, uint64_t len, uint64_t off, uint32_t *dst, size_t dst_len) {
    uint64_t bytes = (uint64_t)dst_len * 4u;
    if (ptr == 0u || off > len || len - off < bytes) return 0;
    if (bytes > 0u) memcpy(dst, (const uint8_t *)(uintptr_t)ptr + off, (size_t)bytes);
    return 1;
}

int32_t guest_vm_mmap_copy_u64(uint64_t ptr, uint64_t len, uint64_t off, uint64_t *dst, size_t dst_len) {
    uint64_t bytes = (uint64_t)dst_len * 8u;
    if (ptr == 0u || off > len || len - off < bytes) return 0;
    if (bytes > 0u) memcpy(dst, (const uint8_t *)(uintptr_t)ptr + off, (size_t)bytes);
    return 1;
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

int32_t guest_vm_run_kept_buf(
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
    if (code_off > (uint64_t)buf_len || words > ((uint64_t)buf_len - code_off) / 8u) return 1;
    const uint8_t *base = buf + code_off;
    if (((uintptr_t)base & 7u) != 0u) return 1;
    return guest_vm_run(
        (const uint64_t *)base, (size_t)words,
        ent, ent_len, stack, stack_len, mem, mem_len, table, table_len, kind, kind_len, put, put_len, state, state_len
    );
}

int32_t guest_vm_run_kept_mmap(
    uint64_t ptr, uint64_t len,
    uint64_t code_off, uint64_t words,
    const uint32_t *ent, size_t ent_len,
    uint64_t *stack, size_t stack_len,
    uint8_t *mem, size_t mem_len,
    const uint32_t *table, size_t table_len,
    const uint32_t *kind, size_t kind_len,
    const uint8_t *put, size_t put_len,
    uint64_t *state, size_t state_len
) {
    if (ptr == 0u || code_off > len || words > (len - code_off) / 8u) return 1;
    const uint8_t *base = (const uint8_t *)(uintptr_t)ptr + code_off;
    if (((uintptr_t)base & 7u) != 0u) return 1;
    return guest_vm_run(
        (const uint64_t *)base, (size_t)words,
        ent, ent_len, stack, stack_len, mem, mem_len, table, table_len, kind, kind_len, put, put_len, state, state_len
    );
}

// ---- Fast 4-stream Castagnoli CRC32C checksum (bit-identical across x86_64 SSE4.2, aarch64 CRC32, and portable C) ----
static uint32_t crc32c_tbl[256];
static int crc32c_ready = 0;

static void crc32c_init(void) {
    if (crc32c_ready) return;
    for (uint32_t i = 0; i < 256u; i++) {
        uint32_t c = i;
        for (int k = 0; k < 8; k++) c = (c & 1u) ? (0x82F63B78u ^ (c >> 1)) : (c >> 1);
        crc32c_tbl[i] = c;
    }
    crc32c_ready = 1;
}

static inline uint32_t crc32c_sw_u8(uint32_t c, uint8_t b) {
    return crc32c_tbl[(c ^ b) & 0xffu] ^ (c >> 8);
}

static inline uint32_t crc32c_sw_u64(uint32_t c, uint64_t v) {
    for (int i = 0; i < 8; i++) {
        c = crc32c_tbl[(c ^ (uint8_t)v) & 0xffu] ^ (c >> 8);
        v >>= 8;
    }
    return c;
}

static inline uint64_t mix64(uint64_t x) {
    x ^= x >> 30;
    x *= 0xbf58476d1ce4e5b9ULL;
    x ^= x >> 27;
    x *= 0x94d049bb133111ebULL;
    return x ^ (x >> 31);
}

#if defined(__x86_64__) && (defined(__clang__) || defined(__GNUC__))
__attribute__((target("sse4.2")))
static uint64_t sum_crc32c_x86(const uint8_t *p, size_t n) {
    uint64_t a = 0x11111111u, b = 0x22222222u, c = 0x33333333u, e = 0x44444444u;
    size_t i = 0;
    while (i + 32u <= n) {
        uint64_t w0, w1, w2, w3;
        memcpy(&w0, p + i, 8u);
        memcpy(&w1, p + i + 8u, 8u);
        memcpy(&w2, p + i + 16u, 8u);
        memcpy(&w3, p + i + 24u, 8u);
        a = __builtin_ia32_crc32di(a, w0);
        b = __builtin_ia32_crc32di(b, w1);
        c = __builtin_ia32_crc32di(c, w2);
        e = __builtin_ia32_crc32di(e, w3);
        i += 32u;
    }
    while (i + 8u <= n) {
        uint64_t w0;
        memcpy(&w0, p + i, 8u);
        a = __builtin_ia32_crc32di(a, w0);
        i += 8u;
    }
    while (i < n) {
        a = __builtin_ia32_crc32qi((uint32_t)a, p[i]);
        i++;
    }
    uint64_t lo = ((a & 0xffffffffULL) | ((b & 0xffffffffULL) << 32));
    uint64_t hi = ((c & 0xffffffffULL) | ((e & 0xffffffffULL) << 32));
    return mix64(lo ^ mix64(hi ^ (uint64_t)n));
}
#endif

#if defined(__aarch64__) && defined(__ARM_FEATURE_CRC32)
#include <arm_acle.h>
static uint64_t sum_crc32c_arm(const uint8_t *p, size_t n) {
    uint32_t a = 0x11111111u, b = 0x22222222u, c = 0x33333333u, e = 0x44444444u;
    size_t i = 0;
    while (i + 32u <= n) {
        uint64_t w0, w1, w2, w3;
        memcpy(&w0, p + i, 8u);
        memcpy(&w1, p + i + 8u, 8u);
        memcpy(&w2, p + i + 16u, 8u);
        memcpy(&w3, p + i + 24u, 8u);
        a = __crc32cd(a, w0);
        b = __crc32cd(b, w1);
        c = __crc32cd(c, w2);
        e = __crc32cd(e, w3);
        i += 32u;
    }
    while (i + 8u <= n) {
        uint64_t w0;
        memcpy(&w0, p + i, 8u);
        a = __crc32cd(a, w0);
        i += 8u;
    }
    while (i < n) {
        a = __crc32cb(a, p[i]);
        i++;
    }
    uint64_t lo = ((uint64_t)a | ((uint64_t)b << 32));
    uint64_t hi = ((uint64_t)c | ((uint64_t)e << 32));
    return mix64(lo ^ mix64(hi ^ (uint64_t)n));
}
#endif

static uint64_t sum_crc32c_sw(const uint8_t *p, size_t n) {
    crc32c_init();
    uint32_t a = 0x11111111u, b = 0x22222222u, c = 0x33333333u, e = 0x44444444u;
    size_t i = 0;
    while (i + 32u <= n) {
        uint64_t w0, w1, w2, w3;
        memcpy(&w0, p + i, 8u);
        memcpy(&w1, p + i + 8u, 8u);
        memcpy(&w2, p + i + 16u, 8u);
        memcpy(&w3, p + i + 24u, 8u);
        a = crc32c_sw_u64(a, w0);
        b = crc32c_sw_u64(b, w1);
        c = crc32c_sw_u64(c, w2);
        e = crc32c_sw_u64(e, w3);
        i += 32u;
    }
    while (i + 8u <= n) {
        uint64_t w0;
        memcpy(&w0, p + i, 8u);
        a = crc32c_sw_u64(a, w0);
        i += 8u;
    }
    while (i < n) {
        a = crc32c_sw_u8(a, p[i]);
        i++;
    }
    uint64_t lo = ((uint64_t)a | ((uint64_t)b << 32));
    uint64_t hi = ((uint64_t)c | ((uint64_t)e << 32));
    return mix64(lo ^ mix64(hi ^ (uint64_t)n));
}

uint64_t guest_vm_sum(const uint8_t *d, size_t d_len, uint64_t from, uint64_t to) {
    if (from >= to || to > (uint64_t)d_len) return 0u;
    const uint8_t *p = d + from;
    size_t n = (size_t)(to - from);
#if defined(__x86_64__) && (defined(__clang__) || defined(__GNUC__))
    if (__builtin_cpu_supports("sse4.2")) return sum_crc32c_x86(p, n);
#elif defined(__aarch64__) && defined(__ARM_FEATURE_CRC32)
    return sum_crc32c_arm(p, n);
#endif
    return sum_crc32c_sw(p, n);
}
