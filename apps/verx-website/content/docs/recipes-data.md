---
title: Load and change data
category: Recipes
order: 1
description: Load data, debounce a search, page through a long list, and update optimistically.
---
Short, complete solutions for data in an app. The ideas behind them are in [data and queries](/docs/data) and the [app model](/docs/app-model).

Besides `ui`, `ui_host` and `ui_kit`, the examples use the packages `ui_work` and `answers`. Add them to the `deps` in `app/package.blood`, as [project structure](/docs/project-structure?at=add-a-dependency) shows.

## Load data when a screen opens

Return a job from `wants` while the data is missing. It starts when the screen opens and is cancelled if the user leaves first.

```blood whole
namespace opens

pub struct Model { shown: bool = false, text: Option<str> = .None }
pub enum Msg { Show(bool), Loaded(str) }
pub enum Work { Load }

impl ui.Component<Msg, (), Work> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        match m.text { .Some(t) => u.paragraph(t, "p-4"), .None => ui_kit.spinner(mut u, "Loading") }
        .None
    }
    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<(), Work>) {
        match move msg { .Show(on) => m.shown = on, .Loaded(t) => m.text = .Some(t) }
    }
    fn wants(m: Model) -> Vec<ui_work.Job<Work>> {
        if m.shown && m.text is .None { [ui_work.Job { key: "load", cmd: Work.Load }] } else { [] }
    }
}
```

If you want caching, reloading and error handling as well, use `answers.Book` as in [data and queries](/docs/data).

## Debounce a search

Give the job a delay with `after`. Each keystroke changes the key, so the waiting job is cancelled before it begins:

```blood whole
namespace search

pub struct Model { query: str = "", seen: str = "", found: Vec<str> = [] }
pub enum Msg { Type(str), Found(str, Vec<str>) }
pub enum Work { Find(str) }

impl ui.Component<Msg, (), Work> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        u.col("gap-3") { mut u =>
            if ui_kit.input(mut u, m.query, ui_kit.Input { label: "Search" }) is .Some(text) { msg = .Some(.Type(text)) }
            for f in m.found { u.item(f) { mut u => u.text(f, "") } }
        }
        msg
    }
    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<(), Work>) {
        match move msg {
            .Type(text) => m.query = text
            .Found(query, all) => { m.seen = query; m.found = all }
        }
    }
    fn wants(m: Model) -> Vec<ui_work.Job<Work>> {
        if m.query.is_empty() || m.query == m.seen { return [] }
        [ui_work.Job { key: "find ${m.query}", cmd: Work.Find(m.query.clone()), after: std.time.millis(300) }]
    }
}

test "a new letter replaces the search" {
    let m = Model { query: "ab" }
    let first = ui.Component.wants(m)[0].key.clone()
    m.query = "abc"
    assert ui.Component.wants(m).len() == 1 && ui.Component.wants(m)[0].key != first
}
```

You can try it in the [app model](/docs/app-model).

## Load a long list page by page

`answers.Pages` collects the pages, and `ui_kit.list_end` asks for the next one when the end comes near. It also shows a spinner, and an error with a button to retry.

```blood whole
namespace feed

@derive(Eq, Show)
pub struct Post { id: i64, title: str }

pub struct Model { feed: answers.Book<str, answers.Pages<Post, i64>, answers.Never<str, answers.Pages<Post, i64>>> }
pub enum Msg {
    More
    First(answers.Told<answers.Pages<Post, i64>>)
    Next(answers.AskMore<str, i64>, Result<answers.Page<Post, i64>, str>)
}
pub enum Work { First(answers.Ask<str>), Next(answers.AskMore<str, i64>) }

pub fn start() -> Model { let m = Model { feed: answers.new() }; m.feed.show(["feed"]); m }

impl ui.Component<Msg, (), Work> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        u.scroll("size-full") { mut u =>
            u.col("w-full p-4 gap-2") { mut u =>
                let _ = m.feed.with("feed") { all =>
                    for p in all.items { u.item("${p.id}") { mut u => u.text(p.title, "py-2") } }
                    if ui_kit.list_end(mut u, m.feed.beyond("feed"), all.items.len()) { msg = .Some(.More) }
                }
            }
        }
        msg
    }
    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<(), Work>) {
        match move msg {
            .More => m.feed.more("feed")
            .First(told) => m.feed.tell("feed", move told)
            // The name tells posts apart, so that one that moved to the next page is not shown twice.
            .Next(ask, page) => m.feed.tell_more(ask, page, { p => "${p.id}" })
        }
    }
    fn wants(m: Model) -> Vec<ui_work.Job<Work>> {
        let jobs = [ui_work.Job { key: "first@${a.at}", cmd: Work.First(a.clone()) } for a in m.feed.asks()]
        for a in m.feed.asks_more() { jobs.push(ui_work.Job { key: "next@${a.at}", cmd: Work.Next(a.clone()) }) }
        jobs
    }
}
```

`Page { items, next }` is what your server returns: the rows, and a cursor for the next page or `.None` at the end. [`apps/inbox`](https://github.com/opraying/verx/tree/main/apps/inbox) uses this with files.

## Update optimistically, and undo on failure

Show the change at once, send it, and take it back if the server refuses. You describe a change as a value, and `answers.Book` applies it to what it has. If a fresh answer arrives in the meantime, the change is applied to that one too.

```blood whole
namespace likes

/// The keys are ids of posts, the values how many people like them.
pub enum Edit { Like(i64) }

impl answers.Change<i64, u64> for Edit {
    fn touches(c: Edit, key: i64) -> bool { let Edit.Like(id) = c; id == key }
    fn apply(_c: Edit, _key: i64, mut value: u64) { value += 1 }
}

test "a like is shown at once and taken back if it fails" {
    let book: answers.Book<i64, u64, Edit> = answers.new()
    book.show([7])
    book.tell(7, answers.Told { value: .Some(10) })

    book.change(1, Edit.Like(7))            // in update, together with todo.work.push(.Like(1, 7))
    assert book.value(7) == .Some(11)

    book.done(1, false)                     // when the answer comes: it failed
    assert book.value(7) == .Some(10)
}
```

The number in `change` and `done` identifies the edit. Count it up in the model.

## Prefetch what will probably be opened

`u.likely()` is true when the pointer rests on a row for a moment, or when a finger touches it. Load the detail then, and it is there when the press ends:

```blood
if ui_kit.list_row(mut u, ui_kit.ListRow { title: e.name.clone(), chevron: true }) { msg = .Some(.Open(e.id)) }
if u.likely() { msg = .Some(.Ahead(e.id)) }        // in update: m.details.ahead(id)
```

## Pull to refresh

```blood
if ui_kit.pull_to_refresh(mut u, m.pulled, "Loading…", { mut u => rows(m, mut u) }) { msg = .Some(.Pulled) }
```

On `.Pulled`, set `m.pulled = true` and call `m.feed.from_start("feed")`, which begins at the first page again. Set `m.pulled` to `false` when `m.feed.reads("feed")` is.

## Reload when the app comes back

```blood
if u.presence() == .Some(.Front) { msg = .Some(.Came) }     // in update: m.feed.look_again()
```

`u.look_again(online, 60_000)` goes further: it is true when the app comes to the front, when the network returns, and otherwise once a minute.