---
title: fx
category: Data and servers
order: 2
description: Schemas, streams, queues, caches and jobs that outlive the program, in the manner of Effect.
---
`fx` is our common library on top of the standard library of Blood, with the ideas of [Effect](https://effect.website). It asks for no rights, so any package can use it: what touches the system says so with `needs`.

## Schemas

One description of a type reads it, checks it, writes it, and explains it to others.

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

`fx.schema.json_schema<Person>()` gives a JSON Schema for tools and other languages. The rules and their messages are those of Effect.

## Streams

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

There are steps that need the time (`debounce`, `group_within`, `throttle`) and some that work on other threads (`par_each`). A stream that uses time has no plain `collect`: the compiler refuses it, and you take one of the ends that wait.

## Passing values around

| You want | On one thread | Between threads |
| --- | --- | --- |
| One puts in, one takes out | `fx.queue.Queue` | `std.sync.Channel` |
| Everybody hears everything | `fx.pubsub.PubSub` | `fx.pubsub.SharedPubSub` |
| One value, and to know when it changes | `SubscriptionRef` | `SharedSubscriptionRef` |

## Kept on disk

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

```blood whole
namespace editor

test "it is there the next time" {
    provide { fx.store.Store.Memory } {
        assert grow()? == 15
        assert grow()? == 16
    }
}
```

- **fx.store** has values under names: in memory, in files, or in a table of the app's own database.
- **fx.persist** is a cache that outlives the program, with a time for which a value is good.
- **fx.jobs** is work that gets done even if the program stops in between. Mail to send, files to upload: what was put in is done at least once, and tried again when it fails.

A test kills a program at every point of its writes and starts it anew on the same files, to see that no job is lost.

## And

`fx.history` undoes and redoes and knows what is saved. `fx.loader` loads what is asked for by several at once only one time. `fx.fresh` knows which data has changed since it was read. In `fx_sys` are time zones, cron, and schedules for trying again. The [reference](/api/fx) lists all of it.