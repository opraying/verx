---
title: Badge
group: Feedback
order: 7
description: A word or a number on a color.
symbol: ui_kit.badge, ui_kit.badge_soft
options: ui_kit.badge, ui_kit.Tone
related: callout, avatar, kbd
---
```blood play badge_play text='In_review&tone=Accent|Neutral|Info|Success|Warning|Danger&soft!
```

## All tones

`badge` is strong, for something that needs attention. `badge_soft` is quiet, for the state of a row.

```blood live badge_tones
```

## Keyboard and accessibility

A badge cannot be focused or pressed. A screen reader reads its word, so do not use the color alone to say something.

## Platform differences

None in behavior. The shape follows the design system you choose.