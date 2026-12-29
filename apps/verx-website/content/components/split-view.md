---
title: Split view
group: Display
order: 9
description: Two panes with a line between them that can be dragged.
symbol: ui_kit.split_view
options: ui_kit.Split
related: dock, sidebar
---
```blood play split_view_play low:Smallest=40..160@90/10_px&high:Largest=180..400@320/10_px&upright
```

The answer is the size the user wants for the first pane. A double click on the line returns to `usual`. When the window changes its size, only the second pane changes.

## Three panes

Put one split view into another.

```blood live split_view_nested
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the line. |
| `ArrowLeft`, `ArrowRight` | Moves the line, with `Shift` by bigger steps. With `upright` the keys are up and down. |
| `Home`, `End` | Moves the line as far as it goes. |

The line has the role `separator` and the name in `label`.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.