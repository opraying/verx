---
title: Toggle buttons
group: Choices
order: 5
description: Buttons that stay pressed, any number of them at once.
symbol: ui_kit.toggles_named, ui_kit.toggled
options: ui_kit.toggles_named, ui_kit.Choice
related: segments, checkbox, toolbar
---
```blood play toggles_play icons_only!&disabled
```

The answer is the id of the button that was pressed. `ui_kit.toggled` returns the list with that id added or removed.

## With text

```blood live toggles_days
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves the focus into the group. |
| `ArrowLeft`, `ArrowRight` | Moves to the next button without pressing it. |
| `Space`, `Enter` | Presses or releases it. |

The group is one tab stop.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.
