// Writes down how the program ends when it does not mean to. In C, as it runs where nothing else may: in the handler of a signal, on whatever thread, with any lock held. So nothing
// here allocates, waits for a lock or calls Objective-C after `crashes_watch` has returned, but for the handler of exceptions, which runs before the program is ended.
#import <Foundation/Foundation.h>
#include <TargetConditionals.h>
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <mach-o/dyld.h>
#include <mach-o/dyld_images.h>
#include <mach-o/loader.h>
#include <mach/mach.h>
#include <poll.h>
#include <pthread.h>
#include <setjmp.h>
#include <signal.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <sys/file.h>
#include <sys/sysctl.h>
#include <sys/ucontext.h>
#include <time.h>
#include <unistd.h>

#define FIRST 96  // frames from the top, and
#define LAST 32   // from the bottom, if there are more
#define STEPS 20
#define STEP 80

// Said here and not in `package.blood`: Blood puts no package into a library that names a framework there.
__asm__(".linker_option \"-framework\", \"Foundation\"");

typedef struct { uint64_t from, size; const char *path; uint8_t uuid[16]; } Image;
static Image images[4096];
static atomic_uint image_count;

static char steps[STEPS][STEP];
static atomic_uint step_count;

static char head[768];   // what is known from the start
static int file = -1;
static pid_t owner;
static time_t began;
enum { NOTHING, WRITING, WRITTEN };
static atomic_int state;
static _Atomic(pthread_t) writer;

static const int SIGNALS[] = {SIGSEGV, SIGBUS, SIGILL, SIGFPE, SIGTRAP, SIGABRT, SIGSYS};
static const char *const NAMES[] = {"SIGSEGV", "SIGBUS", "SIGILL", "SIGFPE", "SIGTRAP", "SIGABRT", "SIGSYS"};
enum { ALL = sizeof SIGNALS / sizeof *SIGNALS };
static struct sigaction before[ALL];
static NSUncaughtExceptionHandler *exception_before;

// ---- Writing: into a small buffer, and from there into the file.

typedef struct { int fd; size_t n; char b[512]; } Out;

static void flush(Out *o) {
  size_t at = 0;
  while (at < o->n) {
    ssize_t w = write(o->fd, o->b + at, o->n - at);
    if (w <= 0) { if (w < 0 && errno == EINTR) continue; break; }
    at += (size_t)w;
  }
  o->n = 0;
}
static void ch(Out *o, char c) { if (o->n == sizeof o->b) flush(o); o->b[o->n++] = c; }
static void str(Out *o, const char *s) { while (*s) ch(o, *s++); }
static void dec(Out *o, uint64_t v) { char t[20]; int n = 0; do t[n++] = (char)('0' + v % 10); while (v /= 10); while (n) ch(o, t[--n]); }
static void hex(Out *o, uint64_t v, int least) { char t[16]; int n = 0; do t[n++] = "0123456789abcdef"[v & 15]; while ((v >>= 4) || n < least); while (n) ch(o, t[--n]); }
static void addr(Out *o, uint64_t v) { str(o, "0x"); hex(o, v, 16); }

