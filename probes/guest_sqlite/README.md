# guest_sqlite

Notes in a SQLite database that lives in the guest: the engine is the one of Blood's standard library, compiled to Wasm along with the app.
The host sees what to draw, one request over HTTP, and the whole database as bytes to keep when it has changed.

It is measured, not used: `scripts/guest.py guests` compiles it, and `probes/guest_bench` and `apps/gallery/guest_trial` run it. How an app is to
keep its data is in `docs/DATABASE.md`.
