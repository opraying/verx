---
title: App model
category: Start
order: 7
description: State, messages, a view and an update function, and how background work fits in.
---
A Verx app is a **component**: a struct with the state, an enum with the messages that can change it, a `view` that renders the state, and an `update` that handles a message. If you know Redux, The Elm Architecture or The Composable Architecture, you know the shape already.

This is a whole app. It runs here, and the code below it is the code that runs.

```blood live counter
```

| Part | What it does |
| --- | --- |
| `Model` | The state: a plain struct |
| `Msg` | The events: an enum with a case for each thing that can happen |
| `view` | Renders the state. Returns the message the user caused, or nothing |
| `update` | Changes the state for a message, and asks for side effects |
| `wants` | The background work that the present state needs |

## Render the state

`view` declares the whole interface each time the state changes. Verx compares it with the last one and changes only what is different in the native views. You never look up a view or remove a listener.

There are no callbacks. A control returns what happened to it at the place where you declare it: `ui_kit.button` returns `true` if it was pressed, `ui_kit.input` returns the new text if it was edited.

```blood whole
namespace names

@derive(Eq)
pub struct Model { typed: str = "", names: Vec<str> = [] }
pub enum Msg { Type(str), Add, Remove(u64) }

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        u.col("p-6 gap-4") { mut u =>
            u.row("gap-2") { mut u =>
                if ui_kit.input(mut u, m.typed, ui_kit.Input { label: "Name" }) is .Some(text) { msg = .Some(.Type(text)) }
                if ui_kit.button(mut u, ui_kit.Button { label: "Add", disabled: m.typed.is_empty() }) { msg = .Some(.Add) }
            }
            for i in 0..m.names.len() {
                u.item(m.names[i]) { mut u =>
                    if u.button(m.names[i], "text-foreground hover:text-primary") { msg = .Some(.Remove(i)) }
                }
            }
        }
        msg
    }

    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<()>) {
        match move msg {
            .Type(text) => m.typed = text
            .Add => { m.names.push(m.typed.clone()); m.typed = "" }
            .Remove(i) => { let _ = try m.names.remove(i) }
        }
    }
}
```

`u.item(key)` gives a row of a list its identity, like `key` in React or `id` in SwiftUI. When the order changes, the state, the focus and the animation of a row move with its key. Use an id from your data, and not the position.

## Split a view into components

A component without state of its own is a function. Pass it what it needs, and return what the user did:

```blood whole
namespace rating

/// Five stars. Returns the number the user chose.
pub fn rating(mut u: ui.Ui, value: u64) -> Option<u64> {
    let chosen: Option<u64> = .None
    u.row("gap-1") { mut u =>
        for n in 1..=5 {
            u.item("$n") { mut u =>
                let kind: ui_kit.Kind = if n <= value { .Primary } else { .Outline }
                if ui_kit.button(mut u, ui_kit.Button { label: "$n of 5", leading: "star", size: .Icon, kind }) { chosen = .Some(n) }
            }
        }
    }
    chosen
}
```

The caller turns the result into a message: `if rating(mut u, m.stars) is .Some(n) { msg = .Some(.Rate(n)) }`.

## Keep state local to a component

Some state matters to nobody else: whether a section is open, which tab is shown. `u.with_state` keeps it for as long as the component is on the screen, like `useState` in React or `@State` in SwiftUI:

```blood whole
namespace folds

@derive(bind.Pack)
struct Fold { on: bool = false }

pub fn details(mut u: ui.Ui, title: str, text: str) {
    u.with_state(Fold {}) { mut u, mut s =>
        u.col("gap-2") { mut u =>
            if ui_kit.button(mut u, ui_kit.Button { label: title.clone(), kind: .Ghost }) { s.on = !s.on }
            if s.on { u.paragraph(text, "text-sm text-muted-foreground") }
        }
    }
}
```

`@derive(bind.Pack)` lets Verx store the struct. Put state into the model instead if another part of the app reads it, if it must survive when the component disappears, or if a test should see it.

## Ask for side effects

`update` cannot wait, and it cannot fail. It changes the state and writes what has to be done to `todo`:

| Call | Use it for |
| --- | --- |
| `todo.work.push(x)` | One piece of background work that must finish, such as saving. You define `x` as an enum |
| `todo.cmds.push(x)` | A quick command for the main thread, handled in the entry package of the system |
| `todo.copy_text(text, html)` | Copy to the clipboard. `html` may be left out: it is the same text with its formatting, for apps that take that |
| `todo.scroll_to(…)`, `scroll_to_end(…)` | Scroll a container |
| `todo.tone(.Dark)` | Switch to dark, light or the setting of the system |
| `todo.quit()` | Close the app |

## Run work while the state needs it

A search or a page that loads is different from saving: it should stop when nobody needs it any more. For that, `wants` returns the jobs that the present state needs, each with a key.

```blood live finder
```

After every update, Verx compares the keys:

- A **new key** starts its job.
- A **missing key** cancels its job, and an answer that comes anyway is dropped.
- The **same key** changes nothing.

When you type another letter, the key changes, so the old search is cancelled and cannot arrive late and overwrite the new result. This replaces the cleanup function of `useEffect` and the `id` of `.task` in SwiftUI. The job itself waits 400 milliseconds before it starts; that is the whole debounce.

> [!TIP]
> Build a key from everything the job depends on, such as `"search:${query}:${page}"`. If the key stays the same and only the job differs, the old job keeps running.

## Open the app on a system

The app says what work it has, and not how it is done. The entry package in `cmd/` decides that: which threads, which database, which network.

```blood
provide { ui_appkit.AppKit } {
    let app = ui.window(hello.start(), 480.0, 360.0, 2.0)
    ui_appkit.run(mut app, ui_host.Shell { title: hello.TITLE }) { _ => .None }
}
```

A function that needs a service says so in its type, for instance `needs { database.Database }`. If no one provides it, the app does not compile. [Tutorial 3](/docs/tutorial-storage) shows an entry with a database and a background thread.

## Pitfalls

- **At most one message per event.** `view` returns a single `Option<Msg>`. If two controls set `msg`, the last one wins. This matters only if one press causes two messages; make one message for both instead.
- **Do not compute heavy things in `view`.** It runs after each message. Compute in `update` or in the background and keep the result in the model.
- **Conditional siblings need keys.** If something appears *before* other components that have local state, wrap it in `u.item("name")`. Otherwise the components after it move by one, and their state is lost.

## Where to go next

- [Data and queries](/docs/data): caching, retries, pages and optimistic updates, on top of `wants`.
- [Testing](/docs/testing): send messages and check the result.
- [Debugging](/docs/debugging): go back through every message with `ui_rewind`.
