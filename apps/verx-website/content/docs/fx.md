---
title: fx: schemas, streams and jobs
category: Data and servers
order: 2
description: Validate data, process streams, store settings and run jobs that survive a restart.
---
`fx` is a library for the parts of an app that are not interface: validation, streams, queues, caches and background jobs. Its ideas come from [Effect](https://effect.website) for TypeScript. You can use it in apps, in servers and in command line tools. It uses the system only where a type says so with [`needs`](/docs/blood-in-fifteen-minutes?at=services-needs-and-provide).

## Validate data with a schema

A schema is derived from a struct. It parses JSON, checks the rules, and reports what is wrong:

```blood whole
namespace people

@derive(fx.schema.Schema, Eq)
@fx.schema.Schema(rename_all: "camelCase")
pub struct Person {
    @fx.schema.Schema(min_length: 2)
    pub full_name: str,
    pub mail: Option<str>,
    @fx.schema.Schema(min: 0, max: 150)
    pub age: i64,
    pub role: str = "guest",
}
```

```blood whole
namespace people

test "a person is read and checked" {
    let p = fx.schema.from_json<Person>("{\"fullName\":\"Ann\",\"mail\":null,\"age\":41}")?
    assert p.full_name == "Ann" && p.role == "guest"
    assert (try fx.schema.from_json<Person>("{\"fullName\":\"A\",\"mail\":null,\"age\":41}")) is .Err(_)
}
```

- `rename_all: "camelCase"` maps `full_name` to `fullName`.
- A field with a default value may be missing.
- `fx.schema.json_schema<Person>()` generates a JSON Schema for other languages and tools.

For data without rules, `@derive(std.Json)` of the standard library is enough.

## Process a stream

A stream is lazy: nothing runs until you collect it.

```blood whole
namespace flows

fn tenfold(move n: i64) -> i64 { n * 10 }

test "bytes in pieces become lines, whatever the pieces are" {
    let pieces: Vec<Vec<u8>> = [std.bytes.of_str("one\ntw"), std.bytes.of_str("o\n")]
    assert fx.stream.items(pieces).decode_utf8().lines().collect() == ["one", "two"]
}

test "nothing runs before somebody asks for it" {
    let numbers: Vec<i64> = [1, 2, 3, 4]
    assert fx.stream.items(numbers).map(tenfold).take(2).collect() == [10, 20]
}
```

There are steps that use time (`debounce`, `throttle`, `group_within`) and steps that run on several threads (`par_each`). For those, the compiler makes you choose a way to collect that can wait.

## Choose a channel

| You need | Within a thread | Between threads |
| --- | --- | --- |
| Each item goes to one consumer | `fx.queue.Queue` | `std.sync.Channel` |
| Each item goes to all subscribers | `fx.pubsub.PubSub` | `fx.pubsub.SharedPubSub` |
| A value, and a signal when it changes | `SubscriptionRef` | `SharedSubscriptionRef` |

## Store settings

`fx.store` is a key-value store with typed values:

```blood whole
namespace editor

@derive(Eq, fx.schema.Schema)
pub struct Settings { theme: str, size: i64 = 14 }

pub fn grow() -> i64 needs { fx.store.Store } fails { fx.store.StoreError, fx.schema.SchemaError } {
    let settings = fx.store.shelf<Settings>("settings/")
    let now = settings.get("editor")? ?? Settings { theme: "light" }
    settings.set("editor", Settings { theme: now.theme.clone(), size: now.size + 1 })?
    now.size + 1
}
```

In a test it lives in memory:

```blood whole
namespace editor

test "it is there the next time" {
    provide { fx.store.Store.Memory } {
        assert grow()? == 15
        assert grow()? == 16
    }
}
```

In an app, [provide](/docs/platform-services) a store in files or in a table of your database.

## Run jobs that survive a restart

`fx.jobs` is a queue on disk, for work that must be done even if the app is closed in between: uploading a file, sending a message. A job runs *at least* once and is retried if it fails. Because it can run twice, make it safe to repeat, for instance with an id that the server recognizes.

The tests of the framework stop a program at every single write and start it again, to check that no job is lost.

## What else is there

| Module | Use it for |
| --- | --- |
| `fx.persist` | A cache on disk with an expiry time |
| `fx.history` | Undo and redo, and whether there are unsaved changes |
| `fx.loader` | Combine simultaneous requests for the same thing into one |
| `fx.fresh` | Know which data has changed since you read it |
| `fx_sys` | Time zones, cron expressions, retry schedules |

## Where to go next

- [Data and queries](/docs/data): cached answers from servers and databases, in the interface.
- [Recipes for data](/docs/recipes-data): search, paging and optimistic updates.
- The reference of [fx](/api/fx) and of [fx_sys](/api/fx_sys).
