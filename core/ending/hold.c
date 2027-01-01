// Ends an app for a phone after a trap, and lets what is being saved be saved first.
//
// Blood builds such an app as a library. A trap is caught there: the scopes around it are cancelled, all the way out, and the app goes on without any work in the background. What was being
// saved is broken off, and what is to be saved later never is. See docs/blood_issues/039.
//
// Before all that the runtime writes down what happened, with `snprintf`. This one is for the code of this program, and lets the thread go no further: nothing is cancelled then, and the others
// save. They have two seconds, for the thread may hold a lock that they want. Then the program ends, and says why.
#include <pthread.h>
#include <signal.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#ifdef __APPLE__
#include <objc/message.h>
#include <objc/runtime.h>
#include <os/log.h>
#endif
#ifdef __linux__
#include <sys/prctl.h>
#endif
#ifdef __ANDROID__
#include <android/log.h>
#include <android/set_abort_message.h>
#endif

#undef snprintf

#define HIDDEN __attribute__((visibility("hidden")))

// In Blood: the number of the job on this thread.
extern uint64_t blood_ending_job(void);
// Of the runtime: where it writes the message, one place for each thread. A program has none, and writes with `dprintf`.
__attribute__((weak)) const char *blood_last_trap_msg(void) { return ""; }

enum { WAIT = 2000, LOOK = 20 }; // milliseconds
enum { NOTHING, NEWS, KNOWN, SAVED };

static atomic_bool on, owed;
static pthread_t loop;
static void (*wake)(void);
static _Atomic(uint64_t) job;
static atomic_int state;

// The thread of the loop, once it runs. Before that a trap goes its own way.
// `wakes` ends its wait, from any thread; without one it is that of UIKit.
void blood_ending_hold(void (*wakes)(void)) {
  loop = pthread_self();
  wake = wakes;
  atomic_store(&on, true);
}

// The loop, in every round: whether something is still to be saved. Answers once that a job broke, and which.
int32_t blood_ending_round(int32_t owes, uint64_t *which) {
  atomic_store(&owed, owes != 0);
  int now = atomic_load(&state);
  if (now == NEWS) { *which = atomic_load(&job); atomic_store(&state, KNOWN); return 1; }
  if (now == KNOWN && !owes) atomic_store(&state, SAVED);
  return 0;
}

static uint64_t ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (uint64_t)t.tv_sec * 1000 + (uint64_t)t.tv_nsec / 1000000; }

// For who writes a report, such as `crashes_apple`: it is written before anybody is waited for.
__attribute__((weak)) void blood_ending_told(const char *why, const void *frame) { (void)why, (void)frame; }

static void says(const char *why) {
  fprintf(stderr, "blood trap: %s\n", why);
#ifdef __APPLE__
  os_log_fault(OS_LOG_DEFAULT, "blood trap: %{public}s", why);
#endif
#ifdef __ANDROID__
  __android_log_print(ANDROID_LOG_FATAL, "blood", "trap: %s", why);
  android_set_abort_message(why);
#endif
}

static void wakes(void) {
  if (wake) { wake(); return; }
#ifdef __APPLE__
  // Any call that does nothing will do; the loop goes on after it.
  ((void (*)(Class, SEL, SEL, id, BOOL))objc_msgSend)(objc_getClass("NSObject"), sel_registerName("performSelectorOnMainThread:withObject:waitUntilDone:"), sel_registerName("class"), nil, NO);
#endif
}

static _Noreturn void stands(const char *why, const void *frame) {
  static atomic_flag first = ATOMIC_FLAG_INIT;
  // A second one only has to stand still: the first ends the program.
  if (atomic_flag_test_and_set(&first)) for (;;) pause();
  blood_ending_told(why, frame);
  says(why);
  uint64_t end = ms() + WAIT;
  if (pthread_equal(pthread_self(), loop)) {
    // Nobody can say when it is done.
    if (atomic_load(&owed)) while (ms() < end) usleep(LOOK * 1000);
  } else {
    atomic_store(&job, blood_ending_job());
    atomic_store(&state, NEWS);
    while (atomic_load(&state) != SAVED && ms() < end) { wakes(); usleep(LOOK * 1000); }
  }
  // Like any other crash, so that the system writes its report too, with the steps of this thread.
  signal(SIGABRT, SIG_DFL);
  abort();
}

// A thread that reads pictures is not of Blood. A trap there spoils one picture, and nothing around it.
static bool apart(void) {
  char name[32] = "";
#ifdef __linux__
  prctl(PR_GET_NAME, name);
#else
  pthread_getname_np(pthread_self(), name, sizeof name);
#endif
  return !strcmp(name, "blood pictures");
}

// An overflow that may have been one of several is written in pieces, and this begins the last.
#define LAST ": one of these overflowed"
static bool whole(const char *format) {
  size_t n = strlen(format);
  return !(n > 9 && !strcmp(format + n - 9, " (expr %d")) && !(n > 4 && !strcmp(format + n - 4, " (%s"));
}

HIDDEN __attribute__((noinline)) int snprintf(char *restrict to, size_t room, const char *restrict format, ...) {
  va_list a;
  va_start(a, format);
  int n = vsnprintf(to, room, format, a);
  va_end(a);
  // Two characters are enough for nearly all.
  bool begins = format[0] == 't' && !strncmp(format, "trap: %s in ", 12), ends = format[0] == ':' && !strncmp(format, LAST, sizeof LAST - 1);
  if (!(begins || ends) || !atomic_load(&on)) return n;
  const char *why = blood_last_trap_msg();
  if (begins ? to != why || !whole(format) : to <= why || to >= why + 1024 || strncmp(why, "trap: ", 6)) return n;
  if (!apart()) stands(why + 6, __builtin_frame_address(0));
  return n;
}
