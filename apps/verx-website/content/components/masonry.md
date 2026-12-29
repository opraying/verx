---
title: Masonry grid
group: Lists and tables
order: 7
description: Columns of cells with different heights, for pictures.
symbol: ui_kit.masonry
options: ui_kit.Masonry, ui_kit.masonry
related: carousel, list, skeleton
---
```blood play masonry_play column!:Column_width=60..240@110/10_px&gap=0..24@8_px&height!=160..400@300/20_px
```

`ratio` is the width of a cell divided by its height. The grid needs it before the picture is loaded, so that nothing moves later. Only cells near the visible part exist.

## Load more at the end

The answer is `true` once when the end comes near.

```blood live masonry_more
```

## Keyboard and accessibility

The grid adds no keys. Make a cell a button or a link if it can be opened, and give every picture a label.

## Platform differences

None. The number of columns follows the width of the grid, not the kind of device.