// Classes made at run time. A class is registered at once, and what is said of it is noted down until it is finished: GObject
// takes no interface for a class that has been set up. What only a class that is set up can be told does it earlier, and what
// is said afterwards is written into it. The declarations are the stable ABI of GObject 2, as in glib/runtime.c.
#include <dlfcn.h>
#include <stdint.h>
#include <string.h>

typedef struct { size_t type; union { int32_t i; int64_t l; double d; void *p; } data[2]; } Value;
typedef struct { size_t type; const char *name; uint32_t class_size, size; } Sizes;
typedef struct {
    uint16_t class_size;
    void *base_init, *base_finalize, *class_init, *class_finalize;
    const void *class_data;
    uint16_t size, preallocated;
    void *init;
    const void *values;
} Info;
typedef struct { void *init, *finalize, *data; } InterfaceInfo;
// What the table of an interface begins with.
typedef struct { size_t type, of; } Interface;
typedef struct { uint32_t *parts; const char *name; uint32_t flags; size_t type, owner; } Param;
typedef struct ObjectClass {
    size_t type;
    void *made_with, *constructor;
    void (*set)(void *, uint32_t, const Value *, Param *);
    void (*get)(void *, uint32_t, Value *, Param *);
    void (*dispose)(void *);
} ObjectClass;

// A function of the class's own, `at` bytes from the start of the table of its interface `of`, or of the class itself for 0.
typedef struct { size_t of; uint64_t at; void *function; } Slot;

// What is known of a class made here. `class` is there once it is set up.
typedef struct {
    size_t type;
    ObjectClass *parent, *class;
    Slot *slots;
    size_t *interfaces;
    Param **waiting;
    uint32_t slot_count, interface_count, waiting_count;
    void (*on_dispose)(void *);
    // Of a widget: whether it has a template, and whether nobody but us parts it from its children.
    int has_template, has_children;
    uint32_t properties;
} Own;

extern void *g_malloc0(size_t);
extern void *g_realloc(void *, size_t);
extern void g_free(void *);
extern uint32_t g_quark_from_static_string(const char *);
extern size_t g_type_from_name(const char *);
extern int g_type_is_a(size_t, size_t);
extern int g_type_test_flags(size_t, uint32_t);
extern size_t g_type_parent(size_t);
extern void g_type_query(size_t, Sizes *);
extern size_t g_type_register_static(size_t, const char *, const Info *, uint32_t);
extern void *g_type_class_ref(size_t);
extern void g_type_add_interface_static(size_t, size_t, const InterfaceInfo *);
extern size_t *g_type_interface_prerequisites(size_t, uint32_t *);
extern void *g_type_interface_peek(void *, size_t);
extern void *g_type_interface_peek_parent(void *);
extern void *g_type_default_interface_ref(size_t);
extern size_t g_type_fundamental(size_t);
extern const char *g_type_name(size_t);
extern Param **g_object_interface_list_properties(void *, uint32_t *);
extern void g_object_class_override_property(void *, uint32_t, const char *);
extern void *g_type_get_qdata(size_t, uint32_t);
extern void g_type_set_qdata(size_t, uint32_t, void *);
extern void *g_object_new_with_properties(size_t, uint32_t, const char **, const Value *);
extern void *g_object_get_qdata(void *, uint32_t);
extern void g_object_set_qdata(void *, uint32_t, void *);
extern void g_object_set_qdata_full(void *, uint32_t, void *, void *);
extern size_t g_object_get_type(void);
extern void g_object_class_install_property(void *, uint32_t, void *);
extern void *g_param_spec_boolean(const char *, const char *, const char *, int, uint32_t);
extern void *g_param_spec_int64(const char *, const char *, const char *, int64_t, int64_t, int64_t, uint32_t);
extern void *g_param_spec_double(const char *, const char *, const char *, double, double, double, uint32_t);
extern void *g_param_spec_string(const char *, const char *, const char *, const char *, uint32_t);
extern void *g_param_spec_object(const char *, const char *, const char *, size_t, uint32_t);
extern void g_param_value_set_default(void *, Value *);
extern int g_param_spec_is_valid_name(const char *);
extern Value *g_value_init(Value *, size_t);
extern void g_value_copy(const Value *, Value *);
extern void g_value_unset(Value *);
extern void g_value_set_object(Value *, void *);
extern void g_value_set_string(Value *, const char *);
extern uint32_t g_signal_newv(const char *, size_t, uint32_t, void *, void *, void *, void *, size_t, uint32_t, const size_t *);
extern int g_signal_is_valid_name(const char *);
extern uint32_t g_signal_lookup(const char *, size_t);
extern void g_signal_emitv(const Value *, uint32_t, uint32_t, Value *);

