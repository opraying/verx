# guest_sqlite: a real SQLite engine inside the guest

The third MVP step: the standard library's pure-Blood SQLite (`bsqlite`,
via its low-level handle ABI `c_bs_open_image/exec/prepare/bind/step/
column/export_image`) runs *inside* the guest module. The host never sees
SQL. It sees UI ops, one declared HTTP command shape, and — when the
database changes — a whole-database image to store.

```sh
# from the root (needs wasm-ld 23)
BLOOD_WASM_LD=/opt/homebrew/opt/lld@23/bin/wasm-ld \
  blood build guest_sqlite --cdylib --target wasm32-unknown-unknown \
  -o probes/guest_sqlite/web/guest.wasm        # ~6.9 MB, zero imports

python3 -m http.server 8768 --bind 127.0.0.1 --directory probes/guest_sqlite/web
node probes/guest_sqlite/web/node-host.mjs probes/guest_sqlite/web/guest.wasm
```

Verified, both hosts: seed rows queryable, bind-insert, `ALTER TABLE …
ADD COLUMN` + `UPDATE` migration, HTTP POST round trip (201 + echo body),
and a restart where a brand-new guest instance is handed the saved image
and finds every row — migration tag included.

## What actually crosses the boundary

| direction | content | shape at the boundary |
|---|---|---|
| guest → host, per frame | UI ops | text lines (same protocol as `guest_tasks`) |
| guest → host, on demand | HTTP request | `!http` + hex(method, url, body, headers) |
| guest → host, on DB change | whole DB image | `!saveimg` + hex(8 KiB image for 3 rows) |
| host → guest, per event | press/edit/… | `(node, kind, num, text)` |
| host → guest, answers | HTTP result | tag 4, text `"<status>\n<body>"` |
| host → guest, at startup | saved image | kind 20, text = hex(image); kind 21 loads rows |

That is the whole surface. SQL text, bind parameters, row cells and the
SQLite file format never cross: rows become ordinary UI text props after
the guest has queried its own database. The database file is the
persistence unit — the host stores bytes it cannot interpret, the guest
owns schema, dialect, queries and migrations.

Two consequences worth noting:

- **Result sets are free.** A 3,000-row query costs nothing at the
  boundary except the UI text the guest chooses to show. The expensive
  direction (engine in host, rows marshalled per query) is the one this
  architecture avoids by construction.
- **The image is the sync unit.** 8 KiB for a 3-row database (page size
  512 in the private volume). Bigger databases mean bigger checkpoints;
  a production cut should chunk the image (or move it over a byte
  channel) instead of one hex line. Hex also doubles size — a binary
  encoding is the obvious next step for the wire format generally.

## Why this helps the OTA question

The store-facing surface is the *host*, and it does not change when the
guest does:

- The guest has **zero imports**. It cannot call AppKit, UIKit or any
  native API beyond the versioned op/event/command protocol agreed with
  the shell at build time. An updated guest can only produce different
  op sequences — create this view here instead of there, query a
  different table, migrate a schema — never new native calls.
- The shell's own Blood code (materializer, capability providers) is
  compiled into the shipped binary as usual; only its reachable binding
  calls exist in the artifact (auditable in the symbol table), and the
  guest cannot widen that reach.
- So a guest update is, from the reviewer's chair, the same native app
  presenting different content/layout and running different queries —
  the interpreted-code category stores already accept, provided the
  update doesn't change the app's fundamental purpose. Channels without
  store review (macOS direct distribution, web) don't even have that
  constraint; there the guest is simply one more artifact to ship.

The boundary that must stay versioned is ours: op protocol + command
kinds + ABI version handshake (`guest_abi_version`). A shell that
refuses an unknown ABI and falls back to its bundled guest is the whole
safety story — the same shape as `ui.web`'s `ABI_VERSION` check.

## Still open

- Persistence is whole-image; no incremental sync, no multi-process
  sharing (a second process cannot open the guest's volume — it would
  need the host to broker file blocks, at which point the engine/file
  split moves again).
- The clock is `Clock.Live` provided inside the guest (bsqlite stamps
  SQL dates from it); on wasm32 it behaves as the runtime's clock.
- HTTP bodies are text; binary payloads need the binary wire format.
- Same Recorder limitations as `guest_tasks` (fake measurement, text
  line protocol, op subset).