// One line of what somebody else wrote. What stands in quotes may be what the user typed, and a path or an address may have a name in it: neither is written down.
static void clean(Out *o, const char *s, size_t len) {
  char last = ' ';
  for (size_t i = 0; i < len && s[i]; i++) {
    char c = s[i];
    // An apostrophe within a word is none.
    bool quote = c == '"' || c == '`' || (c == '\'' && !((last | 32) >= 'a' && (last | 32) <= 'z'));
    if (quote) {
      char end = c == '`' ? '\'' : c;
      size_t k = i + 1;
      while (k < len && s[k] && s[k] != end && s[k] != c) k++;
      str(o, "\"...\"");
      // One that nobody closes hides the rest.
      if (k >= len || !s[k]) return;
      i = k, last = '"';
      continue;
    }
    // “ and ‘, as the system writes them.
    if ((uint8_t)c == 0xe2 && i + 2 < len && (uint8_t)s[i + 1] == 0x80 && ((uint8_t)s[i + 2] == 0x9c || (uint8_t)s[i + 2] == 0x98)) {
      uint8_t end = (uint8_t)s[i + 2] + 1;
      size_t k = i + 3;
      while (k + 2 < len && s[k] && !((uint8_t)s[k] == 0xe2 && (uint8_t)s[k + 1] == 0x80 && (uint8_t)s[k + 2] == end)) k++;
      str(o, "\"...\"");
      if (k + 2 >= len || !s[k]) return;
      i = k + 2, last = '"';
      continue;
    }
    bool word = (last | 32) >= 'a' && (last | 32) <= 'z';
    bool path = (c == '/' && !word && !(last >= '0' && last <= '9') && last != '_' && last != '.' && last != '-') || (c == '~' && i + 1 < len && s[i + 1] == '/');
    if (path) {
      str(o, "/...");
      // A folder may have a space in its name, so nothing after it is to be trusted before the text goes on otherwise.
      while (i + 1 < len && s[i + 1] && !strchr("\n\"')],;", s[i + 1])) i++;
      last = '.';
      continue;
    }
    ch(o, c == '\n' || c == '\r' || c == '\t' ? ' ' : c);
    last = c;
  }
}

// ---- The images: noted when they are loaded, as the loader may not be asked later.

static void loaded(const struct mach_header *h, intptr_t slide) {
  if (h->magic != MH_MAGIC_64) return;
  const struct mach_header_64 *m = (const void *)h;
  Image i = {.from = (uint64_t)(uintptr_t)h};
  const uint8_t *p = (const uint8_t *)(m + 1);
  for (uint32_t k = 0; k < m->ncmds; k++) {
    const struct load_command *c = (const void *)p;
    if (c->cmd == LC_SEGMENT_64 && !strcmp(((const struct segment_command_64 *)c)->segname, "__TEXT")) i.size = ((const struct segment_command_64 *)c)->vmsize;
    if (c->cmd == LC_UUID) memcpy(i.uuid, ((const struct uuid_command *)c)->uuid, 16);
    p += c->cmdsize;
  }
  Dl_info d;
  i.path = dladdr(h, &d) ? d.dli_fname : "dyld";
  unsigned n = atomic_load(&image_count);
  // The loader calls this for one after the other.
  if (n < sizeof images / sizeof *images) { images[n] = i; atomic_store(&image_count, n + 1); }
  (void)slide;
}
static const Image *image_at(uint64_t pc) {
  // The last one that was loaded there counts.
  for (unsigned n = atomic_load(&image_count); n-- > 0;) if (pc >= images[n].from && pc - images[n].from < images[n].size) return &images[n];
  return NULL;
}
// Without the folders, which may be those of a user.
static const char *name_of(const Image *i) { if (!i->path) return "?"; const char *s = strrchr(i->path, '/'); return s ? s + 1 : i->path; }

// ---- The frames.

typedef struct { uint32_t n; uint64_t first[FIRST], last[LAST]; } Frames;
static Frames found;

static uint64_t bare(uint64_t p) { return p & 0x00007fffffffffffull; }  // without a signature of arm64e
static void add(Frames *f, uint64_t pc) { if (f->n < FIRST) f->first[f->n] = pc; else f->last[(f->n - FIRST) % LAST] = pc; f->n++; }
static uint64_t pc_of(const Frames *f, uint32_t k) { return k < FIRST ? f->first[k] : f->last[(k - FIRST) % LAST]; }

// Only reads within the stack of this thread: a chain that was overwritten ends there, and does not crash a second time.
static void walk(Frames *f, uint64_t fp) {
  uint64_t top = (uint64_t)(uintptr_t)pthread_get_stackaddr_np(pthread_self()), low = top - pthread_get_stacksize_np(pthread_self());
  while (fp % 8 == 0 && fp >= low && fp + 16 <= top && f->n < 10000000) {
    const uint64_t *p = (const uint64_t *)(uintptr_t)fp;
    uint64_t pc = bare(p[1]);
    if (pc < 4096) break;
    add(f, pc);
    if (p[0] <= fp) break;
    fp = p[0];
  }
}