static uint32_t own_mark(void) { static uint32_t q; return q ? q : (q = g_quark_from_static_string("blood-class")); }
static uint32_t gone_mark(void) { static uint32_t q; return q ? q : (q = g_quark_from_static_string("blood-disposed")); }
static uint32_t state_mark(void) { static uint32_t q; return q ? q : (q = g_quark_from_static_string("blood-state")); }

static size_t type_of(const void *object) { return **(size_t *const *)object; }
static Own *own_of(size_t type) { return g_type_get_qdata(type, own_mark()); }

// Of GTK, which this library knows nothing of. A widget is only made where GTK is.
static void *gtk(const char *name) { return dlsym(RTLD_DEFAULT, name); }

static void init(void *object, void *class) {
    Own *own = own_of(*(size_t *)class);
    if (own && own->has_template) ((void (*)(void *))gtk("gtk_widget_init_template"))(object);
}

static void dispose(void *object) {
    size_t type = type_of(object);
    Own *own = own_of(type);
    // It may come more than once.
    if (own->on_dispose && !g_object_get_qdata(object, gone_mark())) {
        g_object_set_qdata(object, gone_mark(), object);
        own->on_dispose(object);
    }
    if (own->has_template) ((void (*)(void *, size_t))gtk("gtk_widget_dispose_template"))(object, type);
    if (own->has_children) {
        void *(*first)(void *) = (void *(*)(void *))gtk("gtk_widget_get_first_child");
        void (*part)(void *) = (void (*)(void *))gtk("gtk_widget_unparent");
        for (void *child; (child = first(object));) part(child);
    }
    own->parent->dispose(object);
}

// Properties: each object keeps their values where only these two look.
static uint32_t property_mark(Param *p) { return g_quark_from_static_string(p->name); }
static void drop(void *value) { g_value_unset(value); g_free(value); }

static void set(void *object, uint32_t id, const Value *value, Param *p) {
    (void)id;
    Value *kept = g_malloc0(sizeof(Value));
    g_value_init(kept, value->type);
    g_value_copy(value, kept);
    g_object_set_qdata_full(object, property_mark(p), kept, drop);
}
static void get(void *object, uint32_t id, Value *value, Param *p) {
    (void)id;
    Value *kept = g_object_get_qdata(object, property_mark(p));
    if (kept) g_value_copy(kept, value);
    else g_param_value_set_default(p, value);
}

