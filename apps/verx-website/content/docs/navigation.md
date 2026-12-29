---
title: Navigation
category: Interface
order: 6
description: Define pages and addresses, move between them, and use stacks, tabs, split views and sheets.
---
Navigation has three parts. The **pages** are an enum with an address for each. The **position** is a value of type `routes.Nav` in your model. `ui_nav.show` **displays** it with the navigation of the system: a `UINavigationController` on an iPhone, a toolbar on a Mac, the history of a browser.

```blood live mail
```

## Define pages

```blood whole
namespace mailbox

@derive(routes.Page, Eq)
@routes.Page(layouts: arranged)
pub enum Screen {
    @routes.Page(at: "/mail", title: "Mail")
    Mail
    /// What is in the path is a field. Any other field comes after a question mark: /mail/7?mark=true
    @routes.Page(at: "/mail/:id")
    Thread { id: i64, mark: bool = false }
    @routes.Page(at: "/compose", title: "New message", way: .Sheet)
    Compose { to: str = "" }
}

fn arranged(mut l: routes.Layouts) { l.split("/mail") }

pub struct Model { nav: routes.Nav }
pub enum Msg { Go(Screen), Walk(routes.Step) }

impl ui.Component<Msg, ()> for Model {
    fn view(m: Model, mut u: ui.Ui) -> Option<Msg> {
        let msg: Option<Msg> = .None
        let step = ui_nav.show<Screen>(mut u, m.nav) { mut u, page, mut at =>
            let _ = at.page(mut u, ui_host.Bar {}) { mut u =>
                match page {
                    .Mail => if u.button("The first", "p-4") { msg = .Some(.Go(.Thread { id: 1 })) }
                    .Thread { id, .. } => u.text("Message $id", "p-4")
                    .Compose { to } => u.text("To $to", "p-4")
                }
            }
        }
        if step is .Some(s) { msg = .Some(.Walk(s)) }
        msg
    }

    fn update(mut m: Model, move msg: Msg, mut _todo: ui_host.Todo<()>) {
        match move msg {
            .Go(page) => m.nav.go<Screen>(page)
            .Walk(step) => { let _ = m.nav.take(step) }
        }
    }
}
```

- A part of the path that begins with a colon is a field of the case. Its type is checked: `/mail/seven` is no page, because `id` is a number.
- Fields that are not in the path go into the query string, as in `/mail/7?mark=true`. They need a default value, because they can be missing.
- `way: .Sheet` opens a page as a sheet over the others.

The compiler refuses two pages with the same address and a parameter without a field. `match page` has to handle every page.

A test checks the rest, and the addresses you rely on:

```blood whole
namespace mailbox

test "a link opens its page, with a way back" {
    assert routes.Tree.of<Screen>().problems().is_empty()
    assert routes.url<Screen>(.Thread { id: 7, mark: true }) == "/mail/7?mark=true"
    assert routes.at<Screen>("/mail/7") == .Some(.Thread { id: 7 })
}
```

## Move between pages

| Call | What it does |
| --- | --- |
| `nav.go(page)` | Go to a page. If it is in another tab, that tab is selected |
| `nav.push(page)` | Push it, even if the same page is on top |
| `nav.replace(page)` | Replace the top page |
| `nav.amend(page)` | Change only the query. The page keeps its focus and scroll position |
| `nav.back()` | One step back. On the first page of a sheet, the sheet closes |
| `nav.back_to(page)` | Back to a page that is below |
| `nav.open(url)` | Go to an address. Returns `false` if there is no such page |

You call these in `update`, so moving to a page is a message like any other. When the *user* moves, with the back button, a swipe or a tab, `ui_nav.show` returns a `routes.Step`, and you pass it to `nav.take`.

## Choose a layout

The function named in `layouts:` says how pages relate:

```blood
fn arranged(mut l: routes.Layouts) { l.split("/mail") }
```

| Layout | Effect |
| --- | --- |
| `stack` | Pages on top of each other. This is the default |
| `tabs` | One entry for each page below, each with its own history |
| `split` | The list on the left and the detail on the right if there is room, otherwise a stack |

The position is the same value in all of them. If a tablet is rotated and the split view becomes a stack, the user stays on the same page.

## Set the title and the buttons

`at.page` takes a `ui_host.Bar` with the title and the items of the navigation bar, and returns the id of the item that was pressed:

```blood
let hit = at.page(mut u, ui_host.Bar { items: [ui_host.BarItem { id: "delete", label: "Delete", icon: "trash" }] }) { mut u =>
    …
}
if hit == .Some("delete") { … }
```

On an iPhone these are items of the `UINavigationItem`, on a Mac of the window toolbar, in GNOME of the header bar. Elsewhere Verx draws the bar.

## Open a link from outside

A deep link arrives in `u.opened()`, also if it started the app. Give it to `nav.open`:

```blood
if u.opened() is .Some(url) { msg = .Some(.Opened(url)) }

// in update:
.Opened(url) => if !m.nav.open<Screen>(url) { m.wrong = "This link leads nowhere." }
```

A page opened by a link gets the pages above it: `/mail/7` has `/mail` below it, so the back button works. [Recipes for system features](/docs/recipes-system) shows how to register a URL scheme.

If you change an address later, keep the old one working with `was:`:

```blood
@routes.Page(at: "/mail/:id", was: "/message/:id")
```

## Handle unknown addresses

`ui_nav` shows a page that says that there is nothing here. To show your own, call `u.nowhere()` in it, so that a server also responds with status 404.

## Links on the web

`ui_kit.link` is a text link. To make a whole card a link that the browser can open in a new tab and search engines can follow, use a container of the kind `.Link`:

```blood whole
namespace leads

pub fn lead(mut u: ui.Ui, to: str, class: str, body: |mut ui.Ui| -> ()) {
    u.container(.Link, class, body)
    u.prop("source", .Str(to.clone()))
}
```

`ui_nav` handles the press if the address is a page of your app.

## What differs between systems

| System | Back | Shown as |
| --- | --- | --- |
| iOS | Button in the bar, swipe from the edge | `UINavigationController`, sheets of the system |
| Android | Back button or gesture | Pages by Verx, with the predictive back animation from Android 14 |
| macOS | Button in the toolbar, swipe on the trackpad | Pages in the window, bar in the toolbar |
| Windows | Button in the title bar | Title bar of WinUI |
| Linux | Button in the header bar | Header bar of libadwaita |
| Web | Back button of the browser | The address bar follows the position |

## Pitfalls

- **Do not keep the position in a second place**, such as an `is_open` flag for a page. The user can go back without your code, and the two would disagree.
- **Fragments are not passed to the app**: everything after `#` in an address is dropped. Use a query parameter for a place within a page.
- **Local state of a page is lost** when the page is popped. Keep drafts in the model.

## Where to go next

- [Tutorial 2](/docs/tutorial-pages) builds a list with a detail page.
- The packages [routes](/api/routes) and [ui_nav](/api/ui_nav).