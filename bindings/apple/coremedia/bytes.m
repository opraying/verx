// Block buffers with the lengths checked.
#import <CoreMedia/CoreMedia.h>

static bool fits(CMBlockBufferRef b, uint64_t at, uint64_t count) {
  uint64_t size = CMBlockBufferGetDataLength(b);
  return at <= size && count <= size - at;
}

CMBlockBufferRef blood_coremedia_block_with_bytes(const uint8_t *bytes, uint64_t count) {
  CMBlockBufferRef b = NULL;
  if (count == 0) return NULL;
  if (CMBlockBufferCreateWithMemoryBlock(NULL, NULL, count, NULL, NULL, 0, count, kCMBlockBufferAssureMemoryNowFlag, &b)) return NULL;
  if (CMBlockBufferReplaceDataBytes(bytes, b, 0, count) == kCMBlockBufferNoErr) return b;
  CFRelease(b);
  return NULL;
}

bool blood_coremedia_read(CMBlockBufferRef b, uint64_t at, uint8_t *out, uint64_t count) {
  return fits(b, at, count) && (count == 0 || CMBlockBufferCopyDataBytes(b, at, count, out) == kCMBlockBufferNoErr);
}

bool blood_coremedia_write(CMBlockBufferRef b, uint64_t at, const uint8_t *bytes, uint64_t count) {
  return fits(b, at, count) && (count == 0 || CMBlockBufferReplaceDataBytes(bytes, b, at, count) == kCMBlockBufferNoErr);
}