static void put_frames(Out *o, const Frames *f) {
  for (uint32_t k = 0; k < f->n; k++) {
    if (k == FIRST && f->n > FIRST + LAST) { str(o, "... "); dec(o, f->n - FIRST - LAST); str(o, " more ...\n"); k = f->n - LAST; }
    uint64_t pc = pc_of(f, k);
    const Image *i = image_at(pc);
    dec(o, k); str(o, "  "); str(o, i ? name_of(i) : "???"); str(o, "  "); addr(o, pc);
    if (i) { ch(o, ' '); addr(o, i->from); str(o, " + "); dec(o, pc - i->from); }
    ch(o, '\n');
  }
}
static void put_images(Out *o, const Frames *f) {
  str(o, "\nBinary Images:\n");
  unsigned all = atomic_load(&image_count);
  for (unsigned n = 0; n < all; n++) {
    const Image *i = &images[n];
    bool named = false;
    uint32_t kept = f->n < FIRST + LAST ? f->n : FIRST + LAST;
    for (uint32_t k = 0; k < kept && !named; k++) named = image_at(k < FIRST ? f->first[k] : f->last[k - FIRST]) == i;
    if (!named) continue;
    addr(o, i->from); str(o, " - "); addr(o, i->from + i->size - 1); ch(o, ' '); str(o, name_of(i)); str(o, " <");
    for (int k = 0; k < 16; k++) { hex(o, i->uuid[k], 2); if (k == 3 || k == 5 || k == 7 || k == 9) ch(o, '-'); }
    str(o, ">\n");
  }
}

// ---- The report.

static void put_head(Out *o) {
  str(o, head);
  time_t now = time(NULL);
  str(o, "When: "); dec(o, (uint64_t)now); str(o, "\nAfter: "); dec(o, now > began ? (uint64_t)(now - began) : 0); str(o, " s\n");
}
static void put_steps(Out *o) {
  unsigned n = atomic_load(&step_count);
  for (unsigned k = n > STEPS ? n - STEPS : 0; k < n; k++) { str(o, "Step: "); clean(o, steps[k % STEPS], STEP); ch(o, '\n'); }
}

// Whether this thread is the one that writes. Another that dies meanwhile waits for it, or it would end the program under its hands.
static bool mine(void) {
  int none = NOTHING;
  if (file < 0 || getpid() != owner) return false;
  if (atomic_compare_exchange_strong(&state, &none, WRITING)) { atomic_store(&writer, pthread_self()); return true; }
  if (none == WRITING && atomic_load(&writer) != pthread_self()) for (int k = 0; k < 200 && atomic_load(&state) == WRITING; k++) poll(NULL, 0, 10);
  return false;
}
static void finish(Out *o) { str(o, "End\n"); flush(o); atomic_store(&state, WRITTEN); }

// ---- Ways to end: a trap of Blood. It raises no signal, so the system would write nothing either. The functions that it ends with are defined here for the code of this program, and lead
// to those of the system but for that one case.
//
// In a program Blood writes the message with `dprintf` and ends with `_exit(101)`. In a library, which every app for iPhone is, that is so in what the system calls, such as a click.
// But a trap below `app_main` itself goes back there with `_longjmp`, and `main` returns as if the user had closed the app.

static char message[512];
static atomic_size_t message_len;
static _Atomic(pthread_t) trapped;

__attribute__((visibility("hidden"))) int dprintf(int fd, const char *restrict format, ...) {
  va_list a, b;
  va_start(a, format);
  va_copy(b, a);
  if (fd == 2 && file >= 0) {
    char line[sizeof message];
    int n = vsnprintf(line, sizeof line, format, b);
    size_t len = n < 0 ? 0 : (size_t)n < sizeof line ? (size_t)n : sizeof line - 1, at = atomic_load(&message_len);
    pthread_t none = NULL;
    bool begins = len > 12 && !strncmp(line, "blood trap: ", 12) && atomic_compare_exchange_strong(&trapped, &none, pthread_self());
    if (begins || (at && atomic_load(&trapped) == pthread_self())) {
      if (len > sizeof message - at) len = sizeof message - at;
      memcpy(message + at, line, len);
      atomic_store(&message_len, at + len);
    }
  }
  va_end(b);
  int r = vdprintf(fd, format, a);
  va_end(a);
  return r;
}

