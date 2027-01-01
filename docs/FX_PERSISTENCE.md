# fx.store, fx.persist and fx.jobs

What a program keeps on the disk: values under names (`fx.store`), results that are kept for a time (`fx.persist`), and work that
is still to be done (`fx.jobs`). After Effect's `KeyValueStore`, `Persistence`, `PersistedCache` and `PersistedQueue`. The examples are
run by the `guide_tests.blood` of `fx/persist` and `fx/jobs`.

## Values under names

Code that keeps something needs a `Store`; `main`, or a test, says where.

```blood
@derive(Eq, fx.schema.Schema)
struct Settings { theme: str, size: i64 = 14 }

fn grow() -> i64 needs { fx.store.Store } fails { fx.store.StoreError, fx.schema.SchemaError } {
    let settings = fx.store.shelf<Settings>("settings/")
    let now = settings.get("editor")? ?? Settings { theme: "light" }
    settings.set("editor", Settings { theme: now.theme, size: now.size + 1 })?
    now.size + 1
}
```

| Layer | Where | For |
|---|---|---|
| `Store.Memory` | in memory | tests |
| `Store.Files(dir)` | a file for each value, which others can read | settings, documents, some hundreds of values |
| `Store.Database(dir, .Stable)` | a database of pkg `kv`, which one program at a time has open. In the package `fx_sys` | many values, many writes |
| `Store.Table(table)` | a table of the app's own SQLite database, see `DATABASE.md`. In the package `fx_sys` | an app that has one: settings, caches and jobs in the same file as the rest |
| `Store.Under(prefix)` | a part of the store around it | a part of a program that must not see the rest |

- `Store` itself has bytes (`read`, `write`, `write_all`) and text (`get`, `set`, `update`), and `remove`, `has`, `keys`, `count`,
  `is_empty`, `clear`. A `Shelf<T>` has values of a type, as JSON through their schema.
- A write takes the place of the old value as a whole. Only `Database` and `Table` write several (`write_all`, `clear`) as one.
- `update` reads and then writes. What another thread writes in between is lost.
- `Files` writes a key as a file name with `%41` for `A`, so that `A` and `a` are two values on a Mac too. A file name over
  200 bytes fails with `BadKey`: that is a key of 200 small letters, or of 22 Chinese characters.
- Another place, such as the `NSUserDefaults` of an app, is a layer of your own with `read`, `write`, `remove` and `keys`. Call `fx.store.suite()` in its
  tests: it checks what every store must do.

## A cache that outlives the program

`Kept<K, V, X>` is `fx.loader` with `Persistence` behind it: it looks in memory, then in the store, and only then loads.
Threads that ask for the same key at the same time share one load.

```blood
let pages = fx.persist.new<str, str, str>("pages", Config { ttl: .Some(fx.duration.hours(1)), failed_ttl: .Some(std.time.seconds(30)) })?
defer (move pages).release()
match pages.try_get(url, { u => download(u) })? {      // the ? is for Cancelled
    .Ok(text) => ..
    .Err(.Load { error }) => ..      // the load failed, now or before
    .Err(.Store { error }) => ..     // the store did
    .Err(.Schema { error }) => ..    // the value breaks the rules of its schema
}
```

- `ttl` is for values, and None is for ever. Failures aren't kept unless `failed_ttl` says so, and never that of a load that was cancelled.
- `try_get_for` and `set_for` say for one call how long. `try_get_all` loads what is missing of several keys at once.
- What no longer fits the schema, because the type has changed since, is loaded again and replaced.
- A key is a `str`, a number, or a type of yours with `fx.persist.Key`.
- What has expired is not given out any more but still takes up space, until `purge`.
- A value stays in memory for `memory_ttl` at most, 10 seconds unless told otherwise. That long, a program doesn't see what another one wrote.
- When the store can't write, `try_get` fails although the value was loaded, as in Effect.

Caches can lie elsewhere than settings. `Persistence` keeps the store that is around it when it is provided:

```blood
provide { fx.store.Store.Files("/caches") } {
    provide { fx.persist.Persistence.InStore } {
        provide { fx.store.Store.Files("/settings") } { run()? }
    }
}
```

## Work that survives a crash

`Jobs<T>` is a queue in the `Store`. Mail to send, files to upload, a change to pass on when the network is back: put in once, it
gets done, also when the program stops in between.

