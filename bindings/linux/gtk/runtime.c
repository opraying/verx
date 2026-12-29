#include <stddef.h>
#include <stdint.h>

typedef struct { size_t type; union { int32_t i; void *p; } data[2]; } Value;

extern size_t g_object_get_type(void);
extern size_t cairo_gobject_context_get_type(void);
extern int blood_glib_now(uint64_t, const Value *, uint64_t);
extern void gtk_drawing_area_set_draw_func(void *, void *, void *, void *);

// Drawing cannot wait until the closure is done, but may be asked for again then.
extern void gtk_widget_queue_draw(void *);
extern uint32_t g_idle_add(void *, void *);
extern void *g_object_ref(void *);
extern void g_object_unref(void *);
static int draw_again(void *widget) { gtk_widget_queue_draw(widget); g_object_unref(widget); return 0; }
static void now_or_again(void *widget, uint64_t token, const Value *args, uint64_t count) {
    if (!blood_glib_now(token, args, count)) g_idle_add(draw_again, g_object_ref(widget));
}

static void draw(void *area, void *cr, int width, int height, void *token) {
    Value args[4] = {{g_object_get_type()}, {cairo_gobject_context_get_type()}, {6 << 2}, {6 << 2}};
    args[0].data[0].p = area;
    args[1].data[0].p = cr;
    args[2].data[0].i = width;
    args[3].data[0].i = height;
    now_or_again(area, (uint64_t)token, args, 4);
}
extern uint32_t gtk_widget_add_tick_callback(void *, void *, void *, void *);

static int tick(void *widget, void *clock, void *token) {
    Value args[1] = {{g_object_get_type()}};
    (void)clock;
    args[0].data[0].p = widget;
    blood_glib_now((uint64_t)token, args, 1);
    return 1;
}
uint32_t blood_gtk_add_tick(void *widget, uint64_t token) { return gtk_widget_add_tick_callback(widget, tick, (void *)token, 0); }

void blood_gtk_set_draw(void *area, uint64_t token) { gtk_drawing_area_set_draw_func(area, draw, (void *)token, 0); }

extern size_t gtk_snapshot_get_type(void);
void blood_gtk_snapshot_by(void *widget, void *snapshot, uint64_t token) {
    Value args[2] = {{g_object_get_type()}, {gtk_snapshot_get_type()}};
    args[0].data[0].p = widget;
    args[1].data[0].p = snapshot;
    now_or_again(widget, token, args, 2);
}
