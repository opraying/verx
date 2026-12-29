// What Blood can't say itself: calls with a variable number of arguments, sums with pointers, and calling one.
#include <limits.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define SQLITE_ENABLE_PREUPDATE_HOOK 1
#if defined(_WIN32)
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#else
#include <time.h>
#endif

#include "vendor/sqlite3.h"

// Each connection is used by one thread at a time, which `Pool` sees to.
int blood_db_open(const char *path, int flags, int wait_ms, uint64_t *out) {
  sqlite3 *db = NULL;
  int rc = sqlite3_open_v2(path, &db, flags | SQLITE_OPEN_NOMUTEX | SQLITE_OPEN_EXRESCODE, NULL);
  if (rc == SQLITE_OK) rc = sqlite3_busy_timeout(db, wait_ms);
  // A file from somewhere else can't harm the program by what its schema says.
  if (rc == SQLITE_OK) rc = sqlite3_db_config(db, SQLITE_DBCONFIG_DEFENSIVE, 1, NULL);
  if (rc == SQLITE_OK) rc = sqlite3_db_config(db, SQLITE_DBCONFIG_TRUSTED_SCHEMA, 0, NULL);
  if (rc != SQLITE_OK) {
    sqlite3_close_v2(db);
    return rc;
  }
  *out = (uint64_t)(uintptr_t)db;
  return SQLITE_OK;
}

// Exactly one statement: -1 if there is none, or more than that, or a zero in the text.
int blood_db_prepare(sqlite3 *db, const char *s, size_t n, int keep, uint64_t *out) {
  if (n > INT_MAX) return SQLITE_TOOBIG;
  if (n && memchr(s, 0, n)) return -1;
  sqlite3_stmt *first = NULL, *more = NULL;
  const char *rest = NULL;
  int rc = sqlite3_prepare_v3(db, n ? s : "", (int)n, keep ? SQLITE_PREPARE_PERSISTENT : 0, &first, &rest);
  if (rc != SQLITE_OK) return rc;
  if (first && rest < s + n && sqlite3_prepare_v3(db, rest, (int)(s + n - rest), 0, &more, NULL) == SQLITE_OK && !more) rest = s + n;
  sqlite3_finalize(more);
  if (!first || rest < s + n) {
    sqlite3_finalize(first);
    return -1;
  }
  *out = (uint64_t)(uintptr_t)first;
  return SQLITE_OK;
}

// Text or bytes of a column. `sqlite3_column_bytes` says before how many there are.
void blood_db_bytes(sqlite3_stmt *row, int column, unsigned char *into, size_t size) {
  const void *from = sqlite3_column_blob(row, column);
  if (from && size) memcpy(into, from, size);
}

// `plugin` is the address of a function like `sqlite3_vec_init`.
int blood_db_add(sqlite3 *db, uint64_t plugin) {
  typedef int (*Init)(sqlite3 *, char **, const void *);
  char *why = NULL;
  int rc = ((Init)(uintptr_t)plugin)(db, &why, NULL);
  sqlite3_free(why);
  return rc & 255;
}
// What a connection changed since it was asked last, and which tables its statements read. It is only written down here, and Blood asks for it when the
// statement is over.
//
// The hook that comes before a change, and not `sqlite3_update_hook`: that one is silent about tables WITHOUT ROWID, about rows that a REPLACE pushes out, and
// about a DELETE of a whole table.
enum { MOST_TABLES = 64, MOST_ROWS = 256 };
typedef struct {
  char *name;
  int all, count;
  sqlite3_int64 rows[MOST_ROWS];
} Touched;
typedef struct {
  sqlite3 *db;
  Touched *tables[MOST_TABLES];
  int count, everything, commits;
  sqlite3_stmt *schema;
  sqlite3_int64 version;
  int listens, asks, confined;
  char *read[MOST_TABLES];
  int reads;
} Follow;

