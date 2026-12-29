// What the two files have in common. The functions of the system are written down here, so that no headers have to be installed.
#pragma once
#include <stddef.h>
#include <stdint.h>

typedef struct { uint32_t domain; int code; char *message; } Problem;

extern void *g_malloc(size_t);
extern void g_free(void *);
extern void g_object_unref(void *);
extern void g_error_free(Problem *);
extern void *gdk_pixbuf_new_from_data(const uint8_t *, int, int, int, int, int, int, void (*)(uint8_t *, void *), void *);
extern void *gdk_pixbuf_scale_simple(const void *, int, int, int);
extern int gdk_pixbuf_get_width(const void *);
extern int gdk_pixbuf_get_height(const void *);
extern int gdk_pixbuf_get_rowstride(const void *);
extern int gdk_pixbuf_get_n_channels(const void *);
extern uint8_t *gdk_pixbuf_get_pixels(const void *);

// The bytes of a file, or red, green, blue and alpha, the colors multiplied. From `g_malloc`.
typedef struct { uint8_t *bytes; uint64_t count; int32_t wide, high; } Got;

// In that size at most. Takes the picture.
Got *blood_picture_dots(void *pixbuf, uint32_t most);
void blood_picture_say(uint8_t *why, uint64_t room, const char *text);
