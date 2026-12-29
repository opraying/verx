// ICU has the number of its version in the name of every function, so a program that is linked with one runs with no other. It is
// looked for when it is needed instead. What is used of it here has been the same since ICU 67, of 2020.
#include <dlfcn.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef uint16_t U;
typedef int32_t Err;

#define ALL(F) \
    F(U *, u_strFromUTF8, (U *, int32_t, int32_t *, const char *, int32_t, Err *)) \
    F(char *, u_strToUTF8, (char *, int32_t, int32_t *, const U *, int32_t, Err *)) \
    F(int32_t, uloc_forLanguageTag, (const char *, char *, int32_t, int32_t *, Err *)) \
    F(int32_t, uloc_toLanguageTag, (const char *, char *, int32_t, int8_t, Err *)) \
    F(void *, unumf_openForSkeletonAndLocale, (const U *, int32_t, const char *, Err *)) \
    F(void *, unumf_openResult, (Err *)) \
    F(void, unumf_formatDouble, (const void *, double, void *, Err *)) \
    F(int32_t, unumf_resultToString, (const void *, U *, int32_t, Err *)) \
    F(void, unumf_closeResult, (void *)) \
    F(void, unumf_close, (void *)) \
    F(void *, unum_open, (int, const U *, int32_t, const char *, void *, Err *)) \
    F(double, unum_parseDouble, (const void *, const U *, int32_t, int32_t *, Err *)) \
    F(void, unum_close, (void *)) \
    F(void *, udat_open, (int, int, const char *, const U *, int32_t, const U *, int32_t, Err *)) \
    F(int32_t, udat_format, (const void *, double, U *, int32_t, void *, Err *)) \
    F(void, udat_close, (void *)) \
    F(int32_t, ucal_getCanonicalTimeZoneID, (const U *, int32_t, U *, int32_t, int8_t *, Err *)) \
    F(void *, ureldatefmt_open, (const char *, void *, int, int, Err *)) \
    F(int32_t, ureldatefmt_format, (const void *, double, int, U *, int32_t, Err *)) \
    F(int32_t, ureldatefmt_formatNumeric, (const void *, double, int, U *, int32_t, Err *)) \
    F(void, ureldatefmt_close, (void *)) \
    F(void *, ulistfmt_open, (const char *, Err *)) \
    F(int32_t, ulistfmt_format, (const void *, const U *const *, const int32_t *, int32_t, U *, int32_t, Err *)) \
    F(void, ulistfmt_close, (void *)) \
    F(void *, uldn_open, (const char *, int, Err *)) \
    F(int32_t, uldn_localeDisplayName, (const void *, const char *, U *, int32_t, Err *)) \
    F(int32_t, uldn_regionDisplayName, (const void *, const char *, U *, int32_t, Err *)) \
    F(int32_t, uldn_scriptDisplayName, (const void *, const char *, U *, int32_t, Err *)) \
    F(void, uldn_close, (void *)) \
    F(const U *, ucurr_getName, (const U *, const char *, int, int8_t *, int32_t *, Err *)) \
    F(void *, ucol_open, (const char *, Err *)) \
    F(void, ucol_setAttribute, (void *, int, int, Err *)) \
    F(int, ucol_strcollUTF8, (const void *, const char *, int32_t, const char *, int32_t, Err *)) \
    F(void, ucol_close, (void *)) \
    F(void *, ubrk_open, (int, const char *, const U *, int32_t, Err *)) \
    F(int32_t, ubrk_first, (void *)) \
    F(int32_t, ubrk_next, (void *)) \
    F(int32_t, ubrk_getRuleStatus, (void *)) \
    F(void, ubrk_close, (void *))

#define FIELD(R, name, args) R (*name) args;
static struct { ALL(FIELD) } icu;
static int ready;
static pthread_once_t once = PTHREAD_ONCE_INIT;

static void *function(void *uc, void *i18n, const char *name, int version) {
    char full[64];
    if (version) snprintf(full, sizeof full, "%s_%d", name, version); else snprintf(full, sizeof full, "%s", name);
    void *f = dlsym(i18n, full);
    return f ? f : dlsym(uc, full);
}

static int take(int version, int mode) {
    char name[40];
    snprintf(name, sizeof name, "libicuuc.so.%d", version);
    void *uc = dlopen(name, RTLD_NOW | mode);
    if (!uc) return 0;
    snprintf(name, sizeof name, "libicui18n.so.%d", version);
    void *i18n = dlopen(name, RTLD_NOW);
    if (!i18n) return 0;
    int own = function(uc, i18n, "u_strToUTF8", version) ? version : 0, all = 1;
#define TAKE(R, name, args) if (!(icu.name = (R (*) args)function(uc, i18n, #name, own))) all = 0;
    ALL(TAKE)
    return all;
}

