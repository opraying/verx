#include <CoreGraphics/CoreGraphics.h>

double blood_coregraphics_color_part(CGColorRef color, size_t at) {
  const CGFloat *parts = CGColorGetComponents(color);
  return parts && at < CGColorGetNumberOfComponents(color) ? parts[at] : 0;
}

void blood_coregraphics_bitmap_bytes(CGContextRef context, void *into, size_t room) {
  const void *data = CGBitmapContextGetData(context);
  size_t size = CGBitmapContextGetBytesPerRow(context) * CGBitmapContextGetHeight(context);
  if (data && size == room) memcpy(into, data, size);
}

typedef struct { int32_t *kinds; double *points; size_t room, count; } Elements;

static void element(void *info, const CGPathElement *e) {
  static const int POINTS[] = {1, 1, 2, 3, 0};
  Elements *all = info;
  if (all->count < all->room && e->type <= kCGPathElementCloseSubpath) {
    all->kinds[all->count] = e->type;
    memcpy(all->points + all->count * 6, e->points, POINTS[e->type] * sizeof(CGPoint));
  }
  all->count++;
}

// Writes no more than there is room for, and says how many there are.
size_t blood_coregraphics_path_elements(CGPathRef path, int32_t *kinds, double *points, size_t room) {
  Elements all = {kinds, points, room, 0};
  CGPathApply(path, &all, element);
  return all.count;
}
