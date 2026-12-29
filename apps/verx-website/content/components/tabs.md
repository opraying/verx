---
title: Tabs
group: Navigation
order: 1
description: Switches between pages of one thing.
symbol: ui_kit.tabs_of, ui_kit.tabs
options: ui_kit.Tabs, ui_kit.Tab, ui_kit.TabLook, ui_kit.TabDid
related: segments, sidebar, accordion, dock
---
```blood play tabs_play look=Ground|Line|Pill&upright&count&~move:Motion
```

Put the content into `tab_panel`, with the label of the chosen tab.

## Close and reorder

With `closes` a tab has a close button. `tab_after` says which tab to choose next. With `sortable` the user can drag tabs.

```blood live tabs_closing
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the chosen tab, then into its content. |
| `ArrowLeft`, `ArrowRight` | Chooses the previous or the next tab. With `upright` the keys are up and down. |
| `Home`, `End` | Chooses the first or the last tab. |
| `Delete` | Closes the tab, if it can be closed. |
| `Space` | With `sortable`: picks up the tab. The arrows move it, `Escape` puts it back. |

The roles are `tablist`, `tab` and `tabpanel`.

## Platform differences

None in behavior. Tabs that do not fit scroll sideways. For the main pages of a phone app use the tab bar in [Navigation](/docs/navigation).