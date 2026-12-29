// The memory of a buffer, which Metal gives as a bare pointer. Both check that they stay inside of it.
#import <Metal/Metal.h>

static bool fits(id<MTLBuffer> buffer, uint64_t at, uint64_t count) {
  return at <= buffer.length && count <= buffer.length - at && buffer.storageMode != MTLStorageModePrivate &&
         buffer.contents != NULL;
}

bool blood_metal_buffer_read(id<MTLBuffer> buffer, uint64_t at, uint8_t *out, uint64_t count) {
  if (!fits(buffer, at, count)) return false;
  memcpy(out, (const uint8_t *)buffer.contents + at, count);
  return true;
}

bool blood_metal_buffer_write(id<MTLBuffer> buffer, uint64_t at, const uint8_t *bytes, uint64_t count) {
  if (!fits(buffer, at, count)) return false;
  memcpy((uint8_t *)buffer.contents + at, bytes, count);
  return true;
}
