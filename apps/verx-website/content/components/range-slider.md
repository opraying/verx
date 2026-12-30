---
title: Range slider
group: Choices
order: 9
description: Sets a lower and an upper value on one track.
symbol: ui_kit.range_slider, ui_kit.range_slider_apart
options: ui_kit.range_slider, ui_kit.Slider, ui_kit.Reach
related: slider, date-range-picker, number-input
---
```blood play range_slider_play step=1..25@1&+unit&disabled&~primary:Color
```

Pressing the track moves the nearer end. The two ends cannot pass each other. `upright` does not apply to a range slider.

## Keep a distance

```blood live range_slider_gap
```

`range_slider_dragged` also says when the user lets go, as in a [Slider](/docs/components/slider).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves from one end to the other. |
| `ArrowLeft`, `ArrowRight` | One step, with `Shift` ten steps. |
| `Home`, `End` | As far as this end can go. |

Name both ends in `Reach`, so that a screen reader can tell them apart.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.