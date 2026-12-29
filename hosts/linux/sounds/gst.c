#include "gst.h"
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>

struct Gst gst;
static int ready;
static pthread_once_t once = PTHREAD_ONCE_INIT;

static void find(void) {
    void *l = dlopen("libgstreamer-1.0.so.0", RTLD_NOW);
    if (!l) return;
    int all = 1;
#define TAKE(R, name, args) if (!(gst.name = (R (*) args)dlsym(l, #name))) all = 0;
    ALL(TAKE)
    ready = all && gst.gst_init_check(NULL, NULL, NULL);
}
int has_gst(void) { pthread_once(&once, find); return ready; }

void say(char *why, const char *text) { snprintf(why, ROOM, "%s", text); }
void say_error(char *why, Message *m) {
    Problem *e = NULL;
    gst.gst_message_parse_error(m, &e, NULL);
    say(why, e && e->message && *e->message ? e->message : "GStreamer cannot do it");
    if (e) g_error_free(e);
}

struct Hand {
    Work work;
    pthread_mutex_t lock;
    pthread_cond_t change;
    int state, finish, leave;
    double level; // or -1
};

static void *serve(void *data) {
    Hand *h = data;
    Work w = h->work;
    int is = STOPPED;
    pthread_mutex_lock(&h->lock);
    while (!h->leave) {
        int state = h->state, finish = h->finish;
        double level = h->level;
        if (level < 0 && !finish && state == is) { pthread_cond_wait(&h->change, &h->lock); continue; }
        h->level = -1;
        h->finish = 0;
        pthread_mutex_unlock(&h->lock);
        if (level >= 0) g_object_set(w.line, "volume", level, NULL);
        if (state != is) {
            int answer = gst.gst_element_set_state(w.line, state);
            is = state;
            if (w.changed) w.changed(w.data, answer);
        }
        if (finish) gst.gst_element_send_event(w.line, gst.gst_event_new_eos());
        pthread_mutex_lock(&h->lock);
    }
    pthread_mutex_unlock(&h->lock);
    // Afterwards its own threads are gone, and nobody writes into `data` any more.
    gst.gst_element_set_state(w.line, STOPPED);
    gst.gst_bus_set_sync_handler(w.bus, NULL, NULL, NULL);
    gst.gst_object_unref(w.bus);
    gst.gst_object_unref(w.line);
    w.gone(w.data);
    pthread_cond_destroy(&h->change);
    pthread_mutex_destroy(&h->lock);
    free(h);
    return NULL;
}

Hand *hand_to(Work work, int state) {
    Hand *h = calloc(1, sizeof *h);
    h->work = work;
    h->state = state;
    h->level = -1;
    pthread_mutex_init(&h->lock, NULL);
    pthread_cond_init(&h->change, NULL);
    pthread_t t;
    if (pthread_create(&t, NULL, serve, h)) abort();
    pthread_detach(t);
    return h;
}

#define TELL(what) { pthread_mutex_lock(&h->lock); what; pthread_cond_signal(&h->change); pthread_mutex_unlock(&h->lock); }
void hand_state(Hand *h, int state) TELL(h->state = state)
void hand_level(Hand *h, double level) TELL(h->level = level)
void hand_finish(Hand *h) TELL((h->state = PLAYING, h->finish = 1))
void hand_leave(Hand *h) TELL(h->leave = 1)
