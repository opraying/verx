---
title: Meter
group: Display
order: 6
description: Shows a value within a known range, and whether it is good.
symbol: ui_kit.meter, ui_kit.meter_parts
options: ui_kit.Meter, ui_kit.Good, ui_kit.meter_parts
related: progress, stat-card, charts
---
```blood play meter_play +good&from:Good_until=10..80@60&to:Bad_from=20..95@85&~move:Motion
```

`Good` says where the low part ends, where the high part begins, and which value is best. The color follows from that.

## Parts of a whole

```blood live meter_shares
```

For a task that is going on use [Progress](/docs/components/progress).

## Keyboard and accessibility

A meter adds no keys. It has the role `meter` with its label and value.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.