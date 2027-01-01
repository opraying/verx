---
title: Debugging and developer tools
category: Shipping
order: 2
description: Replay messages, inspect the layout, slow motion down, and find out why something fails.
---
Verx has tools that run inside your app while you develop: one records every message and lets you go back, another shows the boxes of the layout. This page explains them, and what to do when something goes wrong.

## Replay what happened

Wrap the model with `ui_rewind.watch` where you create the window. It is one line in your `cmd/` package:

```blood
let app = ui.window(ui_rewind.watch(Model.start()), 900.0, 640.0, 2.0)
```

A button appears in the corner of the window. It lists the last 200 messages. Choose one to see what it changed in the model, and the app as it was then. `Msg` and `Model` need `@derive(Show)`.

To save the list, for instance for a bug report, call `written()`:

```blood
std.sys.println(app.app.model.written())
```

> [!WARNING]
> Everything in the model can be read there, including passwords the user typed. Do not use it in a release.

## Inspect the layout

`ui_inspect.inspector` draws a line around every box and shows the size, padding and classes of the one under the pointer. Declare it last, over the rest of the app, and only while you use it:

```blood
if u.shortcut("cmd+shift+i") { msg = .Some(.Inspect(!m.inspects)) }
if m.inspects && ui_inspect.inspector(mut u) { msg = .Some(.Inspect(false)) }
```

A press keeps a box selected while you move the pointer. While the inspector is open, the app does not receive presses. In a browser you can use the developer tools as well, since the app is HTML.

## Print a value

```blood
std.sys.println("model: ${m.items.len()} tasks")
```

`println` is not available in `view` and `update`, because they have no effects. Print in the function that performs commands or work, or use the replay above. `verx run` shows the output, also that of an Android device or an iPhone. For an app in the simulator, start it once more with its output:

```sh
xcrun simctl launch --console-pty --terminate-running-process booted org.example.tasks
```

## Slow motion down

```blood
todo.slow_motion(5.0)      // springs and transitions take five times as long
```

Put it behind a shortcut while you work on an animation.

## Read the reports

Some mistakes do not stop the app, but are reported on standard error with the place in the tree:

| Report | What it means |
| --- | --- |
| Two rows with one key | Two `u.item` in the same list have the same key. Use an id, not the text |
| `unless_same was given the same, and what is in it is not`, or `…, and the part "staff" in it is not what it was` | The part depends on a value that is not in the key. See [performance](/docs/performance) |
| An unknown class | A typo in a class, or one that the platform cannot do |

A window in a test has them in `w.scene.problems`, and `ui_wander` fails when there is one.

## Read a crash

A panic prints the message and the stack. For a release on macOS and iOS, set up [crash reports](/docs/updates-and-crashes), and turn addresses into names with `verx symbolize`.

A crash in the framework's own code is a bug. Please [report it](https://github.com/opraying/verx/issues) with the shortest sequence of steps you can find; the replay and `ui_wander` help with that.

## Check the project

```sh
verx doctor -t android-arm64     # is everything installed for this target?
verx check --strict              # is verx.jsonc correct?
verx inspect dist/macos-arm64/Tasks.app     # what is in the package, who signed it
```

## Where to go next

- [Troubleshooting](/docs/troubleshooting): known errors and their solutions.
- [Testing](/docs/testing).
