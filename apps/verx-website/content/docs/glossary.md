---
title: Glossary
category: Reference
order: 4
description: The terms used in these docs, each in one or two sentences.
---
Terms with a special meaning in Verx or Blood. Words that are common in app development, such as render or layout, are only listed if Verx does something particular.

| Term | Meaning |
| --- | --- |
| **Ad hoc signature** | A signature without a certificate. The app runs on your own computer, but not on others |
| **App package** | The package `app/` with your model and view. It does not depend on any system |
| **Batch** | All changes of one render, sent to the system together |
| **Bell** | An event that a [platform service](/docs/platform-services) sends when something has changed. The view listens with `u.rang(…)` |
| **Binding** | Generated Blood code that calls the API of a system, such as AppKit |
| **Book** | `answers.Book`, a cache for data from a server. See [data and queries](/docs/data) |
| **Command** | Something `update` asks the main thread to do, with `todo.cmds`. In `ui_kit`, also an entry of the command palette |
| **Component** | A function that takes `mut u: ui.Ui` and adds elements, or a type that implements `ui.Component` with a model of its own |
| **Entry package** | A package in `cmd/` that starts the app on one system and provides its services |
| **Guest** | An app compiled to WebAssembly that runs inside a native one. See [guests](/docs/guests) |
| **Host** | The part of Verx that turns elements into the views of a system, such as `ui_appkit` |
| **Hydration** | Taking over a page that was rendered before, instead of building it again. See [the web](/docs/web) |
| **Job** | Background work that is declared in `wants`, with a key. It is cancelled when the key disappears |
| **Key** | A name that identifies a row, a job or a cached answer. Equal keys mean the same thing |
| **Layer** | In Blood, an implementation of a service. In the architecture, a group of packages |
| **Message** | A value of your type `Msg`, returned by `view` and handled by `update`. Other frameworks call it an action |
| **Model** | The state of your app, one value |
| **needs** | The part of a function's signature that lists the services it calls |
| **Notarization** | Apple's automatic check of apps that are distributed outside its store |
| **Owned, borrowed** | Who is responsible for a value. See [Blood in fifteen minutes](/docs/blood-in-fifteen-minutes) |
| **provide** | Gives the code inside its braces an implementation of a service |
| **Schema** | A description of data that decodes, checks and encodes it. See [Fx](/docs/fx) |
| **Service** | An interface to the outside, such as files or the network. Functions name it in `needs` |
| **Skin** | The colors, fonts and shapes of a [theme](/docs/themes) |
| **Spring** | A motion described by stiffness and damping instead of a duration. See [motion](/docs/motion) |
| **Target** | A system and processor to build for, such as `linux-arm64` |
| **Todo** | The argument of `update` through which it asks for commands, work, focus and more |
| **Trouble** | The error type of platform services, with one of five kinds |
| **Variant** | A version of the app with another name and id, such as a beta |
| **verx** | The command line tool that builds, runs and packages apps |
| **wants** | A method of a component that lists the background jobs it needs for the current model |
| **Workspace** | The folder with `workspace.blood`, which lists all packages that are built together |
