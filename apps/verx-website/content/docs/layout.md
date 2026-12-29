---
title: Layout and classes
category: Interface
order: 1
description: Boxes, rows, grids and text, styled with the classes of Tailwind on every system.
---
An interface is made of boxes in boxes. Each says how it looks in a string of classes, with the names and the meaning they have in Tailwind.

```blood whole
namespace cards

pub fn card(mut u: ui.Ui, title: str, detail: str, amount: str) {
    u.col("w-full p-5 gap-1 rounded-xl border border-line bg-card") { mut u =>
        u.row("w-full items-baseline justify-between gap-4") { mut u =>
            u.text(title, "truncate font-semibold text-foreground")
            u.text(amount, "shrink-0 tabular-nums text-foreground")
        }
        u.paragraph(detail, "text-sm leading-relaxed text-muted-foreground")
    }
}
```

| Call | What it is |
| --- | --- |
| `u.col`, `u.row` | Boxes that stack downwards, or side by side |
| `u.grid` | A grid: `grid-cols-3`, `grid-cols-[200px_1fr]` |
| `u.scroll` | A box whose content may be larger than it |
| `u.list` | A long list, which declares only the rows that can be seen |
| `u.text`, `u.paragraph` | Text in one line, and text that breaks into several |
| `u.rich_text`, `u.linked_text` | One text in several looks, with places to press |
| `u.flowing` | Words and boxes that break into lines together |
| `u.image`, `u.asset` | A picture from a file, or one that comes with the app |
| `u.overlay`, `u.popover` | What lies over the rest, or beside something |

## Classes

They are read when the app runs, by the package [tailwind](/api/tailwind), and give the same values everywhere: a `p-4` is 16 points on an iPhone and 16 pixels in a browser. Values of your own go into brackets, as in `h-[340px]` and `bg-[#0F766E]`.

A word before a colon says when: `hover:`, `active:`, `focus-visible:`, `disabled:`, `dark:`, `group-hover:`, `starting:` for how a thing comes in and `leaving:` for how it goes.

A class that nobody knows is not passed over in silence: it is written down in `scene.problems`, which the first test of a new app looks at.

## Colors by what they are for

`text-foreground`, `bg-card`, `border-line` and `text-primary` are names for a purpose. The [theme](/docs/themes) says what color it is, in the light and in the dark. An app that uses only those has a dark mode without a further line.

## By the room there is

A component should know how wide the place is that it stands in, and not on what device.

```blood
u.col("@container w-full") { mut u =>
    u.row("flex-col @md:flex-row gap-2") { mut u => … }
}
```

`@md:` asks the nearest `@container` around it. In a sidebar, a sheet or on a phone the same component arranges itself for the room it has. Without a container it asks the window, as `md:` does.

| You want to know | Ask |
| --- | --- |
| How wide this place is | `@container` and `@md:`, or `u.size()` when the structure differs |
| Which system it is | `u.platform()`, or the classes `ios:`, `macos:`, `desktop:` |
| Whether a finger or a mouse is used now | `u.by_touch()` |
| How large a thing should be to be hit | `pointer-coarse:` and `pointer-fine:` |

One is no substitute for another. A tablet may have a mouse, a computer may have a screen to touch, and a phone may be wide.

## Safe areas

`pt-safe`, `pb-safe` and their like leave room for the notch, the bars of the system and the keyboard. They are 0 where there is nothing in the way, and in a page whose bar has already left the room.

## Where something is

`u.size()` gives the size of the box that was just declared, and the view runs again when it is another. It is known after the first layout, before anything is seen, so nothing jumps.

> [!TIP]
> In a list, wrap each row in `u.item(key)`. In a list of hundreds, use `u.list` or `ui_kit.long_list`: they declare what is in sight, and one screen before and after it.
