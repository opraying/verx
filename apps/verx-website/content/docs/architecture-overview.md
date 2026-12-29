---
title: Architecture
category: Inside
order: 1
description: What happens between a press and the next frame, and how the parts of Verx fit together.
---
You do not need this page to write an app. It helps when you want to know why something is fast or slow, extend Verx, or contribute to it.

Verx has three parts: your app, which is a value; the tree, which finds out what changed; and a host for each system, which applies the changes to native views.

```
your app          Model, Msg, view, update
   │ declares
ui                tree, classes, layout, focus, motion
   │ sends changes
ui_host           one interface: create, set, move, destroy
   │
hosts/…           AppKit · UIKit · GTK · WinUI · Android · browser
```

## From an event to a frame

1. Something happens: a press, a key, an answer from the network. The host reports it.
2. `view` runs. The control that was pressed answers with `true`, and your code returns a message.
3. `update` changes the model.
4. `view` runs again with the new model. Verx compares the result with the previous tree.
5. Classes are resolved, the layout is computed, and all differences go to the system in one batch.

A batch is applied as a whole, so a new view, its image and an animation that starts with it appear in the same frame.

## The tree keeps its elements

`view` describes everything each time, but the elements stay. An element at the same place, or with the same key in `u.item`, is the same element, and keeps its focus, scroll position and text cursor. Only differences reach the system.

For parts that are expensive to describe there are `u.unless_same`, `u.kept` and `u.list`. [Performance](/docs/performance) explains when to use them.

## Layout and text

On native systems, layout is computed by [taffy](/api/taffy), an implementation of flexbox and grid by the rules of CSS. In a browser, the browser does it, from the same classes. Text is measured and drawn by the system, so it uses the system's fonts, languages and rendering.

## Hosts

A host translates elements to what its system has. Boxes become layers or views. A text field is the system's text field, with its keyboard, spelling and input methods, and a scroll area is the system's scroll view. On Apple platforms, Core Animation plays transitions in a process of its own, so they stay smooth while the app is busy.

| Host | System |
| --- | --- |
| `ui_appkit` | macOS |
| `ui_uikit` | iOS and iPadOS. tvOS, watchOS and visionOS are at an early stage |
| `ui_gtk` | Linux, with GTK 4 and libadwaita |
| `ui_winui` | Windows, with WinUI 3 |
| `ui_android` | Android |
| `hosts/web` | Browsers |

Hosts are written in Blood as well. They call the system through [bindings](/api/bindings) that are generated from Apple's headers, GObject introspection files, Microsoft's metadata and Android's `android.jar`.

## The web works differently

In a browser, the app is a WebAssembly module, and the page can exist before it: prerendered, or written by a server. When the module has loaded, it takes over the existing elements. [The web](/docs/web) describes how.

## Packages and layers

Packages are arranged in layers. `scripts/places.py check` refuses a dependency in the wrong direction.

| Folder | What is in it |
| --- | --- |
| `core` | Routes, platform detection, cached answers, crash reports |
| `graphics` | Images, WebGPU and WGSL |
| `data` | Database, files and cache on disk |
| `fx`, `fx_sys` | Schemas, streams, retries, jobs and cron |
| `caps` | Interfaces of platform services, each with a version for tests |
| `ui` | Engine, components, system styles, larger components |
| `guest` | Apps as WebAssembly inside other apps |
| `server` | HTTP servers, sessions, server-side rendering |
| `hosts` | Everything that depends on one system |
| `bindings` | Generated access to the APIs of each system |

Nothing outside `hosts` depends on a system, not even in its tests. That is why your app package compiles and can be tested on any computer.

## Where to go next

- [Guests](/docs/guests): the app as WebAssembly inside a native host.
- [Native controls](/docs/native-controls): write one yourself.
- [Source code](https://github.com/opraying/verx).
