// One picture of a film. GStreamer is looked for when the first is asked for, so a program without films does not need it.
#include "picture.h"
#include <dlfcn.h>
#include <pthread.h>
#include <stdio.h>
#include <string.h>

extern char *g_filename_to_uri(const char *, const char *, Problem **);
extern void g_object_set(void *, const char *, ...);

typedef struct { void *memory; int flags; uint8_t *data; size_t size, room; void *user[4], *more[4]; } Map;

#define ALL(F) \
    F(int, gst_init_check, (int *, char ***, Problem **)) \
    F(void *, gst_parse_launch, (const char *, Problem **)) \
    F(void *, gst_bin_get_by_name, (void *, const char *)) \
    F(int, gst_element_set_state, (void *, int)) \
    F(int, gst_element_get_state, (void *, int *, int *, uint64_t)) \
    F(int, gst_element_query_duration, (void *, int, int64_t *)) \
    F(int, gst_element_seek_simple, (void *, int, int, int64_t)) \
    F(void *, gst_element_get_bus, (void *)) \
    F(void *, gst_bus_pop_filtered, (void *, int)) \
    F(void, gst_message_parse_error, (void *, Problem **, char **)) \
    F(void, gst_mini_object_unref, (void *)) \
    F(void, gst_object_unref, (void *)) \
    F(void *, gst_sample_get_buffer, (void *)) \
    F(void *, gst_sample_get_caps, (void *)) \
    F(void *, gst_caps_get_structure, (void *, unsigned)) \
    F(int, gst_structure_get_int, (void *, const char *, int *)) \
    F(int, gst_buffer_map, (void *, Map *, int)) \
    F(void, gst_buffer_unmap, (void *, Map *)) \
    F(void *, gst_app_sink_try_pull_preroll, (void *, uint64_t))

#define FIELD(R, name, args) R (*name) args;
static struct { ALL(FIELD) } gst;
static int ready;
static pthread_once_t once = PTHREAD_ONCE_INIT;

static void find(void) {
    void *core = dlopen("libgstreamer-1.0.so.0", RTLD_NOW), *app = dlopen("libgstapp-1.0.so.0", RTLD_NOW);
    if (!core || !app) return;
    int all = 1;
#define TAKE(R, name, args) if (!(gst.name = (R (*) args)(dlsym(core, #name) ? dlsym(core, #name) : dlsym(app, #name)))) all = 0;
    ALL(TAKE)
    ready = all && gst.gst_init_check(NULL, NULL, NULL);
}

#define SECOND 1000000000ull
#define TIME 3
#define PAUSED 3
#define STOPPED 1

static void why_not(void *film, uint8_t *why, uint64_t room) {
    void *bus = gst.gst_element_get_bus(film), *m = gst.gst_bus_pop_filtered(bus, 2 /* an error */);
    Problem *e = NULL;
    if (m) { gst.gst_message_parse_error(m, &e, NULL); gst.gst_mini_object_unref(m); }
    blood_picture_say(why, room, e ? e->message : "There is no picture at that time");
    if (e) g_error_free(e);
    gst.gst_object_unref(bus);
}

static void *picture_of(void *sample) {
    Map map;
    int w = 0, h = 0;
    void *buffer = gst.gst_sample_get_buffer(sample), *caps = gst.gst_sample_get_caps(sample), *p = NULL;
    if (!buffer || !caps) return NULL;
    void *s = gst.gst_caps_get_structure(caps, 0);
    if (!gst.gst_structure_get_int(s, "width", &w) || !gst.gst_structure_get_int(s, "height", &h) || !gst.gst_buffer_map(buffer, &map, 1)) return NULL;
    if (w > 0 && h > 0 && map.size >= (size_t)w * h * 4) {
        void *there = gdk_pixbuf_new_from_data(map.data, 0, 1, 8, w, h, w * 4, NULL, NULL);
        // Its own copy, for the bytes go away.
        p = gdk_pixbuf_scale_simple(there, w, h, 0);
        g_object_unref(there);
    }
    gst.gst_buffer_unmap(buffer, &map);
    return p;
}

Got *blood_picture_frame(const char *place, double seconds, uint32_t most, int32_t *size, uint8_t *why, uint64_t room) {
    pthread_once(&once, find);
    if (!ready) { blood_picture_say(why, room, "GStreamer is not installed"); return NULL; }
    Problem *e = NULL;
    char *made = strstr(place, "://") ? NULL : g_filename_to_uri(place, NULL, &e);
    if (e) { blood_picture_say(why, room, e->message); g_error_free(e); return NULL; }
    // Upright, if it was filmed with a telephone.
    void *film = gst.gst_parse_launch("uridecodebin name=from expose-all-streams=false caps=video/x-raw(ANY) ! videoconvert ! videoflip method=automatic ! videoconvert ! videoscale ! video/x-raw,format=RGBA,pixel-aspect-ratio=1/1 ! appsink name=to sync=false max-buffers=1", &e);
    if (!film || e) {
        blood_picture_say(why, room, e ? e->message : "GStreamer cannot do it");
        if (e) g_error_free(e);
        if (film) gst.gst_object_unref(film);
        g_free(made);
        return NULL;
    }
    void *from = gst.gst_bin_get_by_name(film, "from"), *to = gst.gst_bin_get_by_name(film, "to"), *sample = NULL;
    g_object_set(from, "uri", made ? made : place, NULL);
    g_free(made);
    gst.gst_element_set_state(film, PAUSED);
    if (gst.gst_element_get_state(film, NULL, NULL, 15 * SECOND) == 1) {
        int64_t length = 0, at = seconds > 0 ? (int64_t)(seconds * 1e9) : 0;
        // The last picture is still there at the end.
        if (gst.gst_element_query_duration(film, TIME, &length) && length > 0 && at > length - 50000000) at = length > 50000000 ? length - 50000000 : 0;
        // At once, and exactly.
        if (at == 0 || (gst.gst_element_seek_simple(film, TIME, 1 | 2, at) && gst.gst_element_get_state(film, NULL, NULL, 15 * SECOND) == 1)) sample = gst.gst_app_sink_try_pull_preroll(to, 5 * SECOND);
    }
    void *p = sample ? picture_of(sample) : NULL;
    if (!p) why_not(film, why, room);
    if (sample) gst.gst_mini_object_unref(sample);
    gst.gst_element_set_state(film, STOPPED);
    gst.gst_object_unref(from);
    gst.gst_object_unref(to);
    gst.gst_object_unref(film);
    Got *g = p ? blood_picture_dots(p, most) : NULL;
    if (g) { size[0] = g->wide; size[1] = g->high; }
    return g;
}
