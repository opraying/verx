---
title: Data and queries
category: Data and servers
order: 1
description: Store data in SQLite, keep views in sync with it, and load, cache and change data from a server.
---
Apps have two kinds of data: what they store themselves, and what they get from a server. For the first, Verx has SQLite on every system. For the second, `answers.Book` is a cache with retries, pages and optimistic updates, similar to TanStack Query. Both run on background threads and send their results as messages.

## Store data in SQLite

Queries are SQL in the source, with values passed as parameters:

```blood whole
namespace notes

@derive(sql.Row, Eq)
pub struct Note { id: i64, text: str }

const FIRST: str = "create table notes (id integer primary key, text text not null)"

pub fn begin() needs { sql.Db } fails { sql.Error } { let _ = sql.migrate([sql.Migration { version: 1, name: "notes", up: FIRST }])? }

pub fn add(text: str) needs { sql.Db } fails { sql.Error } { let _ = sql"insert into notes (text) values (${text})".exec()? }

pub fn all() -> Vec<Note> needs { sql.Db } fails { sql.Error } { sql"select id, text from notes order by id".query_as<Note>()? }
```

- `sql"…${text}…"` sends `text` as a parameter. It cannot inject SQL.
- `@derive(sql.Row)` reads rows into a struct by column name.
- `sql.migrate` runs the migrations that this database has not seen yet, in order.
- Full-text search, JSON functions and R-trees are built in.

In a test, use a database in memory. It is the same SQLite:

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

An app opens a file in its entry package:

```blood
provide { database_sqlite.Engine, database_sqlite.File("${folder}/notes.db", database_sqlite.Options {}) } { … }
```

[Tutorial 3](/docs/tutorial-storage) has the whole setup with a background thread.

## Run queries in the background

Never query in `view` or `update`; the window would wait for the disk. Describe the query as [work](/docs/app-model): push it to `todo.work` if it writes, and return it from `wants` if the screen needs its result.

## Update a view when the database changes

If several screens show the same data, you do not have to tell each of them about a change. SQLite reports which rows of which tables a commit touched, and the model says what its queries read:

```blood
m.live.show("list", [.Table("notes")])         // reads the whole table
m.live.show("note 5", [.Row("notes", 5)])      // reads one row
```

`m.live` is a `database.Live`. It gives each query a key for `wants`:

```blood
fn wants(m: Model) -> Vec<ui_work.Job<Work>> {
    [
        ui_work.Job { key: m.live.key("list"), cmd: Work.List }
        ui_work.Job { key: m.live.waits(), cmd: Work.Wait(m.live.seen) }
    ]
}
```

