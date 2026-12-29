---
title: Hover card
group: Overlays
order: 9
description: Shows more about a link or a name while the pointer rests on it.
symbol: ui_kit.hover_card, ui_kit.hover_card_with
options: ui_kit.hover_card, ui_kit.hover_card_with
related: tooltip, popover, avatar
---
```blood play hover_card_play side:Side=Bottom|Top|Left|Right
```

The card stays open while the pointer is on it, so the user can select text or press a button in it.

## Any content

```blood live hover_card_person
```

## Keyboard and accessibility

A hover card adds no keys. Treat it as an extra: everything in it must also be available on the page that the link leads to.

## Platform differences

On a touch screen a long press opens the card without following the link. It closes with a touch elsewhere.
