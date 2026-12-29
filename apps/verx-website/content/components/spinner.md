---
title: Spinner
group: Feedback
order: 5
description: Shows that something is going on, for a short wait.
symbol: ui_kit.spinner
options: ui_kit.spinner
related: progress, skeleton, button
---
```blood play spinner_play label='Loading&size=12..96@24/2_px
```

## With a text

Leave the label empty when a text beside it already says what is going on.

```blood live spinner_line
```

A [Button](/docs/components/button) has its own spinner: set `loading`. For content that is loading, a [Skeleton](/docs/components/skeleton) is calmer.

## Keyboard and accessibility

A spinner adds no keys. The label is its accessible name.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.