---
title: Toolbar
group: Navigation
order: 5
description: Groups tools above a page or a document.
symbol: ui_kit.tools, ui_kit.toolbar, ui_kit.status_bar
options: ui_kit.tools, ui_kit.toolbar, ui_kit.status_bar
related: button-group, toggles, menu-bar, tooltip
---
```blood play toolbar_play upright
```

`tools` is a bar inside a page. Order it with `tool_group` and `tool_line`.

## A bar with a title

`toolbar` keeps a title in the middle, with buttons on both sides. `status_bar` goes below a page.

```blood live toolbar_page
```

For the bar of a window use `title_bar`: the user can move the window by it.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves into the toolbar, and out of it. |
| `ArrowLeft`, `ArrowRight` | Moves among the tools. With `upright` the keys are up and down. |

The role is `toolbar`. Each group has the name you pass.

## Platform differences

The kit draws this component itself, so it behaves the same on every system.
