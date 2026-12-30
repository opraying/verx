---
title: Menu
group: Overlays
order: 1
description: A list of actions that opens beside a button.
symbol: ui_kit.menu
options: ui_kit.MenuItem, ui_host.Placement
related: context-menu, split-button, menu-bar, select, command-palette
---
```blood play menu_play side:Side=Bottom|Top|Left|Right&align:Align=Start|Center|End&rename_disabled&~enter:Motion
```

Declare the menu right after the button it belongs to. Your app keeps `open`. The menu answers with `.Item(id)`, or with `.Nothing` when the user closes it.

`side` is a wish. If there is no room on that side, the menu opens on the opposite one. A menu that is higher than the window scrolls, and the arrow keys bring the chosen row into view.

## Checks, headings and submenus

```blood live menu_checks
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowUp`, `ArrowDown` | Moves among the rows. |
| `ArrowRight`, `ArrowLeft` | Opens or closes a submenu. |
| `A-Z` | Jumps to a row. |
| `Enter`, `Space` | Chooses the row. |
| `Escape` | Closes the menu. The focus returns to the button. |

`destroys` colors a row red. That is not announced, so the label itself has to say what is lost.

## Platform differences

`shortcut` is written as each system writes it, and is hidden on a touch screen.