---
title: Testing
category: Shipping
order: 1
description: Test an app without a screen, simulator or browser: messages, user steps, and random input.
---
Tests of a Verx app run as a normal program. They use a fake platform that keeps everything in memory, while layout, focus, motion and hit testing are the real ones. A test therefore notices a button that is covered or scrolled out of view.

This is the app that the examples test:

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

## Write a test

A test has a name and a body, in a file whose name ends in `_tests.blood`. These are the three kinds you will use:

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

1. **A message.** Send one, then check the model. Use it for the rules of your app.
2. **Steps**, as a user takes them. They find elements by role and name, as a screen reader does.
3. **Random input.** `ui_wander` presses, types, drags, scrolls and resizes, and reduces a failure to the fewest steps.

## Describe steps

Each line of a script is one step. The first line is `steps 1`, the version of the format.

```blood
let trouble = ui_steps.run(mut w, "steps 1\ntype \"Buy bread\" into textbox \"New task\"\nkey \"Enter\"\nsee button \"Done with Buy bread\"")
assert trouble == ""
```

The steps are `press`, `type`, `drag`, `key`, `scroll to`, `see`, `gone` and `wait`. A drag names both ends: `drag row "Bread" above row "Milk"`, or `below`, or `to` for the middle.

`run` returns an empty text when all steps worked, and otherwise the line that failed and what was on the screen. The [tutorial](/docs/tutorial-tests) goes through a longer one.

## Test with random input

`wander` finds problems that nobody thinks of testing:

- two rows with the same key
- controls without an accessible name
- content that sticks out and cannot be scrolled to, or focus on something invisible
- something that moves although nothing happened
- a crash after an unusual sequence

It gets a seed from the test, and a failure prints the seed so that you can repeat it. One walk is enough while you write; use more before a release.

## Replace services

Every [platform service](/docs/platform-services) has a version for tests:

| Service | In a test |
| --- | --- |
| Files | `std.sys.MemFs` |
| Network | `http.Client.Stub(…)` |
| Database | A database in memory. See [data and queries](/docs/data) |
| File panel | `file_panel.FilePanels.Scripted([.Chooses(["/a.json"]), .Leaves])` |
| Clipboard | `clipboard.Clipboard.Memory` |
| Location | `location.Locator.Fixed(…)` |
| Notifications | `notices.Notices.Memory` |

```blood
provide { std.sys.MemFs, file_panel.FilePanels.Scripted([.Leaves]), file_panel.Files.ByPath } { … }
```

## Run the tests

```sh
blood test app                 # one package
blood test app -k basket       # tests with this word in their name
blood check                    # compiles everything, including code that no test reaches
```

## Limits

The fake platform measures text by itself, so line breaks can differ from those of a real system. Look at each system you ship for before a release. Native controls, the keyboard and the system's dialogs are not part of these tests.

## Where to go next

- [Debugging and developer tools](/docs/debugging).
- [Packaging](/docs/packaging), which also shows how to build in CI.
