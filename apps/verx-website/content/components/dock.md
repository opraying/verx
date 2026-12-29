---
title: Dock
group: Display
order: 10
description: Panels around a center, as in a code editor.
symbol: ui_kit.dock_area
options: ui_kit.Dock, ui_kit.Docked, ui_kit.Panels, ui_kit.Panel, ui_kit.DockSide
related: split-view, tabs, sidebar
---
```blood play dock_play height=200..480@300/20_px
```

`Dock` describes the layout. You draw each panel by its name. The answer is the new layout when the user drags a line or chooses a tab, so you can save it.

## Hide and show an edge

```blood live dock_toggle
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves among the tabs, the lines and the panels. |
| `ArrowLeft`, `ArrowRight` | On a line: moves it. |

## Platform differences

None in behavior. A dock needs room. On a phone show one panel at a time, for example with [Tabs](/docs/components/tabs).