---
title: Stat card
group: Display
order: 2
description: One number with its change and a small trend line.
symbol: ui_kit.stat_card, ui_kit.stat_cards
options: ui_kit.StatCard
related: charts, number-roller, meter, badge
---
```blood play stat_card_play +change&+trend&loading&~card:Corners=0..32_px
```

The digits roll to a new value.

## Several in a row

`stat_cards` puts as many side by side as fit. Set `more_is_good: false` where a falling number is good news, such as errors.

```blood live stat_card_row
```

## Keyboard and accessibility

A stat card adds no keys. A screen reader says the label, the value and the change together.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.