---
title: Kanban board
group: Lists and tables
order: 6
description: Columns of cards the user drags from one to another.
symbol: ui_kit.kanban, ui_kit.kanban_moved
options: ui_kit.Kanban, ui_kit.KanbanColumn, ui_kit.KanbanCard, ui_kit.KanbanDid
related: sortable, list, table
---
```blood play kanban_play width!:Column_width=150..260@190/10_px&+adds&disabled&~settle:Motion
```

You draw the inside of a card. The board answers with what the user wants, and `kanban_moved` applies a move to your columns.

## Limits and closed columns

A column with a `limit` refuses a card when it is full. `closed` says why a column takes no cards. Try both here.

```blood live kanban_limits
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the next column. |
| `ArrowUp`, `ArrowDown` | Moves among its cards. |
| `Space` | Picks up the card, and puts it down. |
| `ArrowLeft`, `ArrowRight` | Moves to the next column, with the card if one is picked up. |
| `Escape` | Puts the card back. |
| `Enter` | Opens the card. |

A screen reader says each move.

## Platform differences

With a finger the user picks up a card with a long press. Scrolling works as usual before that.