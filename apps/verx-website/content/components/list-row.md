---
title: List row
group: Lists and tables
order: 2
description: A row with an icon, two lines of text and something at the end.
symbol: ui_kit.list_row, ui_kit.list_section
options: ui_kit.ListRow, ui_kit.list_section
related: list, facts, switch, avatar
---
```blood play list_row_play title!='Storage&+icon&+subtitle&+detail&chevron&selected&compact&disabled
```

`list_row` can be pressed. `still_row` only shows something and can hold a control, such as a [Switch](/docs/components/switch). `list_row_with` adds your own content at the end.

## In a section

`list_section` puts a frame around rows, with a title above and a note below. `mark` colors the square behind the icon.

```blood live list_row_section
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the next row. |
| `Enter`, `Space` | Presses it. |

For a long list where the arrow keys move between rows, use [List](/docs/components/list).

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.