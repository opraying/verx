---
title: Avatar
group: Display
order: 1
description: A person or a team by their picture or initials.
symbol: ui_kit.avatar_of, ui_kit.avatar_group
options: ui_kit.Avatar, ui_kit.AvatarSize, ui_kit.AvatarShape, ui_kit.Status
related: user-menu, badge, hover-card, comments
---
```blood play avatar_play name!='Ada_Lovelace&avatar_size:Size=Sm|*Md|Lg|Xl&status:Status=None|Online|Away|Busy|Offline&tone=Accent|Neutral|Info|Success|Warning|Danger&square&loading
```

The initials come from `name`. A `picture` lies over them once it is loaded, so there is never an empty circle.

## A group

The second argument is how many avatars are visible. The rest is a number.

```blood live avatar_group
```

`avatar_row` is a [List row](/docs/components/list-row) that starts with an avatar.

## Keyboard and accessibility

An avatar adds no keys. It is an image with the name and the status as its text.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.