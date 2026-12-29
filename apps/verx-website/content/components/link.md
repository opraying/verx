---
title: Link
group: Actions
order: 6
description: Text that leads to another page of the app or out of it.
symbol: ui_kit.link
options: ui_kit.link, ui_kit.Leads
related: button, breadcrumb
---
```blood play link_play text='Read_the_release_notes&leads=Inside|Out|Nowhere
```

`.Out` marks a link that leaves the app. `.Nowhere` is for a link whose page is not available: it is drawn faint and cannot be pressed.

`ui_kit.link` only reports the press. To open a page of your app, send a message and call `nav.go`. See [Navigation](/docs/navigation).

## In a line of text

```blood live link_beside
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves the focus to the link. |
| `Enter` | Follows it. |

It has the role `link`.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.