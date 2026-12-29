---
title: Slider
group: Choices
order: 8
description: Sets a value by dragging, with steps, ticks and units.
symbol: ui_kit.slider
options: ui_kit.Slider, ui_kit.Tick
related: range-slider, number-input, progress
---
```blood play slider_play high:Highest=10..200@100/10&step=1..25@1&unit&ends:End_labels&upright&disabled&~primary:Color
```

With `unit` the value appears above the thumb while the user moves it.

## Ticks

The thumb snaps to a tick when it comes near.

```blood live slider_ticks
```

## From the middle

`origin` sets where the filled part starts. `start` marks the original value.

```blood live slider_balance
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown` | One step, with `Shift` ten steps. |
| `PageUp`, `PageDown` | A larger step. |
| `Home`, `End` | The lowest or the highest value. |
| `Backspace` | Back to `start`, if it is set. |

Hold `Alt` while dragging to move ten times as slowly. A screen reader says the value with its unit.

## Platform differences

On a touch screen, moving the finger away from the slider while dragging makes it slower, for exact values.