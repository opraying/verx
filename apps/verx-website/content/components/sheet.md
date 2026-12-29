---
title: Sheet
group: Overlays
order: 6
description: A panel that slides in from an edge of the window.
symbol: ui_kit.sheet
options: ui_kit.sheet, ui_kit.Edge
related: dialog, popover, sidebar
---
```blood play sheet_play edge:Edge=Right|Left|Bottom|Top
```

The answer is `true` when the user is done. Change `open` in your state then.

## Details from the bottom

```blood live sheet_details
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves inside the sheet only. |
| `Escape` | Closes it. |

The role is `dialog`. The title is visible text, but it is not yet the accessible name of the sheet.

## Platform differences

On a touch screen the user can push the sheet back out with a finger.
