---
title: Project structure and packages
category: Start
order: 9
description: What the files of an app are for, how to split it into packages, and how to update the framework.
---
`verx new` creates a repository that contains your app, an entry package for each system, and the framework. This page explains the files, how to add packages of your own, and how to move to a newer version of Verx.

## The files of a new app

```text
hello/
  verx.jsonc            name, id, version, entry packages, signing
  workspace.blood       all packages, and the version of the compiler
  package.lock          exact versions of the dependencies
  app/
    package.blood       name and dependencies of the app package
    app.blood           state, view and update
    app_tests.blood     tests
  cmd/
    macos/              opens the window on a Mac
    ios/                … on an iPhone and iPad
    linux/ windows/ android/
  framework/            Verx, as a git submodule
```

The rule behind it: **`app/` knows no system, and `cmd/` knows little else.** Everything in `app/` compiles for every system and in tests. A file in `cmd/` opens the window and provides services, such as the database file or the notifications of that system.

`verx check` reports an `app/` that depends on a system.

## Clone an existing project

The framework is a submodule, so clone with it:

```sh
git clone --recurse-submodules https://github.com/you/hello
cd hello
blood pkg fetch
verx dev
```

If you forgot it, `git submodule update --init` gets the framework afterwards.

## Add a dependency

Each package lists what it uses in `package.blood`. To use navigation in `app/`, add its two packages:

```blood
Package {
    name: "hello"
    version: "0.1.0"
    deps: [
        Dep { name: "routes" }
        Dep { name: "ui" }
        Dep { name: "ui_host" }
        Dep { name: "ui_kit" }
        Dep { name: "ui_nav" }
    ]
    test_deps: [Dep { name: "ui_steps" }]
}
```

Packages of the framework need no version, because they are part of the workspace. The [API reference](/api) lists them all.

A dependency gets no access to the system unless you grant it:

| Field | Grants |
| --- | --- |
| `caps: [.Clock, .Net]` | The clock and the network. Others are `.Fs`, `.Env`, `.Process`, `.Random`, `.Stdio`, `.Scheduler` |
| `allow_ffi: true` | C code in the package or below it, as in `database_sqlite` |
| `source: .Blood` | The package comes with the compiler, as `http` and `sql` do |

If a grant is missing, `blood check` names it. The error can appear at a package in the middle: every package on the way to the one that needs it has to grant it too.

## Split an app into packages

A package is the unit of compilation and of visibility, so split when a part has an interface of its own. A folder with a `package.blood` becomes a package when it is in `members` of `workspace.blood`.

A layout that scales, and that the larger apps in the framework use:

| Folder | What is in it |
| --- | --- |
| `app/` | Screens, state and messages |
| `api/` | Types and services that the app and its server share |
| `server/` | What only the server knows. `verx check` makes sure that no app depends on it |
| `cmd/SYSTEM/` | One entry for each system, and `cmd/server/` for the server |

Names of packages are unique in the workspace and need not be those of the folder: the package in `cmd/macos` is `hello_macos`.

## Add another system

`verx new` has written an entry package for every system, and `entry` in `verx.jsonc` names them. `verx doctor -t android-arm64` says what is missing on your computer to build for Android, and `verx build -t android-arm64` does it.

The packages for Linux, Windows and Android are not in `workspace.blood`, because they only compile with the bindings of their system. `verx` adds these when it builds. So `blood check` does not look at `cmd/windows`; `verx build -t windows-x64` does.

## Images

```json
"app": { "resources": "resources" }
```

Verx generates a name for each image in that folder, so a typo is a compile error: `u.asset(hello_assets.harbor, "w-24")`. `harbor@2x.png` and `harbor@3x.png` belong to the same name, and the density of the screen decides which is used. The generated files `package.blood` and `assets.blood` in the folder are written anew by `verx build`.

## Videos and sounds

MP4 videos and M4A, MP3 and WAV sounds in the same folder also get names, together with their length and, for videos, their size:

```blood
u.film(hello_assets.intro.source(), "w-full aspect-video")
let bell = sounds.Sounds.open(hello_assets.bell.source(), .Signal)
```

This works on macOS, iOS and iPadOS and in browsers. On other systems a video stays empty and the app reports a problem; there, list the files under `app.assets` and use their paths.

Use H.264 and AAC, which every system plays; `verx check` warns about others. In a browser nothing of a video is loaded before it plays, so show an image in its place until then.

## Update the framework

```sh
cd framework
git fetch --tags
git checkout v0.16.1        # the version you want
cd ..
blood pkg update
blood check
```

Read the [changelog](/changelog) first: before version 1.0, a new version can change interfaces. `toolchain` in `workspace.blood` has to be the version of Blood that the framework names in `framework/framework.json`. Commit the submodule and `package.lock` together.

If the framework needs a newer `verx`, the tool says so. Run the [install script](/docs/getting-started) again to update it.

## What to ignore in git

`.verx/` has build output and the symbols of release builds, `dist/` has packages. Both are ignored in a new app.

> [!WARNING]
> Keep the `.dSYM` files in `.verx/symbols` of every version you publish. Without them, [crash reports](/docs/updates-and-crashes) cannot be translated into lines of code.

## Where to go next

- [verx.jsonc](/docs/verx-jsonc): every field.
- [Command reference](/docs/verx-commands).
- [Architecture](/docs/architecture-overview): how the packages of the framework depend on each other.
