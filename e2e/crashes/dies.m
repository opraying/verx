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