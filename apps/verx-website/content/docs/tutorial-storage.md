---
title: Tutorial 3: storage in SQLite
category: Tutorial
order: 4
description: Keep the tasks in a SQLite database, and do that work on a thread of its own.
---
The [task app](/docs/tutorial-pages) has two pages, and forgets everything when it closes. In this part the tasks move into a SQLite database. You write the SQL, create the table with a migration, and run the queries in the background so that the window never waits for the disk.

## How the parts work together

1. `update` does not touch the database. It pushes a description of the work, such as `.Save(task)`, to a list.
2. A background thread takes the work from the list and runs the SQL.
3. If there is a result, it comes back as a message, such as `.Loaded(tasks)`, and `update` puts it into the model.

This keeps `update` fast and makes it possible to test the app with a database in memory.

## Step 1: Add the packages

`app/package.blood` gets four more dependencies. `sql` comes with Blood; `database` and `database_sqlite` are Verx's drivers for it.

```blood
Package {
    name: "tasks"
    version: "0.1.0"
    deps: [
        Dep { name: "database", caps: [.Clock] }
        // Only the tests need it: they open a database in memory.
        Dep { name: "database_sqlite", allow_ffi: true, caps: [.Clock] }
        Dep { name: "routes" }
        Dep { name: "sql", source: .Blood, caps: [.Clock] }
        Dep { name: "ui" }
        Dep { name: "ui_host" }
        Dep { name: "ui_kit" }
        Dep { name: "ui_nav" }
        Dep { name: "ui_work" }
    ]
    test_deps: [Dep { name: "ui_steps" }]
}
```

`database_sqlite` contains SQLite, which is written in C. `allow_ffi: true` permits that; a package cannot bring in foreign code without you seeing it here. `caps` lists what a dependency may use of the system: the clock, and nothing else. `ui_steps` is for the tests in part 4.

## Step 2: Write the queries

Create `app/store.blood`. It has the type of a row, the table, and one case of `Work` for each thing the database does. Move `Task` here from `app.blood`:

```blood
/// The tasks in SQLite. What is here runs on a thread of its own, never on the one of the windows.
namespace tasks

@derive(sql.Row, Eq)
pub struct Task { pub id: i64, pub title: str, pub note: str = "", pub done: bool = false }

const TABLE: str = "create table tasks (id integer primary key, title text not null, note text not null default '', done integer not null default 0)"

pub enum Work { Load, Add(str), Save(Task), Remove(i64) }

/// Once, before the window opens: creates the table, or brings it up to date.
pub fn begin() needs { database.Database } fails { sql.Error } {
    provide { database.Sql } { let _ = sql.migrate([sql.Migration { version: 1, name: "tasks", up: TABLE }])? }
}

pub fn work(w: Work) -> Option<Msg> needs { database.Database } {
    try { provide { database.Sql } { done(w)? } } catch { e => .Some(.Failed("$e")) }
}

fn done(w: Work) -> Option<Msg> needs { sql.Db } fails { sql.Error } {
    match w {
        .Load => .Some(.Loaded(sql"select id, title, note, done from tasks order by id".query_as<Task>()?))
        .Add(title) => {
            let added = sql"insert into tasks (title) values (${title}) returning id, title, note, done".returning_one<Task>()?
            .Some(.Added(move added))
        }
        .Save(t) => { let _ = sql"update tasks set title = ${t.title}, note = ${t.note}, done = ${t.done} where id = ${t.id}".exec()?; .None }
        .Remove(id) => { let _ = sql"delete from tasks where id = ${id}".exec()?; .None }
    }
}
```

- **`sql"…"` is not string concatenation.** What you write as `${title}` is passed to SQLite as a parameter, so a title can contain quotes and cannot inject SQL.
- **`returning_one`** is for a statement that writes and answers with the row. `query_as` only reads: with a database in a file, a statement that writes fails there.
- **`@derive(sql.Row)`** reads a row into the struct by the names of the columns.
- **`sql.migrate`** remembers in the database which versions have run. To change the table later, add `Migration { version: 2, … }` and never edit the first.
- **`fails { sql.Error }`** means that the function can fail with this error. `?` passes the error on, and `work` turns it into the message `.Failed`.
- **`needs { database.Database }`** says that the function uses a database without saying which. You decide that in step 5.

## Step 3: Send the work from update

In `app/app.blood`, `Component` gets a third type, `Work`. The changes are in `Msg`, `update` and the new function `wants`:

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

