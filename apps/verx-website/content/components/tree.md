---
title: Tree
group: Lists and tables
order: 4
description: Shows rows inside rows, such as files in folders.
symbol: ui_kit.tree
options: ui_kit.Tree, ui_kit.TreeRow, ui_kit.RowsAsk
related: list, table, sidebar, accordion
---
```blood play tree_play many&moves
```

The rows are a flat list with a `depth`. `shown_rows` leaves out what is in a closed folder. The tree answers `.Turn(id)` when a folder opens or closes, and your app changes the row.

## A menu for each row

```blood live tree_menu
```

Set `scrolls` for a long tree. Only the visible rows exist then.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowUp`, `ArrowDown` | Moves to the previous or the next row. |
| `ArrowRight` | Opens a folder, or moves into it. |
| `ArrowLeft` | Closes a folder, or moves out of it. |
| `Alt+ArrowUp`, `Alt+ArrowDown` | With `moves`: moves the row. |
| `A-Z` | Jumps to a row by its name. |

The tree is one tab stop with the role `tree`.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.
