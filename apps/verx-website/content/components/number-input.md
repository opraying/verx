---
title: Number field
group: Fields
order: 4
description: A field for a number with buttons to step it, and a compact stepper.
symbol: ui_kit.number_input, ui_kit.stepper
options: ui_kit.Number, ui_kit.stepper
related: slider, input, form
---
```blood play number_input_play high:Highest=2..50@12&step=1..5@1&disabled
```

While the user types, the field accepts anything. When they leave it, a number outside `low` and `high` is corrected.

## Fractions

`step` sets the distance of one press.

```blood live number_input_step
```

## Stepper

`ui_kit.stepper` is for small whole numbers that nobody needs to type.

```blood live number_input_stepper
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowUp`, `ArrowDown` | Adds or subtracts one step. |
| `Shift+ArrowUp`, `Shift+ArrowDown` | Ten steps. |
| `PageUp`, `PageDown` | Ten steps. |
| `Escape` | Discards what was typed. |

The buttons repeat while they are held.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.