static void find(void) {
    // The one that GTK or WebKit has brought already, or else the newest.
    for (int v = 130; v >= 67 && !ready; v--) ready = take(v, RTLD_NOLOAD);
    for (int v = 130; v >= 67 && !ready; v--) ready = take(v, 0);
}
static int has_icu(void) { pthread_once(&once, find); return ready; }

// "de_DE.UTF-8@euro" is "de-DE". Without anything, or as programs of the machine have it, English.
static void tag_of(const char *posix, char *out, size_t room) {
    size_t n = strcspn(posix, ".@");
    int latin = strstr(posix, "@latin") != NULL;
    if (n == 0 || n > 20 || !strncmp(posix, "C", n) || !strncmp(posix, "POSIX", n)) { snprintf(out, room, "en"); return; }
    char own[24];
    memcpy(own, posix, n);
    own[n] = 0;
    char *country = strchr(own, '_');
    if (country) *country++ = 0;
    snprintf(out, room, "%s%s%s%s", own, latin ? "-Latn" : "", country ? "-" : "", country ? country : "");
}

// The one that the user has set for the numbers may be another than that for the words.
static const char *set_for(const char *what) {
    const char *all = getenv("LC_ALL"), *one = getenv(what), *lang = getenv("LANG");
    return all && *all ? all : one && *one ? one : lang ? lang : "";
}

static void place(const char *tag, const char *what, char *out, int32_t room) {
    char own[64];
    if (!*tag) { tag_of(set_for(what), own, sizeof own); tag = own; }
    Err e = 0;
    int32_t used = 0;
    icu.uloc_forLanguageTag(tag, out, room, &used, &e);
    if (e > 0 || !*out) snprintf(out, (size_t)room, "en");
}

static U *wide(const char *s, int32_t bytes, int32_t *length) {
    U *out = malloc(((size_t)bytes + 1) * sizeof(U));
    Err e = 0;
    icu.u_strFromUTF8(out, bytes + 1, length, s, bytes, &e);
    if (e > 0) *length = 0;
    return out;
}

// How many bytes it takes, also if there is less room; -1 if it went wrong.
static int64_t narrow(const U *s, int32_t length, Err e, uint8_t *out, uint64_t room) {
    if (e > 0) return -1;
    Err f = 0;
    int32_t n = 0;
    icu.u_strToUTF8((char *)out, (int32_t)room, &n, s, length, &f);
    return f > 0 && f != 15 ? -1 : n;
}

#define ROOM 1024

// `style` is 0 for a number, 1 for money, 2 for percent. -1 for `least` or `most` is what is usual.
int64_t blood_icu_number(double x, const char *tag, int32_t style, const char *currency, int32_t groups, int32_t least, int32_t most, uint8_t *out, uint64_t room) {
    if (!has_icu()) return -2;
    char skeleton[200], loc[160], places[80] = "";
    if (style != 1 || least >= 0 || most >= 0) {
        int a = least >= 0 ? least : 0, b = most >= 0 ? most : style == 0 ? 3 : style == 1 ? 2 : 0;
        if (style == 1 && least < 0) a = most >= 0 && most < 2 ? most : 2;
        if (b < a) b = a;
        if (b > 20) b = 20;
        if (a > 20) a = 20;
        char *p = places;
        if (b == 0) p += sprintf(p, "precision-integer");
        else { *p++ = '.'; for (int i = 0; i < a; i++) *p++ = '0'; for (int i = a; i < b; i++) *p++ = '#'; *p = 0; }
    }
    snprintf(skeleton, sizeof skeleton, "%s%.3s %s rounding-mode-half-up%s", style == 1 ? "currency/" : style == 2 ? "percent scale/100" : "", style == 1 ? currency : "", places, groups ? "" : " group-off");
    place(tag, style == 1 ? "LC_MONETARY" : "LC_NUMERIC", loc, sizeof loc);
    int32_t n;
    U *s = wide(skeleton, (int32_t)strlen(skeleton), &n), text[ROOM];
    Err e = 0;
    void *f = icu.unumf_openForSkeletonAndLocale(s, n, loc, &e);
    void *r = icu.unumf_openResult(&e);
    int32_t length = 0;
    if (e <= 0) { icu.unumf_formatDouble(f, x, r, &e); length = icu.unumf_resultToString(r, text, ROOM, &e); }
    if (r) icu.unumf_closeResult(r);
    if (f) icu.unumf_close(f);
    free(s);
    return narrow(text, length, e, out, room);
}