pub struct Model {
    pub nav: routes.Nav
    pub tasks: Vec<Task> = []
    pub typed: str = ""
    pub loaded: bool = false
    pub wrong: str = ""
}

pub fn start() -> Model { Model { nav: routes.Nav.new<Screen>() } }

pub enum Msg {
    Walk(routes.Step)
    Open(i64)
    Type(str)
    Add
    Change(Task)
    Remove(i64)
    Loaded(Vec<Task>)
    Added(Task)
    Failed(str)
}

impl ui.Component<Msg, (), Work> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> { pages(m, mut u) }

    fn update(mut m: Model, move msg: Msg, mut todo: ui_host.Todo<(), Work>) {
        match move msg {
            .Walk(step) => { let _ = m.nav.take(step) }
            .Open(id) => m.nav.go<Screen>(.One { id })
            .Type(text) => m.typed = text
            .Add => {
                let title = m.typed.trim().clone()
                if !title.is_empty() { todo.work.push(.Add(title)); m.typed = "" }
            }
            .Change(task) => {
                m.tasks = [if t.id == task.id { task.clone() } else { t.clone() } for t in m.tasks]
                todo.work.push(.Save(task))
            }
            .Remove(id) => {
                let _ = m.nav.back_to<Screen>(.All)
                m.tasks.retain({ t => t.id != id })
                todo.work.push(.Remove(id))
            }
            .Loaded(all) => { m.tasks = all; m.loaded = true }
            .Added(task) => { m.tasks.push(task); m.wrong = "" }
            // What is on the screen may not be what was written: read it again.
            .Failed(why) => { m.wrong = why; m.loaded = false }
        }
    }

    fn wants(m: Model) -> Vec<ui_work.Job<Work>> { if m.loaded { [] } else { [ui_work.Job { key: "load", cmd: Work.Load }] } }

    fn themes(_m: Model, mut t: ui_host.Themes) { t.window(ui_kit.skin("default"), .None) }
}
```

There are two ways to ask for work, and this app uses both:

| | For | Example here |
| --- | --- | --- |
| `todo.work.push(…)` | Something to do once, that must not be cancelled | Save, add, remove |
| `wants` | Something the model needs in its present state. It starts when its key appears and is cancelled when the key disappears | Load the list while `loaded` is false |

After `.Failed`, `loaded` is false again, so the list is read from the database once more and shows what is really stored.

`.Change` updates the model at once and saves afterwards. The user never waits for the disk.

## Step 4: Show errors, and do not say "empty" too early

`list_page` in `app/pages.blood` shows the error, and the empty state only once the list was loaded:

```blood
fn list_page(m: Model, mut at: ui_nav.At, mut u: ui.Ui) -> Option<Msg> {
    let msg: Option<Msg> = .None
    let _ = at.page(mut u, ui_host.Bar {}) { mut u =>
        u.scroll("w-full flex-1 min-h-0") { mut u =>
            u.col("w-full p-4 gap-4 pb-safe") { mut u =>
                if form(m.typed, mut u) is .Some(x) { msg = .Some(x) }
                u.item("wrong") { mut u => if !m.wrong.is_empty() { u.paragraph("The database did not do that: ${m.wrong}", "text-sm text-destructive") } }
                if m.loaded && m.tasks.is_empty() {
                    let _ = ui_kit.empty_state(mut u, ui_kit.Empty { title: "Nothing to do", detail: "What you add is listed here.", icon: "check" })
                }
                u.col("w-full") { mut u => for t in m.tasks { u.item("${t.id}") { mut u => if row(t, mut u) is .Some(x) { msg = .Some(x) } } } }
            }
        }
    }
    msg
}
```

## Step 5: Open the database

`app/` now needs a database, and the entry package of each system provides one. An entry package that does not provide it no longer compiles. This step shows macOS and explains the parts; step 6 has the code for iOS, Linux, Windows and Android.

Replace `cmd/macos/main.blood`:

```blood
/// The window on a Mac, the file of the database, and a thread that works on it.
namespace tasks_macos

