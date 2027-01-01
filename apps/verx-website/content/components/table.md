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

## Choose and copy a block of cells

With `cells`, dragging with the mouse chooses a block of cells instead of rows, and so does `Shift` with the arrow keys or a click. `Cmd+C` answers `.CopyCells { text, html }`. Put both on the clipboard with `clipboard.Clip`, and spreadsheets, documents and mail take them as a table. All rows need the same height, and it does nothing together with `details` or `fetched`.

A cell is copied as it is written. A spreadsheet takes one that begins with `=`, `+`, `-` or `@` as a formula, so check cells that other people wrote.

## A name over several columns

Set the same `over` on columns beside each other, such as `"Address"` for the street and the town.

## Many rows

Sorting and filtering go through all rows, and the view runs after every event. From about a thousand rows on, set `version` to a text that changes whenever the rows change. The table then sorts again only when it has to.

If a server sorts, filters and pages the rows, pass only its page and the `total`. `TableState.answer` makes such a page: call it on the server, not in the view.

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
| `Shift` with the arrow keys, `Home` or `End` | With `cells`: makes the block larger or smaller. |
| `Cmd+A`, `Escape` | With `cells`: chooses all cells, or none. |
| `Alt+ArrowDown` | On a header: opens its filter. |
| `ArrowRight`, `ArrowLeft` | On a row with details: opens or closes them. |

The table is one tab stop. A screen reader says the position of the focused cell.

## Platform differences

On Windows and Linux `Ctrl` takes the place of `Cmd`. In a narrow window the columns scroll sideways, and pinned columns stay.
