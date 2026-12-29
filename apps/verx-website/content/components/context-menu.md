---
title: Context menu
group: Overlays
order: 2
description: Opens a menu at the pointer with a right click or a long press.
symbol: ui_kit.context_menu, ui_kit.context_menu_named
options: ui_kit.context_menu_named, ui_kit.MenuItem
related: menu, list, tree, table
---
```blood play context_menu_play share_disabled
```

`context_menu_named` is for content that cannot be focused itself, such as a picture. Around a button or a row use `context_menu`.

## On rows

```blood live context_menu_rows
```

[List](/docs/components/list), [Tree](/docs/components/tree) and [Table](/docs/components/table) take menu items directly.

A context menu is easy to miss. Offer its actions in a visible place too.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Shift+F10` | Opens the menu for the focused element. The menu key does the same. |
| `Enter`, `Space` | On `context_menu_named`: opens the menu. |
| `ArrowUp`, `ArrowDown` | Moves among the rows. |
| `Escape` | Closes the menu. |

## Platform differences

With a mouse it is the right button, on a touch screen a long press.
