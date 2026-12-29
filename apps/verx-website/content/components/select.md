---
title: Select
group: Choices
order: 6
description: Chooses one option from a list that opens.
symbol: ui_kit.select
options: ui_kit.Select, ui_kit.MenuItem
related: combobox, radios, segments, menu
---
```blood play select_play invalid&disabled&~control:Corners=0..24_px
```

## Groups, icons and disabled rows

The rows are `MenuItem` values, as in a menu. The `detail` of a disabled row is where you say why it is disabled.

```blood live select_groups
```

## When to use another component

With more than about fifteen options, use a [Combobox](/docs/components/combobox): the user can type to find one.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowDown`, `ArrowUp` | Opens the list, then moves in it. |
| `A-Z` | Jumps to an option. While closed, chooses it at once. |
| `Enter` | Chooses the option. |
| `Escape` | Closes the list and keeps the old value. |

## Platform differences

On a phone a longer list comes up from the bottom of the screen. Everywhere else it opens at the field.