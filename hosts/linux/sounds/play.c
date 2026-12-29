// A sound that plays. GStreamer tells what happens on its own threads, where nothing may be done about it: it is written down, a bell
// rings, and the thread of the windows does what follows when it asks.
#include "gst.h"
#include <stdlib.h>
#include <string.h>

typedef struct {
    void *bin;
    Hand *hand;
    uint64_t bell;
    const char *role;
    pthread_mutex_t lock;
    // Of the threads of GStreamer, under the lock.
    int ready, live, ended, percent, seeking, closed;
    char why[ROOM];
    // Of the app.
    int wants, waits;
    double aim; // where to go as soon as it can, or -1
} Sound;

static int heard(void *bus, Message *m, void *data) {
    (void)bus;
    Sound *s = data;
    int news = 0;
    pthread_mutex_lock(&s->lock);
    if (m->kind == OVER) { s->ended = 1; news = 1; }
    else if (m->kind == BROKEN) { if (!s->why[0]) say_error(s->why, m); news = 1; }
    else if (m->kind == READY) { s->ready = 1; s->seeking = 0; news = 1; }
    else if (m->kind == BUFFERING) {
        int now = 100;
        gst.gst_message_parse_buffering(m, &now);
        news = (now < 100) != (s->percent < 100);
        s->percent = now;
    }
    if (news && !s->closed) blood_glib_after(0, s->bell);
    pthread_mutex_unlock(&s->lock);
    gst.gst_mini_object_unref(m);
    return 0;
}

// The one that is chosen for this computer. The desktop knows by the role what may go on beside a call.
static void chosen(void *bin, void *element, Sound *s) {
    (void)bin;
    if (!g_object_class_find_property(*(void **)element, "stream-properties")) return;
    void *is = gst.gst_structure_from_string(s->role, NULL);
    g_object_set(element, "stream-properties", is, NULL);
    gst.gst_structure_free(is);
}

// A station cannot be waited for: there is nothing before it plays.
static void changed(void *data, int answer) {
    Sound *s = data;
    pthread_mutex_lock(&s->lock);
    if (answer == 3 && !s->live) { s->live = 1; if (!s->closed) blood_glib_after(0, s->bell); }
    pthread_mutex_unlock(&s->lock);
}

static void gone(void *data) {
    Sound *s = data;
    pthread_mutex_destroy(&s->lock);
    free(s);
}

Sound *blood_sound_open(const char *place, int32_t music, uint64_t bell) {
    Sound *s = calloc(1, sizeof *s);
    pthread_mutex_init(&s->lock, NULL);
    s->bell = bell;
    s->role = music ? "is,media.role=(string)music" : "is,media.role=(string)event";
    s->percent = 100;
    s->aim = -1;
    void *out = NULL;
    if (!*place) say(s->why, "There is nothing");
    else if (!has_gst()) say(s->why, "GStreamer is not installed");
    else {
        s->bin = gst.gst_element_factory_make("playbin", NULL);
        out = gst.gst_element_factory_make("autoaudiosink", NULL);
        if (!s->bin || !out) say(s->why, "The plugins of GStreamer that play sounds are not installed");
    }
    char *made = NULL;
    if (!s->why[0] && !strstr(place, "://")) {
        Problem *e = NULL;
        made = g_filename_to_uri(place, NULL, &e);
        if (e) { say(s->why, e->message); g_error_free(e); }
        else if (!g_file_test(place, 1 << 4)) say(s->why, "There is no such file");
    }
    if (s->why[0]) {
        if (s->bin) gst.gst_object_unref(s->bin);
        if (out) gst.gst_object_unref(out);
        s->bin = NULL;
        g_free(made);
        blood_glib_after(0, bell);
        return s;
    }
    g_signal_connect_data(out, "element-added", (void (*)(void))chosen, s, NULL, 0);
    // 0x12: only what is heard, and with a level of its own.
    g_object_set(s->bin, "uri", made ? made : place, "flags", 0x12, "audio-sink", out, NULL);
    g_free(made);
    void *bus = gst.gst_element_get_bus(s->bin);
    gst.gst_bus_set_sync_handler(bus, heard, s, NULL);
    s->hand = hand_to((Work){ s->bin, bus, changed, gone, s }, PAUSED);
    return s;
}

