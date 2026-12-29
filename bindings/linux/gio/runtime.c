#include <stddef.h>
#include <stdint.h>

extern void blood_glib_while(void *, void (*)(void *), void *);
extern int g_application_run(void *, int, char **);

typedef struct { void *app; int status; } Run;
static void run(void *with) { Run *r = with; r->status = g_application_run(r->app, 0, 0); }
int blood_gio_run(void *app, void *hear) {
    Run r = {app, 0};
    blood_glib_while(hear, run, &r);
    return r.status;
}

// { type, value }: 10 is the number of a 64-bit integer among the fundamental types, which are numbered by fours.
typedef struct { size_t type; int64_t data[2]; } Value;
extern void blood_glib_deliver(uint64_t, const Value *, uint64_t, Value *);
static void progress(int64_t done, int64_t of, void *token) {
    Value args[2] = {{10 << 2, {done, 0}}, {10 << 2, {of, 0}}};
    blood_glib_deliver((uint64_t)token, args, 2, 0);
}
uint64_t blood_gio_progress(void) { return (uint64_t)progress; }
