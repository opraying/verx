---
title: Accessibility
category: Interface
order: 9
description: Make an app that works with a screen reader, with the keyboard and with the settings of the user.
---
Verx passes roles, names and states to the accessibility API of each system: VoiceOver on Apple platforms, TalkBack on Android, Narrator and NVDA on Windows, Orca on Linux, and ARIA in browsers. The components of `ui_kit` do this for you. This page is about what is left for you to do.

## Name every control

A control with a visible text has a name already. An icon button needs one:

```blood whole
namespace bars

pub enum Msg { Search }

pub fn bar(mut u: ui.Ui) -> Option<Msg> {
    let msg: Option<Msg> = .None
    // The size .Icon shows only the icon, and the label is what a screen reader says.
    if ui_kit.button(mut u, ui_kit.Button { label: "Search", leading: "search", kind: .Ghost, size: .Icon }) { msg = .Some(.Search) }
    msg
}
```

For elements you build yourself, call `u.label("…")` right after the element. A good name says what it does ("Delete Water the plants"), not how it looks ("trash can").

## Say what an element is

`u.role` takes the name of an ARIA role. You need it only for elements that you build yourself.

| You want | Use |
| --- | --- |
| A heading | `u.heading(level, …)`. Screen reader users jump from heading to heading |
| The regions of a page | `u.role("navigation")`, `"main"`, `"search"`, `"complementary"` on the container |
| An element that opens and closes something | `u.expanded(open)` |
| A value on a scale | `u.range(value, low, high, step)`, and `u.value_said("40 %")` if the number alone is unclear |
| Actions that are hidden behind a drag or a menu | `u.reader_acts([.Item("flag", "Flag"), .Destroys("delete", "Delete")])` on the row. It returns the id of the chosen one. VoiceOver and TalkBack list them; other screen readers have no such list, so keep a menu too |
| Something purely decorative | `u.decoration()`. The element and its content are skipped |

```blood whole
namespace frames

pub fn frame(mut u: ui.Ui, side: |mut ui.Ui| -> (), body: |mut ui.Ui| -> ()) {
    u.row("size-full") { mut u =>
        u.col("w-60 shrink-0", side)
        u.role("navigation")
        u.label("Folders")
        u.col("flex-1 min-w-0", body)
        u.role("main")
    }
}
```

## Announce changes

If something changes away from the focus, a screen reader user does not notice. `u.announces(text)` speaks the text when it changes:

```blood whole
namespace results

pub fn status(mut u: ui.Ui, count: u64) {
    u.text("$count results", "text-sm text-muted-foreground")
    u.announces("$count results")
}
```

Toasts, validation errors in forms and progress from `ui_kit` are announced already.

## Where a screen reader goes

VoiceOver on iPhone and iPad and TalkBack go along when the page changes:

| When | VoiceOver goes to |
| --- | --- |
| A dialog opens | The first thing in it, so put the title first. If a field in it gets the keyboard, that field |
| A popover opens | The same, but not while the user types in a field outside of it, and not for a hint |
| The dialog or popover closes | Where it was before |
| A page of the [navigation](/docs/navigation) opens or closes | Where iOS puts it: the new page, and back |
| Your app sets the focus, with `u.autofocus(true)` for example | That element. When a dialog opens at the same time, the dialog goes first |

On a computer and in a browser, a screen reader follows the keyboard focus. It goes into a dialog that opens, and back to the button that was pressed. When a popover opens, it stays where it is.

On iPhone and iPad, two fingers that draw a Z close what is open, or go back a page. Every dialog and popover has to handle being closed anyway, so there is nothing to add.

## Support the keyboard

- Everything that can be pressed must be reachable with Tab. `u.button`, `u.pressable` and the links in `u.linked_text` are; a container with `u.pressed()` is not.
- Show the focus. Components have a focus ring; for your own elements use `focus-visible:ring-2`.
- Offer another way for every drag. `ui_kit.sortable`, for instance, also works with the keyboard.

## Respect the settings of the user

| Setting | What Verx does | What you do |
| --- | --- | --- |
| Reduce motion | Replaces movement with fades | Check `u.calm()` for what you draw yourself |
| Dark mode | Follows the system | Use the named colors of the [theme](/docs/themes) |
| Right-to-left language | Mirrors layout if you use logical classes | `ps-`, `pe-`, `text-start` instead of `pl-`, `pr-`, `text-left` |

Never use color alone to say something. A red field also needs a text that says what is wrong.

## Test it

**In your tests**, `ui_steps` finds elements by role and name, so a test that presses `button "Delete"` fails if the button has no name. `ui_wander` goes through the app at random and reports controls without a name. See [testing](/docs/testing).

**By hand**, use your app with a screen reader for five minutes before each release:

| System | Start it with |
| --- | --- |
| macOS | Command-F5 for VoiceOver |
| iOS | Settings › Accessibility › VoiceOver |
| Windows | Windows-Control-Return for Narrator |
| Android | Settings › Accessibility › TalkBack |
| Linux (GNOME) | Super-Alt-S for Orca |

Try to finish the most important task of the app with the display turned off. Then unplug the mouse and do it once more.

## Limits

- What you draw in `u.canvas` and `u.gpu` is one element. Give it a `u.label` with the message of the picture.

## Where to go next

- [Input](/docs/input) for focus and shortcuts.
- [Recipes for appearance](/docs/recipes-appearance) for right-to-left layouts.
