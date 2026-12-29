---
title: Tutorial 4: tests
category: Tutorial
order: 5
description: Test the app as a user does, with a real database in memory and no screen.
---
In this part you write tests for the [task app](/docs/tutorial-storage) that type, press buttons and check what is stored. They need no simulator and no window, so they run in a terminal and on any CI machine.

## Step 1: Open the app in a test

A test provides stand-ins for the system: `ui_host.Platform.Fake` is a platform without a screen, and `database_sqlite.Memory` is a real SQLite database that lives in memory. Put this into `app/app_tests.blood`:

```blood
namespace tasks

test "a new task goes to the database, and its answer into the list" {
    provide { ui_host.Platform.Fake, database_sqlite.Engine, database_sqlite.Memory(database_sqlite.Options {}) } {
        begin()?
        let w = ui.window(start(), 390.0, 700.0, 2.0)
        assert ui_steps.run(mut w, "steps 1\ntype \"Water the plants\" into textbox \"New task\"\npress button \"Add\"") == ""
        settle(mut w)
        assert [t.title.clone() for t in w.app.model.tasks] == ["Water the plants"]
        assert ui_steps.run(mut w, "steps 1\npress checkbox \"Water the plants\"") == ""
        settle(mut w)
        assert work(.Load) is .Some(.Loaded(all)) && all.len() == 1 && all[0].done
        assert w.scene.problems.is_empty()
    }
}

test "a task is deleted only when asked" {
    provide { ui_host.Platform.Fake, database_sqlite.Engine, database_sqlite.Memory(database_sqlite.Options {}) } {
        begin()?
        let _ = work(.Add("Call Sam"))
        let w = ui.window(start(), 390.0, 700.0, 2.0)
        settle(mut w)
        assert ui_steps.run(mut w, "steps 1\npress button \"Open Call Sam\"\npress button \"Delete\"\npress button \"Cancel\"") == ""
        settle(mut w)
        assert w.app.model.tasks.len() == 1
    }
}

/// Does what the app asked for, as the loop of a system does it on another thread.
fn settle(mut w: ui_host.Window<ui.Program<Model>, Msg, (), Work>) needs { ui_host.Platform, database.Database } {
    w.render()
    let orders = move w.todo.work
    w.todo.work = []
    for job in ui.Component.wants(w.app.model) { if work(job.cmd) is .Some(msg) { w.send(move msg) } }
    for order in orders { if work(order) is .Some(msg) { w.send(move msg) } }
    w.render()
}

test "the pages fit together" { assert routes.Tree.of<Screen>().problems().is_empty() }
```

## Step 2: Run them

```sh
blood test app
```

All three pass. To run only some, name a word of their title:

```sh
blood test app -k deleted
```

## Step 3: Read what a test does

`ui_steps.run` uses the app as a person would, by role and accessible name: `type "…" into textbox "New task"`, `press button "Add"`. If it cannot find an element, it returns a message that says what it looked for and what is on the screen. An empty string means that every step worked.

Two things follow from this:

- A button without a name cannot be pressed by a test, and a screen reader user cannot find it either. Tests like these check a part of your accessibility.
- Classes and layout can change without breaking a test.

`settle` does what the background thread does in the real app: it takes the work the app asked for, runs it, and sends the answers back. Because the test does this itself, nothing happens at a random time and there is no waiting.

The last test checks that the pages and layouts fit together, for instance that no two layouts have the same address.

## Step 4: See a test fail

In `app/app.blood`, remove `m.typed = ""` from `.Add` and run the tests. They still pass, because nothing checks that the input is cleared. Add that check to the first test, after the first `settle`:

```blood
assert w.app.model.typed == ""
```

Now it fails, and prints both sides of the comparison. Put the line back, and it passes.

This is a good habit in general: see a new test fail once, so that you know it tests something.

## Step 5: Check everything

```sh
blood check       # types and ownership in all packages
blood test app
verx check        # mistakes in verx.jsonc
```

## What you have

Tests for adding, finishing and deleting a task, against a real database. [Testing](/docs/testing) has more: screenshots, accessibility rules, and a test that wanders through the app and presses everything.

Next: [part 5, an icon and a release](/docs/tutorial-release).
