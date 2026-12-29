// Blood asks uname which processor this is, and shapes what it passes to the system by it: the flags of open, the record of stat. An
// emulator on a PC translates this program and says "x86_64", so that no file could be written there. What this library is made for
// it always runs as, whatever is underneath, so that is the answer. On a real phone it says the same as the system.
#if defined(__ANDROID__) && defined(__aarch64__)
#include <string.h>
#include <sys/syscall.h>
#include <sys/utsname.h>
#include <unistd.h>

__attribute__((visibility("hidden"))) int uname(struct utsname *to) {
    int rc = (int)syscall(SYS_uname, to);
    if (!rc) strcpy(to->machine, "aarch64");
    return rc;
}
#endif

// Android's own library has this from 11 on only, and a program for 9 is not linked with it. The kernel has it, or says that it does not.
#if defined(__ANDROID__) && __ANDROID_API__ < 30
#include <stdint.h>
#include <sys/syscall.h>
#include <unistd.h>

__attribute__((visibility("hidden"))) int statx(int folder, const char *path, int flags, unsigned mask, void *into) { return (int)syscall(SYS_statx, folder, path, flags, mask, into); }
#endif
