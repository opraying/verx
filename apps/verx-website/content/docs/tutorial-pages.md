---
title: Tutorial 2: pages and navigation
category: Tutorial
order: 3
description: Give each task a page of its own, with a back button, a confirmation, and a split view in wide windows.
---
In this part you add a second page to the [task app](/docs/tutorial-list). On a phone it slides in over the list; in a wide window it is shown beside it.

## Step 1: Add the packages

Navigation is in two packages: `routes` describes pages, and `ui_nav` shows them. Add both to the `deps` in `app/package.blood`:

```blood
Package {
    name: "tasks"
    version: "0.1.0"
    deps: [
        Dep { name: "routes" }
        Dep { name: "ui" }
        Dep { name: "ui_host" }
        Dep { name: "ui_kit" }
        Dep { name: "ui_nav" }
    ]
}
```

## Step 2: Name the pages

Pages are the cases of an enum. Each has an address and a title. Add this to `app/app.blood`, below `TITLE`:

```blood
@derive(routes.Page, Eq)
@routes.Page(layouts: arranged)
pub enum Screen {
    @routes.Page(at: "/tasks", title: "Tasks") All
    @routes.Page(at: "/tasks/:id", title: "Task") One { id: i64 }
}
// The list and the task are side by side in a wide window, and one over the other in a narrow one.
fn arranged(mut l: routes.Layouts) { l.split("/tasks") }
```

`:id` in the address is the field `id`, and it is read as a number. Addresses matter for deep links and on the web; inside the app you use the enum.

## Step 3: Keep the position in the model

Where the user is belongs to the state, like everything else. The model gets a `routes.Nav`, and there are three new messages. This is the whole of `app/app.blood` now:

```blood
/// What the app knows, and what may happen to it.
namespace tasks

pub const TITLE: str = "Tasks"

@derive(routes.Page, Eq)
@routes.Page(layouts: arranged)
pub enum Screen {
    @routes.Page(at: "/tasks", title: "Tasks") All
    @routes.Page(at: "/tasks/:id", title: "Task") One { id: i64 }
}
// The list and the task are side by side in a wide window, and one over the other in a narrow one.
fn arranged(mut l: routes.Layouts) { l.split("/tasks") }

@derive(Eq)
pub struct Task { pub id: i64, pub title: str, pub note: str = "", pub done: bool = false }

pub struct Model {
    pub nav: routes.Nav
    pub tasks: Vec<Task> = []
    pub typed: str = ""
    pub next: i64 = 1
}

pub fn start() -> Model { Model { nav: routes.Nav.new<Screen>() } }

pub enum Msg {
    Walk(routes.Step)
    Open(i64)
    Type(str)
    Add
    Change(Task)
    Remove(i64)
}

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> { pages(m, mut u) }

    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<()>) {
        match move msg {
            .Walk(step) => { let _ = m.nav.take(step) }
            .Open(id) => m.nav.go<Screen>(.One { id })
            .Type(text) => m.typed = text
            .Add => {
                let title = m.typed.trim().clone()
                if !title.is_empty() { m.tasks.push(Task { id: m.next, title }); m.next += 1; m.typed = "" }
            }
            .Change(task) => m.tasks = [if t.id == task.id { task.clone() } else { t.clone() } for t in m.tasks]
            .Remove(id) => {
                let _ = m.nav.back_to<Screen>(.All)
                m.tasks.retain({ t => t.id != id })
            }
        }
    }

    fn themes(_m: Model, mut t: ui_host.Themes) { t.window(ui_kit.skin("default"), .None) }
}
```

- `.Open(id)` is what a row will answer with. `nav.go` pushes a page.
- `.Walk(step)` comes from the system: the back button was pressed, or the user swiped from the edge.
- `.Remove(id)` goes back to the list and deletes the task.

## Step 4: Show the page that is open

In `app/pages.blood`, a new function `pages` asks `ui_nav.show` to display the stack. The closure is called for each page that is visible, which is two in a wide window. `at` stands for the place where the page is shown; `at.page` puts a navigation bar around the content.

