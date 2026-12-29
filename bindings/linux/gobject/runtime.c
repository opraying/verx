// Signals and properties by their names. The declarations are the stable ABI of GObject 2, as in glib/runtime.c.
#include <stdint.h>
#include <string.h>

typedef struct { size_t type; union { int32_t i; int64_t l; double d; void *p; } data[2]; } Value;

extern Value *g_value_init(Value *, size_t);
extern void g_value_unset(Value *);
extern void g_value_set_int64(Value *, int64_t);
extern void g_value_set_double(Value *, double);
extern void g_value_set_string(Value *, const char *);
extern void g_value_set_object(Value *, void *);
extern void *g_value_dup_object(const Value *);
extern char *g_value_dup_string(const Value *);
extern size_t g_object_get_type(void);
extern void g_object_set_property(void *, const char *, const Value *);
extern void g_object_get_property(void *, const char *, Value *);
extern void g_object_weak_ref(void *, void (*)(void *, void *), void *);
extern int64_t blood_glib_value_i64(const Value *, uint64_t, uint64_t);
extern double blood_glib_value_f64(const Value *, uint64_t, uint64_t);
extern void blood_glib_deliver(uint64_t, const Value *, uint64_t, Value *);

typedef struct { uint32_t id; const char *name; size_t of; uint32_t flags; size_t answer; uint32_t count; const size_t *types; } Query;
extern uint32_t g_signal_lookup(const char *, size_t);
extern void g_signal_query(uint32_t, Query *);
extern void g_signal_emit(void *, uint32_t, uint32_t, ...);

// Only what needs no values and wants no answer: with others C would read what nobody gave.
int blood_gobject_emit(void *o, const char *name) {
    Query q = {0};
    uint32_t id = g_signal_lookup(name, **(size_t **)o);
    if (id) g_signal_query(id, &q);
    if (!id || q.count > 0 || (q.answer & ~(size_t)1) != 1 << 2) return 0;
    g_signal_emit(o, id, 0);
    return 1;
}

static void gone(void *token, void *where) { (void)where; blood_glib_deliver((uint64_t)token, NULL, 0, NULL); }
void blood_gobject_when_gone(void *o, uint64_t token) { g_object_weak_ref(o, gone, (void *)token); }

// GObject makes the value into the property's own type, or says on stderr that it cannot. Fundamental types are
// numbered by fours: 10 is a 64-bit integer, 15 a double, 16 a text.
void blood_gobject_set_i64(void *o, const char *name, int64_t v) {
    Value value = {0};
    g_value_init(&value, 10 << 2);
    g_value_set_int64(&value, v);
    g_object_set_property(o, name, &value);
}
void blood_gobject_set_f64(void *o, const char *name, double v) {
    Value value = {0};
    g_value_init(&value, 15 << 2);
    g_value_set_double(&value, v);
    g_object_set_property(o, name, &value);
}
void blood_gobject_set_text(void *o, const char *name, const char *v) {
    Value value = {0};
    g_value_init(&value, 16 << 2);
    g_value_set_string(&value, v);
    g_object_set_property(o, name, &value);
    g_value_unset(&value);
}
void blood_gobject_set_object(void *o, const char *name, void *v) {
    Value value = {0};
    g_value_init(&value, g_object_get_type());
    g_value_set_object(&value, v);
    g_object_set_property(o, name, &value);
    g_value_unset(&value);
}
int64_t blood_gobject_get_i64(void *o, const char *name) {
    Value value = {0};
    g_object_get_property(o, name, &value);
    int64_t v = blood_glib_value_i64(&value, 1, 0);
    if (value.type) g_value_unset(&value);
    return v;
}
double blood_gobject_get_f64(void *o, const char *name) {
    Value value = {0};
    g_object_get_property(o, name, &value);
    double v = blood_glib_value_f64(&value, 1, 0);
    if (value.type) g_value_unset(&value);
    return v;
}
char *blood_gobject_get_text(void *o, const char *name) {
    Value value = {0};
    g_object_get_property(o, name, &value);
    char *v = value.type == 16 << 2 ? g_value_dup_string(&value) : NULL;
    if (value.type) g_value_unset(&value);
    return v;
}
void *blood_gobject_get_object(void *o, const char *name) {
    Value value = {0};
    g_object_get_property(o, name, &value);
    void *v = value.type ? g_value_dup_object(&value) : NULL;
    if (value.type) g_value_unset(&value);
    return v;
}
