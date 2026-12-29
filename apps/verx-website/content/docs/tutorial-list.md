---
title: Tutorial 1: a list and a form
category: Tutorial
order: 2
description: Create a task app, write its state, and show a form and a list that work.
---
In this tutorial you build **Tasks**, a small app with a list, a page for each task, storage in SQLite, tests, an icon and a packaged release. It has five parts, and each ends with an app that runs. You need [Verx installed](/docs/getting-started) and nothing else; Blood is explained as it comes up.

It works on macOS, Linux and Windows. Where something differs between the systems, the text says so.

The finished app is in the repository of the framework, in [`apps/tasks`](https://github.com/opraying/verx/tree/main/apps/tasks).

## Step 1: Create the project

```sh
verx new tasks --name Tasks --id org.example.tasks
cd tasks
verx dev
```

A window with a counter opens. `--id` is how a system tells your app from others; for an app of your own, use a domain that belongs to you, written backwards.

Leave `verx dev` running: it rebuilds the app each time you save.

You will replace the counter, so empty `app/app_tests.blood` for now. Only its first line, `namespace tasks`, stays. Every file of a package begins with the same namespace, and files of one package see each other without imports.

## Step 2: Describe the state

The state of an app is a struct, the **model**. Everything that can happen to it is a case of an enum, the **messages**. Replace `app/app.blood` with this:

```blood
/// What the app knows, and what may happen to it.
namespace tasks

pub const TITLE: str = "Tasks"

@derive(Eq)
pub struct Task { pub id: i64, pub title: str, pub note: str = "", pub done: bool = false }

pub struct Model {
    pub tasks: Vec<Task> = []
    pub typed: str = ""
    pub next: i64 = 1
}

pub fn start() -> Model { Model {} }

pub enum Msg {
    Type(str)
    Add
    Change(Task)
}

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> { list_page(m, mut u) }

    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<()>) {
        match move msg {
            .Type(text) => m.typed = text
            .Add => {
                let title = m.typed.trim().clone()
                if !title.is_empty() { m.tasks.push(Task { id: m.next, title }); m.next += 1; m.typed = "" }
            }
            .Change(task) => m.tasks = [if t.id == task.id { task.clone() } else { t.clone() } for t in m.tasks]
        }
    }

    fn themes(_m: Model, mut t: ui_host.Themes) { t.window(ui_kit.skin("default"), .None) }
}
```

Some things to know if you are new to Blood:

- Fields can have default values, so `Model {}` is a model with an empty list. A field without one, such as `title`, has to be given.
- `Vec<Task>` is a growing list. `[… for t in m.tasks]` makes a new one from it.
- A parameter is borrowed unless it says otherwise. `mut m` may be changed, and `move msg` is handed over for good. `.clone()` makes a copy where a value is needed twice.
- `match` must cover every message. If you add one later, the compiler points to this place.

`update` is the only function that changes the model. `themes` says which design the classes in the view use.

It does not compile yet, because `list_page` is missing. The terminal says so, and the old window stays open.

## Step 3: Add the form

Create `app/pages.blood`. A view is a function that gets the state and a `ui.Ui` to declare elements on. It returns the message the user caused, if there was one.

```blood
/// What the app shows.
namespace tasks

fn form(typed: str, mut u: ui.Ui) -> Option<Msg> {
    let msg: Option<Msg> = .None
    u.row("w-full gap-2") { mut u =>
        u.col("flex-1") { mut u =>
            if ui_kit.input(mut u, typed, ui_kit.Input { label: "New task", placeholder: "What is to be done?" }) is .Some(text) { msg = .Some(.Type(text)) }
        }
        if ui_kit.button(mut u, ui_kit.Button { label: "Add", disabled: typed.trim().is_empty() }) { msg = .Some(.Add) }
    }
    if u.returned() { msg = .Some(.Add) }
    msg
}
```

There are no callbacks. `ui_kit.button` returns `true` when it was pressed, `ui_kit.input` returns the new text when it was edited, and `u.returned()` is true when someone pressed Return in the element just declared. The input shows `typed` from the model, so it always has the value that `update` gave it: when `.Add` clears `typed`, the input is empty.

`label` is the accessible name, which a screen reader reads. `placeholder` is only a hint.

## Step 4: Show the list

Add the page and the row to the same file:

```blood
/// What the app shows.
namespace tasks

fn list_page(m: Model, mut u: ui.Ui) -> Option<Msg> {
    let msg: Option<Msg> = .None
    u.scroll("size-full bg-background text-foreground") { mut u =>
        u.col("w-full p-4 gap-4 pt-safe pb-safe") { mut u =>
            if form(m.typed, mut u) is .Some(x) { msg = .Some(x) }
            if m.tasks.is_empty() {
                let _ = ui_kit.empty_state(mut u, ui_kit.Empty { title: "Nothing to do", detail: "What you add is listed here.", icon: "check" })
            }
            u.col("w-full") { mut u => for t in m.tasks { u.item("${t.id}") { mut u => if row(t, mut u) is .Some(x) { msg = .Some(x) } } } }
        }
    }
    msg
}

fn form(typed: str, mut u: ui.Ui) -> Option<Msg> {
    let msg: Option<Msg> = .None
    u.row("w-full gap-2") { mut u =>
        u.col("flex-1") { mut u =>
            if ui_kit.input(mut u, typed, ui_kit.Input { label: "New task", placeholder: "What is to be done?" }) is .Some(text) { msg = .Some(.Type(text)) }
        }
        if ui_kit.button(mut u, ui_kit.Button { label: "Add", disabled: typed.trim().is_empty() }) { msg = .Some(.Add) }
    }
    if u.returned() { msg = .Some(.Add) }
    msg
}

fn row(t: Task, mut u: ui.Ui) -> Option<Msg> {
    let msg: Option<Msg> = .None
    u.row("w-full items-center gap-3 py-1 border-b border-line") { mut u =>
        if ui_kit.checkbox(mut u, t.title, t.done) is .Some(done) { msg = .Some(.Change(Task { done, ..t.clone() })) }
    }
    msg
}
```

- `u.item(key)` gives each row an identity, like `key` in React. When the list changes, a row keeps its focus and its state.
- `Task { done, ..t.clone() }` is a copy of the task with another `done`.
- `size-full`, `p-4`, `gap-4` and the rest are utility classes. `bg-background` and `border-line` are colors of the theme, which are different in light and dark mode. `pt-safe` and `pb-safe` keep clear of what covers the edges of a screen, such as the status bar and the home indicator of an iPhone.

Save, and the window has the form with an empty list below it. Type "Water the plants" and press Return: the task appears. Check it off.

## Step 5: See it in the simulator

On a Mac, stop `verx dev` with Ctrl-C and start it for iOS. It uses the simulator that is running, or starts one.

```sh
verx dev -t ios-sim-arm64
```

The same code now runs in UIKit, with the keyboard of the iPhone. Nothing in `app/` had to change.

## What you have

- A model, messages and an `update` that is the only place where state changes
- A form and a list from [components](/docs/components) of `ui_kit`
- An app that runs on your computer, and on a Mac also in the simulator

The tasks are gone when you close the window; that changes in part 3. First, each task gets a page of its own: [part 2, pages and navigation](/docs/tutorial-pages).