pub fn main() -> u8 {
    provide { std.Unsafe, std.sys.Host, std.tasks.PoolTasks, ui_appkit.Kit, database_sqlite.Engine } {
        try {
            provide { database_sqlite.File(place(), database_sqlite.Options {}), ui_appkit.AppKit } {
                tasks.begin()?
                let app = ui.window(tasks.start(), 480.0, 600.0, 2.0)
                let line: ui_work.Line<tasks.Work, tasks.Msg> = ui_work.Line.new()
                scope {
                    // One at a time, so that what was written last is what stays.
                    let crew = fork { line.serve(1, { w => tasks.work(w) }, { => ui_appkit.wake() }) }
                    let desk = line.desk()
                    ui_appkit.run_with(mut app, ui_host.Shell { title: tasks.TITLE, least_width: 320.0, least_height: 400.0 }, mut desk) { _ => .None }
                    if desk.leave(ui_work.Patience {}) != .All { std.sys.Process.exit(1) }
                    crew.join_ok()
                }
                line.close()
            }
            0
        } catch { e => { std.sys.Stdio.eprintln("tasks: the database does not open: $e"); 1 } }
    }
}

/// Where a Mac keeps what an app writes for itself.
fn place() -> str needs { std.sys.Env, std.sys.Fs } {
    let folder = "${std.sys.Env.var("HOME") ?? "."}/Library/Application Support/Tasks"
    std.sys.Fs.make_dir_all(folder) ?? ()
    "$folder/tasks.db"
}
```

- `provide { … }` says what the needs in the types mean from here on. `database_sqlite.File` is a database in a file; the tests will provide `database_sqlite.Memory` instead.
- `ui_work.Line` is the queue between the window and the thread. `line.serve(1, …)` runs one job at a time, so writes happen in the order in which they were asked for.
- `desk.leave` waits for writes that are not finished when the window is closed.

Its `package.blood` names what it uses:

```blood
/// The app on a Mac.
Package {
    name: "tasks_macos"
    version: "0.1.0"
    entry: "tasks_macos.main"
    deps: [
        Dep { name: "database_sqlite", allow_ffi: true, caps: [.Clock] }
        Dep { name: "tasks", allow_ffi: true, caps: [.Clock] }
        Dep { name: "ui" }
        Dep { name: "ui_host" }
        Dep { name: "ui_work" }
        Dep { name: "ui_appkit", allow_ffi: true }
    ]
    caps: [.Clock, .Env, .Fs, .Process, .Scheduler, .Stdio]
    ffi: Ffi { symbols: [] }
}
```

Run `verx dev`, add some tasks, close the window and run it again. They are still there. On a Mac, you can look at the file with the tool of SQLite:

```sh
sqlite3 ~/Library/Application\ Support/Tasks/tasks.db "select * from tasks"
```

## Step 6: The other systems

The other entry packages have the same parts. They differ in how the window opens and where the file lies:

| System | The window | The file |
| --- | --- | --- |
| iOS | UIKit starts the app and calls a function when it has a window | In the folder of the app on the device |
| Linux | As on a Mac | `~/.local/share/tasks` |
| Windows | As on a Mac, but opening it can fail | `%LOCALAPPDATA%\Tasks` |
| Android | The system calls `app_main`. The size of the window is that of the screen | In the private folder of the app |

You only need those you build for.

### iOS

`cmd/ios/main.blood`:

```blood
/// The same on an iPhone and an iPad. UIKit calls `opens` when it has a window for the app.
namespace tasks_ios

/// A function in C, because the app has threads: see `ui_uikit.start_opens`.
@c_fn("app_opens")
fn opens(_this: Option<std.ffi.Ptr<u8>>, _name: Option<std.ffi.Ptr<u8>>, window: Option<std.ffi.Ptr<u8>>) {
    provide { std.Unsafe, std.sys.Host, std.tasks.PoolTasks, ui_uikit.Kit, ui_uikit.WakeSys, database_sqlite.Engine } {
        try {
            provide { database_sqlite.File(place(), database_sqlite.Options {}), ui_uikit.UIKit } {
                tasks.begin()?
                let stage = ui_uikit.stage(window) ?? return
                let app = ui.window(tasks.start(), 390.0, 800.0, 3.0)
                let line: ui_work.Line<tasks.Work, tasks.Msg> = ui_work.Line.new()
                scope {
                    let crew = fork { line.serve(1, { w => tasks.work(w) }, { => ui_uikit.wake() }) }
                    let desk = line.desk()
                    ui_uikit.run_with(mut app, stage, mut desk) { _ => .None }
                    if desk.leave(ui_work.Patience {}) != .All { std.sys.Process.exit(1) }
                    crew.join_ok()
                }
                line.close()
            }
        } catch { e => std.sys.Stdio.eprintln("tasks: the database does not open: $e") }
    }
}

@export("app_main")
pub fn app_main() -> i32 { provide { std.Unsafe, ui_uikit.Kit, objc.ClassRuntime, ui_uikit.Entry } { ui_uikit.start_opens() } }

