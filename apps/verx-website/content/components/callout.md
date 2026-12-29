---
title: Callout
group: Feedback
order: 2
description: A note that stays in the page.
symbol: ui_kit.callout
options: ui_kit.callout, ui_kit.Tone
related: toast, badge, empty-state
---
```blood play callout_play title='Your_trial_ends_on_Friday&tone=Accent|Neutral|Info|Success|Warning|Danger&~panel:Corners=0..32_px
```

## Tones

Each tone has its own icon, so that the meaning does not depend on color alone.

```blood live callout_tones
```

## Keyboard and accessibility

A callout adds no keys. It has the role `note` and is not announced when it appears. For an error that needs attention at once, use a [Toast](/docs/components/toast) or the error of a [Form](/docs/components/form).

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.