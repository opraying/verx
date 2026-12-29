// The memory of pixel buffers, which comes as a bare pointer and only while the buffer is locked.
#import <CoreVideo/CoreVideo.h>
#include <string.h>

static uint8_t *start(CVPixelBufferRef b, uint64_t plane, uint64_t *size) {
  if (!CVPixelBufferIsPlanar(b)) {
    if (plane != 0) return NULL;
    *size = (uint64_t)CVPixelBufferGetBytesPerRow(b) * CVPixelBufferGetHeight(b);
    return CVPixelBufferGetBaseAddress(b);
  }
  if (plane >= CVPixelBufferGetPlaneCount(b)) return NULL;
  *size = (uint64_t)CVPixelBufferGetBytesPerRowOfPlane(b, plane) * CVPixelBufferGetHeightOfPlane(b, plane);
  return CVPixelBufferGetBaseAddressOfPlane(b, plane);
}

bool blood_corevideo_read(CVPixelBufferRef b, uint64_t plane, uint64_t at, uint8_t *out, uint64_t count) {
  if (CVPixelBufferLockBaseAddress(b, kCVPixelBufferLock_ReadOnly) != kCVReturnSuccess) return false;
  uint64_t size = 0;
  const uint8_t *from = start(b, plane, &size);
  bool fits = from && at <= size && count <= size - at;
  if (fits) memcpy(out, from + at, count);
  CVPixelBufferUnlockBaseAddress(b, kCVPixelBufferLock_ReadOnly);
  return fits;
}

bool blood_corevideo_write(CVPixelBufferRef b, uint64_t plane, uint64_t at, const uint8_t *bytes, uint64_t count) {
  if (CVPixelBufferLockBaseAddress(b, 0) != kCVReturnSuccess) return false;
  uint64_t size = 0;
  uint8_t *to = start(b, plane, &size);
  bool fits = to && at <= size && count <= size - at;
  if (fits) memcpy(to + at, bytes, count);
  CVPixelBufferUnlockBaseAddress(b, 0);
  return fits;
}
