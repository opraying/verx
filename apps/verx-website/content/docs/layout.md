---
title: Layout and styling
category: Interface
order: 1
description: Arrange content with rows, columns and grids, style it with utility classes, and adapt it to the space there is.
---
You build layouts from nested containers and style them with utility classes. The classes have the names and meanings of Tailwind CSS, and Verx resolves them itself, so they work the same in a native window and in the browser.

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

## Containers

| Call | What it is |
| --- | --- |
| `u.col`, `u.row` | Flex containers, vertical and horizontal |
| `u.grid` | A CSS grid: `grid-cols-3`, `grid-cols-[200px_1fr]` |
| `u.scroll` | A scroll container. `overflow-x-auto` makes it horizontal |
| `u.list` | A virtualized list: only the visible rows exist |
| `u.overlay` | Content above the rest of the window |
| `u.popover` | Content beside an element, in a window of its own where the system has that |

## Text and images

| Call | What it is |
| --- | --- |
| `u.text` | Text in one line |
| `u.paragraph` | Text that wraps |
| `u.heading(level, …)` | A heading, also for screen readers |
| `u.rich_text`, `u.linked_text` | One text with several styles, or with links |
| `u.flowing` | Text with inline elements, such as badges, that wrap with the words |
| `u.image`, `u.asset` | An image from a file, or one that is part of the app |

## Center something, or push things apart

The container has the fixed size, and `items-…` and `justify-…` align its content:

```blood whole
namespace places

pub fn places(mut u: ui.Ui) {
    u.col("w-full gap-4") { mut u =>
        u.col("h-40 items-center justify-center rounded-lg bg-muted") { mut u => u.text("In the center", "") }
        u.row("items-center gap-2") { mut u =>
            u.text("Left", "")
            u.spacer()
            u.text("Right", "")
        }
        u.grid("grid-cols-2 gap-2") { mut u =>
            for name in ["One", "Two", "Three", "Four"] { u.item(name) { mut u => u.col("p-3 rounded-md border border-line") { mut u => u.text(name, "") } } }
        }
    }
}
```

## Fill the window and scroll the rest

A page often has a fixed header and a scrolling body. Give the outer column the full height, and let the scroll container take what is left. `min-h-0` allows it to be smaller than its content:

```blood whole
namespace pages

pub fn page(mut u: ui.Ui, title: str, lines: [str]) {
    u.col("size-full bg-background text-foreground") { mut u =>
        u.row("shrink-0 px-4 py-3 border-b border-line") { mut u => u.heading(1, title, "text-lg font-semibold") }
        u.scroll("w-full flex-1 min-h-0") { mut u =>
            u.col("w-full p-4 gap-3 pb-safe") { mut u => for l in lines { u.item(l) { mut u => u.paragraph(l, "") } } }
        }
    }
}
```

## Show a long list

`u.list` declares only the rows that are visible, and some around them. It needs the number of rows, a key for each and a function that draws one:

```blood whole
namespace logs

pub fn log(mut u: ui.Ui, lines: [str]) {
    u.list(ui.ListOptions {}, lines.len, "w-full h-80", { i => "$i" }) { mut u, i =>
        u.text(lines[i], "px-3 py-1 text-sm")
    }
}
```

Rows may have different heights. For a list with selection and keyboard navigation use `ui_kit.long_list`.

## Classes and variants

Values are the same on every system: `p-4` is 16 points on an iPhone and 16 pixels in a browser. Values of your own go in brackets, as in `h-[340px]` or `bg-[#0F766E]`.

A prefix says when a class applies:

| Variant | When |
| --- | --- |
| `hover:`, `active:`, `focus-visible:`, `disabled:` | State of the element |
| `group-hover:` | A parent with the class `group` is hovered |
| `dark:` | Dark mode |
| `md:`, `lg:` | Width of the window |
| `@md:`, `@lg:` | Width of the nearest `@container` |
| `ios:`, `macos:`, `desktop:` | The system |
| `pointer-coarse:`, `pointer-fine:` | Touch, or a mouse |
| `large-text:` | The user made text at least a fifth larger in the settings of the system or the browser. Use it where a height is for one line of the usual size: `h-9 large-text:h-auto large-text:min-h-9` |
| `starting:`, `leaving:` | When the element appears or disappears, for [motion](/docs/motion) |

Colors are named by purpose, such as `text-foreground`, `bg-card` and `border-line`. If you use only these, dark mode works without more code. [Themes](/docs/themes) lists them.

## Adapt to the available space

A component should depend on the width of its place, not on the device. `@container` makes an element a container, and `@md:` inside it asks for its width. Make this one narrower, and the button moves below the text:

```blood live room
```

| You want to know | Use |
| --- | --- |
| How much space there is here | `@container` with `@md:`, or `u.size()` if the structure changes |
| How high the highest of several things is | `u.highest()`, and `u.counts_for()` in each of them |
| Which system it is | `u.platform()`, or `ios:` and `macos:` |
| Whether the user uses touch now | `u.by_touch()` |
| How large a target should be | `pointer-coarse:` and `pointer-fine:` |

Do not derive one from the other: a tablet can have a mouse, and a laptop a touch screen.

`u.size()` returns the size of the element that was just declared. It is known after the first layout and before anything is shown, so the change is not visible.

## Leave room for notches and keyboards

`pt-safe`, `pb-safe`, `pl-safe` and `pr-safe` add padding for the notch, the home indicator, the system bars and the on-screen keyboard. They are 0 where nothing is in the way, for instance below a navigation bar that already leaves the room.

## Pitfalls

- **Text is cut off instead of wrapping**: `u.text` is one line. Use `u.paragraph`.
- **A child with `flex-1` is too wide**: add `min-w-0`, so that it may be smaller than its content.
- **A scroll container does not scroll**: it needs a limited height, from `h-…` or from `flex-1 min-h-0` in a column.
- **A class has no effect**: look at `scene.problems`, which [tests](/docs/testing) check. A class that Verx does not know is listed there.

## Where to go next

- [Components](/docs/components), so that you do not style every button yourself.
- [Themes](/docs/themes) for colors, corners and fonts.
- The package [tailwind](/api/tailwind) in the reference.
