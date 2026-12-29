---
title: Getting started
category: Start
order: 1
description: Get the tools, make an app, and see it run on this machine and in a simulator.
---
Verx is young. There is no installer yet: you take the repository, build the tool `verx` from it, and keep your app in the same workspace. Interfaces still change between versions.

## What you need

- A Mac with Xcode. That is where most of the work on Verx is done, and what apps for Apple's systems need in any case.
- Blood 0.0.25. The workspace names its version, and `blood` changes over to it by itself.
- For other systems, their tools: an NDK for Android, a sysroot for Linux, the Windows SDK. `verx doctor` says which are missing and how to get them.

```sh
git clone https://github.com/opraying/verx && cd verx
blood build verx.main -o out/verx
out/verx doctor
```

## Look at everything first

The gallery is an app with every component in it, and it is made with nothing that you do not have.

```sh
out/verx run -C apps/gallery
```

## Make an app

```sh
out/verx new apps/hello --name "Hello"
out/verx dev -C apps/hello
```

`new` writes the folder and adds its packages to `workspace.blood`. `dev` makes the app, opens it, and does so again whenever a file of it is saved.

| File | What it is |
| --- | --- |
| `verx.jsonc` | The name, the id, the systems and what is packed |
| `app/app.blood` | What the app shows and does, the same on every system |
| `app/app_tests.blood` | Its first test |
| `cmd/macos/main.blood` | What starts it on a Mac |
| `cmd/ios/main.blood` | What starts it on an iPhone and an iPad |

A package that is for one system lies in `cmd/` and is small: it says who answers the services that the app asks for, and opens a window. All else is in `app/`.

## What is in it

This is the whole app. A model, the messages that change it, and a view.

```blood whole
namespace hello

pub struct Model { count: i64 = 0 }

pub enum Msg { More, Less }

pub fn start() -> Model { Model {} }

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        u.col("h-full items-center justify-center gap-4 p-8 bg-background") { mut u =>
            u.text("${m.count}", "text-5xl font-semibold tabular-nums text-foreground")
            u.row("gap-2") { mut u =>
                if ui_kit.button(mut u, ui_kit.Button { label: "Less", kind: .Outline, disabled: m.count == 0 }) { msg = .Some(.Less) }
                if ui_kit.button(mut u, ui_kit.Button { label: "More" }) { msg = .Some(.More) }
            }
        }
        msg
    }

    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<()>) {
        match msg { .More => m.count += 1, .Less => m.count -= 1 }
    }
}
```

[What an app is](/docs/app-model) explains each part.

## Test it

A test opens the window on a system that only pretends, so it needs no screen and takes milliseconds.

```blood whole
namespace hello

test "it counts" {
    provide { ui_host.Platform.Fake } {
        let w = ui.window(start(), 480.0, 360.0, 2.0)
        w.render()
        w.send(.More)
        w.send(.More)
        w.send(.Less)
        w.render()
        assert w.app.model.count == 1 && w.scene.problems.is_empty()
    }
}
```

```sh
blood test apps/hello/app
```

## Open it elsewhere

```sh
out/verx devices                                  # what an app can be opened on
out/verx run -C apps/hello -t ios-sim-arm64       # in a simulator
```

A new app starts with macOS and iOS. For Android, Windows, Linux and the web it needs a package in `cmd/` for each: copy the one of the gallery, `apps/gallery/cmd/SYSTEM`, and name it under `entry` in `verx.jsonc`. [Packaging](/docs/packaging) has the list.

## Where to go next

- [Layout and classes](/docs/layout) and [components](/docs/components), to build a screen.
- [Navigation](/docs/navigation), as soon as there is a second one.
- [Architecture](/docs/architecture-overview), for how one tree becomes a window on every system.