static int is_name(const char *s) {
    size_t n = strlen(s);
    if (n < 3 || !((s[0] >= 'A' && s[0] <= 'Z') || (s[0] >= 'a' && s[0] <= 'z') || s[0] == '_')) return 0;
    return strspn(s, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-+") == n;
}

static void put_all(Own *own, size_t of, void *table) {
    for (uint32_t i = 0; i < own->slot_count; i++)
        if (own->slots[i].of == of) *(void **)((char *)table + own->slots[i].at) = own->slots[i].function;
}

static int is_waiting(Own *own, const char *name) {
    for (uint32_t i = 0; i < own->waiting_count; i++) if (!strcmp(own->waiting[i]->name, name)) return 1;
    return 0;
}

static void class_init(ObjectClass *class, Own *own) {
    own->class = class;
    class->dispose = dispose;
    class->set = set;
    class->get = get;
    put_all(own, 0, class);
    // An interface may ask for properties, which are kept like those that were added, unless they were.
    for (uint32_t i = 0; i < own->interface_count; i++) {
        if (g_type_is_a(own->parent->type, own->interfaces[i])) continue;
        uint32_t count = 0;
        Param **all = g_object_interface_list_properties(g_type_default_interface_ref(own->interfaces[i]), &count);
        for (uint32_t j = 0; j < count; j++)
            if (!is_waiting(own, all[j]->name)) g_object_class_override_property(class, ++own->properties, all[j]->name);
        g_free(all);
    }
    for (uint32_t i = 0; i < own->waiting_count; i++) g_object_class_install_property(class, ++own->properties, own->waiting[i]);
}
static void interface_init(Interface *table, Own *own) { put_all(own, table->type, table); }

// What is known of the new class, or what is wrong as a small number: the order of `Wrong`.
void *blood_gobject_subclass_new(const char *name, size_t parent) {
    if (g_type_from_name(name)) return (void *)1;
    if (!is_name(name)) return (void *)2;
    // Derivable is flag 8, final 64. One made here has no place for a second set of functions.
    if (!g_type_is_a(parent, g_object_get_type()) || !g_type_test_flags(parent, 8) || g_type_test_flags(parent, 64) || own_of(parent)) return (void *)3;
    Sizes sizes = {0};
    g_type_query(parent, &sizes);
    Own *own = g_malloc0(sizeof(Own));
    Info info = {.class_size = (uint16_t)sizes.class_size, .size = (uint16_t)sizes.size, .init = init, .class_init = class_init, .class_data = own};
    own->type = g_type_register_static(parent, name, &info, 0);
    if (!own->type) { g_free(own); return (void *)2; }
    own->parent = g_type_class_ref(parent);
    own->has_children = !strcmp(sizes.name, "GtkWidget");
    g_type_set_qdata(own->type, own_mark(), own);
    return own;
}

// The class itself, for what only it can be told.
void *blood_gobject_subclass_class(Own *own) {
    // Never let go: the class would be made anew.
    return own && !own->class ? g_type_class_ref(own->type) : own ? own->class : NULL;
}
void blood_gobject_subclass_has_template(ObjectClass *class) { own_of(class->type)->has_template = 1; }

static int has_interface(Own *own, size_t type) {
    for (uint32_t i = 0; i < own->interface_count; i++) if (own->interfaces[i] == type) return 1;
    return 0;
}

// What went well is 1; 0 is for the caller to name, 2 that it is too late, 3 that the class cannot have it.
int blood_gobject_subclass_implement(Own *own, size_t type) {
    if (!own || has_interface(own, type)) return 1;
    // Interfaces are all of one kind, number 2.
    if (g_type_fundamental(type) != 2 << 2) return 3;
    if (own->class) return 2;
    // Those it builds on come first, and a class that it wants has to be above this one.
    uint32_t count = 0;
    size_t *before = g_type_interface_prerequisites(type, &count);
    int ok = 1;
    for (uint32_t i = 0; ok == 1 && i < count; i++)
        if (!g_type_is_a(own->type, before[i])) ok = blood_gobject_subclass_implement(own, before[i]);
    g_free(before);
    if (ok != 1) return ok;
    InterfaceInfo info = {(void *)interface_init, NULL, own};
    g_type_add_interface_static(own->type, type, &info);
    own->interfaces = g_realloc(own->interfaces, (own->interface_count + 1) * sizeof(size_t));
    own->interfaces[own->interface_count++] = type;
    return 1;
}

int blood_gobject_subclass_on_interface(Own *own, uint64_t at, size_t of, void *function) {
    if (!own) return 1;
    if (of) {
        int ok = blood_gobject_subclass_implement(own, of);
        if (ok != 1) return ok;
    }
    for (uint32_t i = 0; i < own->slot_count; i++) if (own->slots[i].of == of && own->slots[i].at == at) return 0;
    own->slots = g_realloc(own->slots, (own->slot_count + 1) * sizeof(Slot));
    own->slots[own->slot_count++] = (Slot){of, at, function};
    if (own->class) *(void **)((char *)(of ? g_type_interface_peek(own->class, of) : own->class) + at) = function;
    return 1;
}
// Puts one of the class's own functions where the parent's was, `at` bytes from its start. 0 if there is one already.
int blood_gobject_subclass_on(Own *own, uint64_t at, void *function) { return blood_gobject_subclass_on_interface(own, at, 0, function); }

int blood_gobject_subclass_on_dispose(Own *own, void *function) {
    if (!own) return 1;
    if (own->on_dispose) return 0;
    own->on_dispose = (void (*)(void *))function;
    return 1;
}

// Functions that are called without a look at whether they are there: sdk/needed.c.
extern const struct { const char *interface; uint64_t at; const char *name; } blood_gobject_needed[];
extern const uint64_t blood_gobject_needed_count;

// Sets the class up, and gives its number.
size_t blood_gobject_subclass_finish(Own *own) { blood_gobject_subclass_class(own); return own->type; }
// The first function that a finished class cannot do without and has not got.
const char *blood_gobject_subclass_lacks(Own *own) {
    for (uint32_t i = 0; i < own->interface_count; i++)
        for (uint64_t j = 0; j < blood_gobject_needed_count; j++)
            if (!strcmp(blood_gobject_needed[j].interface, g_type_name(own->interfaces[i])) &&
                !*(void **)((char *)g_type_interface_peek(own->class, own->interfaces[i]) + blood_gobject_needed[j].at)) return blood_gobject_needed[j].name;
    return NULL;
}

// Calls the parent's function, or nothing if it has none; that of the object itself if its class is not made here. It
// serves functions of all types: both on arm64 and on x86-64 whole numbers and pointers go in one row of registers and
// then on the stack, eight bytes for each, and doubles in another. What was not given is passed on as it happens to be,
// and nobody looks at it.
typedef uint64_t N;
N blood_gobject_parent(void *object, uint64_t at, N a, N b, N c, N d, N e, N f, double p, double q, double r, double s) {
    Own *own = own_of(type_of(object));
    void *class = own ? (void *)own->parent : *(void **)object;
    N (*function)(void *, N, N, N, N, N, N, double, double, double, double) = *(void **)((char *)class + at);
    return function ? function(object, a, b, c, d, e, f, p, q, r, s) : 0;
}

// The same for a function of the interface `of`: that of the class above, or else what the interface does by itself.
N blood_gobject_interface_parent(void *object, uint64_t at, size_t of, N a, N b, N c, N d, N e, N f, double p, double q, double r, double s) {
    Interface *table = g_type_interface_peek(*(void **)object, of);
    if (table && own_of(table->of)) {
        void *above = g_type_interface_peek_parent(table);
        table = above ? above : g_type_default_interface_ref(of);
    }
    N (*function)(void *, N, N, N, N, N, N, double, double, double, double) = table ? *(void **)((char *)table + at) : NULL;
    return function ? function(object, a, b, c, d, e, f, p, q, r, s) : 0;
}

// C may not want all that a function answers.
void blood_gobject_put_i32(int32_t *to, int32_t v) { if (to) *to = v; }
void blood_gobject_put_u64(uint64_t *to, uint64_t v) { if (to) *to = v; }
void blood_gobject_put_text(char **to, char *text) { if (to) *to = text; else g_free(text); }

// The bytes that a function gave for the room that C had, and how many they are. More than there is room for is a mistake
// that nobody should have to find out by what is missing.
extern void blood_glib_error_put(void *, const char *, int32_t, const char *);
int64_t blood_gobject_fill(void *room, uint64_t size, const void *bytes, uint64_t count, void *error) {
    if (count > size) { blood_glib_error_put(error, "", 0, "more bytes than were asked for"); return -1; }
    if (count) memcpy(room, bytes, count);
    return (int64_t)count;
}

// Answers that C is only lent: they stay with the object until the same function gives another.
extern void blood_glib_release(void *, const char *);
extern int g_variant_type_equal(const void *, const void *);
extern int g_variant_equal(const void *, const void *);
typedef struct { void *it; const char *how; } Kept;
static void let_go(void *kept) { blood_glib_release(((Kept *)kept)->it, ((Kept *)kept)->how); g_free(kept); }
// Whoever asked before may still look at what it got then, so the same once more does not take its place.
static int is_same(void *a, void *b, const char *how) {
    if (a == b) return 1;
    if (!strcmp(how, "bg_variant_type_get_type")) return g_variant_type_equal(a, b);
    return !strncmp(how, "rg_variant_ref", 14) && g_variant_equal(a, b);
}
void *blood_gobject_keep(void *object, const char *name, void *it, const char *how) {
    uint32_t mark = g_quark_from_static_string(name);
    Kept *before = g_object_get_qdata(object, mark);
    if (before && it && is_same(before->it, it, how)) { blood_glib_release(it, how); return before->it; }
    Kept *kept = it ? g_malloc0(sizeof(Kept)) : NULL;
    if (kept) *kept = (Kept){it, how};
    g_object_set_qdata_full(object, mark, kept, kept ? let_go : NULL);
    return it;
}
char *blood_gobject_keep_text(void *object, const char *name, char *text) {
    char *before = g_object_get_qdata(object, g_quark_from_static_string(name));
    if (before && text && !strcmp(before, text)) { g_free(text); return before; }
    g_object_set_qdata_full(object, g_quark_from_static_string(name), text, text ? (void *)g_free : NULL);
    return text;
}

// The same where the number goes somewhere else, and the result says whether it went well.
int blood_gobject_fill_some(uint64_t *written, void *room, uint64_t size, const void *bytes, uint64_t count, void *error) {
    int64_t n = blood_gobject_fill(room, size, bytes, count, error);
    if (n >= 0) *written = (uint64_t)n;
    return n >= 0;
}

void *blood_gobject_make(size_t type) { return g_object_new_with_properties(type, 0, NULL, NULL); }

// Kinds: 0 a boolean, 1 a whole number, 2 a real one, 3 a text, 4 an object.
static size_t kind_type(uint32_t kind) {
    switch (kind) { case 0: return 5 << 2; case 1: return 10 << 2; case 2: return 15 << 2; case 3: return 16 << 2; default: return g_object_get_type(); }
}

int blood_gobject_subclass_add_property(Own *own, const char *name, uint32_t kind, int64_t whole, double real, const char *text) {
    if (!own) return 1;
    if (!g_param_spec_is_valid_name(name) || is_waiting(own, name)) return 0;
    // To read and to write, and set again without being told when nothing changed is for the program to see to.
    uint32_t flags = 1 | 2;
    void *p;
    switch (kind) {
        case 0: p = g_param_spec_boolean(name, NULL, NULL, whole != 0, flags); break;
        case 1: p = g_param_spec_int64(name, NULL, NULL, INT64_MIN, INT64_MAX, whole, flags); break;
        case 2: p = g_param_spec_double(name, NULL, NULL, -1.7976931348623157e308, 1.7976931348623157e308, real, flags); break;
        case 3: p = g_param_spec_string(name, NULL, NULL, text, flags); break;
        default: p = g_param_spec_object(name, NULL, NULL, g_object_get_type(), flags); break;
    }
    own->waiting = g_realloc(own->waiting, (own->waiting_count + 1) * sizeof(Param *));
    own->waiting[own->waiting_count++] = p;
    if (own->class) g_object_class_install_property(own->class, ++own->properties, p);
    return 1;
}

int blood_gobject_subclass_add_signal(Own *own, const char *name, const uint32_t *kinds, uint64_t count) {
    if (!own) return 1;
    size_t types[8];
    if (!g_signal_is_valid_name(name) || g_signal_lookup(name, own->type) || count > 8) return 0;
    for (uint64_t i = 0; i < count; i++) types[i] = kind_type(kinds[i]);
    // Run last is flag 2; 4 is the type of nothing.
    return g_signal_newv(name, own->type, 2, NULL, NULL, NULL, NULL, 1 << 2, (uint32_t)count, types) != 0;
}

// A signal with values, gathered one by one.
typedef struct { uint32_t id, count; Value values[9]; } Sending;
extern void g_signal_query(uint32_t, void *);
typedef struct { uint32_t id; const char *name; size_t of; uint32_t flags; size_t answer; uint32_t count; const size_t *types; } Query;

void *blood_gobject_sending(void *object, const char *name) {
    Query q = {0};
    uint32_t id = g_signal_lookup(name, type_of(object));
    if (id) g_signal_query(id, &q);
    if (!id || q.count > 8 || (q.answer & ~(size_t)1) != 1 << 2) return NULL;
    Sending *s = g_malloc0(sizeof(Sending));
    s->id = id;
    g_value_init(&s->values[0], type_of(object));
    g_value_set_object(&s->values[0], object);
    return s;
}
void blood_gobject_sending_add(Sending *s, uint32_t kind, int64_t whole, double real, void *pointer) {
    if (!s || s->count >= 8) return;
    Value *v = &s->values[++s->count];
    g_value_init(v, kind_type(kind));
    switch (kind) {
        case 0: v->data[0].i = whole != 0; break;
        case 1: v->data[0].l = whole; break;
        case 2: v->data[0].d = real; break;
        case 3: g_value_set_string(v, pointer); break;
        default: g_value_set_object(v, pointer); break;
    }
}
// Sent if the values are what the signal has.
int blood_gobject_sending_send(Sending *s) {
    if (!s) return 0;
    Query q = {0};
    g_signal_query(s->id, &q);
    int fits = q.count == s->count;
    for (uint32_t i = 0; fits && i < q.count; i++) fits = g_type_is_a(s->values[i + 1].type, q.types[i] & ~(size_t)1);
    if (fits) g_signal_emitv(s->values, s->id, 0, NULL);
    for (uint32_t i = 0; i <= s->count; i++) g_value_unset(&s->values[i]);
    g_free(s);
    return fits;
}

// Bytes of the program's, kept with an object: how many, and then they.
void blood_gobject_set_state(void *object, const void *bytes, uint64_t size) {
    uint64_t *room = g_malloc0(8 + size);
    room[0] = size;
    memcpy(room + 1, bytes, size);
    g_object_set_qdata_full(object, state_mark(), room, g_free);
}
void *blood_gobject_state(void *object, uint64_t *size) {
    uint64_t *room = g_object_get_qdata(object, state_mark());
    *size = room ? room[0] : 0;
    return room ? room + 1 : NULL;
}
