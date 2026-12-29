// What is used of GStreamer. It is looked for when the first sound is opened, so a program starts without it too.
#pragma once
#include <pthread.h>
#include <stddef.h>
#include <stdint.h>

typedef struct { uint32_t domain; int code; char *message; } Problem;
// The beginning of a `GstMessage`.
typedef struct {
    size_t type;
    int count, lock;
    unsigned flags;
    void *copy, *dispose, *free;
    unsigned number;
    void *more;
    int kind;
    uint64_t at;
    void *from;
} Message;

extern void g_free(void *);
extern void g_error_free(Problem *);
extern char *g_filename_to_uri(const char *, const char *, Problem **);
extern int g_file_test(const char *, int);
extern void g_object_set(void *, const char *, ...);
extern unsigned long g_signal_connect_data(void *, const char *, void (*)(void), void *, void *, int);
extern void *g_object_class_find_property(void *, const char *);
extern void *g_value_get_boxed(const void *);
extern double g_value_get_double(const void *);
// Rings a bell of the app, from any thread.
extern unsigned blood_glib_after(unsigned, uint64_t);

#define ALL(F) \
    F(int, gst_init_check, (int *, char ***, Problem **)) \
    F(void *, gst_parse_launch, (const char *, Problem **)) \
    F(void *, gst_element_factory_make, (const char *, const char *)) \
    F(void *, gst_element_factory_find, (const char *)) \
    F(void *, gst_bin_get_by_name, (void *, const char *)) \
    F(int, gst_element_set_state, (void *, int)) \
    F(int, gst_element_query_duration, (void *, int, int64_t *)) \
    F(int, gst_element_query_position, (void *, int, int64_t *)) \
    F(int, gst_element_seek_simple, (void *, int, int, int64_t)) \
    F(int, gst_element_send_event, (void *, void *)) \
    F(void *, gst_event_new_eos, (void)) \
    F(void *, gst_element_get_bus, (void *)) \
    F(void, gst_bus_set_sync_handler, (void *, int (*)(void *, Message *, void *), void *, void *)) \
    F(void, gst_message_parse_error, (Message *, Problem **, char **)) \
    F(void, gst_message_parse_buffering, (Message *, int *)) \
    F(const void *, gst_message_get_structure, (Message *)) \
    F(int, gst_structure_has_name, (const void *, const char *)) \
    F(const void *, gst_structure_get_value, (const void *, const char *)) \
    F(int, gst_structure_get_clock_time, (const void *, const char *, uint64_t *)) \
    F(void *, gst_structure_from_string, (const char *, char **)) \
    F(void, gst_structure_free, (void *)) \
    F(void, gst_mini_object_unref, (void *)) \
    F(void, gst_object_unref, (void *))

#define FIELD(R, name, args) R (*name) args;
extern struct Gst { ALL(FIELD) } gst;
int has_gst(void);

#define SECOND 1e9
#define TIME 3
enum { STOPPED = 1, PAUSED = 3, PLAYING = 4 };
enum { OVER = 1 << 0, BROKEN = 1 << 1, WARNING = 1 << 2, BUFFERING = 1 << 5, OF_ELEMENT = 1 << 15, READY = 1 << 21 };

#define ROOM 300
// The words of an error, for the user.
void say(char *why, const char *text);
void say_error(char *why, Message *m);

// To change its state, something of GStreamer may have to wait for the sound server, and for long if that does not answer. So a thread does
// that, and the window only says what it wants.
typedef struct {
    // Its own from now on.
    void *line, *bus;
    // Both are called on the thread. `changed` gets what GStreamer answered; may be NULL.
    void (*changed)(void *data, int answer);
    void (*gone)(void *data);
    void *data;
} Work;
typedef struct Hand Hand;
Hand *hand_to(Work work, int state);
void hand_state(Hand *h, int state);
void hand_level(Hand *h, double level);
// Has it play, and sends the end through it.
void hand_finish(Hand *h);
// Takes it down. Afterwards `gone` is called, and `h` is no more.
void hand_leave(Hand *h);
