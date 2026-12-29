# fx: time, and loading once

What `fx` adds to Blood's own time types, after Effect's `Duration`, `DateTime` and `Cron`; and `fx.deferred` and
`fx.loader`, after `Deferred` and `Cache`. The examples here run as tests in `fx_sys/cron/guide_tests.blood`.

`fx.duration`, `fx.deferred`, `fx.loader` and `fx.datetime.iso` are in the package `fx`. Zones and `fx.cron` are in `fx_sys`, as
they stand on pkg `time` and `schedule`, which ask for the clock and for files. The names are the same either way.

None of the time modules has a moment or a duration of its own. They take and give `std.time.Duration`, `Timestamp`,
`Date` and `DateTime`, and the rules of a zone are pkg `time`'s `TimeZone`. So what `std` can do with them is not
repeated here: comparing, `std.num.min`, `std.time.between`, `std.time.format_civil`.

## fx.duration

```blood
let patience = fx.duration.of(1.5, .Hours)
fx.duration.format(patience)               // "1h 30m", for people
fx.duration.iso(patience)                  // "PT1H30M"
fx.duration.parse("90 minutes")? == patience
fx.duration.to(patience, .Minutes)         // 90.0
```

`micros minutes hours days weeks` make one from a whole number, `of` from a fraction. `plus minus times divided negated
abs sum` stop at the ends (292 years) and never trap. `parts` takes one apart.

There is no infinite duration. Where something may last for ever, take an `Option<std.time.Duration>`.

## fx.datetime

A `Zone` is a place's clock. Make one, keep it, and ask it about any `Timestamp`.

```blood
let berlin = fx.datetime.Zone.load("Europe/Berlin")?       // also Zone.here(), Zone.utc(), Zone.fixed(ahead)
let meeting = berlin.parse("2026-03-28 09:00")?

// the clocks go forward that night: the same time tomorrow is 23 hours away
let tomorrow = berlin.add(meeting, fx.datetime.Span { days: 1 })?
std.time.between(meeting, tomorrow) == fx.duration.hours(23)

let monday = berlin.start_of(meeting, .Week, .Mon)
berlin.iso_date(monday)                    // "2026-03-23"
berlin.format(meeting, "%a %H:%M")         // "Sat 09:00"
```

- `read`, `date`, `weekday`, `offset`: from a moment to the wall. `at`: from the wall to a moment.
- `at` and `parse` take a `Pick` for times that the clocks skip or show twice: `.Compatible` (the default), `.Earlier`,
  `.Later`, or `.Reject`, which fails with `NoTime.Skipped` or `.Repeated`.
- `add`, `subtract` with a `Span`: hours and less are time that passes, days and more are pages of the calendar.
- `set` changes some of year, month, day, hour and so on. `start_of`, `end_of`, `nearest` go by a unit; a week starts on
  Sunday if you don't say otherwise.
- `iso`, `iso_named`, `iso_date`, `format`: text. `shifts`: when the clocks change.

Only `load`, `named` and `here` read files (`std.sys.Fs`): the zones come from `/usr/share/zoneinfo`. A name that is a
symbolic link there is not found, which is how pkg `time` reads them.

To save a moment with its zone, use `fx.schema.Zoned`: `berlin.zoned(t)` is `2026-03-28T09:00:00.000+01:00[Europe/Berlin]`
in JSON, and `Zone.of(saved)?` gives the `Zone` back.

## fx.cron

```blood
let work = fx.cron.Cron.parse("0 9 * * MON-FRI")?
work.next(friday, berlin)                  // Some(Monday 9:00 there), None if there is none until 2262
work.prev(friday, berlin)
"${work}"                                  // "0 9 * * 1-5"

let last: Option<std.time.Timestamp> = .None
while work.wait(berlin, last)? is .Some(due) { last = .Some(due); send_report() }
```

`wait` fails with `std.tasks.Cancelled` when the scope around it is cancelled.

What pkg `schedule`'s `CronSchedule` hasn't got: a field for seconds, `prev` and `recent`, `Cron.of` from lists of values,
short text, `both` for a day and a weekday that must both fit, and `Twice` for times that come twice when the clocks go
back (`.First`, the default, `.Second` or `.Both`). A time that the clocks skip runs as much later as they were moved.
`Cron.from_schedule` takes one of `schedule`'s.

## fx.deferred, fx.loader

Both are for threads.

- `Deferred`: a value that comes once; any number of threads `wait` for it, also with a limit (`wait_for`).
- `Loader`: pkg `cache` for several threads. Those who ask for the same key at the same time share one load.
  `try_get_all` loads all keys that are missing with one call. A load that was cancelled is not shared: whoever waited for it
  loads again.

- **An old value while a new one comes** (since 2026-12-26). `fx.loader.new(config, fresh)`: after `fresh` a value is old, and it is
  gone after `config.ttl_ns`. `try_show(k, load) { old => … }` gives the old one out at once, loads, and answers with `Held { value,
  old, wrong }`: if the load failed, that is the old value with `old: true` and why. Those who ask for the same key at the same time all
  see the old one and share one load. `at_hand(k)` looks without loading. `outdate(k)` and `outdate_all()` make old what is kept, as when
  the user comes back to the app; a load that began before that is not kept. For `try_get`, `try_get_all`, `try_get_together` and `peek`
  an old value is none. `fx.persist.Kept` has none of this yet.
  The `Loading` of pkg `cache` gives out old values too, but does not say that they are, nor when the new one is there.

  ```blood
  // In the `work` of an app. `Line.post` tells it something before the work is done.
  let h = users.try_show(id, { k => find_user(k) }) { old => line.post(Msg.User { user: old, old: true }, { => wake() }) }?
  ```

Every wait in them ends with `std.tasks.Cancelled` when the scope around it is cancelled.

```blood
let users = fx.loader.new<i64, User, DbError>(cache.Config { max_entries: 500, ttl_ns: fx.duration.minutes(5).ns.to_u64() })?
let user = users.try_get(7, |id: i64| -> Result<User, DbError> { find_user(id) })?      // a Result; the ? is for Cancelled
```

Within one thread pkg `cache` is enough: `Cache.get_or_insert_at` loads and keeps too.

## Other than in Effect

- A zone is an argument and not a part of the moment or the cron. A moment stays 8 bytes, and one zone serves them all.
- To the nanosecond, so the end of a day is `23:59:59.999999999` and not `.999`.
- `set` with a day that the month hasn't takes its last one, like `add`. Effect goes on into the next month.
- `Cron.text` keeps `*/2` next to a weekday, where `1-31/2` would mean something else. Effect writes `1-31/2`.
- A failed load is not kept.

## Not there

- Text for a language and country (`Intl`): that needs the system's tables, on Apple `NSDateFormatter`.
- `CurrentTimeZone` as a service: pass the `Zone`.
- `Duration.infinity`.
- From Effect's small modules: `RequestResolver`'s waiting for others before it loads (`try_get_all` is the explicit way),
  `RcMap`, `HashRing`, `PartitionedSemaphore`. Left out as Blood has them already: `Pool`, `RateLimiter`, `Trie`, `Graph`,
  `Redacted`, `Latch`, `Semaphore`; or as it needs none: `Optic` (values are changed in place), `Order` (`sort_by_key`).