The second job waits for changes and reports them. If a change touches something a query reads, the key of that query changes, so it runs again. The queries that are not affected do not run. The complete example is [`probes/live_notes`](https://github.com/opraying/verx/tree/main/probes/live_notes).

> [!WARNING]
> If you forget to name a table, the view shows old data and nothing fails. In a test, open the database with `tells_reads: true`; `live.forgot` then lists the tables that a query read and you did not name.

## Load data from a server

`answers.Book` is a plain value in your model. It decides what has to be read, and you connect it in three places. This is a complete app that loads one list:

```blood whole
namespace stars

@derive(Eq, Show, std.Json)
pub struct Project { pub full_name: str, pub stargazers_count: u64 }
@derive(std.Json)
struct Found { items: Vec<Project> }

const ADDRESS: str = "https://api.github.com/search/repositories?q=stars:%3E100000&sort=stars&per_page=30"

pub enum Msg { Again, Read(answers.Told<Vec<Project>>) }
pub enum Work { Read(answers.Ask<str>) }

pub struct Model { projects: answers.Book<str, Vec<Project>, answers.Never<str, Vec<Project>>> }

pub fn start() -> Model {
    let m = Model { projects: answers.new() }
    m.projects.show(["all"])                 // 1. what the screen needs, by key
    m
}

/// On a background thread.
pub fn work(w: Work) -> Option<Msg> needs { http.Client } {
    let Work.Read(ask) = w
    let told: answers.Told<Vec<Project>> = try {
        let found = http.Client.get(ADDRESS)?.filter_status_ok()?.json<Found>()?
        answers.Told { value: .Some(found.items.clone()), at: .Some(ask.at) }
    } catch { _ => answers.Told { wrong: "The server did not answer.", at: .Some(ask.at) } }
    .Some(.Read(told))
}

impl ui.Component<Msg, (), Work> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        u.scroll("size-full p-4") { mut u =>
            let wrong = m.projects.wrong("all")
            u.item("wrong") { mut u => if !wrong.is_empty() {
                u.paragraph(wrong, "text-destructive")
                if ui_kit.button(mut u, ui_kit.Button { label: "Try again", kind: .Outline }) { msg = .Some(.Again) }
            } }
            match m.projects.value("all") {
                .Some(all) => for p in all { u.item(p.full_name) { mut u => u.text(p.full_name, "py-2") } }
                .None => if wrong.is_empty() { ui_kit.spinner(mut u, "Loading projects") }
            }
        }
        msg
    }

    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<(), Work>) {
        match move msg {
            .Again => m.projects.again("all")
            .Read(told) => m.projects.tell("all", move told)     // 3. the answer
        }
    }

    fn wants(m: Model) -> Vec<ui_work.Job<Work>> {               // 2. what has to be read
        [ui_work.Job { key: "read@${a.at}", cmd: Work.Read(a.clone()) } for a in m.projects.asks()]
    }
}
```

What you get:

- **Old data stays visible** while new data loads, and also if loading fails. `wrong` then has the reason.
- **Late answers are dropped** if a newer one is there already.
- **Several components can ask for the same key**, and it is read once.

| Call | When to use it |
| --- | --- |
| `show(keys)` | The keys the current screen needs. Others stay in the cache |
| `ahead(key)` | Prefetch, for instance when `u.likely()` says that a row will probably be pressed |
| `again(key)` | Reload now |
| `look_again()` | Everything may be out of date, for instance because the app came to the front |
| `reads(key)` | Whether it is loading |

The type in the third place, here `answers.Never`, describes changes. [Recipes for data](/docs/recipes-data) shows an optimistic update and an infinite list.

## Test code that uses the network

`http.Client.Stub` takes the place of the network and returns what you tell it:

```blood whole
namespace stars

fn says(status: u16, text: str) -> http.StubReply { .Ok { status, headers: http.ClientHeaders.new(), body: std.bytes.of_str(text) } }

test "an answer becomes a list, and an error a sentence" {
    provide { http.Client.Stub(http.ClientStubConfig.empty()) } {
        http.ClientStubCtrl.set_default_reply(.Some(says(200, "{\"items\":[{\"full_name\":\"a/b\",\"stargazers_count\":7}]}")))
        assert work(.Read(answers.Ask { key: "all", at: 1 })) is .Some(.Read(t)) && t.value == .Some([Project { full_name: "a/b", stargazers_count: 7 }])
        http.ClientStubCtrl.set_default_reply(.Some(says(503, "")))
        assert work(.Read(answers.Ask { key: "all", at: 2 })) is .Some(.Read(t)) && t.wrong == "The server did not answer."
    }
}
```

## Retry after a failure

To retry automatically, put the number of failures into the key and give the job a delay. The server in this example fails twice:

```blood live tries
```

## Choose the HTTP client

The entry package of each system provides `http.Client`:

| System | Layer | Uses |
| --- | --- | --- |
| macOS, iOS | `http_apple.Keeping` | `NSURLSession`, with its cache on disk |
| Android | `http_android.Keeping` | `HttpURLConnection` |
| Windows | `http_win.Keeping` | The HTTP stack of the system |
| Web | `guest_http.Requests` | `fetch` |
| Linux | In preparation | |

These layers use the certificates, the proxy and the VPN of the system.

> [!WARNING]
> Blood brings `http.Client.Host` too. Do not use it in an app: its TLS implementation has not been audited, and it only connects over IPv4.

## Store settings and drafts

For a few values, a table is more than you need. `fx.store` saves values under a name, in files or in the database. See [fx](/docs/fx). Passwords and tokens belong in [`safe`](/api/safe), which uses the keychain on Apple platforms.

## Durability

A committed transaction survives a crash of your app. A power failure can lose the last commits, but cannot damage the file. If you need more, `setup: "pragma synchronous = full"` in the options waits for the disk at every commit.

## Where to go next

- [Recipes for data](/docs/recipes-data): debounced search, infinite list, optimistic update.
- [Servers](/docs/servers): write the other side in the same language.
