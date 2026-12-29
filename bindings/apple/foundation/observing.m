// Key-value observing with a block.
#import <Foundation/Foundation.h>

@interface BloodObserver : NSObject {
@public
  id object;
  NSString *key;
  void (^changed)(id);
}
@end

@implementation BloodObserver
- (void)observeValueForKeyPath:(NSString *)path ofObject:(id)from change:(NSDictionary *)change context:(void *)context {
  changed(change);
}
@end

// The object is kept, so that it cannot go while it is watched.
void *blood_foundation_observe(id object, NSString *key, NSUInteger options, void *block) {
  BloodObserver *o = [BloodObserver new];
  o->object = [object retain];
  o->key = [key copy];
  o->changed = [(id)block copy];
  [object addObserver:o forKeyPath:key options:options context:0];
  return o;
}

void blood_foundation_observe_end(BloodObserver *o) {
  [o->object removeObserver:o forKeyPath:o->key];
  [o->changed release];
  [o->object release];
  [o->key release];
  [o release];
}
