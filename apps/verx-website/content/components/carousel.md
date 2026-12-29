---
title: Carousel
group: Lists and tables
order: 8
description: Shows one slide after the other, by dragging, buttons or keys.
symbol: ui_kit.carousel, ui_kit.carousel_with
options: ui_kit.Carousel
related: masonry, tabs, pagination
---
```blood play carousel_play +dots&looping&in_view=1..3@1/0.1&disabled&~settle:Motion
```

With `in_view` above 1 a part of the next slide is visible. That tells the user there is more.

## With thumbnails

`carousel_with` takes a second closure for the small pictures below.

```blood live carousel_thumbs
```

`autoplay` moves on by itself after so many milliseconds. It waits while the pointer or the focus is on the carousel, has a button to stop, and does not start for users who asked for less motion.

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `ArrowLeft`, `ArrowRight` | Moves to the previous or the next slide. |
| `Home`, `End` | Moves to the first or the last slide. |

A screen reader says the slide it comes to.

## Platform differences

Slides follow a finger, a mouse drag, or two fingers on a trackpad.