```blood
let mail = fx.jobs.open<Mail>("mail")?
defer (move mail).release()
let _ = mail.add(Mail { to: "ann", text: "Hello" }, New { id: "welcome-ann" })?     // on the disk when it returns

mail.try_run({ m, _job => send(m) })?          // in a task of its own, until its scope is cancelled
let _ = mail.try_take_now({ m, _job => send(m) })?      // or one at a time from a loop you have; None if nothing is due
```

- **At least once.** A try is counted on the disk before the work begins. A job whose program stopped is tried again by the next run,
  so the work must bear being done twice. `job.id` stays the same and can tell the other side.
- **Failures.** The work answers `.Err`: the job is tried again after 1 second, then 2, 4 and so on up to 5 minutes (`wait`,
  `longest_wait`), and given up after 10 tries (`most_tries`). A job during which the program stopped waits in the same way, so one that
  breaks the program can't do that for ever.
- **Given up** jobs stay, with their reason: `failed()`, `read(id)`, `retry(id)`, `remove(id)`. So does a value that no longer fits `T`.
- **Ids.** While an id is known, another job with it is not taken in, also after the first is done. `tidy` forgets old ones;
  `reuse_id` forgets it as soon as the job is done. Without an id the job gets one of its own.
- **Order.** Of the jobs that are due, the one put in first. `after` puts one off.
- **Stopping.** When the scope around the work is cancelled and the work gives up, the job is free at once and the try doesn't count.
- **Several workers:** `fork` `try_run` more than once. They share one `Jobs`; open a queue only once, and in one program at a time.
- Every job is a value of its own in the store. For more than some hundreds take `Store.Database` or `Store.Table`.

### A job that belongs to a change

"Save the note and send it" are two writes. If the program stops between them, one is there without the other. In a `Store.Table` they
can be one transaction: `prepare` writes the job down in it, `start` lets it begin once the transaction is done.

```blood
fn post(outbox: fx.jobs.Jobs<Mail>, m: Mail) needs { database.Database, std.sys.Clock } fails { sql.Error, StoreError, SchemaError } {
    provide { database.Sql } {
        let job = sql.tx_write { mut t =>
            let _ = t.exec(sql"insert into letters (text) values (${m.text})")?
            provide { database.Within(t.id()), fx.store.Store.Table("app") } { outbox.prepare(m)? }
        }?
        let _ = outbox.start(job)
    }
}
```

If something fails, neither is there. If the program stops before `start`, the next `open` finds the job. Never use `add` in a transaction:
the other threads would hear of the job before it is there, or although it never will be. This runs in
`data/database_sqlite/store_tests.blood`.

### Killed on purpose

`blood run fx_crash.main` (`e2e/fx_crash`) puts jobs into a `Store.Files`, kills that process with SIGKILL before, within and after each of its
writes, and starts it anew on the same files: once at every point, then at points that seeds pick, up to four times on the same files.
Afterwards each job that `add` had answered for must have its result, none may have run again after it was done, and no result may be there
without its job. The tests of the package do the same in memory, where a point fails instead.

The points are layers around `Store` and `Fs` in that package. `fx` doesn't know them, so there is nothing to switch off in an app. It kills
the program, not the machine: what a loss of power does to the disk is not tried. A kill within a write leaves its unfinished file, whose name
begins with a dot, beside the others. `Files` never reads those, and `keys` removes them once they are a day older than the directory and than
a value in it. Another program may still be writing one, also on another machine, so neither its process nor the clock here is asked. Had that
program only slept for so long, it writes the value once more.

## Other than in Effect

- The place is chosen with `provide`, as there; there is no store as a value. `KeyValueStore.prefix` is `Store.Under`, or the prefix of a `Shelf`.
- A key and its schemas are not one thing (`Persistable`): the schemas are the types of the `Kept`, and the key has the trait `Key`.
- `get` of bytes that aren't text fails; Effect gives them as Base64.
- `Files` replaces files as a whole, and also works when the names differ only in capitals.
- What has expired isn't removed when it is read, so that a new value isn't removed by mistake.

- `PersistedQueue` is `fx.jobs`. It is for one program; Effect's can be shared by several, through SQL or Redis. The pause between tries is two
  durations instead of a schedule, and an endless delay can't be asked for. The work of a job answers a `Result`.

Not here: stores in PostgreSQL and Redis (Blood has `pg` and `redis`; each would be a layer).

## In tests

The compiler refuses an `assert` that stands in the `provide` of `Store.Database` itself, since a failed one would leave the
database open. Put it in a function that is called there.
