// Classes made at run time whose methods are blocks.
#import <objc/message.h>
#import <objc/runtime.h>
#include <stdatomic.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// Both from the blocks runtime, which exports them without a public header.
extern const char *_Block_signature(void *block);
extern void _Block_release(const void *block);

static const char *TAG = "_bloodTag";

// The size and kind of each type in an encoding, without names, offsets and signs, which compilers disagree on.
static const char *plain(const char *t, char *out, size_t *n, size_t cap) {
  while (*t && strchr("rnNoORVA0123456789+-", *t)) t++;
  if (!*t || *n + 2 >= cap) return t;
  char c = *t++;
  if (c == '{' || c == '(' || c == '[') {
    char end = c == '{' ? '}' : c == '(' ? ')' : ']';
    out[(*n)++] = c;
    const char *name = t;
    while (*name && *name != '=' && *name != end) name++;
    if (*name == '=') t = name + 1;
    while (*t && *t != end) t = plain(t, out, n, cap);
    out[(*n)++] = end;
    return *t ? t + 1 : t;
  }
  if (c == '@') {
    if (*t == '?') t++;
    if (*t == '"') {
      t = strchr(t + 1, '"');
      return out[(*n)++] = '@', t ? t + 1 : "";
    }
    if (*t == '<') {
      int depth = 0;
      do depth += *t == '<' ? 1 : *t == '>' ? -1 : 0; while (*t++ && depth);
    }
  }
  if (c == '^') {
    size_t ignored = 0;
    char inner[512];
    t = plain(t, inner, &ignored, sizeof inner);
  }
  switch (c) {
    case 'c': case 'C': c = 'B'; break;
    case 'l': case 'L': case 'Q': c = 'q'; break;
    case 'I': c = 'i'; break;
    case 'S': c = 's'; break;
    case '*': c = '^'; break;
    case '#': c = '@'; break;
  }
  out[(*n)++] = c;
  return t;
}

static void normal(const char *t, char *out, size_t cap) {
  size_t n = 0;
  while (*t && n + 2 < cap) t = plain(t, out, &n, cap);
  out[n] = 0;
}

// A block's `v@?0@8q16` as the method `v@:q`.
static void method_types(const char *block, char *out, size_t cap) {
  char all[512];
  normal(block, all, sizeof all);
  // The result, then `@` for the block, `@` for the receiver.
  size_t end = 0;
  if (strchr("{([", all[0])) {
    int depth = 0;
    do depth += strchr("{([", all[end]) ? 1 : strchr("})]", all[end]) ? -1 : 0; while (all[++end] && depth);
  } else {
    end = 1;
  }
  size_t n = strlcpy(out, all, end + 1 < cap ? end + 1 : cap);
  (void)n;
  strlcat(out, "@:", cap);
  if (strlen(all) >= end + 2) strlcat(out, all + end + 2, cap);
}

// Blood writes a selector as `@` in the signature of a block.
static bool same_types(const char *ours, const char *theirs) {
  for (; *ours && *theirs; ours++, theirs++)
    if (*ours != *theirs && !(*ours == '@' && *theirs == ':')) return false;
  return *ours == *theirs;
}

Class blood_objc_subclass_new(const char *name, Class parent) {
  Class c = objc_allocateClassPair(parent, name, 0);
  if (c && !class_getInstanceVariable(parent, TAG)) class_addIvar(c, TAG, 8, 3, "Q");
  return c;
}

static const char *expected(Class c, SEL sel) {
  Method m = class_getInstanceMethod(class_getSuperclass(c), sel);
  if (m) return method_getTypeEncoding(m);
  unsigned count = 0;
  Protocol *__unsafe_unretained *ps = class_copyProtocolList(c, &count);
  const char *types = 0;
  for (unsigned i = 0; i < count && !types; i++)
    for (int required = 0; required < 2 && !types; required++)
      types = protocol_getMethodDescription(ps[i], sel, required, YES).types;
  free(ps);
  return types;
}

