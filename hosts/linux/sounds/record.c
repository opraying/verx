// The microphone into a file.
#include "gst.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

typedef struct {
    void *line;
    Hand *hand;
    uint64_t bell;
    pthread_mutex_t lock;
    pthread_cond_t change;
    double seconds, decibels;
    int over, begun, closed;
    char why[ROOM];
} Tape;

static int heard(void *bus, Message *m, void *data) {
    (void)bus;
    Tape *t = data;
    int news = 0;
    pthread_mutex_lock(&t->lock);
    if (m->kind == OVER) t->over = 1;
    else if (m->kind == BROKEN || m->kind == WARNING) {
        // Of the warnings one matters: that there is no microphone, for which it takes silence instead.
        if (!t->why[0] && m->kind == BROKEN) say_error(t->why, m);
        else if (!t->why[0] && !t->begun) say(t->why, "There is no microphone");
        news = 1;
    } else if (m->kind == OF_ELEMENT) {
        const void *s = gst.gst_message_get_structure(m), *v;
        uint64_t at = 0;
        if (s && gst.gst_structure_has_name(s, "level") && (v = gst.gst_structure_get_value(s, "rms"))) {
            struct { unsigned count; const void *all; } *each = g_value_get_boxed(v);
            if (each && each->count) t->decibels = g_value_get_double(each->all);
            if (gst.gst_structure_get_clock_time(s, "endtime", &at)) t->seconds = (double)at / SECOND;
            news = !t->begun;
            t->begun = 1;
        }
    }
    pthread_cond_broadcast(&t->change);
    if (news && !t->closed) blood_glib_after(0, t->bell);
    pthread_mutex_unlock(&t->lock);
    gst.gst_mini_object_unref(m);
    return 0;
}

static void gone(void *data) {
    Tape *t = data;
    pthread_cond_destroy(&t->change);
    pthread_mutex_destroy(&t->lock);
    free(t);
}

Tape *blood_tape_begin(const char *path, uint64_t bell) {
    Tape *t = calloc(1, sizeof *t);
    pthread_mutex_init(&t->lock, NULL);
    pthread_cond_init(&t->change, NULL);
    t->bell = bell;
    t->decibels = -100;
    if (!has_gst()) { say(t->why, "GStreamer is not installed"); return t; }
    // What a distribution may give out differs. The last one is not AAC, but every newer player knows it in such a file too.
    static const char *const forms[][2] = {{"fdkaacenc", "fdkaacenc bitrate=128000 ! aacparse"}, {"avenc_aac", "avenc_aac bitrate=128000 ! aacparse"}, {"voaacenc", "voaacenc bitrate=128000 ! aacparse"}, {"faac", "faac bitrate=128000 ! aacparse"}, {"opusenc", "opusenc bitrate=96000"}};
    const char *form = NULL;
    for (int i = 0; i < 5 && !form; i++) {
        void *f = gst.gst_element_factory_find(forms[i][0]);
        if (f) { form = forms[i][1]; gst.gst_object_unref(f); }
    }
    if (!form) { say(t->why, "No plugin of GStreamer is installed that writes such a file"); return t; }
    char line[500];
    snprintf(line, sizeof line, "autoaudiosrc ! audioconvert ! audioresample ! audio/x-raw,rate=48000,channels=1 ! level interval=100000000 ! queue ! audioconvert ! %s ! mp4mux ! filesink name=to", form);
    Problem *e = NULL;
    t->line = gst.gst_parse_launch(line, &e);
    if (e) { say(t->why, e->message); g_error_free(e); }
    if (t->why[0] || !t->line) {
        if (t->line) gst.gst_object_unref(t->line);
        t->line = NULL;
        if (!t->why[0]) say(t->why, "GStreamer cannot do it");
        return t;
    }
    void *to = gst.gst_bin_get_by_name(t->line, "to");
    g_object_set(to, "location", path, NULL);
    gst.gst_object_unref(to);
    void *bus = gst.gst_element_get_bus(t->line);
    gst.gst_bus_set_sync_handler(bus, heard, t, NULL);
    t->hand = hand_to((Work){ t->line, bus, NULL, gone, t }, PLAYING);
    return t;
}

void blood_tape_run(Tape *t, int32_t on) { if (t->line) hand_state(t->hand, on ? PLAYING : PAUSED); }

// 0 if it cannot, and why. `out` gets the seconds, and how loud it is, in decibels.
int32_t blood_tape_now(Tape *t, double *out, char *why, uint64_t room) {
    pthread_mutex_lock(&t->lock);
    out[0] = t->seconds;
    out[1] = t->decibels;
    int ok = !t->why[0];
    if (!ok) strncpy(why, t->why, room - 1);
    pthread_mutex_unlock(&t->lock);
    return ok;
}

// Writes the end of the file, which takes a moment, and lets go of it. How many seconds it has.
double blood_tape_end(Tape *t) {
    if (!t->line) { gone(t); return 0; }
    double seconds = 0;
    pthread_mutex_lock(&t->lock);
    if (t->begun && !t->why[0]) {
        // While it rests, the end does not get through.
        hand_finish(t->hand);
        struct timespec until;
        clock_gettime(CLOCK_REALTIME, &until);
        until.tv_sec += 3;
        while (!t->over && !t->why[0] && pthread_cond_timedwait(&t->change, &t->lock, &until) == 0) {}
        if (t->over) seconds = t->seconds;
    }
    t->closed = 1;
    pthread_mutex_unlock(&t->lock);
    hand_leave(t->hand);
    return seconds;
}