static void forget_changes(Follow *f) {
  for (int i = 0; i < f->count; i++) {
    sqlite3_free(f->tables[i]->name);
    sqlite3_free(f->tables[i]);
  }
  f->count = f->everything = 0;
}
static Touched *touched(Follow *f, const char *name, size_t n) {
  for (int i = f->count - 1; i >= 0; i--)
    if (!strncmp(f->tables[i]->name, name, n) && !f->tables[i]->name[n]) return f->tables[i];
  Touched *t = f->count < MOST_TABLES ? sqlite3_malloc(sizeof *t) : NULL;
  char *own = t ? sqlite3_mprintf("%.*s", (int)n, name) : NULL;
  if (!own) {
    sqlite3_free(t);
    f->everything = 1;
    return NULL;
  }
  t->name = own;
  t->all = t->count = 0;
  return f->tables[f->count++] = t;
}
static void add_row(Touched *t, sqlite3_int64 row) {
  if (t->all) return;
  for (int i = t->count - 1; i >= 0; i--)
    if (t->rows[i] == row) return;
  if (t->count == MOST_ROWS) t->all = 1;
  else t->rows[t->count++] = row;
}
static void on_change(void *with, sqlite3 *db, int op, const char *place, const char *table, sqlite3_int64 was, sqlite3_int64 is) {
  (void)db, (void)place;
  Follow *f = with;
  if (f->everything) return;
  size_t n = strlen(table);
  Touched *t = touched(f, table, n);
  if (!t) return;
  if (op != SQLITE_INSERT) add_row(t, was);
  if (op != SQLITE_DELETE) add_row(t, is);
  // A table for searching keeps its rows in others, and only these are told.
  static const char *const PARTS[] = {"_content", "_data", "_idx", "_docsize", "_config", "_node", "_parent", "_rowid"};
  for (size_t i = 0; i < sizeof PARTS / sizeof *PARTS; i++) {
    size_t m = strlen(PARTS[i]);
    if (n > m && !strcmp(table + n - m, PARTS[i])) {
      if ((t = touched(f, table, n - m))) t->all = 1;
      break;
    }
  }
}
static void on_rollback(void *with) { forget_changes(with); }
// It comes before the commit, which may still fail: it only says that it is worth a look.
static int on_commit(void *with) {
  ((Follow *)with)->commits++;
  return 0;
}
static int blood_db_may(void *with, int what, const char *a, const char *b, const char *file, const char *from);
// A connection has only one that is asked, so this one passes on what `blood_db_confine` forbids.
static int on_ask(void *with, int what, const char *table, const char *column, const char *place, const char *by) {
  Follow *f = with;
  if (f->confined && blood_db_may(NULL, what, table, column, place, by) != SQLITE_OK) return SQLITE_DENY;
  if (what != SQLITE_READ || !table || !f->listens) return SQLITE_OK;
  for (int i = 0; i < f->reads; i++)
    if (!strcmp(f->read[i], table)) return SQLITE_OK;
  if (f->reads < MOST_TABLES && (f->read[f->reads] = sqlite3_mprintf("%s", table))) f->reads++;
  return SQLITE_OK;
}
static sqlite3_int64 schema_version(Follow *f) {
  sqlite3_int64 v = sqlite3_step(f->schema) == SQLITE_ROW ? sqlite3_column_int64(f->schema, 0) : -1;
  sqlite3_reset(f->schema);
  return v;
}

int blood_db_follow(sqlite3 *db, int changes, int reads, uint64_t *out) {
  Follow *f = calloc(1, sizeof *f);
  if (!f) return SQLITE_NOMEM;
  f->db = db;
  if (changes) {
    int rc = sqlite3_prepare_v3(db, "pragma schema_version", -1, SQLITE_PREPARE_PERSISTENT, &f->schema, NULL);
    if (rc != SQLITE_OK) {
      free(f);
      return rc;
    }
    f->version = schema_version(f);
    sqlite3_preupdate_hook(db, on_change, f);
    sqlite3_rollback_hook(db, on_rollback, f);
    sqlite3_commit_hook(db, on_commit, f);
  }
  f->asks = reads;
  if (reads) sqlite3_set_authorizer(db, on_ask, f);
  *out = (uint64_t)(uintptr_t)f;
  return SQLITE_OK;
}
// Before the connection is closed.
void blood_db_unfollow(Follow *f) {
  sqlite3_preupdate_hook(f->db, NULL, NULL);
  sqlite3_rollback_hook(f->db, NULL, NULL);
  sqlite3_commit_hook(f->db, NULL, NULL);
  sqlite3_set_authorizer(f->db, NULL, NULL);
  sqlite3_finalize(f->schema);
  forget_changes(f);
  for (int i = 0; i < f->reads; i++) sqlite3_free(f->read[i]);
  free(f);
}
// Only when no transaction is open. What is still written down was committed then, as a rollback has crossed it out. How many tables, or -1 for everything:
// after a script, of which one part may be committed and another not, and when tables were made or dropped.
int blood_db_news(Follow *f, int script) {
  if (!f->commits) return 0;
  f->commits = 0;
  sqlite3_int64 v = schema_version(f);
  if (script || v != f->version) f->everything = 1;
  f->version = v;
  if (f->everything) return -1;
  for (int i = 0; i < f->count; i++) {
    Touched *t = f->tables[i];
    // Without rowid the numbers mean nothing.
    if (!t->all && sqlite3_table_column_metadata(f->db, NULL, t->name, "rowid", NULL, NULL, NULL, NULL, NULL) != SQLITE_OK) t->all = 1;
  }
  return f->count;
}
const char *blood_db_news_table(Follow *f, int at) { return f->tables[at]->name; }
// How many rows, or -1 for all of them.
int blood_db_news_count(Follow *f, int at) { return f->tables[at]->all ? -1 : f->tables[at]->count; }
int64_t blood_db_news_row(Follow *f, int at, int row) { return f->tables[at]->rows[row]; }
void blood_db_news_over(Follow *f) { forget_changes(f); }
// Whether to write down what is read from now on. How many there are.
int blood_db_reads(Follow *f, int listens) {
  f->listens = listens;
  return f->reads;
}
const char *blood_db_reads_table(Follow *f, int at) { return f->read[at]; }
void blood_db_reads_over(Follow *f) {
  while (f->reads) sqlite3_free(f->read[--f->reads]);
}

