---
title: Motion
category: Interface
order: 4
description: Say how something moves once, in its classes, and each system plays it with its own means.
---
Motion is said where the look is said. A box that has `transition` goes from its old look to the new one; nobody starts an animation or stops it.

```blood whole
namespace switchy

pub fn switchy(mut u: ui.Ui, on: bool) -> bool {
    u.pressable("w-14 h-8 p-1 rounded-full transition-colors duration-200 ${if on { "bg-primary" } else { "bg-panel" }}") { mut u =>
        u.col("w-6 h-6 rounded-full bg-white shadow transition-transform duration-200 ease-out ${if on { "translate-x-6" } else { "" }}") { _u => () }
    }
}
```

If it is pressed again on the way, it turns round where it is. A spring keeps the speed it had.

## Coming and going

`starting:` is where a thing begins when it appears, `leaving:` where it ends when it is no longer declared. The framework keeps it on the screen until it is through. Until then it takes no room, and cannot be pressed.

```blood
if m.open {
    u.col("transition-[opacity,transform] duration-200 ease-out starting:opacity-0 starting:translate-y-2 leaving:opacity-0") { mut u => … }
}
```

What appears together can come in one after the other. Say it of the box around it:

- `u.in_turn(40.0)`: each 40 milliseconds after the one before, and never more than half a second in all.
- `u.one_by_one()`: the next begins when the one before has stopped.
- `u.end_together()`: what takes less time begins later.

## When the layout changes

`u.animate_layout(state)` moves a box, and all that shifts because of it, from the old places to the new ones when `state` is another word. Text in it is laid out at its final width at once, so no line breaks on the way.

## One thing in two places

`u.shared("cover 7")` gives a thing a name. When it is gone in one place and declared in another, it flies there: a picture from a list into its page. `u.zooms_to` and `u.zooms_from` do that with a whole page, out of the tile it was opened from.

## By hand

A gesture has no duration: what is in the hand is where the hand is. When it lets go, `u.carried` hands its speed over to the motion that follows.

`u.follow_scroll` ties a look to how far something is scrolled, for headers that shrink. The system does that by itself, without a turn of the app for each frame.

## Numbers

`u.going(to)` is a number on its way to `to`, for charts and counters. It asks for frames only while it is moving.

## Who plays it

| System | Played by |
| --- | --- |
| macOS, iOS | Core Animation, in the process that draws the screen |
| Browsers | CSS transitions and the Web Animations API |
| Tests, and where nothing else is there | `ui_motion.Sampler`, frame by frame |

A busy app does not make them stutter where the system plays them.

## Less motion

Whoever asks the system for less motion gets it without your doing: things fade in place of moving, those that come in turn come at once. `u.calm()` says that it is so, for what you draw yourself.

> [!NOTE]
> `duration-` and `ease-` take the names of Tailwind. A skin has motions of its own, such as `settle` and `move`, so that an app can be brisk or soft as a whole.
