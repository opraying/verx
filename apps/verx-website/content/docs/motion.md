---
title: Motion
category: Interface
order: 4
description: Animate changes, enter and exit, layout, shared elements and gestures.
---
You describe an animation in the classes of an element, and Verx starts it when something changes. There is no animation object to start, stop or clean up. If the change is reversed on the way, the animation turns around from where it is.

```blood live switchy
```

## Animate a change of style

Add `transition` and, if you like, a duration and a curve. Whenever the classes change, the element goes from its old style to the new one:

```blood whole
namespace panels

pub fn dot(mut u: ui.Ui, on: bool) {
    u.col("size-8 rounded-full bg-primary transition duration-300 ease-out ${if on { "translate-x-24 opacity-100" } else { "opacity-40" }}") { _u => () }
}
```

`duration-…` and `ease-…` have the names of Tailwind. Each theme also has motions of its own, such as `settle` and `move`, so that an app feels consistent. A spring keeps the speed it had when it was interrupted.

## Animate enter and exit

`starting:` is the style an element begins with when it appears, and `leaving:` the one it ends with when you no longer declare it. Verx keeps it on the screen until the animation ends. During that time it takes no space and cannot be pressed.

```blood live coming
```

To stagger several elements, say it on their container:

| Call | Effect |
| --- | --- |
| `u.in_turn(40.0)` | Each begins 40 ms after the one before, and half a second in total at most |
| `u.one_by_one()` | Each begins when the one before has finished |
| `u.end_together()` | All end at the same time |

## Animate a change of layout

When one thing grows, others move. `u.animate_layout(state)` animates everything that gets a new place or size because `state` changed:

```blood whole
namespace grows

pub fn faq(mut u: ui.Ui, open: bool, question: str, answer: str) -> bool {
    let pressed = false
    u.col("w-full p-4 gap-2 rounded-xl border border-line overflow-hidden") { mut u =>
        pressed = u.button(question, "w-full font-medium text-left")
        if open { u.paragraph(answer, "text-muted-foreground transition starting:opacity-0 leaving:opacity-0") }
    }
    u.animate_layout("$open")
    pressed
}
```

Text is laid out at its final width at once, so lines do not break differently during the animation.

## Move one element between two places

Press a cover, and press it again:

```blood live twice
```

`u.shared("cover 7")` names an element. If it disappears in one place and is declared in another, it flies there, like `Hero` in Flutter or `matchedGeometryEffect` in SwiftUI. `u.zooms_to` does it for a whole page that opens out of a tile, on iOS with the zoom transition of the system.

## Follow a gesture

While a finger drags something, it should follow without a delay. When the finger lifts, `u.carried` hands over the speed to the spring that follows. Throw this:

```blood live spring
```

`u.follow_scroll` ties a property to the position of a scroll container, for a header that shrinks. The system applies it for each frame without running your view.

## Animate a number

`u.going(to)` returns a value on its way to `to`, for charts and counters:

```blood whole
namespace totals

pub fn total(mut u: ui.Ui, amount: f64) {
    let now = u.going(amount)
    u.text("${now.round()}", "text-4xl font-semibold tabular-nums")
}
```

It asks for frames only while it is changing.

## Reduced motion

If the user has turned on "Reduce motion" in the system, movements become fades and staggered elements appear together. You do not have to do anything. For things you draw yourself, `u.calm()` tells you.

## What runs the animations

| System | Runs in |
| --- | --- |
| macOS, iOS | Core Animation, outside your process |
| Web | CSS transitions and the Web Animations API |
| Elsewhere, and in tests | Verx, frame by frame (`ui_motion.Sampler`) |

On Apple platforms and in browsers, an animation stays smooth while your app is busy.

## Pitfalls

- **An element jumps instead of moving**: it was probably declared under a different key, so it is a new element. Keep `u.item` keys stable.
- **`leaving:` has no effect**: the element is removed together with its parent. Put `leaving:` on the outermost element that goes away.
- **Keep it short.** 150 to 300 ms is enough for most changes. Long animations make an app feel slow the second time.

## Where to go next

- [Input and gestures](/docs/input) for drags and swipes.
- [Performance](/docs/performance) if an animation stutters.
