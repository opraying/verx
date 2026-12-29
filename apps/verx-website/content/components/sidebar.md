---
title: Sidebar
group: Navigation
order: 7
description: A list of pages at the side that becomes a drawer in a narrow space.
symbol: ui_kit.sidebar_shell
options: ui_kit.Sidebar, ui_kit.SideSection, ui_kit.SideItem
related: tabs, split-view, tree, sheet
---
```blood play sidebar_play +badge&drawer:Narrow_space
```

Turn on the last control to see the drawer. It opens with the button at the top.

## Disabled items

```blood live sidebar_sections
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the chosen item, then into the page. |
| `ArrowUp`, `ArrowDown` | Chooses the previous or the next item. |
| `Home`, `End` | Chooses the first or the last item. |
| `Escape` | Closes the drawer. |

The list has the role `navigation` and the name in `label`.

## Platform differences

The switch to a drawer depends on the width of the component, not on the kind of device. Set it with `narrow`.