static void told(const char *why, size_t len, const void *fp) {
  if (mine()) {
    Out o = {.fd = file};
    // The rest is a hint, or a second trap.
    const char *line = memchr(why, '\n', len);
    put_head(&o);
    str(&o, "What: trap\nMessage: "); clean(&o, why, line ? (size_t)(line - why) : len); ch(&o, '\n');
    put_steps(&o);
    flush(&o);
    walk(&found, (uint64_t)(uintptr_t)fp);
    str(&o, pthread_main_np() ? "\nThread main:\n" : "\nThread other:\n");
    put_frames(&o, &found);
    put_images(&o, &found);
    finish(&o);
  }
}
// Of `ending`, if the app has it: what is being saved is saved first.
__attribute__((weak)) void blood_ending_waits(void) {}

static _Noreturn void trap(const char *why, size_t len, const void *fp) {
  told(why, len, fp);
  blood_ending_waits();
  // Ended like any other crash, so that the system writes its report too.
  signal(SIGABRT, SIG_DFL);
  abort();
}

// An app with `ending`, as all with a loop of ours, hears of it from there, and ends a little later.
void blood_ending_told(const char *why, const void *frame) { told(why, strnlen(why, 1024), frame); }

__attribute__((visibility("hidden"), noreturn, noinline)) void _exit(int code) {
  size_t len = atomic_load(&message_len);
  if (code == 101 && file >= 0 && getpid() == owner && len) trap(message + 12, len - 12, __builtin_frame_address(0));
  // This one is taken before that of `ending`, also where nobody watches.
  if (code == 101) blood_ending_waits();
  _Exit(code);
}

// Those of the runtime, if this is a library: it notes the trap before it goes back.
__attribute__((weak)) int blood_last_trap_code(void) { return 0; }
__attribute__((weak)) const char *blood_last_trap_msg(void) { return ""; }

__attribute__((visibility("hidden"), noreturn, noinline)) void _longjmp(jmp_buf to, int value) {
  if (file >= 0 && getpid() == owner && blood_last_trap_code()) {
    const char *why = blood_last_trap_msg();
    if (!strncmp(why, "trap: ", 6)) trap(why + 6, strnlen(why + 6, 512), __builtin_frame_address(0));
  }
  static _Atomic(void *) real;
  if (!atomic_load(&real)) atomic_store(&real, dlsym(RTLD_NEXT, "_longjmp"));
  ((void (*)(int *, int))atomic_load(&real))(to, value);
  __builtin_unreachable();
}

// ---- A signal.

// The system does not tell that a handler was for one time only, as that of Blood is. Without it Blood's own `raise` would come back to Blood, and end in an exit that no report is made of.
static void restore(void) {
  for (int k = 0; k < ALL; k++) {
    if ((before[k].sa_flags & SA_SIGINFO) || (before[k].sa_handler != SIG_DFL && before[k].sa_handler != SIG_IGN)) before[k].sa_flags |= SA_RESETHAND;
    sigaction(SIGNALS[k], &before[k], NULL);
  }
}

