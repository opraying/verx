---
title: What an app is
category: Start
order: 2
description: A model, messages, a view and an update: the four parts of every app, and where slow work goes.
---
An app is a value that can draw itself. It says what is on the screen for the state it is in, and answers messages by becoming another state. Nothing else changes it.

| Part | What it does |
| --- | --- |
| `Model` | Everything the app knows. A struct |
| `Msg` | What may happen. An enum: each press, each answer that comes back |
| `view` | The model as an interface. It answers with at most one message |
| `update` | The model after a message, and what is to be done |

## View

`view` runs again whenever the model has changed. It declares the whole interface each time, and the framework finds what is different and hands only that to the system. So there is nothing to keep in step by hand: no node to look up, no listener to take away.

A control answers at the place where it is declared. `ui_kit.button` is true in the turn in which it was pressed; a field answers with the text that was typed.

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

`u.item` gives a row a name. When the list changes its order, the state of each row, its focus and its place on the screen go with the name.

## State of one component

Not everything is the business of the app. Whether a panel is unfolded can stay where it is needed:

```blood
u.with_state(Open {}) { mut u, mut s =>
    if u.button("Details", "") { s.on = !s.on }
    if s.on { u.text(m.details, "") }
}
```

It lives as long as the component is declared. What must outlive the screen, or what another part has to know, belongs in the model.

## Update

`update` gets the model, one message, and a `Todo`: the list of what is to be done now that the model is another one.

- `todo.cmds` are commands for the main thread. They have to be quick: open a window, write to the clipboard.
- `todo.work` is done once in the background and never stopped, such as saving.
- `todo.copy_text`, `todo.scroll_to` and others are for what every app needs.

`update` cannot fail and does not wait. That makes it easy to test: a model, a message, another model.

## Work that lasts

A search that is running, a page that is loading: the model says that it is wanted, and as long as it says so, the work goes on.

```blood whole
namespace finder

@derive(crossing.Wire)
pub enum Work { Find(str) }
pub enum Msg { Type(str), Found(Vec<str>) }
pub struct Model { query: str = "", found: Vec<str> = [] }

impl ui.Component<Msg, (), Work> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        u.col("p-6 gap-3") { mut u =>
            if ui_kit.input(mut u, m.query, ui_kit.Input { label: "Search" }) is .Some(text) { msg = .Some(.Type(text)) }
            for line in m.found { u.text(line, "text-sm") }
        }
        msg
    }

    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<(), Work>) {
        match move msg { .Type(text) => m.query = text, .Found(all) => m.found = all }
    }

    fn wants(m: Model) -> Vec<ui_work.Job<Work>> {
        if m.query.is_empty() { return [] }
        [ui_work.Job { key: "find ${m.query}", cmd: Work.Find(m.query.clone()) }]
    }
}
```

After each turn the keys are compared. A new key begins, a key that is gone is stopped. So when somebody types on, the search for the old words stops by itself, and its answer cannot come late and take the place of the new one.

## Who does the work

The app names its work, and does not say with what. That is in the package that starts it, in `cmd/`: which thread, which database, which network.

```blood
provide { ui_appkit.AppKit } {
    let app = ui.window(hello.start(), 480.0, 360.0, 2.0)
    ui_appkit.run(mut app, ui_host.Shell { title: hello.TITLE }) { _ => .None }
}
```

What an app needs is written in its types as `needs { … }`, so a service that nobody provides is a mistake that the compiler finds. [Platform services](/docs/platform-services) shows how.

## What this buys

- **Tests need no screen.** Send messages, look at the model or at the tree.
- **A web page can be written on a server.** The same view runs there and becomes HTML.
- **Every step can be looked at again.** Wrap the model in `ui_rewind.watch` and the app has a list of all its messages, with what each of them changed.
- **An app can be replaced while it is out.** A model that can be written down can be handed to a newer version of the app.
