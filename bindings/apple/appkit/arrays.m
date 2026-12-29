#import <AppKit/AppKit.h>

// Writes no more than there is room for, and says how many there are.
size_t blood_appkit_rects_being_drawn(NSView *view, CGRect *into, size_t room) {
  const NSRect *rects = 0;
  NSInteger count = 0;
  [view getRectsBeingDrawn:&rects count:&count];
  if (rects) memcpy(into, rects, MIN(room, (size_t)count) * sizeof(CGRect));
  return count;
}

void blood_appkit_bitmap_bytes(NSBitmapImageRep *rep, void *bytes, size_t length, bool write) {
  unsigned char *data = rep.bitmapData;
  if (!data) return;
  if (write) memcpy(data, bytes, length);
  else memcpy(bytes, data, length);
}
