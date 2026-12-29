---
title: Table
group: Lists and tables
order: 3
description: Sorts, filters, groups and edits rows, with resizable and pinned columns.
symbol: ui_kit.data_table
options: ui_kit.Table, ui_kit.Column, ui_kit.Record, ui_kit.TableState, ui_kit.TableAsk
related: list, pagination, tree, stat-card
---
```blood play table_play checks&tools&footer&loading
```

Press a header to sort. Drag its edge to resize the column, or drag the header to move it. The menu of a header has the rest.

`TableState` holds what the user did, and `Chosen` holds the selected rows. Both belong to your app, so you can save them.

## Your own cells and details

Set `drawn` on a column to draw its cells. With `details` every row opens.

```blood live table_drawn
```

## More rows than fit in memory

With `fetched` you pass only a part of the rows and the `total`. The table answers `.Wanted(from, to)` when the user scrolls to rows that are missing. `rows_fetched` adds the new rows.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown` | Moves from cell to cell, also into the header. |
| `Home`, `End` | Moves to the start or the end of the row, with `Cmd` to the first or the last cell. |
| `PageUp`, `PageDown` | Moves by a screenful. |
| `Space` | Selects the row. |
| `Enter` | On a header: sorts. On a cell with `edits`: edits it. |
| `Alt+ArrowDown` | On a header: opens its filter. |
| `ArrowRight`, `ArrowLeft` | On a row with details: opens or closes them. |

The table is one tab stop. A screen reader says the position of the focused cell.

## Platform differences

On Windows and Linux `Ctrl` takes the place of `Cmd`. In a narrow window the columns scroll sideways, and pinned columns stay.
