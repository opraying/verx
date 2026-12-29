---
title: Split button
group: Actions
order: 3
description: A main action with a menu of its variants beside it.
symbol: ui_kit.split_button
options: ui_kit.split_button, ui_kit.Button, ui_kit.MenuItem
related: button, menu, button-group
---
```blood play split_button_play label!='Send&kind=Primary|Secondary|Outline|Danger|Success&size=Sm|*Md|Lg&disabled&~control:Corners=0..24_px
```

The answer is `.Main` for the large part and `.Item(id)` for a row of the menu.

## Remember the last choice

The menu can also choose what the main button does. Keep the id in your state and set `checked` on its row.

```blood live split_button_merge
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves between the main button and the menu button. |
| `Enter`, `Space` | Presses the focused part. |
| `ArrowDown` | Opens the menu from either part. |
| `Escape` | Closes the menu. |

The last argument is the accessible name of the menu button, which shows only an arrow.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.