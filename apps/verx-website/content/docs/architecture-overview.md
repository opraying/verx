---
title: Architecture
category: Start
order: 3
description: One tree, one turn at a time, and a thin host for each system.
---
Verx has three parts that know little of each other: the app, which is a value; the tree, which finds out what is different; and a host for each system, which makes it so.

```
your app          Model, Msg, view, update
   │ declares
ui                the tree, classes, layout, focus, motion
   │ hands over what has changed
ui_host           one small interface: make, set, move, destroy
   │
hosts/…           AppKit · UIKit · GTK · WinUI · Android · the browser
```

## A turn

1. Something happens: a press, a key, an answer from the network. The host reports it.
2. The view runs. The control that was meant answers, and there is a message.
3. `update` makes the next model.
4. The view runs again, for that model. The tree is compared with the one before.
5. Classes are resolved, the layout is computed, and all that is different goes to the system as one batch.

A batch is applied as a whole. A view, its picture and the motion that both begin with are on the screen in the same frame.

## The tree is kept

The view declares everything anew, but the nodes stay. A node that is declared again at its place, or under the same `u.item`, is the same node, with its focus, its scroll and its text cursor. Only what is different is told to the system.

Parts that cost a lot can say when they need not run: `u.unless_same(value)` leaves a part as it was while the value is equal, `u.kept(stamp)` keeps what was computed, and `u.list` declares only the rows that can be seen.

## Layout and text

Layout is the same code on every native system: flexbox and grid, after the rules of CSS, in [taffy](/api/taffy). The browser lays out by itself, from the same classes. Text is measured by the system that draws it, so it has the fonts, the languages and the rendering of that system.

## Hosts

A host turns nodes into what its system has. Boxes become layers or views, a field is the field of the system, with its keyboard, its spelling and its input methods, and a scroll is the scroll of the system. On Apple's systems springs and transitions are played by Core Animation, in another process, so they stay smooth when the app is busy.

Hosts are written in Blood too, on bindings that are generated from the headers and metadata of each system. There is no layer of Objective-C, Java or C++ to keep up. [Bindings](/api/bindings) says how many there are.

| Host | System |
| --- | --- |
| `ui_appkit` | macOS |
| `ui_uikit` | iOS and iPadOS; tvOS, watchOS and visionOS are at an earlier stage |
| `ui_gtk` | Linux, with GTK 4 and libadwaita |
| `ui_winui` | Windows, with WinUI 3 |
| `ui_android` | Android |
| `hosts/web` | Browsers |

## The web is another way round

In a browser the app is a WebAssembly module, and the page may be there before it: written by a server, or beforehand as files. When the module comes, it takes the page over and changes nothing of it. This site works like that. [The web](/docs/web) tells the rest.

## Layers

Packages lie in layers, and a script refuses a dependency that goes the wrong way.

| Folder | What is in it |
| --- | --- |
| `core` | What everything else needs: routes, platform, answers that are kept |
| `graphics` | Pixels, pictures, WebGPU and WGSL |
| `data` | The database and what is kept on disk |
| `fx` | Schemas, streams, queues and other effects |
| `caps` | What a system can do, as services without a system |
| `ui` | The interface: engine, kit, looks and large components |
| `guest` | Apps as WebAssembly inside other apps |
| `server` | Servers, and pages written on them |
| `hosts` | The only place that knows a system |

Nothing outside `hosts` leads to a system, not even for its tests. So an app, too, compiles without any.
