---
title: Data and the database
category: Data and servers
order: 1
description: SQLite in every app, views that follow what was written, and answers that are kept.
---
## A database

SQLite comes with the app, the same version on every system. Queries are those of Blood's own `sql`: text with values in it, which are always handed over as values.

```blood whole
namespace notes

@derive(sql.Row, Eq)
pub struct Note { id: i64, text: str }

const FIRST: str = "create table notes (id integer primary key, text text not null)"

pub fn begin() needs { sql.Db } fails { sql.Error } { let _ = sql.migrate([sql.Migration { version: 1, name: "notes", up: FIRST }])? }

pub fn add(text: str) needs { sql.Db } fails { sql.Error } { let _ = sql"insert into notes (text) values (${text})".exec()? }

pub fn all() -> Vec<Note> needs { sql.Db } fails { sql.Error } { sql"select id, text from notes order by id".query_as<Note>()? }
```

```blood whole
namespace notes

test "what is written can be read" {
    provide { database_sqlite.Engine, database_sqlite.Memory(database_sqlite.Options {}) } { provide { database.Sql } {
        begin()?
        add("tea")?
        add("it's; drop table notes")?
        assert [n.text.clone() for n in all()?] == ["tea", "it's; drop table notes"]
    } }
}
```

An app says where the file is when it starts:

```blood
provide { database_sqlite.Engine, database_sqlite.File("${folder}/notes.db", database_sqlite.Options {}) } { … }
```

- `sql.migrate` brings the tables up to date, one step after the other, and remembers which were done.
- `sql.batch()` does several statements as one, without waiting between them. It works in every place a server can run too, also on Cloudflare D1.
- Full text search, JSON and R-trees are built in. `Database.about()` says what an engine can do.
- Work with the database belongs in the background: name it as [work](/docs/app-model), and let a layer do it.

What was committed survives a crash of the app. A sudden loss of power may take the last few commits, but does not damage the file; `setup: "pragma synchronous = full"` waits for the disk each time.

## Views that follow

Nobody has to say what was changed. The database knows after each commit which rows of which tables are others now, and the model says which its queries use.

```blood
m.live.show("list", [.Table("notes")])         // any row of it
m.live.show("note 5", [.Row("notes", 5)])      // this one
```

Each query is a piece of work whose key has a number in it. When something it uses is written, the number is another one, and the query runs again. `probes/live_notes` is a small app with all of it.

> [!WARNING]
> A table that you forget to name shows old data, and nothing fails. Open the database of a test with `tells_reads: true`, and `live.forgot` lists the tables that a query read and nobody named.

## What comes from a server

[answers.Book](/api/answers) keeps what was read under its key. It is a plain value in the model, without a clock, a thread or a network of its own. It says what should be read now, takes in what came, and tells the view what to show.

- What was there stays until the new answer has come.
- If reading fails, the reason is noted, and nothing is taken away.
- An answer that comes late does not cover a newer one.
- `change` shows an edit at once, before the server has answered, and takes it back if it fails.
- Pages of a long list are read one after the other as the end comes near.

```blood
m.texts.show([open])                             // in update: what is on the screen
for a in m.texts.asks() { jobs.push(…) }         // in wants: what has to be read for it
m.texts.value(name), m.texts.wrong(name)         // in view
```

`apps/inbox` and `apps/stars` are whole examples, one with files and one with a server.

## Tried again

Work that failed is wanted again under another key, and may begin later than the first time. The server here is out twice:

```blood live tries
```

## Small things

For settings and drafts a database is much. `fx.store` keeps values under names, in files or in a table: see [fx](/docs/fx).