// The numbers that C functions answer with, as errors.
#import <Foundation/Foundation.h>

void *blood_objc_status_error(int32_t status) {
  return (__bridge void *)[NSError errorWithDomain:NSOSStatusErrorDomain code:status userInfo:nil];
}