fn place() -> str needs { std.sys.Env, std.sys.Fs } {
    let folder = "${std.sys.Env.var("HOME") ?? "."}/Library/Application Support/Tasks"
    std.sys.Fs.make_dir_all(folder) ?? ()
    "$folder/tasks.db"
}
```

`cmd/ios/package.blood`:

```blood
/// The app on an iPhone and an iPad.
Package {
    name: "tasks_ios"
    version: "0.1.0"
    deps: [
        Dep { name: "bloodobjc", allow_ffi: true }
        Dep { name: "database_sqlite", allow_ffi: true, caps: [.Clock] }
        Dep { name: "tasks", allow_ffi: true, caps: [.Clock] }
        Dep { name: "ui" }
        Dep { name: "ui_host" }
        Dep { name: "ui_work" }
        Dep { name: "ui_uikit", allow_ffi: true }
    ]
    caps: [.Clock, .Env, .Fs, .Process, .Scheduler, .Stdio]
    ffi: Ffi { symbols: ["app_main", "app_opens"] }
}
```

### Linux

`cmd/linux/main.blood`:

```blood
/// The window on Linux, the file of the database, and a thread that works on it.
namespace tasks_linux

pub fn main() -> u8 {
    provide { std.Unsafe, std.sys.Host, std.tasks.PoolTasks, ui_gtk.Kit, ui_gtk.WakeSys, database_sqlite.Engine } {
        adw.init()
        try {
            provide { database_sqlite.File(place(), database_sqlite.Options {}), ui_gtk.NoPages, ui_gtk.GTK } {
                tasks.begin()?
                let app = ui.window(tasks.start(), 480.0, 600.0, 1.0)
                let line: ui_work.Line<tasks.Work, tasks.Msg> = ui_work.Line.new()
                scope {
                    // One at a time, so that what was written last is what stays.
                    let crew = fork { line.serve(1, { w => tasks.work(w) }, { => ui_gtk.wake() }) }
                    let desk = line.desk()
                    ui_gtk.run_with(mut app, ui_host.Shell { title: tasks.TITLE, id: "org.example.tasks", least_width: 320.0, least_height: 400.0 }, mut desk) { _ => .None }
                    if desk.leave(ui_work.Patience {}) != .All { std.sys.Process.exit(1) }
                    crew.join_ok()
                }
                line.close()
            }
            0
        } catch { e => { std.sys.Stdio.eprintln("tasks: the database does not open: $e"); 1 } }
    }
}

/// Where a desktop keeps what an app writes for itself, usually `~/.local/share`.
fn place() -> str needs { ui_gtk.Kit, std.sys.Fs } {
    let folder = "${glib.user_data_dir()}/tasks"
    std.sys.Fs.make_dir_all(folder) ?? ()
    "$folder/tasks.db"
}
```

`cmd/linux/package.blood`:

```blood
/// The app on Linux, with GTK.
Package {
    name: "tasks_linux"
    version: "0.1.0"
    entry: "tasks_linux.main"
    deps: [
        Dep { name: "adw", allow_ffi: true }
        Dep { name: "database_sqlite", allow_ffi: true, caps: [.Clock] }
        Dep { name: "glib", allow_ffi: true }
        Dep { name: "tasks", allow_ffi: true, caps: [.Clock] }
        Dep { name: "ui" }
        Dep { name: "ui_gtk", allow_ffi: true }
        Dep { name: "ui_host" }
        Dep { name: "ui_work" }
    ]
    caps: [.Clock, .Env, .Fs, .Process, .Scheduler, .Stdio]
    ffi: Ffi { symbols: [] }
}
```

### Windows

`cmd/windows/main.blood`:

```blood
/// The window on Windows, the file of the database, and a thread that works on it.
namespace tasks_windows

pub fn main() -> u8 {
    provide { std.Unsafe } { provide { std.sys.Host, std.tasks.PoolTasks, ui_winui.Kit, database_sqlite.Engine } {
        try {
            provide { database_sqlite.File(place(), database_sqlite.Options {}), ui_winui.WinUi3 } { tasks.begin()?; show() }
        } catch { e => { std.sys.Stdio.eprintln("tasks: the database does not open: $e"); 1 } }
    } }
}

