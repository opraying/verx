---
title: Input and gestures
category: Interface
order: 5
description: Presses, keys, drags, pinches and drops, and who gets them when several could.
---
What a user does is asked for right after the node it is about.

```blood whole
namespace board

pub enum Msg { Move(f64, f64), Close, Save }

pub fn board(mut u: ui.Ui, at: (f64, f64)) -> Option<Msg> {
    let msg: Option<Msg> = .None
    u.col("relative w-full h-80 bg-panel") { mut u =>
        u.col("absolute w-24 h-24 rounded-xl bg-primary cursor-grab left-[${at.0}px] top-[${at.1}px]") { _u => () }
        if u.drag(ui_host.Grip {}) is .Some(d) { msg = .Some(.Move(d.gesture.dx, d.gesture.dy)) }
    }
    if u.key() is .Some("Escape") { msg = .Some(.Close) }
    if u.shortcut("cmd+s") { msg = .Some(.Save) }
    msg
}
```

| Ask | You get |
| --- | --- |
| `u.pressed()`, `u.double_pressed()`, `u.press_spot()` | A press, two in a row, and where it was |
| `u.hover()`, `u.rested(300)` | The pointer came or went, or stayed for a while |
| `u.key()` | A key, for what has the focus or lies around it |
| `u.shortcut("cmd+shift+p")` | A chord, wherever the focus is. `cmd` is Control where there is no Command |
| `u.drag(grip)`, `u.swipe()` | A drag: how far, how fast, begun or ended |
| `u.zoom()` | Two fingers, or the wheel with Command: by how much, about which point |
| `u.files_dropped()` | Files that were dropped here |
| `u.context_menu(entries)` | The menu of the second button, or of a long press |
| `u.held()` | The keys that were down, and how hard a pen pressed |

## Who gets it

The innermost that wants it. A key that led to a message, or changed a state, is used up; any other goes on outwards. `u.take()` uses one up without doing anything.

Two shortcuts of the same name: the one declared last wins. So a dialog covers those of the page under it. A key without Command, Control or Option is a shortcut only while no field has the focus.

## Fingers and scrolling

A finger may mean to drag or to scroll. `Grip` says what a thing is for:

- `Grip { axis: .Horizontal }` takes the finger once it has moved that way, and leaves the other direction to the scroll around it.
- `Grip { rests: true }` is for rows of a list: hold still first, then drag. A quick stroke scrolls.
- `Grip {}` takes both directions, for a canvas.

A mouse has no such doubt, and drags at once.

A finger that lands just beside a button smaller than 44 points still hits it: the nearest one counts. Nothing has to be drawn larger for that.

## The focus

Tab goes through what can be used, in the order in which it is declared. `u.autofocus(true)` takes the focus when the node appears, and a dialog gives it back when it closes. `u.walks("both")` makes a group one stop, with the arrows inside.

Arrows, Page Up, Page Down, Space, Home and End scroll without a word from you, and only if the app did not use the key.

## Fields

`ui_kit.input` is the field of the system. The language, the spelling, the marks of an input method and the menu for the text are those that the user knows. `u.typing` says what the keyboard on a screen should be for: an address, a number, a search.

## Read aloud

Every control has a role and a name. Where there is only an icon, `label` is that name, and it is needed: a button without one is reported by `ui_wander`, the test that walks through an app at random.