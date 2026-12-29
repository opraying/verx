---
title: Testing
category: Shipping
order: 1
description: Windows without a screen, steps in words, and a walker who presses everything.
---
Tests of an app need no screen, no simulator and no browser. `ui_host.Platform.Fake` is a system that keeps what it is told, and everything above it is the real thing: layout, focus, motion, hits.

```blood whole
namespace todos

pub struct Model { items: Vec<str> = ["Milk", "Bread"] }
pub enum Msg { Done(u64) }

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        u.col("p-4 gap-2") { mut u =>
            for i in 0..m.items.len() {
                u.item(m.items[i]) { mut u =>
                    if ui_kit.button(mut u, ui_kit.Button { label: "Done with ${m.items[i]}" }) { msg = .Some(.Done(i)) }
                }
            }
        }
        msg
    }
    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<()>) { match msg { .Done(i) => { let _ = try m.items.remove(i) } } }
}
```

## Three kinds

**The model alone.** A message in, another model out. Most rules of an app can be tested so.

**Steps, as a user takes them.** Each line names what to do by the role and the name that a screen reader says. The press goes through the real layout: a button that is covered, switched off or scrolled away is a failure.

**A walk at random.** `ui_wander` presses, types, drags, scrolls and changes the width, looks after each step, and shortens what it finds to the fewest steps.

```blood whole
namespace todos

test "a message" {
    provide { ui_host.Platform.Fake } {
        let w = ui.window(Model {}, 400.0, 300.0, 2.0)
        w.render()
        w.send(.Done(0))
        w.render()
        assert w.app.model.items == ["Bread"]
    }
}

test "in steps" {
    provide { ui_host.Platform.Fake } {
        let w = ui.window(Model {}, 400.0, 300.0, 2.0)
        assert ui_steps.run(mut w, "steps 1\npress button \"Done with Milk\"\ngone button \"Done with Milk\"") == ""
    }
}

test "nothing breaks, whatever one does" (seed: u64) {
    assert ui_wander.wander(ui_wander.Trip { walks: 1, seed }) { width => ui.window(Model {}, width, 800.0, 2.0) } == ""
}
```

What the walker finds:

- Mistakes that the scene reports, such as two rows with one key.
- What a real system would not survive, and what never comes to rest.
- Controls without a name, or with only a sign for one.
- What sticks out at the right and cannot be scrolled to, and a focus on something that nobody sees.
- What moves although nobody did anything.

## Services

Each service has a layer for tests, so nothing is read from the machine: `Clipboard.Memory`, `FilePanels.Scripted([…])`, `Locator.Fixed(…)`, a database in memory, `std.sys.MemFs` for files, `http.Client.Stub` for the network. Time is a value as well.

```blood
provide { std.sys.MemFs, file_panel.FilePanels.Scripted([.Chooses(["/a.json"]), .Leaves]), file_panel.Files.ByPath } { … }
```

## Pictures and films

On a Mac, `scripts/screens.py keep` and `check` compare pictures of the gallery from before a change with those after it, to the last byte. `scripts/film.py` records a motion frame by frame with a clock of its own, and says where something jumps.

## Running them

```sh
blood test apps/hello/app          # one package
blood test apps/hello/app -k word  # those with a word in their name
blood check                        # everything compiles, also what no test reaches
```