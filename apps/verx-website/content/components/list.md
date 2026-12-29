---
title: List
group: Lists and tables
order: 1
description: A list to choose from that stays fast with thousands of rows.
symbol: ui_kit.long_list
options: ui_kit.Listing, ui_kit.Chosen, ui_kit.RowsAsk
related: list-row, table, sortable, tree
---
```blood play list_play height!=120..360@220/20_px&many
```

Your app keeps `Chosen`, and the list changes it. Selection goes by id, so it survives sorting and filtering.

## Thousands of rows

Only the visible rows exist. The height of a row is fixed in `row`, so the list knows its length without drawing it.

```blood live list_large
```

Set `more` to load rows in pages: the list answers `.More` when the end comes near. Pass menu items to give every row a context menu.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowUp`, `ArrowDown` | Moves to the previous or the next row. |
| `Home`, `End` | Moves to the first or the last row. |
| `A-Z` | Jumps to a row by its name. |
| `Shift+ArrowDown` | With `many`: extends the selection. |
| `Cmd+C` | Asks your app to copy the names of the chosen rows. |

The list is one tab stop with the role `listbox`.

## Platform differences

On Windows and Linux `Ctrl` takes the place of `Cmd`. With a finger, a long press picks up a row when `moves` is set.