---
title: Breadcrumb
group: Navigation
order: 2
description: Shows the path to the current page and leads back.
symbol: ui_kit.breadcrumb
options: ui_kit.breadcrumb
related: link, sidebar, steps
---
```blood play breadcrumb_play deep
```

The answer is the index of the step that was pressed. The last step is the current page and is not a link.

## In a file browser

```blood live breadcrumb_folders
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the next link of the path. |
| `Enter` | Goes there. |

The path is in an element with the role `navigation`.

## Platform differences

None. On a phone, a back button in the title bar is more common. See [Navigation](/docs/navigation).
