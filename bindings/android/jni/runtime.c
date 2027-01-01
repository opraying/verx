// What Blood cannot write of JNI: the way into the library, functions that Java can call, and the closure that hears of
// everything. Android has one of these processes per app, and one main thread in it, whose loop is Java's.
// Tests of what needs no Android run on the machine that builds.
#ifdef __ANDROID__
#include <android/api-level.h>
#include <android/log.h>
#include <dlfcn.h>
#include <jni.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <unistd.h>
#include <time.h>

#define HIDDEN __attribute__((visibility("hidden")))
#define J(e, f, ...) (*(e))->f((e), ##__VA_ARGS__)

static JavaVM *vm;
static jobject loader, application, handler;
// "Blood", the class that has the natives which all others need.
static jclass runner;
static jfieldID runner_token;
static jmethodID runner_new;

// Every thread that asks has an environment, until it ends.

static pthread_key_t attached;
static void detach(void *unused) { (void)unused; (*vm)->DetachCurrentThread(vm); }
static JNIEnv *env(void) {
    JNIEnv *e = NULL;
    if ((*vm)->GetEnv(vm, (void **)&e, JNI_VERSION_1_6) == JNI_OK) return e;
    if ((*vm)->AttachCurrentThread(vm, &e, NULL) != JNI_OK) __android_log_assert(NULL, "blood", "this thread cannot use Java");
    pthread_setspecific(attached, e);
    return e;
}

static jmethodID method(JNIEnv *e, jclass c, const char *name, const char *signature) { return J(e, GetMethodID, c, name, signature); }
static jmethodID static_method(JNIEnv *e, jclass c, const char *name, const char *signature) { return J(e, GetStaticMethodID, c, name, signature); }

// What the program writes goes to the system's log, line by line.

static pthread_t reader;
static int reading;
static char *trap;
static void *forward(void *from) {
    FILE *f = fdopen((int)(intptr_t)from, "r");
    char *line = NULL;
    size_t room = 0;
    for (ssize_t n; (n = getline(&line, &room, f)) > 0;) {
        if (line[n - 1] == '\n') line[n - 1] = 0;
        if (!trap && !strncmp(line, "blood trap:", 11)) trap = strdup(line);
        __android_log_write(ANDROID_LOG_INFO, "blood", line);
    }
    return NULL;
}
static void forward_all(void) {
    int ends[2];
    if (pipe(ends) || pthread_create(&reader, NULL, forward, (void *)(intptr_t)ends[0])) return;
    dup2(ends[1], 1);
    dup2(ends[1], 2);
    close(ends[1]);
    reading = 1;
}

// A program of Blood's that cannot go on says why, and calls this. An app that just ends is started again by Android, for
// ever; one that fails is not, and the report has the reason. This one is found before that of the system.
__attribute__((weak)) void blood_ending_waits(void);
HIDDEN __attribute__((noreturn)) void _exit(int status) {
    // Of `core/ending`, if the app has it: what is being saved is saved first.
    if (status == 101 && blood_ending_waits) blood_ending_waits();
    if (reading) {
        // The end of what there is to read.
        close(1);
        close(2);
        pthread_join(reader, NULL);
    }
    if (status || trap) __android_log_assert(NULL, "blood", "%s", trap ? trap : "the program ended itself");
    syscall(SYS_exit_group, 0);
    __builtin_unreachable();
}

static void fail(JNIEnv *e, const char *class, const char *what) { jclass c = J(e, FindClass, class); J(e, ThrowNew, c, what); }

// References. What Blood owns are global ones: they are good on every thread, and after the call that gave them.

static jobject global(JNIEnv *e, jobject local) {
    if (!local) return NULL;
    jobject out = J(e, NewGlobalRef, local);
    J(e, DeleteLocalRef, local);
    return out;
}
HIDDEN jobject blood_jni_retain(jobject o) { return J(env(), NewGlobalRef, o); }
HIDDEN void blood_jni_release(jobject o) { J(env(), DeleteGlobalRef, o); }
HIDDEN void blood_jni_drop(jobject o) { J(env(), DeleteLocalRef, o); }
HIDDEN int32_t blood_jni_same(jobject a, jobject b) { return J(env(), IsSameObject, a, b); }
HIDDEN int32_t blood_jni_is_a(jobject o, jclass c) { return J(env(), IsInstanceOf, o, c); }

// What Java threw. It is kept for whoever made the call, since hardly anything may be done while it is on its way.

static _Thread_local jthrowable thrown;
static int caught(JNIEnv *e) {
    jthrowable t = J(e, ExceptionOccurred);
    if (!t) return 0;
    J(e, ExceptionClear);
    if (thrown) J(e, DeleteGlobalRef, thrown);
    thrown = global(e, t);
    return 1;
}
HIDDEN jobject blood_jni_thrown(void) { jobject t = thrown; thrown = NULL; return t; }

// Ends the app as Java does for what nobody catches, with the whole trace in the report.
static void die_of(JNIEnv *e, jthrowable t) {
    jclass threads = J(e, FindClass, "java/lang/Thread"), handlers = J(e, FindClass, "java/lang/Thread$UncaughtExceptionHandler");
    jobject thread = J(e, CallStaticObjectMethod, threads, static_method(e, threads, "currentThread", "()Ljava/lang/Thread;"));
    jobject h = J(e, CallObjectMethod, thread, method(e, threads, "getUncaughtExceptionHandler", "()Ljava/lang/Thread$UncaughtExceptionHandler;"));
    J(e, CallVoidMethod, h, method(e, handlers, "uncaughtException", "(Ljava/lang/Thread;Ljava/lang/Throwable;)V"), thread, t);
    __android_log_assert(NULL, "blood", "an exception that nobody caught");
}

// Text. Java's is UTF-16, and what JNI calls UTF-8 is not: it has other bytes for an emoji.