static void go(Sound *s, double to) {
    pthread_mutex_lock(&s->lock);
    s->ended = 0;
    s->seeking = 1;
    pthread_mutex_unlock(&s->lock);
    s->aim = to;
    if (!gst.gst_element_seek_simple(s->bin, TIME, 1 | 2, (int64_t)(to * SECOND))) s->seeking = 0;
}

// Nothing is asked before it is ready: what answers may still be waiting for the sound server.
static double length_of(Sound *s) {
    int64_t n = 0;
    return s->ready && !s->live && gst.gst_element_query_duration(s->bin, TIME, &n) && n > 0 ? (double)n / SECOND : 0;
}

// What follows from what was heard since the last time.
static void go_on(Sound *s) {
    pthread_mutex_lock(&s->lock);
    int ready = s->ready || s->live, ended = s->ended, waits = s->percent < 100 && !s->live, seeking = s->seeking;
    pthread_mutex_unlock(&s->lock);
    if (ended && s->wants) { s->wants = 0; hand_state(s->hand, PAUSED); }
    if (waits != s->waits) { s->waits = waits; if (s->wants) hand_state(s->hand, waits ? PAUSED : PLAYING); }
    if (ready && s->aim >= 0 && !seeking) s->aim = -1;
}

void blood_sound_play(Sound *s) {
    if (!s->bin || s->why[0]) return;
    go_on(s);
    if (s->ended) go(s, 0);
    s->wants = 1;
    if (!s->waits) hand_state(s->hand, PLAYING);
}

void blood_sound_pause(Sound *s) {
    if (!s->bin || s->why[0]) return;
    go_on(s);
    s->wants = 0;
    hand_state(s->hand, PAUSED);
}

void blood_sound_go_to(Sound *s, double seconds) {
    if (!s->bin || s->why[0] || s->live) return;
    go_on(s);
    double length = length_of(s), to = seconds < 0 ? 0 : length > 0 && seconds > length ? length : seconds;
    if (s->ready) go(s, to);
    else { s->aim = to; s->seeking = 2; }
}

void blood_sound_level(Sound *s, double level) { if (s->bin) hand_level(s->hand, level < 0 ? 0 : level > 1 ? 1 : level); }

// 0 is loading, 1 paused, 2 playing, 3 at the end, 4 broken. `out` gets where it is and how long it is, in seconds.
int32_t blood_sound_now(Sound *s, double *out, char *why, uint64_t room) {
    out[0] = out[1] = 0;
    if (s->bin && !s->why[0]) {
        // It was to go somewhere before it could.
        if (s->ready && s->seeking == 2) go(s, s->aim);
        go_on(s);
    }
    pthread_mutex_lock(&s->lock);
    int broken = s->why[0] != 0, ready = s->ready || s->live, ended = s->ended;
    if (broken) strncpy(why, s->why, room - 1);
    pthread_mutex_unlock(&s->lock);
    if (broken) return 4;
    out[1] = length_of(s);
    int64_t at = 0;
    if (s->aim >= 0) out[0] = s->aim;
    else if (ended) out[0] = out[1];
    else if (ready && gst.gst_element_query_position(s->bin, TIME, &at) && at > 0) out[0] = (double)at / SECOND;
    if (out[1] > 0 && out[0] > out[1]) out[0] = out[1];
    return !ready ? 0 : ended ? 3 : s->wants ? 2 : 1;
}

void blood_sound_close(Sound *s) {
    if (!s->bin) { gone(s); return; }
    pthread_mutex_lock(&s->lock);
    s->closed = 1;
    pthread_mutex_unlock(&s->lock);
    hand_leave(s->hand);
}
