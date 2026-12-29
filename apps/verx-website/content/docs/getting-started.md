---
title: Getting started
category: Start
order: 1
description: Install Verx, create an app, and see it run on your computer and in a simulator.
---
Verx is a framework for apps that run on macOS, iOS, Android, Windows, Linux and the web. You write the app once, in the language Blood, and Verx draws it with the native toolkit of each system. The command line tool `verx` creates, runs, builds and packages apps.

This page takes you from nothing to a running app that you have changed yourself.

## Install Verx

On a Mac or on Linux:

```sh
curl -fsSL https://verx.app/install.sh | sh
```

On Windows, in PowerShell:

```powershell
irm https://verx.app/install.ps1 | iex
```

The script puts `verx` into `~/.verx/bin` (on Windows into `%LOCALAPPDATA%\Programs\verx`) and offers to install the Blood compiler if you do not have it. Open a new terminal afterwards and check that it works:

```sh
verx --version
verx doctor
```

`verx doctor` says what is missing on your computer and how to get it. You only need the tools of the systems you build for:

| You develop on | You need |
| --- | --- |
| A Mac with Apple Silicon | Xcode 26 or later, for apps for macOS and iOS |
| Linux, x64 or arm64 | GTK 4 and libadwaita, which most desktops have, and `verx sdk install linux` |
| Windows, x64 | The C++ build tools of Visual Studio, and `verx sdk install winappsdk --accept-license`, which accepts the license of Microsoft's Windows App SDK |

> [!NOTE]
> There is no version of `verx` for Macs with an Intel processor. You can still build apps for them: `macos-x64` is one of the targets.

## Create an app

```sh
verx new hello
```

This creates the folder `hello`, which is a git repository with a small app in it: a counter with a view and a test. The framework is a submodule of the repository, so its version is pinned with your code.

| File | What it is |
| --- | --- |
| `verx.jsonc` | The name, the id and the version of the app, and the entry package of each system |
| `app/app.blood` | The app itself, the same on every system |
| `app/app_tests.blood` | Its test |
| `cmd/macos`, `cmd/ios`, … | A small package for each of macOS, iOS, Android, Linux and Windows that opens the window |
| `framework` | Verx, at the version your app uses |
| `workspace.blood` | The packages of the repository, and the version of the compiler |

[Project structure](/docs/project-structure) explains each of them.

## Run it

```sh
verx dev -C hello
```

`verx dev` builds the app, opens it, and builds and opens it again whenever you save a file. The first build takes the longest, because the framework is compiled too. If your change does not compile, the error is printed and the window you had stays open.

Without `-t`, the target is the system you are on: `verx dev` and `verx run` work on macOS, Linux and Windows. To choose another one, name it:

```sh
verx devices                              # simulators, emulators and phones you can use
verx dev -C hello -t ios-sim-arm64        # an iPhone simulator, on a Mac
```

## Change it

Open `app/app.blood`. The app is a struct with its state, an enum with everything that can happen, a `view` and an `update`:

```blood whole
namespace hello

pub const TITLE: str = "hello"

pub struct Model { count: i64 = 0 }

pub enum Msg { More, Less }

pub fn start() -> Model { Model {} }

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        u.col("h-full items-center justify-center gap-4 p-8 bg-background") { mut u =>
            u.heading(1, TITLE, "text-2xl font-semibold text-foreground")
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

    fn themes(_m: Model, mut t: ui_host.Themes) { t.window(ui_kit.skin("default"), .None) }
}
```

Layout and style are written as classes, with the names that Tailwind CSS uses. Try three changes, and save after each:

1. Change `text-5xl` to `text-8xl`. The number gets larger.
2. Change the `label` of the second button to `"Add one"`.
3. Add a message `Reset` to `Msg`, a third button that answers with it, and `.Reset => m.count = 0` in `update`. If you forget the last part, the compiler tells you that a case is missing.

## Test it

The new app comes with a test. It opens the window on a fake platform, so it needs no screen:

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
cd hello
blood test app
```

`scene.problems` lists mistakes that the framework found while drawing, such as a class that does not exist or a button without a name.

## Package it

```sh
verx pack -C hello --release
```

The result is in `hello/dist`, in a folder named after the target: a `.app` on a Mac, a `.tar.gz` on Linux, a `.zip` on Windows. `-f` chooses another format, such as `dmg` or `msix`. [Packaging](/docs/packaging) covers signing, icons and the other systems.

## If something goes wrong

- **`verx: command not found`**: open a new terminal. If that does not help, see [troubleshooting](/docs/troubleshooting).
- **A tool or an SDK is missing**: run `verx doctor -t TARGET`, for instance `verx doctor -t ios-sim-arm64`. It names what is missing and the command that gets it.
- **`cannot read safe package tree`**: run `blood pkg fetch` in the repository.

More answers are in [troubleshooting](/docs/troubleshooting).

## Where to go next

- [Build a task app](/docs/tutorial-list): a tutorial in five parts, from an empty folder to a packaged release.
- [App model](/docs/app-model): the state, the messages and the view in detail.
- [Blood in fifteen minutes](/docs/blood-in-fifteen-minutes), if the language is new to you.
- Coming from [React](/docs/coming-from-react), [SwiftUI](/docs/coming-from-swiftui) or [Flutter](/docs/coming-from-flutter): what you know, side by side with Verx.