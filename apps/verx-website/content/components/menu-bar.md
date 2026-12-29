---
title: Menu bar
group: Navigation
order: 6
description: Menus side by side, inside the window.
symbol: ui_kit.menu_bar
options: ui_kit.menu_bar_named, ui_kit.MenuItem
related: menu, context-menu, command-palette, toolbar
---
```blood play menu_bar_play edit_disabled
```

The children of each item are the rows of its menu. The answer is the id of the row that was chosen.

## Rows with a check mark

```blood live menu_bar_checks
```

`shortcut` only shows the keys. Use `command_keys` to make them work. See [Command palette](/docs/components/command-palette).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowLeft`, `ArrowRight` | Moves among the menus. If one is open, opens the next. |
| `ArrowDown`, `Enter` | Opens the menu, then moves in it. |
| `Escape` | Closes the menu. |
| `A-Z` | Jumps to a row. |

The role is `menubar`. It is one tab stop.

## Platform differences

On a Mac, the menus of an app belong at the top of the screen. The app declares that one with its window, not in the view.
