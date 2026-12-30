---
title: Troubleshooting and FAQ
category: Reference
order: 3
description: Solutions for common errors, and answers to common questions.
---
Look for the message you see. If it is not here, start with `verx doctor`, which finds most problems with tools and SDKs.

## Building and running

### verx: command not found

The installer puts `verx` into `~/.verx/bin`, and on Windows into `%LOCALAPPDATA%\Programs\verx`. Open a new terminal, or add the folder to your `PATH`:

```sh
export PATH="$HOME/.verx/bin:$PATH"
```

### There is no simulator of an iPhone

Install one in Xcode under Settings › Components. `verx` starts it when it needs it.

### The app has no entry for a target

`verx.jsonc` does not name a package for this system. Add it, for instance `"android": "cmd/android"` under `entry`. `verx new` creates these packages; for an older app, copy one from a new app.

### There are no libraries of a Linux

Run `verx sdk install linux`. This works on macOS, Linux and Windows.

### cannot read safe package tree

The downloaded packages are missing. Run:

```sh
blood pkg fetch
```

### The first build takes minutes

The first build compiles the framework. After that, only what changed is compiled. Builds with `--release` are kept separately, so the first of those is slow as well.

### The framework folder is empty after git clone

The framework is a submodule:

```sh
git submodule update --init --recursive
```

## Errors from the compiler

### A layer is refused, and the message names a service

`service_wiring: cannot provide …` usually has one of two reasons:

- The function that contains `provide` is not `main` and needs `needs { … }` with the service named in the message.
- `does not declare capability .Ffi`: a dependency that uses the system is missing `allow_ffi: true`. Look at **every** `package.blood` on the way to the named package, not only at that one; the message can name the wrong one.

### unbound_name: Option

There is a folder `std` with a package in your workspace, and it hides the standard library. Rename it.

### call_aliases: call mutably borrows

You change a value while the same call reads from it. Read first:

```blood
let width = m.width
m.set({ => width * 2.0 })
```

### moved value used again

A value that was passed with `move` is gone. Pass `x.clone()`, or use the value before you move it. [Blood in fifteen minutes](/docs/blood-in-fifteen-minutes) explains ownership.

### unsupported_type: type X needs a rule after where

`type A = B` is not an alias in Blood. Write the type in full, or wrap it in a struct.

## In the app

### A control reacts to the wrong row

The rows have no keys. Wrap each in `u.item(id)`. See [layout](/docs/layout).

### A press does nothing

Something may lie over the control, or it is disabled. Use the [inspector](/docs/debugging) to see what is under the pointer. Also check that `view` returns the message: a later `msg = …` replaces an earlier one.

### An image is not shown

`app.resources` in `verx.jsonc` must name the folder. Images are read at run time from the package, so a program that you start directly, without `verx run`, does not find them.

### Text is cut off or does not wrap

A row gives its children the width they ask for. Add `min-w-0 flex-1` to the element that should shrink, or `truncate` to end the text with an ellipsis. For file names and paths, `truncate-middle` keeps both ends and `truncate-start` keeps the end; on the platforms that cannot do this yet, both cut at the end.

### Data does not load on Android

Use `https://` addresses, and ask for the data in `wants` or `todo.work`. Android forbids network calls on the main thread.

## Packaging

### macOS says the app is damaged or cannot be opened

The app was downloaded and is not notarized. Sign and notarize it as described on the [macOS page](/docs/macos). To open your own test build on another Mac, remove the mark of the download:

```sh
xattr -dr com.apple.quarantine Tasks.app
```

### The iPhone refuses to install the app

The provisioning profile has to contain the app id **and** the device, and it has to belong to the certificate. `verx inspect` shows what is in the package.

### There is no .deb

`linux.maintainer` is missing in `verx.jsonc`.

### Android refuses an update

It was signed with another key than the installed version. Remove the installed app, or use the original keystore.

## Questions

### Is it ready for production?

Verx is young, and this is its first release. The parts are tested on their systems, but few apps have been shipped with it, and interfaces will still change. Read the limits on the page of each platform before you decide.

### Which languages do I need to know?

Only Blood. You do not write Swift, Kotlin, C# or JavaScript. Knowledge of flexbox and of utility classes as in Tailwind helps.

### Does Verx use a web view?

No. On native systems it creates native views and layers. A web page can be shown inside an app with `u.web_page`.

### Do my components look the same everywhere?

By default, yes. With a [theme](/docs/themes) for each system, they follow the look of that system.

### Can I use native views?

On macOS, iOS and in the browser, yes: see [native controls](/docs/native-controls).

### Can I use Swift, Kotlin or C libraries?

C libraries, yes: declare the functions as an `extern service`. For the systems themselves there are generated bindings. Calling your own Swift or Kotlin code is not supported directly; give it a C interface.

### Can I develop on Windows or Linux?

Yes. `verx dev` and `verx run` work there with apps for the same system. On Linux you can also build for Windows and Android, and on Windows for Linux and Android. Apple's systems need a Mac, or Apple's SDKs on Linux.

### What does it cost?

The framework and `verx` are free, under the Apache 2.0 license. [Pricing](/pricing) lists what is planned for teams.

### Where can I ask or report a bug?

In the [issues on GitHub](https://github.com/opraying/verx/issues).