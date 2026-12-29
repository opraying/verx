---
title: Token field
group: Fields
order: 6
description: Turns typed words into tokens, for tags or recipients.
symbol: ui_kit.token_input
options: ui_kit.token_input
related: combobox, input, badge
---
```blood play token_input_play placeholder='Add_a_tag
```

The answer is the whole new list. No token appears twice.

## Accept only some values

Your app keeps the list, so it can refuse a change. Here an entry needs an `@`, and there can be three.

```blood live token_input_limited
```

To choose from known values, use `combobox_many` from [Combobox](/docs/components/combobox).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Enter`, `,` | Turns the typed text into a token. |
| `Backspace` | In the empty field: removes the last token. |

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.