// SQLite as it comes from sqlite.org, with what we switch on. `vendor/README.md` says which version, and how to take a new one.

// Its names stay inside of the program. On Linux a library of the system (GTK's search, for one) would otherwise find these
// functions instead of those of the SQLite it was made for.
#if defined(_WIN32)
#define SQLITE_API
#else
#define SQLITE_API __attribute__((visibility("hidden")))
#endif

// What sqlite.org recommends for a program that brings its own, "Recommended Compile-time Options".
#define SQLITE_DQS 0
#define SQLITE_DEFAULT_MEMSTATUS 0
#define SQLITE_DEFAULT_WAL_SYNCHRONOUS 1
#define SQLITE_LIKE_DOESNT_MATCH_BLOBS 1
#define SQLITE_OMIT_DEPRECATED 1
#define SQLITE_OMIT_SHARED_CACHE 1
#define SQLITE_USE_ALLOCA 1
// What refers to another row has to find it.
#define SQLITE_DEFAULT_FOREIGN_KEYS 1
// A file can't bring code along. What is to be added is compiled in, see `Plugin`.
#define SQLITE_OMIT_LOAD_EXTENSION 1

#define SQLITE_ENABLE_FTS5 1
#define SQLITE_ENABLE_RTREE 1
#define SQLITE_ENABLE_MATH_FUNCTIONS 1
// Says which row is about to change, see `Follow` in `glue.c`.
#define SQLITE_ENABLE_PREUPDATE_HOOK 1

// On iPhone, iPad and the like SQLite does not ask what kind of disk a file is on. Apple counts statfs and fstatfs as a look at the free space, and none
// of the reasons that an app may give for that is ours. SQLite asks for two things:
// - which locks a disk knows, and for those of the network others: SQLITE_ENABLE_LOCKING_STYLE. With 0 it takes those of POSIX, which it takes on the app's own
//   disk, APFS, anyway.
// - whether it is FAT, where empty files all have one number. No option leaves that out, so it hears that it is not: true for all that is in the app's own
//   folders, and not for a stick that the user opens a file on. A database there has to be copied into the app first.
#if defined(__APPLE__)
#include <TargetConditionals.h>
#if TARGET_OS_IPHONE
#define SQLITE_ENABLE_LOCKING_STYLE 0
#define HAVE_GETHOSTUUID 0
#include <string.h>
#include <sys/param.h>
#include <sys/mount.h>
static int blood_db_no_fstatfs(int fd, struct statfs *info) {
  (void)fd;
  memset(info, 0, sizeof *info);
  return 0;
}
#define fstatfs(fd, info) blood_db_no_fstatfs(fd, info)
#endif
#endif

#include "vendor/sqlite3.c"