static void on_signal(int sig, siginfo_t *info, void *context) {
  int kept = errno;
  if (mine()) {
    Out o = {.fd = file};
    const ucontext_t *u = context;
    int which = 0;
    while (which < ALL - 1 && SIGNALS[which] != sig) which++;
    put_head(&o);
    str(&o, "What: signal "); str(&o, NAMES[which]);
    str(&o, "\nMessage: code "); dec(&o, (uint64_t)(unsigned)info->si_code);
    if (sig == SIGSEGV || sig == SIGBUS) {
      uint64_t at = (uint64_t)(uintptr_t)info->si_addr, top = (uint64_t)(uintptr_t)pthread_get_stackaddr_np(pthread_self()), low = top - pthread_get_stacksize_np(pthread_self());
      str(&o, ", address "); addr(&o, at);
      if (at < low + 65536 && at + 65536 > low) str(&o, ", the stack is full");
    }
    ch(&o, '\n');
    put_steps(&o);
    flush(&o);
    if (u && u->uc_mcontext) {
#if defined(__arm64__)
      uint64_t pc = bare(__darwin_arm_thread_state64_get_pc(u->uc_mcontext->__ss)), lr = bare(__darwin_arm_thread_state64_get_lr(u->uc_mcontext->__ss)), fp = __darwin_arm_thread_state64_get_fp(u->uc_mcontext->__ss);
#else
      uint64_t pc = u->uc_mcontext->__ss.__rip, lr = 0, fp = u->uc_mcontext->__ss.__rbp;
#endif
      add(&found, pc);
      // A function that calls no other has put its caller nowhere but there. In any other it is where the last call came back to, which is in the function itself or the frame above.
      if (lr && (!pc || !image_at(pc))) add(&found, lr);
      else if (lr && image_at(lr)) {
        uint64_t above = fp % 8 == 0 && fp >= 4096 && fp < (uint64_t)(uintptr_t)pthread_get_stackaddr_np(pthread_self()) - 16 && fp >= (uint64_t)(uintptr_t)pthread_get_stackaddr_np(pthread_self()) - pthread_get_stacksize_np(pthread_self()) ? bare(((const uint64_t *)(uintptr_t)fp)[1]) : 0;
        if (lr != above) add(&found, lr);
      }
      walk(&found, fp);
    }
    str(&o, pthread_main_np() ? "\nThread main:\n" : "\nThread other:\n");
    put_frames(&o, &found);
    put_images(&o, &found);
    finish(&o);
  } else if (file >= 0 && getpid() == owner && atomic_load(&state) == WRITING && atomic_load(&writer) == pthread_self()) {
    // It was the writing itself. What is in the file stays.
    static const char broke[] = "\nBroke off\n";
    (void)!write(file, broke, sizeof broke - 1);
  }
  // Now those who were there before: the runtime of Blood, and behind it the system.
  restore();
  errno = kept;
  // What the processor refused is refused again as soon as this returns, now with nobody in between. What was only sent has to be sent once more: it has no address, whatever its code says.
  if (!info->si_addr || sig == SIGABRT || sig == SIGSYS) raise(sig);
}

// ---- An exception of Objective-C that nobody caught. After this the system calls `abort`.

static void on_exception(NSException *e) {
  if (mine()) {
    Out o = {.fd = file};
    put_head(&o);
    const char *name = e.name.UTF8String, *why = e.reason.UTF8String;
    str(&o, "What: exception "); clean(&o, name ?: "?", 200);
    str(&o, "\nMessage: "); clean(&o, why ?: "", 600); ch(&o, '\n');
    put_steps(&o);
    flush(&o);
    for (NSNumber *n in e.callStackReturnAddresses) add(&found, bare(n.unsignedLongLongValue));
    if (!found.n) walk(&found, (uint64_t)(uintptr_t)__builtin_frame_address(0));
    str(&o, "\nLast Exception Backtrace:\n");
    put_frames(&o, &found);
    put_images(&o, &found);
    finish(&o);
  }
  if (exception_before) exception_before(e);
}

// ---- What Blood calls.

static void asked(const char *name, char *to, size_t size) { if (sysctlbyname(name, to, &size, NULL, 0)) to[0] = 0; }

