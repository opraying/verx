// What a completion handler hands to the thread that waits for it.
#import <CoreFoundation/CoreFoundation.h>
#import <Foundation/Foundation.h>
#include <pthread.h>

extern void _Block_release(const void *block);

typedef struct {
  dispatch_semaphore_t done;
  _Atomic int holders;
  union { void *object; int64_t i; uint64_t u; double d; } values[8];
  bool is_object[8];
} Reply;

// Held twice: by who waits, and by the handler, which may come after the waiting is over.
Reply *blood_objc_reply_new(void) {
  Reply *r = calloc(1, sizeof *r);
  r->done = dispatch_semaphore_create(0);
  r->holders = 2;
  return r;
}

void blood_objc_reply_drop(Reply *r) {
  if (--r->holders) return;
  for (int i = 0; i < 8; i++)
    if (r->is_object[i] && r->values[i].object) CFRelease(r->values[i].object);
  dispatch_release(r->done);
  free(r);
}

void blood_objc_reply_put(Reply *r, uint32_t at, void *object) {
  if (at >= 8) return;
  r->is_object[at] = true;
  r->values[at].object = object ? (void *)CFRetain(object) : 0;
}
void blood_objc_reply_put_i64(Reply *r, uint32_t at, int64_t v) { if (at < 8) r->values[at].i = v; }
void blood_objc_reply_put_u64(Reply *r, uint32_t at, uint64_t v) { if (at < 8) r->values[at].u = v; }
void blood_objc_reply_put_f64(Reply *r, uint32_t at, double v) { if (at < 8) r->values[at].d = v; }

void blood_objc_reply_finish(Reply *r) {
  dispatch_semaphore_signal(r->done);
  blood_objc_reply_drop(r);
}

// On the main thread the run loop goes on meanwhile: many handlers are called from there.
static bool waited(Reply *r, double seconds) {
  if (!pthread_main_np()) return !dispatch_semaphore_wait(r->done, dispatch_time(DISPATCH_TIME_NOW, (int64_t)(seconds * NSEC_PER_SEC)));
  CFAbsoluteTime end = CFAbsoluteTimeGetCurrent() + seconds;
  while (dispatch_semaphore_wait(r->done, DISPATCH_TIME_NOW)) {
    if (CFAbsoluteTimeGetCurrent() >= end) return false;
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.005, true);
  }
  return true;
}

// Whoever asks again hears again that it is finished.
bool blood_objc_reply_wait(Reply *r, double seconds) {
  bool there = waited(r, seconds);
  if (there) dispatch_semaphore_signal(r->done);
  return there;
}

// The caller owns it from here on.
void *blood_objc_reply_take(Reply *r, uint32_t at) {
  if (at >= 8 || !r->is_object[at]) return 0;
  void *o = r->values[at].object;
  r->values[at].object = 0;
  return o;
}
int64_t blood_objc_reply_i64(Reply *r, uint32_t at) { return at < 8 ? r->values[at].i : 0; }
uint64_t blood_objc_reply_u64(Reply *r, uint32_t at) { return at < 8 ? r->values[at].u : 0; }
double blood_objc_reply_f64(Reply *r, uint32_t at) { return at < 8 ? r->values[at].d : 0; }

void blood_objc_stop(bool *at) { if (at) *at = true; }
// Goes on into the block in the first argument with every register as it is, so one function serves
// blocks of all types: the caller declares it with those of the block.
#if defined(__arm64__)
__attribute__((naked)) void blood_objc_call_block(void) { __asm__("ldr x16, [x0, #16]\n br x16"); }
#elif defined(__x86_64__)
__attribute__((naked)) void blood_objc_call_block(void) { __asm__("jmpq *16(%rdi)"); }
#else
#error "bloodobjc has no way to call a block on this processor"
#endif
