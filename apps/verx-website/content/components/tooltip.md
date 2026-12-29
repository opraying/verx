---
title: Tooltip
group: Overlays
order: 8
description: Names a button that shows only an icon.
symbol: ui_kit.tooltip
options: ui_kit.tooltip
related: hover-card, popover, toolbar
---
```blood play tooltip_play text='Undo_the_last_change&side:Side=Bottom|Top|Left|Right&~enter:Motion
```

The tooltip appears after the pointer has rested for a moment.

## A row of buttons

Once one tooltip was visible, the next one appears at once.

```blood live tooltip_row
```

## Keyboard and accessibility

A tooltip adds no keys. It does not replace the accessible name, so give the button a `label` as well.

Do not put anything important only into a tooltip. For more than a few words use a [Hover card](/docs/components/hover-card).

## Platform differences

A touch screen has no pointer that rests. Make sure that the icon can be understood without the tooltip there.