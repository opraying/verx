# SQLite 3.55.0

`sqlite3.c` and `sqlite3.h` as they are in `sqlite-amalgamation-3550000.zip` from https://sqlite.org/download.html,
SHA3-256 `d1ae05ff834bde94ce8d795034d3727ea12fae09711b96703539ba580b824214`. Never change them: what we switch on is in
`../engine.c`. SQLite is in the public domain (https://sqlite.org/copyright.html).

A new version: `scripts/sqlite.sh 2026/sqlite-amalgamation-3550000.zip SHA3-256`, with the path and the sum from the download
page. Then the version here and in `sqlite_tests.blood`, and the tests on macOS and Linux.