```blood
/// The pages: the list with its form, and one task.
namespace tasks

fn pages(m: Model, mut u: ui.Ui) -> Option<Msg> {
    let msg: Option<Msg> = .None
    u.col("size-full bg-background text-foreground") { mut u =>
        let step = ui_nav.show<Screen>(mut u, m.nav) { mut u, page, mut at =>
            let got = match page {
                .All => list_page(m, mut at, mut u)
                .One { id } => task_page(m, id, mut at, mut u)
            }
            if got is .Some(x) { msg = .Some(x) }
        }
        if step is .Some(s) { msg = .Some(.Walk(s)) }
    }
    msg
}

fn list_page(m: Model, mut at: ui_nav.At, mut u: ui.Ui) -> Option<Msg> {
    let msg: Option<Msg> = .None
    let _ = at.page(mut u, ui_host.Bar {}) { mut u =>
        u.scroll("w-full flex-1 min-h-0") { mut u =>
            u.col("w-full p-4 gap-4 pb-safe") { mut u =>
                if form(m.typed, mut u) is .Some(x) { msg = .Some(x) }
                if m.tasks.is_empty() {
                    let _ = ui_kit.empty_state(mut u, ui_kit.Empty { title: "Nothing to do", detail: "What you add is listed here.", icon: "check" })
                }
                u.col("w-full") { mut u => for t in m.tasks { u.item("${t.id}") { mut u => if row(t, mut u) is .Some(x) { msg = .Some(x) } } } }
            }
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
        u.spacer()
        if ui_kit.button(mut u, ui_kit.Button { label: "Open ${t.title}", leading: "chevron-right", kind: .Ghost, size: .Icon }) { msg = .Some(.Open(t.id)) }
    }
    msg
}

@derive(bind.Pack)
struct Asks { on: bool = false }

fn task_page(m: Model, id: i64, mut at: ui_nav.At, mut u: ui.Ui) -> Option<Msg> {
    let msg: Option<Msg> = .None
    u.with_state(Asks {}) { mut u, mut asks =>
        let hit = at.page(mut u, ui_host.Bar { items: [ui_host.BarItem { id: "delete", label: "Delete", icon: "trash" }] }) { mut u =>
            u.col("w-full p-4 gap-4") { mut u =>
                for t in m.tasks { if t.id == id {
                    ui_kit.field(mut u, "Title", "", "") { mut u =>
                        if ui_kit.input(mut u, t.title, ui_kit.Input {}) is .Some(title) { msg = .Some(.Change(Task { title, ..t.clone() })) }
                    }
                    if ui_kit.text_area(mut u, "Note", t.note, "Anything to remember", 6, 0) is .Some(note) { msg = .Some(.Change(Task { note, ..t.clone() })) }
                } }
            }
        }
        if hit is .Some(_) { asks.on = true }
        let answer = ui_kit.alert(mut u, asks.on, ui_kit.Question { title: "Delete this task?", detail: "Its note is deleted too.", yes: "Delete" })
        if answer is .Some(yes) { asks.on = false; if yes { msg = .Some(.Remove(id)) } }
    }
    msg
}
```

Save, and each row has an arrow. Press it: on a phone the page slides in with a back button, and you can swipe back from the edge. In a window that is wide enough, the task opens beside the list. Edit the title and watch the row change.

## Step 5: Look at the confirmation

Press the trash icon. The question whether to delete is not in the model. It matters to nobody but this page, so it is **local state**:

- `u.with_state(Asks {})` keeps a small struct for as long as the page is shown, like `useState` in React or `@State` in SwiftUI.
- `at.page` returns the id of the bar item that was pressed, which opens the question.
- `ui_kit.alert` returns `.Some(true)` for "Delete", `.Some(false)` for "Cancel", and nothing while the question is open.

A rule that works well: state goes into the model if another part of the app needs it or if it must outlive the page. Everything else stays local.

## What you have

Two pages, native transitions, a split view and a confirmation. Resize the window to see it change between one column and two.

The app still forgets everything when it closes. Next: [part 3, storage in SQLite](/docs/tutorial-storage).