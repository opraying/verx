// Ways to die in C and Objective-C.
#import <Foundation/Foundation.h>
#include <crt_externs.h>
#include <mach/mach.h>
#include <pthread.h>
#include <signal.h>
#include <sys/mman.h>

// The words of the command line, which Blood does not know in a library.
const char *blood_dies_word(int32_t i) { return i < *_NSGetArgc() ? (*_NSGetArgv())[i] : ""; }

// The system writes no report about this program: the trial would leave one for each case.
void blood_dies_quietly(void) { task_set_exception_ports(mach_task_self(), EXC_MASK_CRASH | EXC_MASK_CORPSE_NOTIFY, MACH_PORT_NULL, EXCEPTION_DEFAULT, THREAD_STATE_NONE); }

__attribute__((noinline)) static void writes_nowhere(volatile int *p) { *p = 1; }
void blood_dies_in_c(void) { writes_nowhere((int *)8); __asm__(""); }

// As the system calls an app for a click.
extern void blood_dies_called(uint64_t n);
void blood_dies_calling(void) { blood_dies_called(2); __asm__(""); }

void blood_dies_aborting(void) { abort(); }
void blood_dies_sent(void) { kill(getpid(), SIGSEGV); usleep(1000000); }

void blood_dies_in_objc(void) {
  [NSException raise:NSInvalidArgumentException format:@"it's no \"secret word\" in /Users/someone/My Notes/diary.txt, nor 'another secret'"];
}

__attribute__((noinline)) static int deeper(int n) { volatile char room[4096]; room[0] = (char)n; return n < 0 ? 0 : deeper(n + 1) + room[0]; }
static void *thread(void *with) {
  stack_t s = {.ss_sp = malloc(65536), .ss_size = 65536};
  if (with) sigaltstack(&s, NULL);
  return (void *)(intptr_t)deeper(0);
}
static void run(void *(*f)(void *), void *with) { pthread_t t; pthread_create(&t, NULL, f, with); pthread_join(t, NULL); }
// A thread that is not of Blood has no other stack for signals.
void blood_dies_full(void) { run(thread, NULL); }

// The frame above lies where nothing may be read, so that whoever follows the frames dies too.
__attribute__((noinline)) static void below(char *page) {
  *(void **)__builtin_frame_address(0) = page + 64;
  writes_nowhere((int *)8);
}
static void *broken(void *_) {
  volatile char room[65536];
  char *page = (char *)(((uintptr_t)room + 32768) & ~(uintptr_t)16383);
  room[0] = 0;
  mprotect(page, 16384, PROT_NONE);
  static char other[65536];
  stack_t s = {.ss_sp = other, .ss_size = sizeof other};
  sigaltstack(&s, NULL);
  below(page);
  return _;
}
void blood_dies_twice(void) { run(broken, NULL); }

__attribute__((weak)) int blood_cdylib_last_trap(void) { return -1; }
int32_t blood_dies_is_library(void) { return blood_cdylib_last_trap() != -1; }

// With `ending` the one in this program is not that of the system. The first three look like what a trap writes, but are not written where it does.
#undef snprintf
extern const char *blood_last_trap_msg(void);
void blood_dies_in_pieces(void) {
  char *to = (char *)blood_last_trap_msg();
  int n = snprintf(to, 1024, "trap: %s in %.*s (%s", "integer_overflow", 4, "adds", "here");
  n += snprintf(to + n, 1024 - (size_t)n, " or %s", "there");
  snprintf(to + n, 1024 - (size_t)n, ": one of these overflowed first; a build without delayed overflow traps names which)");
  fprintf(stderr, "went on\n");
}
int32_t blood_dies_prints(void) {
  char to[64], as[64];
  int wrong = 0;
  const char *formats[] = {"trap: %s in %.*s at %s", "trap: %s", ": one of these overflowed %s", "%s: %d", "t", ":", ""};
  for (int k = 0; k < 7; k++) for (size_t room = 0; room < 40; room += 13) {
    memset(to, 7, 64), memset(as, 7, 64);
    int n, m;
    if (k == 0) n = snprintf(to, room, formats[k], "a", 3, "bcdef", "here"), m = [[NSString stringWithFormat:@"trap: a in bcd at here"] length];
    else if (k == 3) n = snprintf(to, room, formats[k], "abc", -42), m = 8;
    else n = snprintf(to, room, formats[k], "word"), m = (int)[[NSString stringWithFormat:[NSString stringWithUTF8String:formats[k]], "word"] length];
    NSString *whole = k == 0 ? @"trap: a in bcd at here" : k == 3 ? @"abc: -42" : [NSString stringWithFormat:[NSString stringWithUTF8String:formats[k]], "word"];
    if (room) { strlcpy(as, whole.UTF8String, room); if (strcmp(to, as)) wrong++; } else if (to[0] != 7) wrong++;
    if (n != m) wrong++;
  }
  return wrong;
}