static void compose(void) {
  char version[32] = "", build[32] = "", model[64] = "";
  asked("kern.osproductversion", version, sizeof version);
  asked("kern.osversion", build, sizeof build);
#if TARGET_OS_OSX
  asked("hw.model", model, sizeof model);
#else
  asked("hw.machine", model, sizeof model);
#endif
  @autoreleasepool {
    NSDictionary *d = NSBundle.mainBundle.infoDictionary;
    NSString *(^word)(NSString *) = ^(NSString *key) { id v = d[key]; return [v isKindOfClass:NSString.class] ? (NSString *)v : @"?"; };
#if TARGET_OS_OSX
    const char *system = "macOS";
#elif TARGET_OS_IOS
    const char *system = "iOS";
#else
    const char *system = "Apple";
#endif
    snprintf(head, sizeof head, "Blood crash report 1\nApp: %.120s\nVersion: %.40s\nBuild: %.40s\nSystem: %s %s (%s)\nMachine: %s\n", word(@"CFBundleIdentifier").UTF8String, word(@"CFBundleShortVersionString").UTF8String,
             word(@"CFBundleVersion").UTF8String, system, version, build, model);
  }
}

static bool c_text(char *to, const uint8_t *from, uint64_t len) { if (len >= PATH_MAX) return false; memcpy(to, from, len); to[len] = 0; return true; }

// 0, or the number of an error. Once in a program.
int32_t blood_crashes_watch(const uint8_t *name, uint64_t len) {
  if (file >= 0) return EALREADY;
  char path[PATH_MAX];
  if (!c_text(path, name, len)) return ENAMETOOLONG;
  int fd = open(path, O_CREAT | O_EXCL | O_WRONLY | O_CLOEXEC, 0600);
  if (fd < 0) return errno;
  // As long as this program lives, nobody takes the file for one that was left.
  if (flock(fd, LOCK_EX | LOCK_NB)) { int e = errno; close(fd); return e; }
  owner = getpid(), began = time(NULL);
  compose();
  _dyld_register_func_for_add_image(loaded);
  // The loader itself is not among them, and every main thread begins in it.
  struct task_dyld_info t;
  mach_msg_type_number_t n = TASK_DYLD_INFO_COUNT;
  if (!task_info(mach_task_self(), TASK_DYLD_INFO, (task_info_t)&t, &n) && t.all_image_info_addr) loaded(((const struct dyld_all_image_infos *)t.all_image_info_addr)->dyldImageLoadAddress, 0);
  // The runtime of Blood gives its threads a stack for signals, without which a full stack could not be told. This thread may not be one of them.
  stack_t s;
  if (!sigaltstack(NULL, &s) && (s.ss_flags & SS_DISABLE)) { static char room[65536]; s = (stack_t){.ss_sp = room, .ss_size = sizeof room}; sigaltstack(&s, NULL); }
  exception_before = NSGetUncaughtExceptionHandler();
  NSSetUncaughtExceptionHandler(on_exception);
  file = fd;
  struct sigaction a = {.sa_sigaction = on_signal, .sa_flags = SA_SIGINFO | SA_ONSTACK};
  // The handler may be called within itself: that is how it notices that it crashed.
  sigemptyset(&a.sa_mask);
  for (int k = 0; k < ALL; k++) sigaction(SIGNALS[k], &a, &before[k]);
  return 0;
}

void blood_crashes_step(const uint8_t *name, uint64_t len) {
  char *to = steps[atomic_load(&step_count) % STEPS];
  // Steps are named by the thread of the app; of two at once one may be lost.
  if (len > STEP - 1) len = STEP - 1;
  memcpy(to, name, len);
  to[len] = 0;
  atomic_fetch_add(&step_count, 1);
}

// Something that did not end the program, as a report of its own.
int32_t blood_crashes_tell(const uint8_t *name, uint64_t len, const uint8_t *what, uint64_t what_len, const uint8_t *why, uint64_t why_len) {
  if (!head[0]) { began = time(NULL); compose(); }
  char path[PATH_MAX];
  if (!c_text(path, name, len)) return ENAMETOOLONG;
  int fd = open(path, O_CREAT | O_EXCL | O_WRONLY | O_CLOEXEC, 0600);
  if (fd < 0) return errno;
  Out o = {.fd = fd};
  put_head(&o);
  str(&o, "What: "); clean(&o, (const char *)what, what_len);
  str(&o, "\nMessage: "); clean(&o, (const char *)why, why_len); ch(&o, '\n');
  put_steps(&o);
  str(&o, "End\n");
  flush(&o);
  close(fd);
  return 0;
}