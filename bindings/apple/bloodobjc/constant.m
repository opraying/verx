// Constants a framework exports, by name. Null or 0 on a system that lacks them.
#include <dlfcn.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// dlsym asks every library there is, and a table asks for its fonts and colors again for each cell. So where a constant is
// is kept, by the text of the name: the text may be somewhere else next time. What is not there is asked for again, since its
// framework may be loaded later. Entries stay, and what finds no room is looked up as before.
typedef struct { uint64_t hash; void *at; char name[]; } Known;
enum { ROOM = 4096, TRIES = 16 };
static _Atomic(Known *) known[ROOM];

static void *where(const char *name) {
  uint64_t hash = 14695981039346656037u;
  size_t size = 0;
  for (; name[size]; size++) hash = (hash ^ (unsigned char)name[size]) * 1099511628211u;
  size_t i = 0;
  for (; i < TRIES; i++) {
    Known *k = atomic_load_explicit(&known[(hash + i) % ROOM], memory_order_acquire);
    if (!k) break;
    if (k->hash == hash && strcmp(k->name, name) == 0) return k->at;
  }
  void *at = dlsym(RTLD_DEFAULT, name);
  if (!at || i == TRIES) return at;
  Known *made = malloc(sizeof(Known) + size + 1);
  if (!made) return at;
  made->hash = hash;
  made->at = at;
  memcpy(made->name, name, size + 1);
  for (; i < TRIES; i++) {
    Known *none = 0;
    if (atomic_compare_exchange_strong_explicit(&known[(hash + i) % ROOM], &none, made, memory_order_acq_rel, memory_order_acquire)) return at;
  }
  free(made);
  return at;
}

void *blood_objc_constant(const char *name) {
  void **p = where(name);
  return p ? *p : 0;
}

#define NUMBER(type, word)                        \
  type blood_objc_constant_##word(const char *name) { \
    type *p = where(name);                        \
    return p ? *p : 0;                            \
  }
NUMBER(double, f64)
NUMBER(float, f32)
NUMBER(int64_t, i64)
NUMBER(uint64_t, u64)
NUMBER(uint32_t, u32)