// The text is there until "blood_jni_drop", or until the function that Java called is over.
HIDDEN jobject blood_jni_text(const uint8_t *p, size_t n) {
    JNIEnv *e = env();
    jchar *out = malloc((n + 1) * sizeof(jchar));
    size_t k = 0;
    // It is Blood's, so it is well-formed.
    for (size_t i = 0; i < n;) {
        uint32_t c = p[i++];
        int more = c >= 0xf0 ? 3 : c >= 0xe0 ? 2 : c >= 0xc0 ? 1 : 0;
        if (more) c &= 0x3f >> more;
        while (more--) c = c << 6 | (p[i++] & 0x3f);
        if (c >= 0x10000) { c -= 0x10000; out[k++] = 0xd800 | c >> 10; out[k++] = 0xdc00 | (c & 0x3ff); }
        else out[k++] = c;
    }
    jobject s = J(e, NewString, out, (jsize)k);
    free(out);
    return s;
}

// Writes the text as UTF-8 if there is a place for it. How many bytes it has.
static size_t utf8(const jchar *s, size_t n, uint8_t *out) {
    size_t k = 0;
    for (size_t i = 0; i < n; i++) {
        uint32_t c = s[i];
        if (c >= 0xd800 && c < 0xdc00 && i + 1 < n && s[i + 1] >= 0xdc00 && s[i + 1] < 0xe000) c = 0x10000 + ((c - 0xd800) << 10) + (s[++i] - 0xdc00);
        else if (c >= 0xd800 && c < 0xe000) c = 0xfffd;
        uint8_t b[4];
        int m;
        if (c < 0x80) { b[0] = c; m = 1; }
        else if (c < 0x800) { b[0] = 0xc0 | c >> 6; b[1] = 0x80 | (c & 0x3f); m = 2; }
        else if (c < 0x10000) { b[0] = 0xe0 | c >> 12; b[1] = 0x80 | (c >> 6 & 0x3f); b[2] = 0x80 | (c & 0x3f); m = 3; }
        else { b[0] = 0xf0 | c >> 18; b[1] = 0x80 | (c >> 12 & 0x3f); b[2] = 0x80 | (c >> 6 & 0x3f); b[3] = 0x80 | (c & 0x3f); m = 4; }
        if (out) memcpy(out + k, b, m);
        k += m;
    }
    return k;
}
HIDDEN uint64_t blood_jni_text_len(jstring s) {
    JNIEnv *e = env();
    const jchar *p = J(e, GetStringChars, s, NULL);
    uint64_t n = utf8(p, J(e, GetStringLength, s), NULL);
    J(e, ReleaseStringChars, s, p);
    return n;
}
HIDDEN void blood_jni_text_read(jstring s, uint8_t *out, size_t room) {
    JNIEnv *e = env();
    const jchar *p = J(e, GetStringChars, s, NULL);
    size_t n = J(e, GetStringLength, s);
    if (utf8(p, n, NULL) <= room) utf8(p, n, out);
    J(e, ReleaseStringChars, s, p);
}

// Calls. A signature says what comes back, by the letter after its bracket.

typedef enum { VIRTUAL, STATIC, NONVIRTUAL, CONSTRUCTOR, GET, STATIC_GET, SET, STATIC_SET, UNWANTED = 16, SURE = 32 } How;

static char gives(const char *signature) { char c = strrchr(signature, ')')[1]; return c == '[' ? 'L' : c; }

