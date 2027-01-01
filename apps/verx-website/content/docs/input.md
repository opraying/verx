---
title: Input and gestures
category: Interface
order: 5
description: Handle presses, keys, drags, pinches and dropped files, and control the focus.
---
You ask for input directly after the element it concerns. The call returns what happened in this pass, or nothing. Drag the box, or focus it and use the arrow keys:

```blood live board
```

| Call | Returns |
| --- | --- |
| `u.pressed()`, `u.double_pressed()`, `u.press_spot()` | A press, a double press, and where it was |
| `u.hover()`, `u.rested(300)` | The pointer entered or left, or stayed for 300 ms |
| `u.key()` | A key, for the focused element and those around it |
| `u.shortcut("cmd+shift+p")` | A shortcut, wherever the focus is |
| `u.drag(grip)`, `u.swipe()` | A drag, or a swipe on a trackpad: distance, speed, and whether it began or ended |
| `u.zoom()` | A pinch, or the wheel with Command held: the factor and its center |
| `u.files_dropped()` | Files that were dropped on the element, or pasted into a field in it |
| `u.context_menu(entries)` | The entry chosen in the menu of a right click or long press |
| `u.held()` | Modifier keys during the event, and the pressure of a pen |

## Make something pressable

Use `ui_kit.button` if it is a button. For a card or a row, use `u.pressable`, which can hold any content and works with the keyboard and screen readers:

```blood whole
namespace tiles

pub fn tile(mut u: ui.Ui, title: str, detail: str) -> bool {
    u.pressable("w-full p-4 gap-1 rounded-lg border border-line hover:bg-muted active:bg-muted focus-visible:ring-2") { mut u =>
        u.text(title, "font-medium")
        u.text(detail, "text-sm text-muted-foreground")
    }
}
```

## Let the user select text

Add `select-text` to a text, or to the box around several. The user can then select and copy it with what the system has for that. A selection goes from one text into the next in a box that says `select-text`. `select-none` takes it back for a part. Without either class, text can be selected in a browser and nowhere else. The title of a button can never be selected.

On iPhone and iPad a long press on such a text selects a word. Where the text, or what it is in, has a `u.context_menu`, the long press opens that menu, and two taps select a word. Not everybody finds the two taps, so put Copy in the menu yourself, as for the messages of a chat. A tap elsewhere lets go of what is selected.

On Android a long press or two taps select a word, and the grips, the magnifier and the bar with Copy and Select all are those of the system. In a box that says `select-text`, the bar has no Share, Translate, search or other entries of the system and of other apps. Put `select-text` on a single text itself to have them; its selection then stays in that text. Going back lets go of what is selected before it leaves the page.

To do something with what the user selected, such as quoting it in a reply, ask the box with `u.text_selected()`:

```blood
u.col("relative select-text") { mut u => for m in messages { u.text(m.text, "") } }
if u.text_selected() is .Some(s) { msg = .Some(.Picked(s)) }
```

It reports once the user is done, with the `text`, where it is in the box, and in a `u.list` the keys of the rows it begins and ends in. When nothing is selected any more, it reports once more with an empty `text`. To show a button beside the text, put it into the box, `absolute` at `x` and `y`, with `select-none`. In a list, put it into the row `from_row` or `to_row`. On iPhone and iPad the system shows its own menu there, so put your button elsewhere, such as at the lower edge of the screen. Android shows its bar there too.

To add your own entries to the menu for selected text, write `u.selection_menu` after the box:

```blood
if u.selection_menu([.Item("quote", "Quote")]) is .Some((id, s)) { msg = .Some(.Quote(s)) }
```

You get the entry that the user chose, and the selection as `text_selected` reports it, with the same words that Copy gives. The text stays selected. If the selection goes over rows of a list that are out of sight, the entry waits up to three seconds for their words.

A right click on the selected text opens this menu, and a right click elsewhere opens your `u.context_menu`. The menu key, or Control and Return on a Mac, opens it too while nothing has the focus. How it looks depends on the platform:

| | Your entries | Shortcuts of `Keys` | `Destroys` |
| --- | --- | --- | --- |
| iPhone, iPad | after Copy and Select All | not shown | in red |
| Mac, Linux, Windows | after Copy | shown | like any other |
| Web page, with a mouse | after Copy | shown | in red |
| Web page, with a finger | not shown | | |
| Android | after Copy and Select all | not shown | like any other |

On iPhone and iPad the menu begins as a bar, and an arrow opens the entries that do not fit. A check mark is seen only in there.

The bar on Android has your plain entries while all of them are plain. If one is a submenu, a separator, has a check mark or is turned off, all of them open from "More" at its end, which Android writes in the user's language.

A web page cannot add to the menu of the browser, so a menu with Copy and your entries opens instead of it. Search, Translate and the other entries of the browser are missing there. In Firefox, Shift and a right click always open the menu of the browser. For fingers in a browser, offer the same in another way, such as with a button that `text_selected` shows.

## Add keyboard shortcuts

```blood whole
namespace editor

pub struct Model { saved: u64 = 0, finds: bool = false }
pub enum Msg { Save, Find }

pub fn keys(mut u: ui.Ui) -> Option<Msg> {
    if u.shortcut("cmd+s") { return .Some(.Save) }
    if u.shortcut("cmd+f") { return .Some(.Find) }
    .None
}
```

`cmd` is Command on Apple platforms and Control elsewhere. A shortcut without Command, Control or Option works only while no text field has the focus.

If two elements declare the same shortcut, the one declared last wins, so a dialog overrides the page below it. For a list of commands with a palette and a cheat sheet see [recipes for input](/docs/recipes-input).

## Drag inside a scrolling page

A finger may want to drag or to scroll. `Grip` decides:

| `ui_host.Grip` | Use it for |
| --- | --- |
| `{ axis: .Horizontal }` | Sliders, swipe actions. Vertical movement still scrolls the page |
| `{ rests: true }` | Rows that can be sorted. Hold first, then drag; a quick stroke scrolls |
| `{}` | A canvas, which takes both directions |

With a mouse, the drag begins at once in all three cases.

## Control the focus

- **Tab** visits the controls in the order in which they are declared.
- `u.autofocus(true)` focuses an element when it appears. When a dialog closes, the focus returns to where it was.
- `u.walks("both")` makes a group a single tab stop with arrow keys inside, as a toolbar needs.
- `u.disabled_within(true) { … }` disables everything inside.

Arrow keys, Page Up, Page Down, Space, Home and End scroll the page. A key that your app handles does not scroll.

## Choose the keyboard for a field

`ui_kit.input` is the native text field, so autocorrection, input methods for Chinese or Japanese, dictation and the context menu work as the user knows them. `u.typing` after a field tells the system what will be typed, such as an email address, a number or a search, and phones show the right keyboard.

## Which element gets the event

The innermost element that handles it. An event is handled when it leads to a message or changes local state; otherwise it goes on to the parent. `u.take()` marks an event as handled without doing anything.

Buttons smaller than 44 points still react to a finger that lands just beside them. You do not need to enlarge them.

## What differs between systems

| | |
| --- | --- |
| Hover | Only with a mouse or trackpad. `u.by_touch()` tells you. Do not hide actions behind hover alone |
| Pen pressure and tilt | `u.held().pen` is `.None` where the system does not report a pen |
| Global shortcuts (`u.hotkey`) | On macOS only |
| Files from other apps | Where the system has drag and drop between apps |

## Where to go next

- [Accessibility](/docs/accessibility): roles, labels and testing with a screen reader.
- [Recipes for input](/docs/recipes-input): files, drag and drop, shortcuts.
