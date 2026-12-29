// Points, sizes and rects in an NSValue. NSValue's own methods for them are on macOS only, and those of UIKit have other
// names. The values are the same: `pointValue` and `CGPointValue` read what this makes.
#import <CoreGraphics/CoreGraphics.h>
#import <Foundation/Foundation.h>

#define GEOMETRY(type, word)                                                                 \
  NSValue *blood_foundation_value_of_##word(type v) {                                        \
    return [NSValue valueWithBytes:&v objCType:@encode(type)];                               \
  }                                                                                          \
  type blood_foundation_##word##_value(NSValue *value) {                                     \
    type v = {0};                                                                            \
    if (!strcmp(value.objCType, @encode(type))) [value getValue:&v size:sizeof v];           \
    return v;                                                                                \
  }
GEOMETRY(CGPoint, point)
GEOMETRY(CGSize, size)
GEOMETRY(CGRect, rect)
