// Speech Dispatcher, with its own library, which starts it if it does not run. That takes a while, as does every question to it, so there is
// a thread for it. Only the last text counts: one that comes while another is not begun yet takes its place.
#define _GNU_SOURCE
#include <dlfcn.h>
#include <pthread.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

extern unsigned blood_glib_after(unsigned, uint64_t);

typedef void (*Told)(size_t, size_t, int);
// The beginning of an `SPDConnection`.
typedef struct { Told begin, end, cancel, pause, resume; void *mark; } Line;
typedef struct { char *name, *language, *variant; } Voice;

static struct {
    Line *(*open)(const char *, const char *, const char *, int, const void *, int, char **);
    void (*close)(Line *);
    int (*tell)(Line *, int);
    int (*language)(Line *, const char *);
    int (*rate)(Line *, int);
    int (*say)(Line *, int, const char *);
    int (*cancel)(Line *);
    Voice **(*voices)(Line *);
} spd;

enum { SILENT, PREPARING, READING, MUTE };
// There is one of it in a program: what the library calls back with has no place for more.
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t change = PTHREAD_COND_INITIALIZER;
static pthread_t thread;
static struct {
    int runs, ends, news, state;
    // The number of the one that is read, as Speech Dispatcher has it; 0 before that is known.
    size_t number;
    // What was told meanwhile: it may be about this one, or still about the last.
    struct { size_t number; int what; } early[8];
    int count;
    char *text, language[40], why[200];
    int rate;
    uint64_t bell;
} now;

static void become(int state, const char *why) {
    if (now.state == state) return;
    now.state = state;
    snprintf(now.why, sizeof now.why, "%s", why);
    blood_glib_after(0, now.bell);
}

static void follow(size_t number, int what) {
    // While the next one is on its way nothing of the last one matters.
    if (now.news || now.state == SILENT || now.number != number) return;
    if (what == 1) become(READING, "");
    else if (what == 2 || what == 8) become(SILENT, "");
}

static void told(size_t number, size_t client, int what) {
    (void)client;
    pthread_mutex_lock(&lock);
    if (now.number) follow(number, what);
    else if (now.count < 8) { now.early[now.count].number = number; now.early[now.count++].what = what; }
    pthread_mutex_unlock(&lock);
}

static int find(void) {
    void *l = dlopen("libspeechd.so.2", RTLD_NOW);
    if (!l) return 0;
#define TAKE(field, name) if (!(spd.field = (__typeof__(spd.field))dlsym(l, name))) return 0;
    TAKE(open, "spd_open2") TAKE(close, "spd_close") TAKE(tell, "spd_set_notification_on") TAKE(language, "spd_set_language")
    TAKE(rate, "spd_set_voice_rate") TAKE(say, "spd_say") TAKE(cancel, "spd_cancel") TAKE(voices, "spd_list_synthesis_voices")
    return 1;
}

// Whether one of the voices speaks it. If none is named, nobody knows.
static int spoken(Line *line, const char *language) {
    // Some have thousands, which takes seconds; they stay the same as long as the program runs.
    static Voice **all;
    if (!all) all = spd.voices(line);
    if (!all || !all[0]) return 1;
    size_t n = strcspn(language, "-");
    for (int i = 0; all[i]; i++) if (all[i]->language && !strncasecmp(all[i]->language, language, n) && (!all[i]->language[n] || all[i]->language[n] == '-' || all[i]->language[n] == '_')) return 1;
    return 0;
}

static void *work(void *none) {
    (void)none;
    Line *line = NULL;
    int found = find();
    pthread_mutex_lock(&lock);
    for (;;) {
        while (!now.news && !now.ends) pthread_cond_wait(&change, &lock);
        if (now.ends) break;
        char *text = now.text, language[40];
        int rate = now.rate;
        now.text = NULL;
        snprintf(language, sizeof language, "%s", now.language);
        now.number = 0;
        now.count = 0;
        now.news = 0;
        pthread_mutex_unlock(&lock);
        const char *why = NULL;
        char other[80];
        if (line) spd.cancel(line);
        if (text) {
            for (int again = 0; again < 2; again++) {
                why = NULL;
                if (found && !line) {
                    char *problem = NULL;
                    // 1: with a thread that hears how far it is.
                    line = spd.open("blood", "reader", NULL, 1, NULL, 1, &problem);
                    free(problem);
                    if (line) { line->begin = line->end = line->cancel = told; for (int what = 1; what <= 8; what *= 2) if (what != 4) spd.tell(line, what); }
                }
                if (!line) { why = found ? "Speech Dispatcher does not start" : "Speech Dispatcher is not installed, which reads aloud"; break; }
                if (*language && !spoken(line, language)) { snprintf(other, sizeof other, "There is no voice for %s", language); why = other; break; }
                if (*language) spd.language(line, language);
                spd.rate(line, rate);
                // 3: a text, which another one takes the place of.
                int number = spd.say(line, 3, text);
                if (number >= 0) {
                    pthread_mutex_lock(&lock);
                    now.number = (size_t)number;
                    for (int i = 0; i < now.count; i++) follow(now.early[i].number, now.early[i].what);
                    pthread_mutex_unlock(&lock);
                    break;
                }
                // It ends by itself when nobody used it for a while.
                why = "Speech Dispatcher does not answer";
                spd.close(line);
                line = NULL;
            }
            free(text);
        }
        pthread_mutex_lock(&lock);
        if (why && !now.news) become(MUTE, why);
    }
    pthread_mutex_unlock(&lock);
    if (line) { spd.cancel(line); spd.close(line); }
    return NULL;
}

// Without a text it stops. `rate` goes from -100 to 100.
void blood_speech_read(const char *text, const char *language, int32_t rate, uint64_t bell) {
    pthread_mutex_lock(&lock);
    now.bell = bell;
    if (*text || now.runs) {
        now.ends = 0;
        if (!now.runs) { now.runs = pthread_create(&thread, NULL, work, NULL) == 0; }
        free(now.text);
        now.text = *text ? strdup(text) : NULL;
        snprintf(now.language, sizeof now.language, "%s", language);
        now.rate = rate;
        now.news = 1;
        become(*text ? PREPARING : SILENT, "");
        pthread_cond_signal(&change);
    }
    pthread_mutex_unlock(&lock);
}

int32_t blood_speech_now(char *why, uint64_t room) {
    pthread_mutex_lock(&lock);
    int state = now.state;
    snprintf(why, room, "%s", now.why);
    pthread_mutex_unlock(&lock);
    return state;
}

void blood_speech_close(void) {
    pthread_mutex_lock(&lock);
    int runs = now.runs;
    now.ends = 1;
    pthread_cond_signal(&change);
    pthread_mutex_unlock(&lock);
    // It may be waiting for Speech Dispatcher, which can take minutes to start. A program that ends does not wait for that, and one that
    // goes on finds the thread as it is.
    struct timespec until;
    clock_gettime(CLOCK_REALTIME, &until);
    until.tv_sec += 1;
    if (runs && pthread_timedjoin_np(thread, NULL, &until)) return;
    free(now.text);
    memset(&now, 0, sizeof now);
}
