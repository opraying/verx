// With a word, the thread that breaks stands still as soon as the runtime writes down why.
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#undef snprintf

extern int breaks(void);
extern const char *blood_last_trap_msg(void);
static int holds;

__attribute__((visibility("hidden"))) int snprintf(char *restrict to, size_t room, const char *restrict format, ...) {
    va_list a;
    va_start(a, format);
    int n = vsnprintf(to, room, format, a);
    va_end(a);
    if (holds && to == blood_last_trap_msg() && !strncmp(format, "trap: %s in ", 12)) for (;;) pause();
    return n;
}

int main(int count, char **args) {
    holds = count > 1;
    setvbuf(stdout, 0, _IONBF, 0);
    alarm(3);
    breaks();
    printf("back\n");
    return 0;
}
