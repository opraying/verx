---
title: Rating
group: Choices
order: 10
description: Gives or shows one to five stars.
symbol: ui_kit.rating_of, ui_kit.rating
options: ui_kit.Rating, ui_kit.StarSize
related: slider, badge, stat-card
---
```blood play rating_play stars_of:Size=Sm|*Md|Lg&halves&clears&disabled
```

With `clears` the user can take the rating back by pressing the same star again.

## Show a rating

`read_only` rounds to the nearest half star. `number` adds the value.

```blood live rating_shown
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowLeft`, `ArrowRight` | One star less or more, or half a star with `halves`. |
| `Home`, `End` | The least or the most. |
| `1-5` | That many stars. |
| `0`, `Backspace` | No rating, with `clears`. |

A read-only rating is one image with a text such as its value.

## Platform differences

With a finger, half a star is a second press on the same star.
