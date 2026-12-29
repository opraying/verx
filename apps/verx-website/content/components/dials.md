---
title: Dials
group: Large components
order: 7
description: A panel that changes the values of a running app, with sliders, colors, curves and versions.
symbol: ui_dials.panel, dials.Desk
options: ui_dials.panel, ui_dials.panel_in, ui_dials.Fit, ui_dials.Ask, dials.Tuned
related: slider, color-picker, number-input
---
```blood play dials_play bare&width=240..360@300/10_px
```

The panels beside the examples on these pages are made with it. `dials.Tuned` names the values that can change, `dials.Desk` keeps what the user has set, and `ui_dials.panel` draws a row for each value. The guide [Tune a running app](/docs/tuning) shows how to add one to your app.

Undo, redo and reset are at the top. A dot after a name marks a value that has changed; press it to go back.

## Versions with pictures

The button with the plus keeps the current values as a new version. With `panel_with` you draw a small picture for each.

```blood live dials_versions
```

## A single control

`control` shows one row of a panel, for a place of its own in your interface.

```blood live dials_one
```

## A timeline

If a type has values declared with `d.clip`, `ui_dials.timeline` shows them as bars that you can drag. See the [reference](/api/ui_dials).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the next control. |
| `ArrowLeft`, `ArrowRight` | Change a number by one step. With `Shift` they go to the next mark, with `Alt` they move ten times as finely. |
| `Home`, `End` | Go to the lowest and the highest value. |
| `Backspace` | Sets a number back to its first value. |
| `Enter` | Lets you type a number. |

Each control has the name of its value for a screen reader. With reduced motion, the preview of a curve does not play.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system. With a finger there is no `Alt`: move away from the row while you drag to change a number finely.
