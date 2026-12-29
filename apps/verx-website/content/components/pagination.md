---
title: Pagination
group: Navigation
order: 3
description: Leads through numbered pages.
symbol: ui_kit.pagination
options: ui_kit.pagination
related: table, carousel, steps
---
```blood play pagination_play pages=1..60@6&~control:Corners=0..24_px&~move:Motion
```

Pages are counted from 1. In a narrow container there are fewer numbers: the first page, the current one and the last. In a still narrower one there is only "6 / 40".

## With a list

`near` sets how many page numbers are visible.

```blood live pagination_list
```

A [Table](/docs/components/table) has its own pages.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the next button. |
| `Enter`, `Space` | Goes to that page. |

The buttons are in an element with the role `navigation`.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.