int32_t blood_icu_number_in(const char *text, uint64_t bytes, const char *tag, double *out) {
    if (!has_icu()) return -2;
    char loc[160];
    place(tag, "LC_NUMERIC", loc, sizeof loc);
    Err e = 0;
    void *f = icu.unum_open(1, NULL, 0, loc, NULL, &e);
    if (e > 0) return 0;
    int32_t n, at = 0;
    U *s = wide(text, (int32_t)bytes, &n);
    *out = icu.unum_parseDouble(f, s, n, &at, &e);
    icu.unum_close(f);
    free(s);
    return e <= 0 && n > 0 && at == n;
}

// The styles are those of ICU: 0 is the fullest, 3 the shortest, -1 is without.
int64_t blood_icu_date(double ms, const char *tag, int32_t day, int32_t time, const char *zone, uint8_t *out, uint64_t room) {
    if (!has_icu()) return -2;
    char loc[160];
    place(tag, "LC_TIME", loc, sizeof loc);
    int32_t n;
    U *z = wide(zone, (int32_t)strlen(zone), &n), text[ROOM];
    Err e = 0;
    int8_t system = 0;
    if (n) { icu.ucal_getCanonicalTimeZoneID(z, n, text, ROOM, &system, &e); if (e > 0) n = 0; e = 0; }
    void *f = icu.udat_open(time, day, loc, n ? z : NULL, n, NULL, 0, &e);
    int32_t length = e <= 0 ? icu.udat_format(f, ms, text, ROOM, NULL, &e) : 0;
    if (f) icu.udat_close(f);
    free(z);
    return narrow(text, length, e, out, room);
}

int64_t blood_icu_from_now(double count, int32_t unit, const char *tag, int32_t words, uint8_t *out, uint64_t room) {
    if (!has_icu()) return -2;
    char loc[160];
    place(tag, "LC_MESSAGES", loc, sizeof loc);
    Err e = 0;
    U text[ROOM];
    void *f = icu.ureldatefmt_open(loc, NULL, 0, 256, &e);
    int32_t length = e > 0 ? 0 : words ? icu.ureldatefmt_format(f, count, unit, text, ROOM, &e) : icu.ureldatefmt_formatNumeric(f, count, unit, text, ROOM, &e);
    if (f) icu.ureldatefmt_close(f);
    return narrow(text, length, e, out, room);
}

// The items stand one after the other in `text`, and `sizes` says how many bytes each has.
int64_t blood_icu_list(const char *text, const uint32_t *sizes, uint64_t count, const char *tag, uint8_t *out, uint64_t room) {
    if (!has_icu()) return -2;
    char loc[160];
    place(tag, "LC_MESSAGES", loc, sizeof loc);
    U **all = malloc((count + 1) * sizeof *all);
    int32_t *lengths = malloc((count + 1) * sizeof *lengths), total = ROOM;
    for (uint64_t i = 0; i < count; i++) { all[i] = wide(text, (int32_t)sizes[i], &lengths[i]); text += sizes[i]; total += lengths[i] + 32; }
    U *joined = malloc((size_t)total * sizeof(U));
    Err e = 0;
    void *f = icu.ulistfmt_open(loc, &e);
    int32_t length = e <= 0 ? icu.ulistfmt_format(f, (const U *const *)all, lengths, (int32_t)count, joined, total, &e) : 0;
    if (f) icu.ulistfmt_close(f);
    int64_t n = narrow(joined, length, e, out, room);
    for (uint64_t i = 0; i < count; i++) free(all[i]);
    free(all); free(lengths); free(joined);
    return n;
}

// `what` is 0 for a language, 1 a country, 2 a script, 3 a currency.
int64_t blood_icu_name(int32_t what, const char *code, const char *tag, uint8_t *out, uint64_t room) {
    if (!has_icu()) return -2;
    char loc[160], other[160];
    place(tag, "LC_MESSAGES", loc, sizeof loc);
    Err e = 0;
    U text[ROOM];
    if (what == 3) {
        int32_t n, length = 0;
        U *c = wide(code, (int32_t)strlen(code), &n);
        int8_t choice = 0;
        c[n] = 0;
        const U *name = n == 3 ? icu.ucurr_getName(c, loc, 1, &choice, &length, &e) : NULL;
        int64_t bytes = name ? narrow(name, length, e, out, room) : -1;
        free(c);
        return bytes;
    }
    void *f = icu.uldn_open(loc, 1, &e);
    int32_t length = 0;
    if (e <= 0) {
        if (what == 0) { place(code, "", other, sizeof other); length = icu.uldn_localeDisplayName(f, other, text, ROOM, &e); }
        else if (what == 1) length = icu.uldn_regionDisplayName(f, code, text, ROOM, &e);
        else length = icu.uldn_scriptDisplayName(f, code, text, ROOM, &e);
    }
    if (f) icu.uldn_close(f);
    return narrow(text, length, e, out, room);
}

