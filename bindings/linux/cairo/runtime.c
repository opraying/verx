#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

extern unsigned char *cairo_image_surface_get_data(void *);
extern int cairo_image_surface_get_stride(void *);
extern int cairo_image_surface_get_width(void *);
extern int cairo_image_surface_get_height(void *);
extern int cairo_image_surface_get_format(void *);

uint32_t blood_cairo_pixel(void *s, int32_t x, int32_t y) {
    uint32_t v = 0;
    unsigned char *data = cairo_image_surface_get_data(s);
    int format = cairo_image_surface_get_format(s);
    if (!data || format < 0 || format > 1 || x < 0 || y < 0 || x >= cairo_image_surface_get_width(s) || y >= cairo_image_surface_get_height(s)) return 0;
    memcpy(&v, data + (size_t)y * cairo_image_surface_get_stride(s) + (size_t)x * 4, 4);
    return v;
}

extern void cairo_surface_flush(void *);
extern void cairo_surface_mark_dirty(void *);
extern void cairo_transform(void *, const double *);
extern void cairo_pattern_set_matrix(void *, const double *);

/* A cairo_matrix_t is these six in this order. */
void blood_cairo_transform(void *c, double xx, double yx, double xy, double yy, double x0, double y0) {
    double m[6] = {xx, yx, xy, yy, x0, y0};
    cairo_transform(c, m);
}

void blood_cairo_pattern_place(void *p, double xx, double yx, double xy, double yy, double x0, double y0) {
    double m[6] = {xx, yx, xy, yy, x0, y0};
    cairo_pattern_set_matrix(p, m);
}

/* Red, green, blue and alpha, multiplied already, into an Argb32 image of as many pixels, times alpha. */
int32_t blood_cairo_put(void *s, const uint8_t *from, uint64_t count, double alpha) {
    unsigned char *data = cairo_image_surface_get_data(s);
    int width = cairo_image_surface_get_width(s), height = cairo_image_surface_get_height(s), stride = cairo_image_surface_get_stride(s);
    if (!data || cairo_image_surface_get_format(s) != 0 || count != (uint64_t)width * (uint64_t)height * 4) return 0;
    uint32_t by = (uint32_t)lround(fmin(fmax(alpha, 0), 1) * 255);
    cairo_surface_flush(s);
    for (int y = 0; y < height; y++) {
        uint32_t *row = (uint32_t *)(void *)(data + (size_t)y * stride);
        for (int x = 0; x < width; x++, from += 4) {
            uint32_t r = from[0], g = from[1], b = from[2], a = from[3];
            if (by != 255) { r = (r * by + 127) / 255; g = (g * by + 127) / 255; b = (b * by + 127) / 255; a = (a * by + 127) / 255; }
            row[x] = a << 24 | r << 16 | g << 8 | b;
        }
    }
    cairo_surface_mark_dirty(s);
    return 1;
}

/* The other way: all of an Argb32 image into room for as many pixels. */
int32_t blood_cairo_take(void *s, uint8_t *to, uint64_t count) {
    cairo_surface_flush(s);
    unsigned char *data = cairo_image_surface_get_data(s);
    int width = cairo_image_surface_get_width(s), height = cairo_image_surface_get_height(s), stride = cairo_image_surface_get_stride(s);
    if (!data || cairo_image_surface_get_format(s) != 0 || count != (uint64_t)width * (uint64_t)height * 4) return 0;
    for (int y = 0; y < height; y++) {
        const uint32_t *row = (const uint32_t *)(const void *)(data + (size_t)y * stride);
        for (int x = 0; x < width; x++, to += 4) {
            uint32_t v = row[x];
            to[0] = (uint8_t)(v >> 16); to[1] = (uint8_t)(v >> 8); to[2] = (uint8_t)v; to[3] = (uint8_t)(v >> 24);
        }
    }
    return 1;
}

/* The mean of what lies from `left` before to `right` after each byte. */
static void mean_of(unsigned char *line, int count, size_t step, int left, int right, unsigned char *old) {
    uint32_t sum = 0, size = (uint32_t)(left + right + 1);
    for (int i = 0; i < count; i++) old[i] = line[(size_t)i * step];
    for (int i = 0; i < right && i < count; i++) sum += old[i];
    for (int i = 0; i < count; i++) {
        if (i + right < count) sum += old[i + right];
        if (i - left - 1 >= 0) sum -= old[i - left - 1];
        line[(size_t)i * step] = (unsigned char)((sum + size / 2) / size);
    }
}

/* Three means in a row come close to a Gaussian, as the filters of SVG allow. */
void blood_cairo_soften(void *s, double sigma) {
    unsigned char *data = cairo_image_surface_get_data(s);
    int width = cairo_image_surface_get_width(s), height = cairo_image_surface_get_height(s), stride = cairo_image_surface_get_stride(s);
    int size = (int)floor(fmin(sigma, 1000) * 3 * sqrt(2 * 3.14159265358979323846) / 4 + 0.5);
    if (!data || cairo_image_surface_get_format(s) != 2 || size < 2) return;
    unsigned char *old = malloc((size_t)(width > height ? width : height));
    if (!old) return;
    int half = size / 2, odd = size % 2;
    int left[3] = {half, odd ? half : half - 1, half}, right[3] = {odd ? half : half - 1, half, half};
    cairo_surface_flush(s);
    for (int k = 0; k < 3; k++) {
        for (int y = 0; y < height; y++) mean_of(data + (size_t)y * stride, width, 1, left[k], right[k], old);
        for (int x = 0; x < width; x++) mean_of(data + x, height, (size_t)stride, left[k], right[k], old);
    }
    free(old);
    cairo_surface_mark_dirty(s);
}
