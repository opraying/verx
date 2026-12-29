// Pictures with gdk-pixbuf, which reads what loaders are installed for.
#include "picture.h"
#include <dlfcn.h>
#include <pthread.h>
#include <stdio.h>
#include <string.h>

extern uint8_t *g_base64_decode(const char *, size_t *);
extern unsigned long g_signal_connect_data(void *, const char *, void (*)(void), void *, void *, int);
extern void *g_object_ref(void *);
extern void *gdk_pixbuf_loader_new(void);
extern int gdk_pixbuf_loader_write(void *, const uint8_t *, size_t, Problem **);
extern int gdk_pixbuf_loader_close(void *, Problem **);
extern void gdk_pixbuf_loader_set_size(void *, int, int);
extern void *gdk_pixbuf_loader_get_pixbuf(void *);
extern const char *gdk_pixbuf_get_option(void *, const char *);
extern void *gdk_pixbuf_apply_embedded_orientation(void *);
extern int gdk_pixbuf_save_to_bufferv(void *, char **, size_t *, const char *, char **, char **, Problem **);

#define BILINEAR 2

void blood_picture_say(uint8_t *why, uint64_t room, const char *text) { if (room) snprintf((char *)why, room, "%s", text); }

static void failed(uint8_t *why, uint64_t room, Problem *p, const char *otherwise) {
    blood_picture_say(why, room, p && p->message && *p->message ? p->message : otherwise);
    if (p) g_error_free(p);
}

// As `pixels.fitting` has it.
static int part_of(int n, uint32_t most, int longest) {
    int p = (int)((double)n * most / longest + 0.5);
    return p < 1 ? 1 : p;
}
static int fits(int *w, int *h, uint32_t most) {
    int longest = *w > *h ? *w : *h;
    if (!most || longest <= (int64_t)most) return 1;
    *w = part_of(*w, most, longest);
    *h = part_of(*h, most, longest);
    return 0;
}

Got *blood_picture_dots(void *p, uint32_t most) {
    int w = gdk_pixbuf_get_width(p), h = gdk_pixbuf_get_height(p);
    if (!fits(&w, &h, most)) {
        void *small = gdk_pixbuf_scale_simple(p, w, h, BILINEAR);
        g_object_unref(p);
        if (!small) return NULL;
        p = small;
    }
    int row = gdk_pixbuf_get_rowstride(p), n = gdk_pixbuf_get_n_channels(p);
    const uint8_t *from = gdk_pixbuf_get_pixels(p);
    Got *g = g_malloc(sizeof *g);
    *g = (Got){g_malloc((size_t)w * h * 4), (uint64_t)w * h * 4, w, h};
    uint8_t *to = g->bytes;
    for (int y = 0; y < h; y++) {
        const uint8_t *s = from + (size_t)y * row;
        for (int x = 0; x < w; x++, s += n, to += 4) {
            unsigned a = n == 4 ? s[3] : 255;
            for (int c = 0; c < 3; c++) to[c] = a == 255 ? s[c] : (uint8_t)((s[c] * a + 127) / 255);
            to[3] = (uint8_t)a;
        }
    }
    g_object_unref(p);
    return g;
}

// Photos of telephones have more colors than sRGB. Little CMS is there wherever something prints; without it the colors are a little pale.
static struct {
    void *(*open)(const void *, uint32_t);
    void *(*srgb)(void);
    uint32_t (*space)(void *);
    void *(*make)(void *, uint32_t, void *, uint32_t, uint32_t, uint32_t);
    void (*run)(void *, const void *, void *, uint32_t);
    void (*end)(void *);
    int (*close)(void *);
} lcms;
static int has_lcms;
static pthread_once_t once = PTHREAD_ONCE_INIT;
static void find(void) {
    void *l = dlopen("liblcms2.so.2", RTLD_NOW);
    if (!l) return;
    lcms.open = (void *(*)(const void *, uint32_t))dlsym(l, "cmsOpenProfileFromMem");
    lcms.srgb = (void *(*)(void))dlsym(l, "cmsCreate_sRGBProfile");
    lcms.space = (uint32_t (*)(void *))dlsym(l, "cmsGetColorSpace");
    lcms.make = (void *(*)(void *, uint32_t, void *, uint32_t, uint32_t, uint32_t))dlsym(l, "cmsCreateTransform");
    lcms.run = (void (*)(void *, const void *, void *, uint32_t))dlsym(l, "cmsDoTransform");
    lcms.end = (void (*)(void *))dlsym(l, "cmsDeleteTransform");
    lcms.close = (int (*)(void *))dlsym(l, "cmsCloseProfile");
    has_lcms = lcms.open && lcms.srgb && lcms.space && lcms.make && lcms.run && lcms.end && lcms.close;
}

