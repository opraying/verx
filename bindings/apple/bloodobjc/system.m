#import <Foundation/Foundation.h>
#include <TargetConditionals.h>

static NSOperatingSystemVersion here(void) {
  static NSOperatingSystemVersion v;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ v = NSProcessInfo.processInfo.operatingSystemVersion; });
  return v;
}

bool blood_objc_system_is(uint64_t major, uint64_t minor) {
  uint64_t m = here().majorVersion;
  return m > major || (m == major && (uint64_t)here().minorVersion >= minor);
}

// By the number of iOS. Until 26, each system counted for itself.
bool blood_objc_released_with(uint64_t major, uint64_t minor) {
#if TARGET_OS_OSX
  uint64_t behind = 3;
#elif TARGET_OS_WATCH
  uint64_t behind = 7;
#elif TARGET_OS_VISION
  uint64_t behind = 16;
#else
  uint64_t behind = 0;
#endif
  return blood_objc_system_is(major < 26 ? major - behind : major, minor);
}

void blood_objc_seal(void) {}