// A list is put in order with many questions of one kind, so each thread keeps what it compared with last.
static pthread_key_t kept;
static pthread_once_t kept_once = PTHREAD_ONCE_INIT;
struct Kept { char tag[100]; int32_t how; void *collator; };
static void drop(void *k) { if (((struct Kept *)k)->collator) icu.ucol_close(((struct Kept *)k)->collator); free(k); }
static void keep(void) { pthread_key_create(&kept, drop); }

// `how`: 1 for numbers by what they are worth, 2 if the case is the same, 4 if accents are. 100 without ICU.
int32_t blood_icu_compare(const char *a, uint64_t a_bytes, const char *b, uint64_t b_bytes, const char *tag, int32_t how) {
    if (!has_icu()) return 100;
    pthread_once(&kept_once, keep);
    struct Kept *k = pthread_getspecific(kept);
    if (!k) { k = calloc(1, sizeof *k); pthread_setspecific(kept, k); }
    Err e = 0;
    if (!k->collator || k->how != how || strncmp(k->tag, tag, sizeof k->tag - 1)) {
        char loc[160];
        place(tag, "LC_COLLATE", loc, sizeof loc);
        if (k->collator) icu.ucol_close(k->collator);
        k->collator = icu.ucol_open(loc, &e);
        if (e > 0) { k->collator = NULL; return 100; }
        k->how = how;
        snprintf(k->tag, sizeof k->tag, "%s", tag);
        if (how & 1) icu.ucol_setAttribute(k->collator, 7, 17, &e);
        icu.ucol_setAttribute(k->collator, 5, how & 4 ? 0 : how & 2 ? 1 : 2, &e);
        if ((how & 6) == 4) icu.ucol_setAttribute(k->collator, 3, 17, &e);
        e = 0;
    }
    return icu.ucol_strcollUTF8(k->collator, a, (int32_t)a_bytes, b, (int32_t)b_bytes, &e);
}

// The words or the sentences: where each begins and ends, in bytes, two numbers each. How many there are, at most `room`; -2 without ICU.
int64_t blood_icu_parts(const char *text, uint64_t bytes, const char *tag, int32_t words, uint32_t *out, uint64_t room) {
    if (!has_icu()) return -2;
    char loc[160];
    place(tag, "LC_MESSAGES", loc, sizeof loc);
    int32_t n;
    U *s = wide(text, (int32_t)bytes, &n);
    Err e = 0;
    void *f = icu.ubrk_open(words ? 1 : 3, loc, s, n, &e);
    int64_t count = 0;
    if (e <= 0) {
        uint32_t at = 0;
        int32_t from = icu.ubrk_first(f), to;
        while ((to = icu.ubrk_next(f)) != -1) {
            uint32_t size = 0;
            // A pair of units is one letter of four bytes.
            for (int32_t i = from; i < to; i++) size += s[i] < 0x80 ? 1 : s[i] < 0x800 ? 2 : (s[i] & 0xF800) == 0xD800 ? 2 : 3;
            if ((!words || icu.ubrk_getRuleStatus(f) >= 100) && (uint64_t)count < room) { out[count * 2] = at; out[count * 2 + 1] = at + size; count++; }
            at += size;
            from = to;
        }
    }
    if (f) icu.ubrk_close(f);
    free(s);
    return count;
}

// With a comma behind each, the best one first.
int64_t blood_icu_languages(uint8_t *out, uint64_t room) {
    const char *all = getenv("LANGUAGE"), *one = set_for("LC_MESSAGES");
    char list[512], *rest = list, *next, tag[64];
    snprintf(list, sizeof list, "%s:%s", all && strncmp(one, "C", 2) ? all : "", one);
    uint64_t n = 0;
    out[0] = 0;
    while ((next = strsep(&rest, ":"))) {
        if (!*next) continue;
        tag_of(next, tag, sizeof tag);
        char with[70];
        snprintf(with, sizeof with, "%s,", tag);
        const char *old = strstr((char *)out, with);
        if ((old && (old == (char *)out || old[-1] == ',')) || n + strlen(with) + 1 > room) continue;
        memcpy(out + n, with, strlen(with) + 1);
        n += strlen(with);
    }
    return (int64_t)n;
}
