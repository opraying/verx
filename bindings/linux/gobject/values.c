// GValue: something whose type is only known when the program runs. The declarations are the stable ABI of GObject 2, as in
// glib/runtime.c.
#include <dlfcn.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

typedef struct { size_t type; union { int32_t i; uint32_t u; int64_t l; uint64_t n; float f; double d; void *p; } data[2]; } Value;

extern void *g_malloc0(size_t);
extern void g_free(void *);
extern Value *g_value_init(Value *, size_t);
extern void g_value_unset(Value *);
extern void g_value_copy(const Value *, Value *);
extern int g_value_transform(const Value *, Value *);
extern void g_value_set_string(Value *, const char *);
extern void g_value_set_object(Value *, void *);
extern void g_value_set_boxed(Value *, const void *);
extern void g_value_set_variant(Value *, void *);
extern void g_value_set_instance(Value *, void *);
extern int g_type_is_a(size_t, size_t);
extern int g_type_check_is_value_type(size_t);
extern size_t g_type_fundamental(size_t);
extern uint32_t g_signal_lookup(const char *, size_t);
extern void g_signal_emitv(const Value *, uint32_t, uint32_t, Value *);
typedef struct { uint32_t id; const char *name; size_t of; uint32_t flags; size_t answer; uint32_t count; const size_t *types; } Query;
extern void g_signal_query(uint32_t, Query *);
extern int64_t blood_glib_value_i64(const Value *, uint64_t, uint64_t);

// On the heap as g_boxed_free wants it, which is how one is released. Without a type for 0 and for what no value can hold.
Value *blood_gobject_value(size_t type) {
    Value *v = g_malloc0(sizeof(Value));
    if (type && g_type_check_is_value_type(type)) g_value_init(v, type);
    return v;
}

// The fundamental types are numbered by fours: 5 is a boolean, 6 an int, 7 its like without a sign…
static uint64_t kind(const Value *v) { return g_type_fundamental(v->type) >> 2; }

Value *blood_gobject_value_whole(size_t type, int64_t whole) {
    Value *v = blood_gobject_value(type);
    switch (kind(v)) { case 5: case 6: case 7: v->data[0].i = (int32_t)whole; break; default: v->data[0].l = whole; }
    return v;
}
Value *blood_gobject_value_real(size_t type, double real) {
    Value *v = blood_gobject_value(type);
    if (kind(v) == 14) v->data[0].f = (float)real; else v->data[0].d = real;
    return v;
}
Value *blood_gobject_value_text(const char *text) {
    Value *v = blood_gobject_value(16 << 2);
    g_value_set_string(v, text);
    return v;
}
// Something counted, by the words that glib/runtime.c has for how.
Value *blood_gobject_value_of(void *it, const char *how) {
    // Those of the others that begin with their class, as objects do, and that GObject knows to keep.
    static const char *const known[] = {"rg_param_spec_ref", "rgdk_event_ref", "rgsk_render_node_ref", "rgtk_expression_ref"};
    Value *v;
    if (how[0] == 'o') {
        v = blood_gobject_value(**(size_t **)it);
        g_value_set_object(v, it);
        return v;
    }
    if (how[0] == 'b') {
        size_t (*type)(void) = (size_t (*)(void))dlsym(RTLD_DEFAULT, how + 1);
        v = blood_gobject_value(type ? type() : 0);
        if (v->type) g_value_set_boxed(v, it);
        return v;
    }
    if (!strncmp(how, "rg_variant_ref", 14)) {
        v = blood_gobject_value(21 << 2);
        g_value_set_variant(v, it);
        return v;
    }
    for (size_t i = 0; i < sizeof known / sizeof *known; i++)
        if (!strncmp(how, known[i], strlen(known[i]))) {
            v = blood_gobject_value(**(size_t **)it);
            g_value_set_instance(v, it);
            return v;
        }
    return blood_gobject_value(0);
}

