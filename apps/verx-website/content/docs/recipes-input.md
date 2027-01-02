---
title: Files, dragging and shortcuts
category: Recipes
order: 2
description: Open and save files, accept dropped files, sort by dragging, and add shortcuts with a command palette.
---
Short solutions for input. [Input and gestures](/docs/input) explains the calls they use.

Besides `ui`, `ui_host` and `ui_kit`, the examples use the package `file_panel`. Add it to the `deps` in `app/package.blood`, as [project structure](/docs/project-structure#add-a-dependency) shows.

## Let the user choose a file

Opening a file panel takes two steps, because the user can take as long as they like. `choose` returns a number. When the panel closes, the bell `file_panel.ANSWERED` rings and you ask for the answer.

```blood whole
namespace opens_files

pub struct Model { panel: u64 = 0, text: str = "", wrong: str = "" }
pub enum Msg { Choose, Panel(u64), Look, Chosen(file_panel.File), Read(str), Failed(str) }
/// For the main thread.
pub enum Act { Choose, Look(u64) }
/// For a background thread.
pub enum Work { Read(file_panel.File) }

pub fn perform(act: Act) -> Option<Msg> needs { file_panel.FilePanels } {
    match act {
        .Choose => try { .Some(.Panel(file_panel.FilePanels.choose(file_panel.Wanted { endings: ["txt", "md"] })?)) } catch { t => .Some(.Failed(t.why.clone())) }
        .Look(panel) => match file_panel.FilePanels.answer(panel) {
            .Files(all) => .Some(.Chosen(all[0].clone()))
            .Not(t) => if t.worth_saying() { .Some(.Failed(t.why.clone())) } else { .None }      // not if the user cancelled
            _ => .None
        }
    }
}

pub fn work(w: Work) -> Option<Msg> needs { file_panel.Files } {
    let Work.Read(f) = w
    try { .Some(.Read(std.text.from_utf8(file_panel.Files.read(f)?)?)) } catch { _ => .Some(.Failed("${f.name} is not a text file.")) }
}

impl ui.Component<Msg, Act, Work> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        if u.rang(file_panel.ANSWERED) { msg = .Some(.Look) }
        u.col("p-4 gap-3") { mut u =>
            if ui_kit.button(mut u, ui_kit.Button { label: "Open…" }) { msg = .Some(.Choose) }
            if !m.wrong.is_empty() { u.paragraph(m.wrong, "text-destructive") }
            u.paragraph(m.text, "select-text")
        }
        msg
    }
    fn update(mut m: Model, move msg: Msg, mut todo: ui_host.Todo<Act, Work>) {
        match move msg {
            .Choose => todo.cmds.push(.Choose)
            .Panel(n) => m.panel = n
            .Look => todo.cmds.push(.Look(m.panel))
            .Chosen(f) => { m.wrong = ""; todo.work.push(.Read(f)) }
            .Read(text) => m.text = text
            .Failed(why) => m.wrong = why
        }
    }
}
```

`many: true` allows several files and `folder: true` asks for a folder. To save, call `FilePanels.save(name, bytes)`; it writes the file for you.

Provide the panel in `cmd/`, for instance `file_panel_appkit.AppKit` together with `file_panel.Files.ByPath` on a Mac. The entry package handles the commands: pass `{ act => opens_files.perform(act) }` to `run_with`. In a test, `FilePanels.Scripted([.Chooses(["/notes.txt"])])` plays the user.

> [!NOTE]
> A `File` is valid until the app quits. On iOS and Android its address is not a path, so always read it with `Files.read`.

## Let the user choose a photo

[`photo_panel`](/api/photo_panel) opens the photo library or the camera. Choosing needs no permission: the app gets only what the user picked.

```blood
.Add =>  m.panel = photo_panel.PhotoPanels.choose(photo_panel.Wanted { most: 5, largest: 2048 })?
.Take => m.panel = photo_panel.PhotoPanels.take(2048)?
// When u.rang(photo_panel.ANSWERED):
match photo_panel.PhotoPanels.answer(m.panel) {
    .Photos { files, missed } => m.add(files, missed)
    .Not(t) => if t.worth_saying() { m.note = t.why.clone() }
    _ => {}
}
```

- The files are JPEG, PNG or GIF, without the place and time of the photo. Read them with `file_panel.Files`.
- They are temporary. Copy what you keep, then call `end`.
- `missed` counts photos that could not be loaded, for example from iCloud without a network. Tell the user.
- Show the button for the camera only if `can_take()` is true. The app has to say in `verx.jsonc` what it needs the camera for: see [platform services](/docs/platform-services).
- It works on iPhone, iPad, Mac and in browsers so far; the Mac has no camera panel, and a browser opens the camera only on a phone. In a browser, call it from a click or a key press. Elsewhere provide `PhotoPanels.Without`, and let the user [choose a file](/docs/recipes-input#let-the-user-choose-a-file) instead.

## Accept files dropped on the app

`files_over` says that files are being held over the element, and `files_dropped` that they were released:

```blood whole
namespace drops

@derive(bind.Pack)
struct Over { on: bool = false }

pub fn drop_zone(mut u: ui.Ui) -> Vec<file_panel.File> {
    let got: Vec<file_panel.File> = []
    u.with_state(Over {}) { mut u, mut over =>
        u.col("w-full h-40 items-center justify-center rounded-xl border border-dashed ${if over.on { "border-primary bg-muted" } else { "border-line" }}") { mut u =>
            u.text(if over.on { "Drop to add" } else { "Drag files here" }, "text-muted-foreground")
        }
        if u.files_over() is .Some(on) { over.on = on }
        if u.files_dropped() is .Some(d) { over.on = false; got = [file_panel.File.at(p) for p in d.paths] }
    }
    got
}
```

Offer a button with a file panel too. Not everybody can drag, and phones have nothing to drag from.

### Pasted pictures and files

`files_dropped` also hears of what is pasted into a field inside the element. So a message field in such a box takes a screenshot with `Cmd+V`, and text still goes into the field. This works on macOS, iPhone, iPad and in the browser, not yet on Windows, Linux and Android.

What comes from another app can be anything. Check the type and the size before you read a file, and do not open it by itself.

## Sort a list by dragging

`ui_kit.sortable` gives each row a handle. It works with a mouse, with a finger, and with the arrow keys:

```blood whole
namespace sorts

/// Returns the row that was moved, and its new position.
pub fn tracks(mut u: ui.Ui, names: [str]) -> Option<(u64, u64)> {
    ui_kit.sortable(mut u, names.len, ui_kit.Sortable { names: names.to_vec() }) { mut u, i, held =>
        u.text(names[i], if held { "font-medium" } else { "" })
    }
}

pub fn moved(mut names: Vec<str>, from: u64, to: u64) {
    let one = try names.remove(from)
    if one is .Ok(name) { let _ = try names.insert(to, name.clone()) }
}

test "a row moves to its new place" {
    let all: Vec<str> = ["a", "b", "c"]
    moved(mut all, 0, 2)
    assert all == ["b", "c", "a"]
}
```

## Drag something freely

```blood whole
namespace cards_drag

@derive(bind.Pack, Copy)
struct At { x: f64 = 0.0, y: f64 = 0.0, from_x: f64 = 0.0, from_y: f64 = 0.0 }

pub fn card(mut u: ui.Ui) {
    u.with_state(At {}) { mut u, mut at =>
        u.col("absolute left-[${at.x}px] top-[${at.y}px] w-40 h-24 rounded-xl bg-primary cursor-grab") { _u => () }
        if u.drag(ui_host.Grip {}) is .Some(d) {
            if d.phase == .Start { at.from_x = at.x; at.from_y = at.y }
            at.x = at.from_x + d.gesture.dx
            at.y = at.from_y + d.gesture.dy
        }
    }
}
```

[Motion](/docs/motion) shows how the card continues with the speed of the hand when it is released.

## Drag something from one place to another

Give what can be dragged a `drag_item`: two words that say what kind of thing it is, and which one. Where it can go, ask `dragged_item` whether it fits, and hear of it with `drop_target`:

```blood whole
namespace boxes

@derive(bind.Pack)
struct Boxes { done: Vec<str> = [], over: bool = false }

fn task(mut u: ui.Ui, name: str) {
    u.item(name) { mut u =>
        let _ = u.pressable("") { mut u =>
            let away = u.drag_item(ui_host.DragItem { kind: "task", id: name.clone() })
            u.text(name, "px-3 py-2 rounded-lg bg-card cursor-grab ${if away { "opacity-40" } else { "" }}")
        }
    }
}

pub fn boxes(mut u: ui.Ui, names: [str]) {
    u.with_state(Boxes {}) { mut u, mut s =>
        u.row("gap-4") { mut u =>
            u.col("w-40 h-60 p-2 gap-2 rounded-xl bg-muted") { mut u => for n in names { if !s.done.contains(n) { task(mut u, n) } } }
            u.col("w-40 h-60 p-2 gap-2 rounded-xl ${if s.over { "bg-accent" } else { "bg-muted" }}") { mut u =>
                let fits = u.dragged_item() is .Some(i) && !s.done.contains(i.id)
                match u.drop_target(fits) {
                    .Some(.Over(_, _)) => s.over = true
                    .Some(.Left) => s.over = false
                    .Some(.Dropped(i, _, _)) => { s.over = false; s.done.push(i.id.clone()) }
                    .None => {}
                }
                for n in s.done { task(mut u, n) }
            }
        }
        let held = u.dragged_item()
        u.drag_image("px-3 py-2 rounded-lg bg-card shadow-lg") { mut u => if held is .Some(i) { u.text(i.id, "") } }
    }
}
```

- A finger has to rest on the item first; a mouse drags at once. Near the edge of a list, the list scrolls.
- Of several targets around each other the innermost that fits gets it. `.Over` comes once, or with every movement if you pass `moves: true`; then the view runs each time.
- What lies in a popover can be dragged onto the window under it, and back; the popover stays open. Nothing under a modal dialog is a target while that is open. Declare `drag_image` in the window and not in the popover, and it is shown over both.
- From one window of the app to another it does not work. For files from other apps see [Accept files dropped on the app](#accept-files-dropped-on-the-app).
- In a `pressable` it works with the keyboard too: Space picks up the one that has the focus, Tab goes from one target that fits to the next, Space drops it and Escape puts it back. Only Enter presses it then. A screen reader says the `label` of each target, or the first words in it.
- VoiceOver and TalkBack offer "Pick up" as an action, and then an action for each target that fits. A node with `reader_acts` of its own offers only those.
- Rows that a list has not made yet, because they are out of sight, are no targets for the keyboard or a screen reader.

To move rows within a list, use `ui_kit.sortable` as above, and for columns of cards `ui_kit.kanban`. Both also work with the keyboard.

## A sheet that rests at several heights

Give the window `stops`, and say with `u.window_stop` which one it is at:

```blood whole
namespace places

@derive(bind.Pack)
struct Shown { open: bool = false, stop: u64 = 0 }

pub fn places(mut u: ui.Ui, names: [str]) {
    u.with_state(Shown {}) { mut u, mut s =>
        if ui_kit.button(mut u, ui_kit.Button { label: "Places" }) { s.open = true }
        let look = ui_host.WindowLook { title: "Places", width: 390.0, attached: true, stops: [0.3, 0.6, 1.0] }
        let done = u.drawer(s.open, look, "flex-col bg-background") { mut u =>
            if u.window_stop(s.stop) is .Some(at) { s.stop = at }
            u.scroll("w-full flex-1 min-h-0") { mut u =>
                u.col("w-full") { mut u => for name in names { u.item(name) { mut u => u.text(name, "p-3 shrink-0") } } }
            }
            u.row("w-full h-12 shrink-0 px-4 items-center") { mut u => u.text("${names.len()} places", "") }
        }
        if done { s.open = false }
    }
}
```

The user drags it on iPhone, iPad and Android, and `window_stop` returns the new stop once the sheet rests there. Call it before anything else in the body: it is about the node it is called in, and in another than the sheet it is reported as a problem. If you do not keep it, the sheet goes back. To move the sheet yourself, pass another number. What is at the lower edge, such as the last row here, stays there at each height, also while the sheet moves.

On other systems the window opens with the height of the stop, and the user cannot drag it from one to the other.

## Draw by hand

With `threshold: 0.0` a line begins where the finger or pen touches, and every point of a fast stroke arrives. Keep the lines, and take the last one away at `.Cancel`:

```blood whole
namespace ink_pad

@derive(bind.Pack)
struct Stroke { points: Vec<(f64, f64, f64)> }

@derive(bind.Pack)
struct Sheet { strokes: Vec<Stroke> = [] }

pub fn pad(mut u: ui.Ui) {
    u.with_state(Sheet {}) { mut u, mut sheet =>
        u.col("w-80 h-60 bg-white") { mut u =>
            if u.drag(ui_host.Grip { threshold: 0.0 }) is .Some(d) {
                let width = match u.held().pen { .Some(p) => 1.0 + 5.0 * p.pressure, .None => 3.0 }
                let at = (d.gesture.x0 + d.gesture.dx, d.gesture.y0 + d.gesture.dy, width)
                match d.phase {
                    .Start => sheet.strokes.push(Stroke { points: [at] })
                    .Cancel => if sheet.strokes.len() > 0 { sheet.strokes.truncate(sheet.strokes.len() - 1) }
                    _ => if sheet.strokes.len() > 0 { sheet.strokes[sheet.strokes.len() - 1].points.push(at) }
                }
            }
            u.canvas("size-full pointer-events-none") { mut c =>
                for s in sheet.strokes {
                    for i in 1..s.points.len() {
                        let (from, to) = (s.points[i - 1], s.points[i])
                        c.line(from.0, from.1, to.0, to.1, ui_host.Pen { width: to.2, paint: .Color(0x0f172affu32), cap: .Round })
                    }
                }
            }
        }
    }
}
```

`.Cancel` also comes when a pen touches the pad after the hand did: on iPhone, iPad and Android the pen is then the one that draws, and the line that the hand began has to go. While the pen writes, other fingers on the pad do nothing. If two fingers are zooming the pad with `u.zoom()`, the zoom ends where it is and the pen draws.

On iPhone and iPad, `u.ahead()` says where the system expects the pen to go next. A line drawn up to there stays closer to a fast pen. Keep these points beside the strokes, never in them: replace them at each event of the drag, and draw them after the last point of the line.

## Define commands once, with shortcuts and a palette

A list of `ui_kit.Command` serves the keyboard shortcuts, a searchable palette and a cheat sheet:

```blood whole
namespace commands

@derive(bind.Pack)
struct Open { palette: bool = false, sheet: bool = false }

fn all() -> Vec<ui_kit.Command> {
    [
        ui_kit.Command { id: "new", title: "New note", icon: "plus", shortcut: "cmd+n" }
        ui_kit.Command { id: "find", title: "Find", icon: "search", shortcut: "cmd+f" }
        ui_kit.Command { id: "export", title: "Export as PDF", words: ["print", "save"] }
    ]
}

/// Declare it once, at the top of the view. Returns the id of the command the user chose.
pub fn commands(mut u: ui.Ui) -> Option<str> {
    let chosen = ui_kit.command_keys(mut u, all())
    u.with_state(Open {}) { mut u, mut open =>
        if u.shortcut("cmd+k") { open.palette = true }
        if u.shortcut("?") { open.sheet = true }
        if ui_kit.command_palette(mut u, open.palette, all(), "What do you want to do?") is .Some(picked) {
            open.palette = false
            if picked is .Item(id) { chosen = .Some(id) }
        }
        if ui_kit.shortcut_sheet(mut u, open.sheet, all()) { open.sheet = false }
    }
    chosen
}
```

`cmd` is Control on Windows and Linux, and the palette shows it that way. On a Mac, put the same commands into the menu bar with `u.menu_bar`, since that is where Mac users look first.
