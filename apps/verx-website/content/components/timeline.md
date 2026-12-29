---
title: Timeline
group: Display
order: 3
description: Events in order, each with a time and a state.
symbol: ui_kit.timeline, ui_kit.timeline_with
options: ui_kit.Event, ui_kit.timeline_with
related: steps, comments, list
---
```blood play timeline_play icons
```

An event with a `tone` gets the icon of that tone, unless you set another one.

## Content below an event

`timeline_with` calls your closure for each event.

```blood live timeline_more
```

## Keyboard and accessibility

A timeline adds no keys. Its last text is the accessible name.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.
