---
title: Performance
category: Shipping
order: 3
description: Find out what is slow, avoid unnecessary work in the view, and keep long lists and animations smooth.
---
Most apps need no tuning: the view runs only when something happened, and only differences reach the system. This page is for the cases where that is not enough. Always measure a release build, since development builds are not optimized.

```sh
verx run --release
```

## Measure first

`u.stats()` tells you what the last render took. Show it in a corner while you work:

```blood whole
namespace counts_ops

pub fn meter(mut u: ui.Ui) {
    let s = u.stats()
    u.text("${s.views} renders, ${s.last_ops} changes, ${s.nodes} elements", "text-xs text-muted-foreground tabular-nums")
}
```

| Number | What to look for |
| --- | --- |
| `views` | Goes up while nothing happens: something sends messages all the time |
| `last_ops` | High after a small change: rows have no keys, or a value changes that nobody sees |
| `nodes` | Thousands: a long list is not virtualized |

To see where the time goes, declare `ui_inspect.times` as the last thing in your window while you work. It shows the last 120 updates, divided into your view, styles, layout, placing and the controls of the system. The time that the system needs to bring the result to the screen is not included, so it is not a frame rate.

```blood
if m.times { ui_inspect.times(mut u, "bottom-3 end-3") }
```

The profiler of your system works as well: Instruments on a Mac, Android Studio's profiler, or the performance panel of a browser.

## What to expect

These are the times of one update on an Apple M1 Max, in milliseconds: the median of 120 updates in a release build, without a window or controls of the system. Other programs were running, so each row is from the fastest of five runs. A frame at 60 Hz has 16.7 ms, one at 120 Hz has 8.3 ms.

| Page | Update | View | Styles | Layout |
| --- | --: | --: | --: | --: |
| List of 10,000 rows, scrolled by one row | 0.3 | 0.1 | 0.0 | 0.1 |
| The same, scrolled by a whole screen | 1.1 | 0.3 | 0.2 | 0.5 |
| Table of 10,000 rows and 8 columns, scrolled by one row | 0.7 | 0.5 | 0.0 | 0.1 |
| The same, scrolled by a whole screen | 2.6 | 0.8 | 0.4 | 1.0 |
| Markdown that arrives word by word, from the start | 0.1 | 0.0 | 0.0 | 0.0 |
| The same after 8 KB | 0.4 | 0.2 | 0.0 | 0.1 |
| The same after 32 KB | 1.9 | 0.9 | 0.1 | 0.4 |

When text arrives in `markdown_page`, only its last part is parsed again. Finding the parts and placing what is on the page still take longer the more text there is, so give each message of a conversation a `markdown_page` of its own. A text that names the target of a link within a list or a quote, as in `> [a]: https://…`, is parsed as a whole.

To measure this on your computer, run `blood run --release probes/rounds` in the repository of Verx, several times and with nothing else running.

## Virtualize long lists

`u.list` creates only the rows that are visible. Use it instead of a loop in `u.scroll` when there can be more than a few hundred rows. [Layout](/docs/layout) has an example, including rows with different heights.

## Give rows a key

```blood
for t in m.tasks { u.item("${t.id}") { mut u => row(t, mut u) } }
```

Without `u.item`, rows are matched by position. After an insertion at the top, every row then changes, and the state inside them moves to the wrong one.

## Skip parts that did not change

`u.unless_same` keeps a part of the view as long as a value is equal:

```blood whole
namespace skips

@derive(bind.Pack)
pub struct Task { id: u64, title: str, done: bool = false }

pub fn rows(mut u: ui.Ui, tasks: [Task]) {
    for t in tasks {
        u.item("${t.id}") { mut u =>
            u.unless_same(t) { mut u => u.text(t.title, if t.done { "line-through" } else { "" }) }
        }
    }
}
```

Everything the part reads must be in that value. If a row also shows whether it is selected, include the selection. Verx checks this from time to time and reports a part that should have changed. The type of the value needs `@derive(bind.Pack)`.

The part may have icons, buttons and state of its own (`u.with_state`): it runs again when that state changes. With a timer, a list or a dialog in it, it runs every time.

Do not use it everywhere: comparing costs something too. It helps for many similar rows, and for parts with a lot of content.

## Keep what moves apart

A card that changes by itself, such as a clock, a progress bar or a table of live readings, makes the whole view run each time. Put it into a part with `u.part`, and the rest of the page stays as it is:

```blood whole
namespace moves_apart

pub struct Model {}
pub enum Msg {}

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        u.text("Everything else on the page", "text-sm")
        u.part(m, "clock")
    }

    fn part(_m: Model, mut u: ui.Ui, name: str) -> Option<Msg> {
        if name == "clock" {
            u.with_state(0u64) { mut u, mut seconds =>
                if u.every(1000) { seconds += 1 }
                u.text("Open for $seconds s", "text-sm tabular-nums")
            }
        }
        .None
    }

    fn update(mut _m: Model, move msg: Msg, mut _todo: ui_host.Todo<()>) { match msg {} }
}
```

This works for timers that only change a state of the part. A timer that sends a message runs the whole view. A long list beside a lot of other content belongs into a part too: then only the list runs again while it is scrolled. What a part can do is in the [reference](/api/ui).

After a message the whole view runs, and every part with it. Put `u.unless_same` around a part to leave it out while what it reads of the model is the same:

```blood
u.unless_same(m.staff) { mut u => if u.part(m, "staff") is .Some(got) { msg = .Some(got) } }
```

Inside a part, timers, lists and dialogs do not prevent this, as they do directly in `u.unless_same`. The part still runs when something happens in it. If it reads something that is not in the value, it shows what is old until Verx notices and reports the part by its name.

## Compute once

Avoid sorting or filtering a large list in every render. Do it in `update` when the data changes and keep the result in the model, or use `u.kept`, which computes a value again only when its key changes.

## Keep work off the main thread

`update` and `view` run on the main thread. If they take longer than a frame, the app stutters. Parsing a large file, reading from a database and network requests belong in `wants` or `todo.work`, which run in the background. See the [app model](/docs/app-model).

## Keep animations smooth

- On Apple platforms and in browsers, transitions and springs of transforms and opacity are played by the system, so they stay smooth while the app is busy.
- Animate `translate`, `scale` and `opacity` rather than width and height, which need a new layout for each frame.
- Do not send a message for every step of a drag if only one element moves. Keep the position in `u.with_state` beside the element.

[Motion](/docs/motion) explains how to do this.

## Load images at the right size

Provide `@2x` and `@3x` versions, and Verx loads the one that fits the screen. For photos from the network, ask your server for the size you show.

## Make the app smaller

| | |
| --- | --- |
| Native | `--release` optimizes and removes the names. They are kept in `.verx/symbols` for crash reports |
| Web | `--first` splits the module by page. See [the web](/docs/web) |

## Where to go next

- [Debugging and developer tools](/docs/debugging).
- [Architecture](/docs/architecture-overview): what happens between a message and a frame.