static uint64_t call(JNIEnv *e, How how, jobject o, jclass c, jmethodID m, char type, const jvalue *args) {
    jvalue r = {.j = 0};
#define EACH(letter, field, Name)                                                       \
    case letter:                                                                        \
        if (how == VIRTUAL) r.field = J(e, Call##Name##MethodA, o, m, args);            \
        else if (how == STATIC) r.field = J(e, CallStatic##Name##MethodA, c, m, args);  \
        else r.field = J(e, CallNonvirtual##Name##MethodA, o, c, m, args);              \
        break;
#define WHOLE(letter, Name)                                                             \
    case letter:                                                                        \
        if (how == VIRTUAL) r.j = J(e, Call##Name##MethodA, o, m, args);                \
        else if (how == STATIC) r.j = J(e, CallStatic##Name##MethodA, c, m, args);      \
        else r.j = J(e, CallNonvirtual##Name##MethodA, o, c, m, args);                  \
        break;
    if (how == CONSTRUCTOR) { r.l = J(e, NewObjectA, c, m, args); return (uint64_t)r.j; }
    switch (type) {
        EACH('L', l, Object) EACH('F', f, Float) EACH('D', d, Double)
        WHOLE('Z', Boolean) WHOLE('B', Byte) WHOLE('C', Char) WHOLE('S', Short) WHOLE('I', Int) WHOLE('J', Long)
        default:
            if (how == VIRTUAL) J(e, CallVoidMethodA, o, m, args);
            else if (how == STATIC) J(e, CallStaticVoidMethodA, c, m, args);
            else J(e, CallNonvirtualVoidMethodA, o, c, m, args);
    }
    return (uint64_t)r.j;
}

// An object that comes back is the caller's, as a global reference. Whether Java threw, "blood_jni_thrown" tells.
HIDDEN uint64_t blood_jni_call(int32_t kind, jobject o, jclass c, const char *name, const char *signature, const jvalue *args, size_t n) {
    (void)n;
    How how = kind & 15;
    JNIEnv *e = env();
    jclass of = c ? c : J(e, GetObjectClass, o);
    jmethodID m = how == STATIC ? J(e, GetStaticMethodID, of, name, signature) : method(e, of, name, signature);
    uint64_t r = 0;
    char type = how == CONSTRUCTOR ? 'L' : gives(signature);
    if (m) r = call(e, how, o, of, m, type, args);
    if (!c) J(e, DeleteLocalRef, of);
    if (caught(e)) return 0;
    if (type != 'L') return r;
    if (!(kind & UNWANTED)) return (uint64_t)global(e, (jobject)r);
    J(e, DeleteLocalRef, (jobject)r);
    return 0;
}

// Java sees the bytes as a `java.nio.ByteBuffer` for as long as the call takes.
HIDDEN void blood_jni_lend(jobject o, const char *name, const char *signature, const uint8_t *p, size_t n) {
    JNIEnv *e = env();
    jobject room = J(e, NewDirectByteBuffer, (void *)p, (jlong)n);
    if (caught(e) || !room) return;
    jvalue arg = {.l = room};
    blood_jni_call(VIRTUAL | UNWANTED, o, NULL, name, signature, &arg, 1);
    J(e, DeleteLocalRef, room);
}

HIDDEN uint64_t blood_jni_get(jobject o, jclass c, const char *name, const char *type) {
    JNIEnv *e = env();
    jclass of = c ? c : J(e, GetObjectClass, o);
    jfieldID f = c ? J(e, GetStaticFieldID, of, name, type) : J(e, GetFieldID, of, name, type);
    jvalue r = {.j = 0};
#define FIELD(letter, field, Name) case letter: r.field = c ? J(e, GetStatic##Name##Field, of, f) : J(e, Get##Name##Field, o, f); break;
    if (f) switch (*type) {
        FIELD('Z', j, Boolean) FIELD('B', j, Byte) FIELD('C', j, Char) FIELD('S', j, Short) FIELD('I', j, Int) FIELD('J', j, Long)
        FIELD('F', f, Float) FIELD('D', d, Double)
        default: r.l = c ? J(e, GetStaticObjectField, of, f) : J(e, GetObjectField, o, f);
    }
    if (!c) J(e, DeleteLocalRef, of);
    if (caught(e)) return 0;
    return *type == 'L' || *type == '[' ? (uint64_t)global(e, r.l) : (uint64_t)r.j;
}
// The same for the generated packages. The three texts are literals of theirs, so where they are says which they are, and
// what was found for them is kept. SURE: what Java throws ends the app, except within "attempt", where the first of it is kept
// and nothing more is called.

typedef struct { const char *owner, *name, *signature; jclass class; void *id; char type; jobject value; } Member;
static Member *members;
static uint32_t member_room, member_count;
static pthread_mutex_t member_gate = PTHREAD_MUTEX_INITIALIZER;
static _Thread_local int attempting;

static uint32_t spot(const Member *all, uint32_t room, const char *owner, const char *name, const char *signature) {
    uint64_t h = ((uint64_t)owner * 31 + (uint64_t)name) * 31 + (uint64_t)signature;
    uint32_t i = (uint32_t)((h * 0x9e3779b97f4a7c15ull) >> 40) & (room - 1);
    while (all[i].id && (all[i].name != name || all[i].signature != signature || all[i].owner != owner)) i = (i + 1) & (room - 1);
    return i;
}

HIDDEN jobject blood_jni_class(const uint8_t *name, size_t n);
static jclass class_of_owner(JNIEnv *e, const char *owner) {
    if (strncmp(owner, "blood/", 6)) return (jclass)global(e, J(e, FindClass, owner));
    char *dotted = strdup(owner);
    for (char *p = dotted; *p; p++) if (*p == '/') *p = '.';
    jclass c = blood_jni_class((const uint8_t *)dotted, strlen(dotted));
    free(dotted);
    return c;
}

// With an exception on its way if there is none.
static Member member(JNIEnv *e, How how, const char *owner, const char *name, const char *signature) {
    pthread_mutex_lock(&member_gate);
    Member m = {0};
    if (member_room) m = members[spot(members, member_room, owner, name, signature)];
    pthread_mutex_unlock(&member_gate);
    if (m.id) return m;
    m = (Member){owner, name, signature, class_of_owner(e, owner), NULL, how >= GET ? *signature : how == CONSTRUCTOR ? 'L' : gives(signature), NULL};
    if (m.type == '[') m.type = 'L';
    if (!m.class) return m;
    m.id = how == GET || how == SET ? (void *)J(e, GetFieldID, m.class, name, signature)
        : how == STATIC_GET || how == STATIC_SET ? (void *)J(e, GetStaticFieldID, m.class, name, signature)
        : how == STATIC ? (void *)static_method(e, m.class, name, signature) : (void *)method(e, m.class, name, signature);
    if (!m.id) return m;
    pthread_mutex_lock(&member_gate);
    if (member_count * 2 >= member_room) {
        uint32_t room = member_room ? member_room * 2 : 1024;
        Member *all = calloc(room, sizeof *all);
        for (uint32_t i = 0; i < member_room; i++) if (members[i].id) all[spot(all, room, members[i].owner, members[i].name, members[i].signature)] = members[i];
        free(members);
        members = all;
        member_room = room;
    }
    uint32_t i = spot(members, member_room, owner, name, signature);
    if (!members[i].id) { members[i] = m; member_count++; }
    pthread_mutex_unlock(&member_gate);
    return m;
}

static uint64_t reach(JNIEnv *e, How how, jobject o, const Member *m, const jvalue *args) {
    jvalue r = {.j = 0};
    jfieldID f = m->id;
#define REACH(letter, field, Name)                                              \
    case letter:                                                                \
        if (how == GET) r.field = J(e, Get##Name##Field, o, f);                 \
        else if (how == STATIC_GET) r.field = J(e, GetStatic##Name##Field, m->class, f); \
        else if (how == SET) J(e, Set##Name##Field, o, f, args->field);         \
        else J(e, SetStatic##Name##Field, m->class, f, args->field);            \
        break;
    switch (m->type) {
        REACH('L', l, Object) REACH('F', f, Float) REACH('D', d, Double) REACH('Z', j, Boolean) REACH('B', j, Byte)
        REACH('C', j, Char) REACH('S', j, Short) REACH('I', j, Int) REACH('J', j, Long)
    }
    return (uint64_t)r.j;
}

// Texts and arrays that were made for the next call only.
static _Thread_local jobject passing[64];
static _Thread_local int passing_count;
HIDDEN jobject blood_jni_pass(jobject local) {
    if (passing_count < 64) passing[passing_count++] = local;
    return local;
}

static uint64_t send(int32_t kind, jobject o, const char *owner, const char *name, const char *signature, const jvalue *args) {
    if (attempting && thrown) return 0;
    How how = kind & 15;
    JNIEnv *e = env();
    Member m = member(e, how, owner, name, signature);
    uint64_t r = 0;
    int of_object = how == VIRTUAL || how == NONVIRTUAL || how == GET || how == SET;
    if (m.id && of_object && !o) fail(e, "java/lang/NullPointerException", name);
    else if (m.id) r = how >= GET ? reach(e, how, o, &m, args) : call(e, how, o, m.class, m.id, m.type, args);
    if (J(e, ExceptionCheck)) {
        caught(e);
        if ((kind & SURE) && !attempting) die_of(e, thrown);
        return 0;
    }
    if (m.type != 'L') return r;
    if (!(kind & UNWANTED)) return (uint64_t)global(e, (jobject)r);
    J(e, DeleteLocalRef, (jobject)r);
    return 0;
}
HIDDEN uint64_t blood_jni_send(int32_t kind, jobject o, const char *owner, const char *name, const char *signature, const jvalue *args, size_t n) {
    (void)n;
    uint64_t r = send(kind, o, owner, name, signature, args);
    while (passing_count) J(env(), DeleteLocalRef, passing[--passing_count]);
    return r;
}
// An object that a class has a name for and that stays the same, such as one of an enum. It is never released.
HIDDEN jobject blood_jni_constant(const char *owner, const char *name, const char *type) {
    JNIEnv *e = env();
    Member m = member(e, STATIC_GET, owner, name, type);
    if (m.value) return m.value;
    m.value = (jobject)send(STATIC_GET | SURE, NULL, owner, name, type, NULL);
    if (!m.value) return NULL;
    pthread_mutex_lock(&member_gate);
    members[spot(members, member_room, owner, name, type)].value = m.value;
    pthread_mutex_unlock(&member_gate);
    return m.value;
}
HIDDEN int32_t blood_jni_is_one(jobject o, const char *class) {
    JNIEnv *e = env();
    // Every class has it, so it finds the class, which is kept.
    Member m = member(e, VIRTUAL, class, "hashCode", "()I");
    return !caught(e) && m.class && J(e, IsInstanceOf, o, m.class);
}
HIDDEN jobject blood_jni_class_object(const char *class) {
    JNIEnv *e = env();
    jclass c = class_of_owner(e, class);
    caught(e);
    return c;
}
// Whether what was thrown is kept from now on. Says how it was before.
HIDDEN int32_t blood_jni_attempt(int32_t on) { int was = attempting; attempting = on; return was; }

// Arrays, as local references. The type is the letter of what is in them.

HIDDEN jobject blood_jni_array(int32_t type, const void *from, size_t count) {
    JNIEnv *e = env();
#define ARRAY(letter, ctype, Name) case letter: { \
        jsize k = (jsize)count; \
        ctype##Array a = J(e, New##Name##Array, k); \
        if (a && k) J(e, Set##Name##ArrayRegion, a, 0, k, from); \
        return a; }
    switch (type) {
        ARRAY('Z', jboolean, Boolean) ARRAY('B', jbyte, Byte) ARRAY('C', jchar, Char) ARRAY('S', jshort, Short) ARRAY('I', jint, Int)
        ARRAY('J', jlong, Long) ARRAY('F', jfloat, Float) ARRAY('D', jdouble, Double)
    }
    return NULL;
}
HIDDEN uint64_t blood_jni_array_len(jobject a) { return a ? (uint64_t)J(env(), GetArrayLength, a) : 0; }
HIDDEN void blood_jni_array_read(jobject a, int32_t type, void *out, size_t count) {
    JNIEnv *e = env();
#define READ(letter, ctype, Name) case letter: J(e, Get##Name##ArrayRegion, a, 0, (jsize)count, out); break;
    switch (type) {
        READ('Z', jboolean, Boolean) READ('B', jbyte, Byte) READ('C', jchar, Char) READ('S', jshort, Short) READ('I', jint, Int)
        READ('J', jlong, Long) READ('F', jfloat, Float) READ('D', jdouble, Double)
    }
}
HIDDEN jobject blood_jni_objects(const char *of, const jobject *all, size_t n) {
    JNIEnv *e = env();
    jclass c = class_of_owner(e, of);
    jobjectArray a = c ? J(e, NewObjectArray, (jsize)n, c, NULL) : NULL;
    for (size_t i = 0; a && i < n; i++) J(e, SetObjectArrayElement, a, (jsize)i, all[i]);
    if (c) J(e, DeleteGlobalRef, c);
    caught(e);
    return a;
}
HIDDEN jobject blood_jni_array_at(jobject a, uint64_t i) { JNIEnv *e = env(); return global(e, J(e, GetObjectArrayElement, a, (jsize)i)); }

// The number of this system: 28 is Android 9.
HIDDEN int32_t blood_jni_level(void) { return android_get_device_api_level(); }

// Classes.

// By its name with dots, and set up. The app's own are only known to the app's loader, which finds those of Android as well.
HIDDEN jobject blood_jni_class(const uint8_t *name, size_t n) {
    JNIEnv *e = env();
    jobject text = blood_jni_text(name, n);
    jvalue args[3] = {{.l = text}, {.j = 1}, {.l = loader}};
    jclass of_class = J(e, FindClass, "java/lang/Class");
    jobject c = (jobject)blood_jni_call(STATIC, NULL, of_class, "forName", "(Ljava/lang/String;ZLjava/lang/ClassLoader;)Ljava/lang/Class;", args, 3);
    J(e, DeleteLocalRef, of_class);
    J(e, DeleteLocalRef, text);
    return c;
}

// Functions for Java to call. JNI does not say which method it calls, so each has a function to itself, all alike: it notes
// its number, and "blood_jni_dispatch" gets that with the registers.

enum { ENTRIES = 4096, MOST = 32 };
// AGREES is as NOBODY, but Android gets true and not false where the closure is busy, or says nothing.
enum { FIRST, INSTEAD, NOBODY, WAITED, AGREES };
// A class that was made when the app was packed. "heard" has a number for each method, for objects that Android made and
// which have none of their own. A method with the number 0 does what it does in the class above.
typedef struct Class { struct Class *next; char *name; jclass class, parent; jfieldID heard, state; const uint64_t *numbers; uint32_t first, count; } Class;
typedef struct { Class *of; jclass holder; jmethodID above; char *name, *types; char gives; uint8_t when; } Entry;
static Class *classes;
static Entry entries[ENTRIES];
static uint32_t entry_count;
static pthread_mutex_t gate = PTHREAD_MUTEX_INITIALIZER;

#ifdef __aarch64__
extern char blood_jni_entries[] HIDDEN;
__asm__(
    ".text\n.p2align 4\n.hidden blood_jni_entries\n.globl blood_jni_entries\nblood_jni_entries:\n"
    ".rept 4096\nadr x16, #0\nb blood_jni_enter\n.endr\n"
    ".type blood_jni_enter, %function\nblood_jni_enter:\n.cfi_startproc\n"
    "sub sp, sp, #160\n.cfi_def_cfa_offset 160\n"
    "stp x29, x30, [sp]\n.cfi_offset x29, -160\n.cfi_offset x30, -152\nmov x29, sp\n"
    "stp x0, x1, [sp, #16]\nstp x2, x3, [sp, #32]\nstp x4, x5, [sp, #48]\nstp x6, x7, [sp, #64]\n"
    "stp d0, d1, [sp, #80]\nstp d2, d3, [sp, #96]\nstp d4, d5, [sp, #112]\nstp d6, d7, [sp, #128]\n"
    "adrp x0, blood_jni_entries\nadd x0, x0, :lo12:blood_jni_entries\nsub x0, x16, x0\nlsr x0, x0, #3\n"
    "add x1, sp, #16\nadd x2, sp, #160\nbl blood_jni_dispatch\n"
    // Whichever of the two the type of the method says is looked at.
    "fmov d0, x0\nldp x29, x30, [sp]\nadd sp, sp, #160\n.cfi_def_cfa_offset 0\nret\n.cfi_endproc\n"
    ".size blood_jni_enter, .-blood_jni_enter\n");
#else
#error "Blood makes programs for Android only for arm64"
#endif

// The letters of what a method takes.
static char *letters(const char *s) {
    char *out = calloc(1, strlen(s) + 1);
    int n = 0;
    for (s++; *s && *s != ')'; s++) {
        out[n++] = *s == '[' ? 'L' : *s;
        while (*s == '[') s++;
        if (*s == 'L') while (*s != ';') s++;
    }
    return out;
}

// Interfaces may have methods with something in them, too.
static void in_interface(JNIEnv *e, jclass c, Entry *m, const char *signature) {
    jclass of_class = J(e, FindClass, "java/lang/Class");
    jobjectArray all = J(e, CallObjectMethod, c, method(e, of_class, "getInterfaces", "()[Ljava/lang/Class;"));
    for (jsize i = 0, n = J(e, GetArrayLength, all); i < n && !m->above; i++) {
        jclass face = J(e, GetObjectArrayElement, all, i);
        m->above = method(e, face, m->name, signature);
        if (J(e, ExceptionCheck)) { J(e, ExceptionClear); m->above = NULL; }
        if (m->above) m->holder = J(e, NewGlobalRef, face);
        J(e, DeleteLocalRef, face);
    }
}

// "Blood.bind": gives a class its methods, which are listed in "table" with what becomes of those above. Each class calls it
// when it is loaded.
static void bind(JNIEnv *e, jclass blood, jclass c, jstring table) {
    (void)blood;
    jclass of_class = J(e, FindClass, "java/lang/Class");
    jstring name = J(e, CallObjectMethod, c, method(e, of_class, "getName", "()Ljava/lang/String;"));
    const char *n = J(e, GetStringUTFChars, name, NULL), *lines = J(e, GetStringUTFChars, table, NULL);
    Class *new = calloc(1, sizeof *new);
    new->name = strdup(n);
    new->class = J(e, NewGlobalRef, c);
    new->parent = (jclass)global(e, J(e, GetSuperclass, c));
    new->heard = J(e, GetFieldID, c, "heard", "J");
    new->state = J(e, GetFieldID, c, "state", "J");
    for (const char *p = lines; *p; p++) new->count += *p == '\n';
    pthread_mutex_lock(&gate);
    new->first = entry_count;
    int fits = entry_count + new->count <= ENTRIES;
    if (fits) entry_count += new->count;
    pthread_mutex_unlock(&gate);
    if (!fits) { fail(e, "java/lang/IllegalStateException", "the classes of this app have more methods than Blood can answer for"); return; }
    JNINativeMethod *all = calloc(new->count + 1, sizeof *all);
    char *text = strdup(lines), *at = NULL;
    for (uint32_t i = 0; i < new->count; i++) {
        char *word = strtok_r(i ? NULL : text, " ", &at), *signature = strtok_r(NULL, " ", &at), *when = strtok_r(NULL, "\n", &at);
        Entry *m = &entries[new->first + i];
        *m = (Entry){new, new->parent, NULL, word, letters(signature), gives(signature), *when == 's' ? FIRST : *when == 'o' ? INSTEAD : *when == 'w' ? WAITED : *when == 'y' ? AGREES : NOBODY};
        if (strlen(m->types) > MOST) { fail(e, "java/lang/IllegalStateException", "a method takes more than Blood can pass on"); return; }
        if (m->when == FIRST || m->when == INSTEAD) {
            m->above = method(e, new->parent, word, signature);
            if (J(e, ExceptionCheck)) { J(e, ExceptionClear); in_interface(e, c, m, signature); }
            // An older system does not have it, and so never calls it.
            if (!m->above) m->when = NOBODY;
        }
        all[i] = (JNINativeMethod){word, signature, blood_jni_entries + (new->first + i) * 8};
    }
    if (new->count) J(e, RegisterNatives, c, all, (jint)new->count);
    free(all);
    J(e, ReleaseStringUTFChars, name, n);
    J(e, ReleaseStringUTFChars, table, lines);
    pthread_mutex_lock(&gate);
    new->next = classes;
    classes = new;
    pthread_mutex_unlock(&gate);
}

static Class *made_class(JNIEnv *e, jclass c) {
    for (Class *k = classes; k; k = k->next) if (J(e, IsSameObject, k->class, c)) return k;
    return NULL;
}

// The numbers that a program gives to methods. Programs have few different lists of them, so each is kept once, for good:
// objects point to it, and nobody has to know when the last of them is gone.
typedef struct List { struct List *next; size_t n; uint64_t numbers[]; } List;
static List *lists;
HIDDEN uint64_t blood_jni_heard(const uint64_t *numbers, size_t n) {
    pthread_mutex_lock(&gate);
    List *l = lists;
    while (l && (l->n != n || memcmp(l->numbers, numbers, n * 8))) l = l->next;
    if (!l) {
        l = calloc(1, sizeof *l + n * 8);
        l->n = n;
        memcpy(l->numbers, numbers, n * 8);
        l->next = lists;
        lists = l;
    }
    pthread_mutex_unlock(&gate);
    return (uint64_t)l->numbers;
}
// For the objects of the class that Android makes. How many methods it has, or -1 if it is none of ours.
HIDDEN int32_t blood_jni_hear_class(jclass c, uint64_t heard, size_t n) {
    Class *k = made_class(env(), c);
    if (!k) return -1;
    if (k->count == n) k->numbers = (const uint64_t *)heard;
    return (int32_t)k->count;
}
// Which of its methods has that name, or -1.
HIDDEN int32_t blood_jni_place(jclass c, const uint8_t *name, size_t n) {
    Class *k = made_class(env(), c);
    for (uint32_t i = 0; k && i < k->count; i++) {
        const char *has = entries[k->first + i].name;
        if (strlen(has) == n && !memcmp(has, name, n)) return (int32_t)i;
    }
    return -1;
}

// The closure that hears. It lives no longer than the call it is given to, so that is the call that runs the loop.

typedef struct { uint64_t bits; int32_t said; } Answer;
typedef struct { uint64_t token; jobject self; int64_t state; const char *types; const jvalue *args; uint64_t count; Answer *answer; } Signal;
typedef void (*Hear)(const Signal *);
// Another thread that waits for what the closure says. Whichever of the two is last frees it.
typedef struct { pthread_cond_t bell; Answer answer; int said, left; char gives; const uint64_t **numbers; uint32_t which; } Asked;
typedef struct Waiting { struct Waiting *next; Asked *asked; uint64_t token; jobject self; int64_t state; const char *types; uint64_t count; jvalue args[]; } Waiting;

static _Thread_local Hear hear;
static _Thread_local int busy;
static Waiting *first, **last = &first;
enum { START = ~0ull, DRAIN = ~0ull - 1, STOP = ~0ull - 2 };
// `blood_jni_turn` wants the loop to end.
static int stopped;

static void tell(const Signal *s) {
    busy = 1;
    hear(s);
    busy = 0;
}

// An object goes from one thread to the other as a global reference.
static void say(JNIEnv *e, Asked *a, Answer answer) {
    if (a->gives == 'L' && answer.bits) {
        jobject local = (jobject)answer.bits;
        answer.bits = (uint64_t)J(e, NewGlobalRef, local);
        J(e, DeleteLocalRef, local);
    }
    pthread_mutex_lock(&gate);
    int left = a->left;
    a->answer = answer;
    a->said = 1;
    if (!left) pthread_cond_signal(&a->bell);
    pthread_mutex_unlock(&gate);
    if (!left) return;
    if (a->gives == 'L' && answer.bits) J(e, DeleteGlobalRef, (jobject)answer.bits);
    free(a);
}

static void drain(void) {
    JNIEnv *e = env();
    while (hear && !busy) {
        pthread_mutex_lock(&gate);
        Waiting *w = first;
        if (w) { first = w->next; if (!first) last = &first; }
        pthread_mutex_unlock(&gate);
        if (!w) return;
        Answer answer = {0, 0};
        // It may have come before the program had said what it hears.
        if (w->asked && !w->token && *w->asked->numbers) w->token = (*w->asked->numbers)[w->asked->which];
        Signal s = {w->token, w->self, w->state, w->types, w->args, w->count, w->asked ? &answer : NULL};
        if (w->token) tell(&s);
        if (w->asked) say(e, w->asked, answer);
        if (w->self) J(e, DeleteGlobalRef, w->self);
        for (uint64_t i = 0; i < w->count; i++) if (w->types[i] == 'L' && w->args[i].l) J(e, DeleteGlobalRef, w->args[i].l);
        free(w);
    }
}

// On the main thread, after so many milliseconds.
static void post(uint64_t token, int64_t ms) {
    JNIEnv *e = env();
    jobject r = J(e, NewObject, runner, runner_new);
    J(e, SetLongField, r, runner_token, (jlong)token);
    jvalue args[2] = {{.l = r}, {.j = ms}};
    blood_jni_call(VIRTUAL, handler, NULL, "postDelayed", "(Ljava/lang/Runnable;J)Z", args, 2);
    J(e, DeleteLocalRef, r);
}
HIDDEN void blood_jni_after(uint32_t ms, uint64_t token) { post(token, ms); }
static uint64_t waking;
static void wakes(void) { post(waking, 0); }
HIDDEN void (*blood_jni_waker(uint64_t token))(void) { waking = token; return wakes; }

static void deliver(JNIEnv *e, uint64_t token, jobject self, int64_t state, const char *types, const jvalue *args, uint64_t count, Answer *answer, Asked *asked) {
    if (hear && !busy && !asked) {
        Signal s = {token, self, state, types, args, count, answer};
        tell(&s);
        drain();
        return;
    }
    // The closure is changing what is around it right now, or this is another thread: it hears of it afterwards.
    Waiting *w = calloc(1, sizeof(Waiting) + count * sizeof(jvalue));
    w->asked = asked;
    w->token = token;
    w->self = self ? J(e, NewGlobalRef, self) : NULL;
    w->state = state;
    w->types = types;
    w->count = count;
    for (uint64_t i = 0; i < count; i++) { w->args[i] = args[i]; if (types[i] == 'L' && args[i].l) w->args[i].l = J(e, NewGlobalRef, args[i].l); }
    pthread_mutex_lock(&gate);
    *last = w;
    last = &w->next;
    pthread_mutex_unlock(&gate);
    // Without a handler the loop does not run yet, and begins with these.
    if (!busy && handler) post(DRAIN, 0);
}

// From another thread: wait for what the closure says. Not for ever, as it may itself wait for whoever asks.
static uint64_t ask_over_there(JNIEnv *e, uint64_t token, const uint64_t **numbers, uint32_t which, char gives, jobject self, int64_t state, const char *types, const jvalue *args, uint64_t count) {
    Asked *a = calloc(1, sizeof(Asked));
    pthread_condattr_t steady;
    pthread_condattr_init(&steady);
    pthread_condattr_setclock(&steady, CLOCK_MONOTONIC);
    pthread_cond_init(&a->bell, &steady);
    pthread_condattr_destroy(&steady);
    a->gives = gives;
    a->numbers = numbers;
    a->which = which;
    deliver(e, token, self, state, types, args, count, NULL, a);
    struct timespec until;
    clock_gettime(CLOCK_MONOTONIC, &until);
    until.tv_sec += 10;
    pthread_mutex_lock(&gate);
    while (!a->said && pthread_cond_timedwait(&a->bell, &gate, &until) == 0) {}
    int said = a->said;
    a->left = 1;
    pthread_mutex_unlock(&gate);
    if (!said) return 0;
    Answer answer = a->answer;
    free(a);
    if (gives != 'L' || !answer.bits) return answer.bits;
    jobject local = J(e, NewLocalRef, (jobject)answer.bits);
    J(e, DeleteGlobalRef, (jobject)answer.bits);
    return (uint64_t)local;
}

static void begin(JNIEnv *e, jobject self, Class *of);

__attribute__((used)) HIDDEN uint64_t blood_jni_dispatch(uint64_t index, const uint64_t *registers, const uint64_t *stack) {
    const Entry *m = &entries[index];
    JNIEnv *e = (JNIEnv *)registers[0];
    jobject self = (jobject)registers[1];
    jvalue args[MOST];
    uint64_t count = 0;
    int whole = 2, real = 8;
    for (const char *t = m->types; *t; t++) {
        int is_real = *t == 'F' || *t == 'D';
        uint64_t v = is_real ? (real < 16 ? registers[real++] : *stack++) : whole < 8 ? registers[whole++] : *stack++;
        // The rest of a register is whatever was there.
        switch (*t) {
            case 'Z': v = (uint8_t)v; break;
            case 'B': v = (uint64_t)(int64_t)(int8_t)v; break;
            case 'C': v = (uint16_t)v; break;
            case 'S': v = (uint64_t)(int64_t)(int16_t)v; break;
            case 'I': v = (uint64_t)(int64_t)(int32_t)v; break;
            default: break;
        }
        args[count++].j = (jlong)v;
    }
    Class *of = m->of;
    const uint64_t *numbers = (const uint64_t *)J(e, GetLongField, self, of->heard);
    if (!numbers) numbers = of->numbers;
    uint64_t token = numbers ? numbers[index - of->first] : 0;
    Answer answer = {m->when == AGREES, 0};
    if (m->when == FIRST) {
        answer.bits = call(e, NONVIRTUAL, self, m->holder, m->above, m->gives, args);
        if (J(e, ExceptionCheck)) return 0;
        if (!application && !strcmp(m->name, "onCreate")) begin(e, self, of);
    }
    if (m->when == WAITED && gettid() != getpid()) return ask_over_there(e, token, &of->numbers, index - of->first, m->gives, self, J(e, GetLongField, self, of->state), m->types, args, count);
    // Nobody asked for it.
    if (!token) return m->when == INSTEAD ? call(e, NONVIRTUAL, self, m->holder, m->above, m->gives, args) : answer.bits;
    int64_t state = J(e, GetLongField, self, of->state);
    int now = hear && !busy;
    // What the class above does instead cannot be taken back later, so then the closure is not told at all.
    if (now || m->when != INSTEAD) deliver(e, token, self, state, m->types, args, count, &answer, NULL);
    if (m->when == INSTEAD && !answer.said) return call(e, NONVIRTUAL, self, m->holder, m->above, m->gives, args);
    return answer.bits;
}

// The number that an object of one of these classes keeps for the program.
HIDDEN void blood_jni_set_state(jobject o, int64_t v) {
    JNIEnv *e = env();
    jclass of = J(e, GetObjectClass, o);
    Class *k = made_class(e, of);
    if (k) J(e, SetLongField, o, k->state, v);
    J(e, DeleteLocalRef, of);
}
HIDDEN int64_t blood_jni_state(jobject o) {
    JNIEnv *e = env();
    jclass of = J(e, GetObjectClass, o);
    Class *k = made_class(e, of);
    J(e, DeleteLocalRef, of);
    return k ? J(e, GetLongField, o, k->state) : 0;
}

// What came with a signal, and what goes back.
HIDDEN int64_t blood_jni_i64_at(const Signal *s, uint64_t i) {
    if (i >= s->count || s->types[i] == 'L') return 0;
    return s->types[i] == 'F' ? (int64_t)s->args[i].f : s->types[i] == 'D' ? (int64_t)s->args[i].d : s->args[i].j;
}
HIDDEN double blood_jni_f64_at(const Signal *s, uint64_t i) {
    if (i >= s->count || s->types[i] == 'L') return 0;
    return s->types[i] == 'F' ? s->args[i].f : s->types[i] == 'D' ? s->args[i].d : (double)s->args[i].j;
}
HIDDEN jobject blood_jni_object_at(const Signal *s, uint64_t i) { return i < s->count && s->types[i] == 'L' ? s->args[i].l : NULL; }
HIDDEN void blood_jni_answer(const Signal *s, uint64_t bits) { if (s->answer) *s->answer = (Answer){bits, 1}; }
HIDDEN void blood_jni_answer_object(const Signal *s, jobject o) { if (s->answer) *s->answer = (Answer){(uint64_t)J(env(), NewLocalRef, o), 1}; }

// Java's loop never ends, and is happy to run within itself. So the program stays where it is, and what is around the
// closure with it.
HIDDEN void blood_jni_run(Hear f) {
    JNIEnv *e = env();
    Hear before = hear;
    int was_busy = busy;
    hear = f;
    busy = 0;
    drain();
    jclass c = J(e, FindClass, "android/os/Looper");
    J(e, CallStaticVoidMethod, c, static_method(e, c, "loop", "()V"));
    hear = before;
    busy = was_busy;
    // Something of Java's own failed, and nobody else will show it.
    jthrowable t = J(e, ExceptionOccurred);
    if (!t) return;
    J(e, ExceptionClear);
    die_of(e, t);
}

// Nothing ends that loop but what is thrown out of it, so for a while of it this throws.
HIDDEN void blood_jni_turn(uint32_t ms, void (*begin)(void), Hear f) {
    JNIEnv *e = env();
    Hear before = hear;
    int was_busy = busy;
    hear = f;
    busy = 0;
    begin();
    drain();
    post(STOP, ms);
    stopped = 0;
    jclass c = J(e, FindClass, "android/os/Looper");
    J(e, CallStaticVoidMethod, c, static_method(e, c, "loop", "()V"));
    J(e, DeleteLocalRef, c);
    hear = before;
    busy = was_busy;
    jthrowable t = J(e, ExceptionOccurred);
    if (!t) return;
    J(e, ExceptionClear);
    if (!stopped) die_of(e, t);
    J(e, DeleteLocalRef, t);
}

// What the GPU draws on, of a `Surface`. Only apps that draw so ask for the library, which every Android has.
static void *in_android(const char *name) {
    static void *library;
    if (!library) library = dlopen("libandroid.so", RTLD_NOW);
    return library ? dlsym(library, name) : NULL;
}
HIDDEN void *blood_jni_window(jobject surface) {
    void *(*of)(JNIEnv *, jobject) = (void *(*)(JNIEnv *, jobject))in_android("ANativeWindow_fromSurface");
    return of ? of(env(), surface) : NULL;
}
HIDDEN void blood_jni_leave_window(void *window) {
    void (*leave)(void *) = (void (*)(void *))in_android("ANativeWindow_release");
    if (leave && window) leave(window);
}

HIDDEN jobject blood_jni_application(void) { return J(env(), NewGlobalRef, application); }

// The start. The manifest names "blood.runtime.BloodApplication", which Android makes before anything else of the app but its
// content providers. The program begins right after what Android is doing then, so before the first activity.

extern int32_t app_main(void) __attribute__((weak));
extern int32_t blood_cdylib_last_trap(void) __attribute__((weak));
extern const char *blood_last_trap_msg(void) __attribute__((weak));

static void start(void) {
    if (!app_main) __android_log_assert(NULL, "blood", "the program does not export app_main");
    int32_t status = app_main();
    if (blood_cdylib_last_trap && blood_cdylib_last_trap()) __android_log_assert(NULL, "blood", "%s", blood_last_trap_msg ? blood_last_trap_msg() : "a trap");
    __android_log_print(ANDROID_LOG_WARN, "blood", "app_main is over: %d", status);
}

static void run(JNIEnv *e, jobject self) {
    uint64_t token = (uint64_t)J(e, GetLongField, self, runner_token);
    if (token == START) start();
    else if (token == DRAIN) drain();
    else if (token == STOP) {
        stopped = 1;
        jclass c = J(e, FindClass, "java/lang/RuntimeException");
        J(e, ThrowNew, c, "the program goes on");
    }
    else deliver(e, token, NULL, 0, "", NULL, 0, NULL, NULL);
}

static void begin(JNIEnv *e, jobject self, Class *of) {
    if (strcmp(of->name, "blood.runtime.BloodApplication")) __android_log_assert(NULL, "blood", "the manifest does not name blood.runtime.BloodApplication as the application, but %s came", of->name);
    application = J(e, NewGlobalRef, self);
    jclass loopers = J(e, FindClass, "android/os/Looper"), handlers = J(e, FindClass, "android/os/Handler");
    jobject looper = J(e, CallStaticObjectMethod, loopers, static_method(e, loopers, "getMainLooper", "()Landroid/os/Looper;"));
    handler = global(e, J(e, NewObject, handlers, method(e, handlers, "<init>", "(Landroid/os/Looper;)V"), looper));
    jobject r = J(e, NewObject, runner, runner_new);
    J(e, SetLongField, r, runner_token, (jlong)START);
    J(e, CallBooleanMethod, handler, method(e, handlers, "postAtFrontOfQueue", "(Ljava/lang/Runnable;)Z"), r);
}

JNIEXPORT jint JNI_OnLoad(JavaVM *java, void *reserved) {
    (void)reserved;
    vm = java;
    JNIEnv *e;
    if ((*vm)->GetEnv(vm, (void **)&e, JNI_VERSION_1_6) != JNI_OK) return JNI_ERR;
    pthread_key_create(&attached, detach);
    forward_all();

    jclass r = J(e, FindClass, "blood/runtime/Blood");
    if (!r) return JNI_ERR;
    JNINativeMethod natives[] = {{"run", "()V", run}, {"bind", "(Ljava/lang/Class;Ljava/lang/String;)V", bind}};
    if (J(e, RegisterNatives, r, natives, 2)) return JNI_ERR;
    runner = J(e, NewGlobalRef, r);
    runner_new = J(e, GetMethodID, r, "<init>", "()V");
    runner_token = J(e, GetFieldID, r, "token", "J");
    jclass of_class = J(e, FindClass, "java/lang/Class");
    loader = global(e, J(e, CallObjectMethod, r, method(e, of_class, "getClassLoader", "()Ljava/lang/ClassLoader;")));
    return JNI_VERSION_1_6;
}
#endif