fn show() -> u8 needs { ui_winui.Kit, ui_winui.Views, ui_host.Platform, database.Database, std.Unsafe, std.sys.Clock, std.sys.Process, std.sys.Stdio, std.tasks.Tasks } {
    let app = ui.window(tasks.start(), 480.0, 600.0, 1.0)
    let line: ui_work.Line<tasks.Work, tasks.Msg> = ui_work.Line.new()
    let ended = scope {
        // One at a time, so that what was written last is what stays.
        let crew = fork { line.serve(1, { w => tasks.work(w) }, { => ui_winui.wake() }) }
        let desk = line.desk()
        let ended = try ui_winui.run_with(mut app, ui_host.Shell { title: tasks.TITLE, id: "org.example.tasks", least_width: 320.0, least_height: 400.0 }, mut desk) { _ => .None }
        if desk.leave(ui_work.Patience {}) != .All { std.sys.Process.exit(1) }
        crew.join_ok()
        ended
    }
    line.close()
    if ended is .Err(e) { std.sys.Stdio.eprintln(e.message()); 1 } else { 0 }
}

/// Where Windows keeps what an app writes for one user of this computer.
fn place() -> str needs { std.sys.Env, std.sys.Fs } {
    let folder = "${std.sys.Env.var("LOCALAPPDATA") ?? "."}\\Tasks"
    std.sys.Fs.make_dir_all(folder) ?? ()
    "$folder\\tasks.db"
}
```

`cmd/windows/package.blood`:

```blood
/// The app on Windows, with WinUI.
Package {
    name: "tasks_windows"
    version: "0.1.0"
    entry: "tasks_windows.main"
    deps: [
        Dep { name: "database", caps: [.Clock] }
        Dep { name: "database_sqlite", allow_ffi: true, caps: [.Clock] }
        Dep { name: "tasks", allow_ffi: true, caps: [.Clock] }
        Dep { name: "ui" }
        Dep { name: "ui_host" }
        Dep { name: "ui_winui", allow_ffi: true }
        Dep { name: "ui_work" }
    ]
    caps: [.Clock, .Env, .Fs, .Process, .Scheduler, .Stdio]
    ffi: Ffi { symbols: [] }
}
```

### Android

`cmd/android/main.blood`:

```blood
/// The app on Android, the file of the database, and a thread that works on it.
namespace tasks_android

@export("app_main")
pub fn app_main() -> i32 {
    provide { std.sys.Host, std.tasks.PoolTasks, ui_android.Kit, database_sqlite.Engine } {
        try {
            // The folder is there from the start, and goes when the app is removed.
            provide { database_sqlite.File("${ui_android.own_folder()}/tasks.db", database_sqlite.Options {}), ui_android.Android } { tasks.begin()?; show() }
        } catch { e => { std.sys.Stdio.eprintln("tasks: the database does not open: $e"); 1 } }
    }
}

fn show() -> i32 needs { ui_android.Kit, ui_android.Views, ui_host.Platform, database.Database, std.sys.Clock, std.sys.Process, std.sys.Stdio, std.tasks.Tasks } {
    let app = ui.window(tasks.start(), 0.0, 0.0, 1.0)
    let line: ui_work.Line<tasks.Work, tasks.Msg> = ui_work.Line.new()
    let ended = scope {
        // One at a time, so that what was written last is what stays.
        let crew = fork { line.serve(1, { w => tasks.work(w) }, { => ui_android.wake() }) }
        let desk = line.desk()
        let ended = try ui_android.run_with(mut app, mut desk) { _ => .None }
        if desk.leave(ui_work.Patience {}) != .All { std.sys.Process.exit(1) }
        crew.join_ok()
        ended
    }
    line.close()
    if ended is .Err(jni.Thrown { what }) { std.sys.Stdio.eprintln("tasks: $what"); 1 } else { 0 }
}
```

`cmd/android/package.blood`:

```blood
/// The app on Android.
Package {
    name: "tasks_android"
    version: "0.1.0"
    deps: [
        Dep { name: "database", caps: [.Clock] }
        Dep { name: "database_sqlite", allow_ffi: true, caps: [.Clock] }
        Dep { name: "jni", allow_ffi: true }
        Dep { name: "tasks", allow_ffi: true, caps: [.Clock] }
        Dep { name: "ui" }
        Dep { name: "ui_android", allow_ffi: true }
        Dep { name: "ui_host" }
        Dep { name: "ui_work" }
    ]
    caps: [.Clock, .Env, .Fs, .Process, .Scheduler, .Stdio]
    ffi: Ffi { symbols: ["app_main"] }
}
```

## What you have

An app that keeps its data, never blocks its window, and shows an error if the database does not work. All of the logic is in `app/`, which has no idea of files or threads.

That is what makes the next part short: [part 4, tests](/docs/tutorial-tests).