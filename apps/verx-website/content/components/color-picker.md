---
title: Color picker
group: Fields
order: 11
description: Chooses a color by eye, by number or from swatches.
symbol: ui_kit.color_picker_of, ui_kit.color_field
options: ui_kit.ColorPicker, ui_kit.ColorField, ui_kit.SwatchSet, ui_kit.ColorForm
related: slider, popover, input
---
```blood play color_picker_play alpha&forms&disabled
```

Colors are `0xRRGGBBAA` numbers. The text field accepts any color as CSS writes it, such as `teal` or `rgb(14 116 144)`.

## In a field

`color_field` shows the current color and opens the picker. `sets` adds rows of swatches, and the field remembers the last colors.

```blood live color_picker_field
```

`color_picker_dragged` and `color_field_dragged` also say when the user lets go, as in a [Slider](/docs/components/slider).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown` | Moves in the color area and on the bars. |
| `Shift+ArrowLeft`, `Shift+ArrowRight` | Moves ten times as far. |
| `Home`, `End` | On the bar for opacity: moves to its ends. In a row of swatches: first and last. |
| `Escape` | Closes the picker of a field. |

Give each swatch a name in `names`. A screen reader says it before the number.

## Platform differences

On a phone the picker of `color_field` comes up from the bottom of the screen.
