---
title: Sortable list
group: Lists and tables
order: 5
description: Rows the user drags into another order.
symbol: ui_kit.sortable, ui_kit.put_at
options: ui_kit.Sortable
related: list, kanban, table, tabs
---
```blood play sortable_play row!:Row_height=28..64@40/2_px&gap=0..20@6_px&first_stays&~move:Motion
```

The answer is the old and the new index. `ui_kit.put_at` returns the list in the new order.

## Show which row is held

The last argument of the closure is `true` for the row that is being dragged.

```blood live sortable_held
```

A list that is long or needs a selection is a [List](/docs/components/list) with `moves`.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the handle of the next row. |
| `ArrowUp`, `ArrowDown` | On a handle: moves the row. |

Pass `names`, so that a screen reader says "Reorder Bread" instead of only "Reorder".

## Platform differences

With a finger the user can also pick up a row anywhere with a long press. With a mouse the row moves by its handle.