static void to_srgb(void *p, const char *profile) {
    pthread_once(&once, find);
    if (!has_lcms || !profile) return;
    size_t n = 0;
    uint8_t *icc = g_base64_decode(profile, &n);
    void *from = lcms.open(icc, (uint32_t)n);
    if (from && lcms.space(from) == 0x52474220 /* "RGB " */) {
        // Three bytes of color, and one more that is left alone.
        uint32_t form = gdk_pixbuf_get_n_channels(p) == 4 ? 262297 : 262169;
        void *to = lcms.srgb(), *t = lcms.make(from, form, to, form, 1, 0x04000000);
        if (t) {
            uint8_t *dots = gdk_pixbuf_get_pixels(p);
            int row = gdk_pixbuf_get_rowstride(p), w = gdk_pixbuf_get_width(p), h = gdk_pixbuf_get_height(p);
            for (int y = 0; y < h; y++) lcms.run(t, dots + (size_t)y * row, dots + (size_t)y * row, (uint32_t)w);
            lcms.end(t);
        }
        lcms.close(to);
    }
    if (from) lcms.close(from);
    g_free(icc);
}

typedef struct { uint32_t most; int32_t wide, high; int known; } Wish;
static void sized(void *loader, int w, int h, Wish *wish) {
    wish->wide = w;
    wish->high = h;
    if (wish->most && !fits(&w, &h, wish->most)) gdk_pixbuf_loader_set_size(loader, w, h);
}
static void prepared(void *loader, Wish *wish) { (void)loader; wish->known = 1; }

static void *loader_for(Wish *wish) {
    void *l = gdk_pixbuf_loader_new();
    g_signal_connect_data(l, "size-prepared", (void (*)(void))sized, wish, NULL, 0);
    g_signal_connect_data(l, "area-prepared", (void (*)(void))prepared, wish, NULL, 0);
    return l;
}

int32_t blood_picture_size(const uint8_t *file, uint64_t count, int32_t *out) {
    Wish wish = {0};
    void *l = loader_for(&wish);
    uint64_t at = 0;
    int ok = count > 0;
    // Until it knows the size, and how the camera was held; the rest is not looked at.
    while (ok && at < count && !wish.known) {
        uint64_t n = count - at < 4096 ? count - at : 4096;
        ok = gdk_pixbuf_loader_write(l, file + at, n, NULL);
        at += n;
    }
    gdk_pixbuf_loader_close(l, NULL);
    void *p = gdk_pixbuf_loader_get_pixbuf(l);
    const char *held = p ? gdk_pixbuf_get_option(p, "orientation") : NULL;
    int side = held && held[0] >= '5' && held[0] <= '8';
    ok = p && wish.wide > 0 && wish.high > 0;
    out[0] = side ? wish.high : wish.wide;
    out[1] = side ? wish.wide : wish.high;
    g_object_unref(l);
    return ok;
}

Got *blood_picture_read(const uint8_t *file, uint64_t count, uint32_t most, int32_t *size, uint8_t *why, uint64_t room) {
    Wish wish = {.most = most};
    void *l = loader_for(&wish);
    Problem *e = NULL;
    int ok = count > 0 && gdk_pixbuf_loader_write(l, file, count, &e);
    // It has to be closed in any case, and may be only once.
    int closed = gdk_pixbuf_loader_close(l, ok ? &e : NULL);
    void *p = ok && closed ? gdk_pixbuf_loader_get_pixbuf(l) : NULL;
    if (!p) {
        failed(why, room, e, "This is no picture that Linux can read");
        g_object_unref(l);
        return NULL;
    }
    to_srgb(p, gdk_pixbuf_get_option(p, "icc-profile"));
    void *up = gdk_pixbuf_apply_embedded_orientation(p);
    if (!up) up = g_object_ref(p);
    g_object_unref(l);
    Got *g = blood_picture_dots(up, most);
    if (!g) { blood_picture_say(why, room, "There is no room for the picture"); return NULL; }
    size[0] = g->wide;
    size[1] = g->high;
    return g;
}

// `good` is in percent; less than 0 for a form that has no such thing.
Got *blood_picture_write(const uint8_t *dots, uint32_t wide, uint32_t high, const char *form, int32_t good, uint64_t *count, uint8_t *why, uint64_t room) {
    uint8_t *own = g_malloc((size_t)wide * high * 4);
    for (size_t i = 0; i < (size_t)wide * high * 4; i += 4) {
        unsigned a = dots[i + 3];
        for (int c = 0; c < 3; c++) { unsigned v = a ? (dots[i + c] * 255u + a / 2) / a : 0; own[i + c] = (uint8_t)(v > 255 ? 255 : v); }
        own[i + 3] = (uint8_t)a;
    }
    void *p = gdk_pixbuf_new_from_data(own, 0, 1, 8, (int)wide, (int)high, (int)wide * 4, NULL, NULL);
    char number[8], *keys[] = {"quality", NULL}, *values[] = {number, NULL}, *none[] = {NULL}, *bytes = NULL;
    snprintf(number, sizeof number, "%d", good);
    size_t n = 0;
    Problem *e = NULL;
    int ok = gdk_pixbuf_save_to_bufferv(p, &bytes, &n, form, good < 0 ? none : keys, good < 0 ? none : values, &e);
    g_object_unref(p);
    g_free(own);
    if (!ok) { failed(why, room, e, "The picture could not be written"); return NULL; }
    Got *g = g_malloc(sizeof *g);
    *g = (Got){(uint8_t *)bytes, n, 0, 0};
    *count = n;
    return g;
}

// Into `out`, which has room for all of it, and lets go of it.
void blood_picture_take(Got *g, uint8_t *out) {
    memcpy(out, g->bytes, g->count);
    g_free(g->bytes);
    g_free(g);
}