// 0: added. 1: the block does not take or give what the method does. 2: there already.
int blood_objc_subclass_on(Class c, const char *name, void *block) {
  if (!c) return _Block_release(block), 0;
  SEL sel = sel_registerName(name);
  char ours[512], theirs[512];
  method_types(_Block_signature(block), ours, sizeof ours);
  const char *types = expected(c, sel);
  int answer = 0;
  if (types) {
    normal(types, theirs, sizeof theirs);
    if (!same_types(ours, theirs)) answer = 1;
  }
  if (!answer && !class_addMethod(c, sel, imp_implementationWithBlock((__bridge id)block), types ? types : ours)) answer = 2;
  _Block_release(block);
  return answer;
}

// The body runs first, while the object still has all it had.
void blood_objc_subclass_on_dealloc(Class c, void *block) {
  if (!c) return _Block_release(block);
  SEL sel = sel_registerName("dealloc");
  Class parent = class_getSuperclass(c);
  void (*body)(void *, void *) = (void (*)(void *, void *))((void **)block)[2];
  IMP imp = imp_implementationWithBlock(^(void *self) {
    body(block, self);
    struct { void *self; Class parent; } to = {self, parent};
    ((void (*)(void *, SEL))objc_msgSendSuper)(&to, sel);
  });
  class_addMethod(c, sel, imp, "v@:");
}

bool blood_objc_subclass_adopt(Class c, const char *name) {
  Protocol *p = objc_getProtocol(name);
  return c && p && class_addProtocol(c, p);
}

void blood_objc_subclass_finish(Class c) { objc_registerClassPair(c); }
void blood_objc_subclass_dispose(Class c) { objc_disposeClassPair(c); }

typedef struct { Class cls; ptrdiff_t off; } TagSlot;
enum { TAG_ROOM = 64, TAG_TRIES = 8 };
static _Atomic(TagSlot *) tag_slots[TAG_ROOM];

static uint64_t *tag(void *object) {
  Class cls = object_getClass((__bridge id)object);
  size_t h = ((uintptr_t)cls >> 4) & (TAG_ROOM - 1);
  size_t i = 0;
  for (; i < TAG_TRIES; i++) {
    TagSlot *s = atomic_load_explicit(&tag_slots[(h + i) & (TAG_ROOM - 1)], memory_order_acquire);
    if (!s) break;
    if (s->cls == cls) return s->off >= 0 ? (uint64_t *)((char *)object + s->off) : 0;
  }
  Ivar iv = class_getInstanceVariable(cls, TAG);
  ptrdiff_t off = iv ? ivar_getOffset(iv) : -1;
  if (i < TAG_TRIES) {
    TagSlot *made = malloc(sizeof(TagSlot));
    if (made) {
      made->cls = cls;
      made->off = off;
      int stored = 0;
      for (; i < TAG_TRIES; i++) {
        TagSlot *none = 0;
        if (atomic_compare_exchange_strong_explicit(&tag_slots[(h + i) & (TAG_ROOM - 1)], &none, made, memory_order_acq_rel, memory_order_acquire)) {
          stored = 1;
          break;
        }
        if (none && none->cls == cls) break;
      }
      if (!stored) free(made);
    }
  }
  return off >= 0 ? (uint64_t *)((char *)object + off) : 0;
}

uint64_t blood_objc_tag(void *object) { uint64_t *t = tag(object); return t ? *t : 0; }

bool blood_objc_set_tag(void *object, uint64_t value) {
  uint64_t *t = tag(object);
  if (t) *t = value;
  return t != 0;
}

static char KEPT;

void blood_objc_set_kept(void *object, void *other) {
  objc_setAssociatedObject((__bridge id)object, &KEPT, (__bridge id)other, OBJC_ASSOCIATION_RETAIN);
}

void *blood_objc_kept(void *object) { return (__bridge void *)objc_getAssociatedObject((__bridge id)object, &KEPT); }

bool blood_objc_is_a(void *object, Class c) {
  for (Class k = object_getClass((__bridge id)object); k; k = class_getSuperclass(k))
    if (k == c) return true;
  return false;
}
