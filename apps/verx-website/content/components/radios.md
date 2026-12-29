---
title: Radio buttons
group: Choices
order: 3
description: Chooses exactly one of a few options, all visible.
symbol: ui_kit.radios_named, ui_kit.radios
options: ui_kit.radios_named, ui_kit.Choice
related: segments, select, checkbox
---
```blood play radios_play +details&disabled
```

`detail` adds a line below the label. The first text names the group for a screen reader.

## In a form

```blood live radios_field
```

## When to use another component

For two to four short options, [Segmented control](/docs/components/segments) takes less space. For more than about six use [Select](/docs/components/select).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves the focus to the chosen option. |
| `ArrowUp`, `ArrowDown` | Chooses the previous or the next option. |
| `Home`, `End` | Chooses the first or the last. |

The group has the role `radiogroup`. It is one tab stop.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.