// Milliseconds that only go forward.
static int64_t blood_db_now(void) {
#if defined(_WIN32)
  return (int64_t)GetTickCount64();
#else
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return (int64_t)t.tv_sec * 1000 + t.tv_nsec / 1000000;
#endif
}

// For statements that are not the app's. SQLite asks this when it makes one ready, also for those that `vacuum` makes for itself.
static int blood_db_may(void *with, int what, const char *a, const char *b, const char *file, const char *from) {
  (void)with, (void)b, (void)file, (void)from;
  // Without a name it is a file that nobody else sees and that goes by itself: a plain `vacuum` needs one. NULL: the name is only known later.
  if (what == SQLITE_ATTACH) return a && !*a ? SQLITE_OK : SQLITE_DENY;
  if (what == SQLITE_PRAGMA && a) {
    // These hold for the whole program.
    static const char *const no[] = {"hard_heap_limit", "soft_heap_limit", "temp_store_directory", "data_store_directory"};
    for (size_t i = 0; i < sizeof no / sizeof *no; i++) if (sqlite3_stricmp(a, no[i]) == 0) return SQLITE_DENY;
  }
  return SQLITE_OK;
}
void blood_db_confine(sqlite3 *db, Follow *f) {
  // Far above what programs write, and far below what SQLite would take: see "Defense Against The Dark Arts" at sqlite.org.
  static const int most[][2] = {
      {SQLITE_LIMIT_LENGTH, 64 << 20}, {SQLITE_LIMIT_SQL_LENGTH, 1 << 20}, {SQLITE_LIMIT_COLUMN, 1000}, {SQLITE_LIMIT_EXPR_DEPTH, 200},
      {SQLITE_LIMIT_COMPOUND_SELECT, 100}, {SQLITE_LIMIT_VDBE_OP, 1000000}, {SQLITE_LIMIT_LIKE_PATTERN_LENGTH, 1000}, {SQLITE_LIMIT_TRIGGER_DEPTH, 50},
      {SQLITE_LIMIT_WORKER_THREADS, 0}};
  for (size_t i = 0; i < sizeof most / sizeof *most; i++) sqlite3_limit(db, most[i][0], most[i][1]);
  if (f && f->asks) f->confined = 1;
  else sqlite3_set_authorizer(db, blood_db_may, NULL);
}

// In sqlite.blood: whether the job on this thread was told to stop.
extern int32_t blood_db_stopped(void);
static int blood_db_late(void *until) { return blood_db_stopped() || blood_db_now() >= *(int64_t *)until; }
// What runs on it from now on has so long, or until its job is told to stop. It is asked every few thousand steps, which takes microseconds.
int blood_db_give(sqlite3 *db, int64_t ms) {
  int64_t *until = sqlite3_get_clientdata(db, "blood_until");
  if (!until) {
    until = sqlite3_malloc(sizeof *until);
    if (!until) return SQLITE_NOMEM;
    int rc = sqlite3_set_clientdata(db, "blood_until", until, sqlite3_free);
    if (rc != SQLITE_OK) return rc;
    sqlite3_progress_handler(db, 4000, blood_db_late, until);
  }
  *until = blood_db_now() + ms;
  return SQLITE_OK;
}