// What is in it: 0 nothing that is plain, 1 a yes or no, 2 a whole number, 3 one without a sign, 4 a real one, 5 a text.
uint32_t blood_gobject_value_kind(const Value *v) {
    switch (kind(v)) {
        case 5: return 1;
        case 3: case 6: case 8: case 10: case 12: return 2;
        case 4: case 7: case 9: case 11: case 13: return 3;
        case 14: case 15: return 4;
        case 16: return 5;
        default: return 0;
    }
}
int64_t blood_gobject_value_get_whole(const Value *v) { return blood_glib_value_i64(v, 1, 0); }
uint64_t blood_gobject_value_get_natural(const Value *v) { return (uint64_t)blood_glib_value_i64(v, 1, 0); }
double blood_gobject_value_get_real(const Value *v) { return kind(v) == 14 ? v->data[0].f : v->data[0].d; }
const void *blood_gobject_value_at(const Value *v) { return v->data[0].p; }

size_t blood_gobject_value_type(const Value *v) { return v->type; }
int blood_gobject_value_is_empty(const Value *v) { return v->type == 0; }
int blood_gobject_value_holds(const Value *v, size_t type) { return v->type && g_type_is_a(v->type, type); }
// What it holds, if that is boxed, or a variant, and as `how` says.
void *blood_gobject_value_boxed(const Value *v, const char *how) {
    if (!strncmp(how, "rg_variant_ref", 14)) return kind(v) == 21 ? v->data[0].p : NULL;
    size_t (*type)(void) = how[0] == 'b' ? (size_t (*)(void))dlsym(RTLD_DEFAULT, how + 1) : NULL;
    return type && blood_gobject_value_holds(v, type()) ? v->data[0].p : NULL;
}

int blood_gobject_value_put(Value *to, const Value *from) {
    if (!from->type) return 0;
    if (!to->type) { g_value_init(to, from->type); g_value_copy(from, to); return 1; }
    return g_value_transform(from, to);
}
void blood_gobject_value_free(Value *v) {
    if (v->type) g_value_unset(v);
    g_free(v);
}
// A copy of a struct that GObject has a type for.
Value *blood_gobject_value_struct(size_t type, const void *it) {
    Value *v = blood_gobject_value(type);
    if (v->type) g_value_set_boxed(v, it);
    return v;
}

// Many in a row, as C wants them. They move there from where they were, and end with the row.
Value *blood_gobject_values(Value *const *all, uint64_t count) {
    Value *row = g_malloc0((count + 1) * sizeof(Value));
    for (uint64_t i = 0; i < count; i++) { row[i] = *all[i]; g_free(all[i]); }
    return row;
}
void blood_gobject_values_free(Value *row, uint64_t count) {
    for (uint64_t i = 0; i < count; i++) if (row[i].type) g_value_unset(&row[i]);
    g_free(row);
}

// Sends a signal with the values of a row, whose first is the sender. What it is answered goes to `answer`. Values that are
// not of the types the signal has are made so if GObject knows how; if not, 0, and nothing is sent.
int blood_gobject_values_send(Value *row, uint64_t count, const char *name, Value *answer) {
    Query q = {0};
    uint32_t id = g_signal_lookup(name, row[0].type);
    if (id) g_signal_query(id, &q);
    if (!id || q.count + 1 != count) return 0;
    for (uint32_t i = 0; i < q.count; i++) {
        // The lowest bit says that C may lend the value, and is no part of the type.
        size_t type = q.types[i] & ~(size_t)1;
        Value *v = &row[i + 1], made = {0};
        if (v->type && g_type_is_a(v->type, type)) continue;
        g_value_init(&made, type);
        if (!v->type || !g_value_transform(v, &made)) { g_value_unset(&made); return 0; }
        g_value_unset(v);
        *v = made;
    }
    size_t gives = q.answer & ~(size_t)1;
    if (gives != 1 << 2) g_value_init(answer, gives);
    g_signal_emitv(row, id, 0, gives != 1 << 2 ? answer : NULL);
    return 1;
}
