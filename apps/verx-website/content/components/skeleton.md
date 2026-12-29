---
title: Skeleton
group: Feedback
order: 6
description: Holds the place of content that is still loading.
symbol: ui_kit.loading, ui_kit.skeleton_line
options: ui_kit.loading, ui_kit.skeleton_line, ui_kit.skeleton_block, ui_kit.skeleton_circle
related: spinner, progress, empty-state
---
```blood play skeleton_play +picture!&block!
```

Give the skeleton the size of the content that will replace it. Then nothing moves when it arrives.

## Switch to the content

`loading` waits a moment before it shows the skeleton. Content that is there at once appears without a flash.

```blood live skeleton_loading
```

## Keyboard and accessibility

A skeleton adds no keys. The role is `status`.

## Platform differences

None. For users who asked for less motion the skeleton pulses slowly instead of shimmering.
