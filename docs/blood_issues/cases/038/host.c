// Counts how often the threads of this process are woken in two seconds in which they have nothing to do.
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
#include <unistd.h>

extern int waits_for(int which);
static int which;
static void *enters(void *none) { waits_for(which); return none; }

int main(int count, char **args) {
    which = count > 1 ? atoi(args[1]) : 0;
    pthread_t t;
    pthread_create(&t, 0, enters, 0);
    sleep(1);
    struct rusage before, after;
    getrusage(RUSAGE_SELF, &before);
    sleep(2);
    getrusage(RUSAGE_SELF, &after);
    long n = (after.ru_nvcsw + after.ru_nivcsw) - (before.ru_nvcsw + before.ru_nivcsw);
    printf("%ld times: %s\n", n, n > 80 ? "looks all the time" : "rests");
    pthread_join(t, 0);
    return 0;
}
