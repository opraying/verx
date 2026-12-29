// What a class of the program's own answers to calls that take time: a GTask for each, whose `…_finish` is always the same.
// The declarations are the stable ABI of GIO 2, as in glib/runtime.c.
#include <stddef.h>
#include <stdint.h>
#include <string.h>

typedef struct { size_t type; union { int32_t i; int64_t l; double d; void *p; } data[2]; } Value;

extern void *g_malloc0(size_t);
extern void g_free(void *);
extern void g_strfreev(void *);
extern void g_list_free_full(void *, void *);
extern void *g_object_ref(void *);
extern void g_object_unref(void *);
extern size_t g_object_get_type(void);
extern int g_type_check_instance_is_a(void *, size_t);
extern uint32_t g_quark_from_string(const char *);
extern void *g_error_new_literal(uint32_t, int32_t, const char *);
extern size_t g_task_get_type(void);
extern void *g_task_new(void *, void *, void *, void *);
extern void *g_task_get_source_object(void *);
extern void *g_task_get_source_tag(void *);
extern void g_task_set_source_tag(void *, void *);
extern void g_task_set_task_data(void *, void *, void *);
extern void *g_task_get_task_data(void *);
extern void g_task_return_boolean(void *, int);
extern void g_task_return_int(void *, int64_t);
extern void g_task_return_pointer(void *, void *, void *);
extern void g_task_return_error(void *, void *);
extern int g_task_propagate_boolean(void *, void **);
extern int64_t g_task_propagate_int(void *, void **);
extern void *g_task_propagate_pointer(void *, void **);
extern int blood_gobject_subclass_on_interface(void *, uint64_t, size_t, void *);
extern void blood_glib_deliver(uint64_t, const Value *, uint64_t, Value *);

// The room for bytes that the caller has until it is told, the kind of answer it waits for, and whether the closure of the
// loop has been told of the call and not yet taken it.
typedef struct { void *room; uint64_t size; uint32_t kind; int waits; } Asked;

static int finish_yes(void *object, void *result, void **error) { (void)object; return g_task_propagate_boolean(result, error); }
static int64_t finish_whole(void *object, void *result, void **error) { (void)object; return g_task_propagate_int(result, error); }
static void *finish_pointer(void *object, void *result, void **error) { (void)object; return g_task_propagate_pointer(result, error); }

int blood_gio_finish_yes(void *own, uint64_t at, size_t of) { return blood_gobject_subclass_on_interface(own, at, of, finish_yes); }
int blood_gio_finish_whole(void *own, uint64_t at, size_t of) { return blood_gobject_subclass_on_interface(own, at, of, finish_whole); }
int blood_gio_finish_pointer(void *own, uint64_t at, size_t of) { return blood_gobject_subclass_on_interface(own, at, of, finish_pointer); }

void *blood_gio_answer(void *source, void *cancellable, void *ready, void *data, void *room, uint64_t size, uint32_t kind) {
    void *task = g_task_new(source, cancellable, ready, data);
    Asked *asked = g_malloc0(sizeof(Asked));
    *asked = (Asked){room, size, kind, 0};
    g_task_set_task_data(task, asked, g_free);
    g_task_set_source_tag(task, blood_gio_answer);
    return task;
}

// Each ends the program's reference. What was given for a call that has been cancelled goes away by itself.
void blood_gio_answer_yes(void *task) { g_task_return_boolean(task, 1); g_object_unref(task); }
void blood_gio_answer_whole(void *task, int64_t v) { g_task_return_int(task, v); g_object_unref(task); }
void blood_gio_answer_error(void *task, const char *domain, int32_t code, const char *message) {
    g_task_return_error(task, g_error_new_literal(g_quark_from_string(domain[0] ? domain : "g-io-error-quark"), code, message));
    g_object_unref(task);
}
void blood_gio_answer_bytes(void *task, const void *bytes, uint64_t count) {
    Asked *asked = g_task_get_task_data(task);
    if (count > asked->size) { blood_gio_answer_error(task, "", 0, "more bytes than were asked for"); return; }
    if (count) memcpy(asked->room, bytes, count);
    blood_gio_answer_whole(task, (int64_t)count);
}
static void free_objects(void *list) { g_list_free_full(list, g_object_unref); }
// What: 0 an object, 1 a text, 2 texts, 3 a list of objects, 4 a list of other things.
void blood_gio_answer_pointer(void *task, void *it, uint32_t what) {
    // For the last nobody here knows how: it is lost if the call is cancelled between now and its `…_finish`.
    void *const ways[] = {g_object_unref, g_free, g_strfreev, free_objects, NULL};
    g_task_return_pointer(task, it, it ? ways[what] : NULL);
    g_object_unref(task);
}

void blood_gio_answer_hand(void *task, uint64_t token) {
    Value args[2];
    memset(args, 0, sizeof args);
    ((Asked *)g_task_get_task_data(task))->waits = 1;
    args[0].type = args[1].type = g_object_get_type();
    args[0].data[0].p = g_task_get_source_object(task);
    args[1].data[0].p = task;
    blood_glib_deliver(token, args, 2, NULL);
    g_object_unref(task);
}
// Only once, for there is one answer.
void *blood_gio_answer_taken(void *task, uint32_t kind) {
    if (!task || !g_type_check_instance_is_a(task, g_task_get_type()) || g_task_get_source_tag(task) != (void *)blood_gio_answer) return NULL;
    Asked *asked = g_task_get_task_data(task);
    if (!asked->waits || asked->kind != kind) return NULL;
    asked->waits = 0;
    return g_object_ref(task);
}
int blood_gio_answer_is_cancelled(void *task) {
    extern void *g_task_get_cancellable(void *);
    extern int g_cancellable_is_cancelled(void *);
    return g_cancellable_is_cancelled(g_task_get_cancellable(task));
}
