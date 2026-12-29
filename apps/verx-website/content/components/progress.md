---
title: Progress
group: Feedback
order: 4
description: Shows how much of a task is done, as a bar or a ring.
symbol: ui_kit.progress, ui_kit.progress_ring, ui_kit.progress_busy
options: ui_kit.progress, ui_kit.progress_ring, ui_kit.progress_busy
related: spinner, meter, steps, skeleton
---
```blood play progress_play ring!&size:Ring_size=24..120@56/4_px&tone=Accent|Neutral|Info|Success|Warning|Danger&~move:Motion
```

The value goes from 0 to 1.

## When nobody knows how long it takes

```blood live progress_unknown
```

## Keyboard and accessibility

Progress adds no keys. Say in a text nearby what is going on. `progress_busy` takes a label for the screen reader.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.