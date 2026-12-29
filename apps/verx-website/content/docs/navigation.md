---
title: Navigation and addresses
category: Interface
order: 6
description: Pages are an enum, where one is is a value, and every page has an address.
---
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

```blood whole
namespace mailbox

test "a link opens its page, with a way back" {
    assert routes.Tree.of<Screen>().problems().is_empty()
    assert routes.url<Screen>(.Thread { id: 7, mark: true }) == "/mail/7?mark=true"
    assert routes.at<Screen>("/mail/7") == .Some(.Thread { id: 7 })
}
```

A smaller one, that runs here in a part of this page:

```blood live mail
```

Three things are apart from each other: the pages, which are an enum; where the user is, a value named `Nav` in the model; and how it is shown, which `ui_nav` decides for the system it is on.

## Pages

A page that is missing in the `match` is a mistake that the compiler finds, and so is a path with a parameter that is no field. Two pages at one address are refused as well.

What is after the question mark may be left out, and one that cannot be read counts as left out. What is in the path has to fit, or it is another page.

An address that has changed keeps working: `was: "/message/:id"` beside the page.

## Going

| Call | What it does |
| --- | --- |
| `nav.go(page)` | To that page. In another tab, it changes to that tab first |
| `nav.push(page)` | One more on top, even if it is the same |
| `nav.replace(page)` | In the place of the top one |
| `nav.amend(page)` | Only what is after the question mark. The page stays, with its focus and its scroll |
| `nav.back()` | One step back; from the last page of a sheet, the sheet closes |
| `nav.open(url)` | What an address says. False if there is no such page |

Opened from a link, `/mail/7` has `/mail` under it, so there is a way back.

## Layouts

A layout says how the pages below an address stand to each other: `stack` one over the other, `tabs` side by side, each with its own history, `split` a list at the left and the rest at the right when there is room. The state is the same in both, so turning a tablet loses nothing.

## The bar

A page says its title and its buttons as data. Where the system has a bar for that, it gets them: `UINavigationItem` on an iPhone, the toolbar of the window on a Mac, the header bar on GNOME. Elsewhere Verx draws one. The swipe back, the back button of Android and that of a browser are all the same `routes.Step`.

## A page that does not exist

`ui_nav` shows one that says so. An app with its own calls `u.nowhere()` in it, and then a server answers with 404.

## Links

`ui_kit.link` is a text that leads somewhere, and answers when it is pressed. A box becomes a real link of the browser, which can be opened in another tab and which search engines follow, when it is made as one:

```blood whole
namespace leads

pub fn lead(mut u: ui.Ui, to: str, class: str, body: |mut ui.Ui| -> ()) {
    u.container(.Link, class, body)
    u.prop("source", .Str(to.clone()))
}
```

Every link of this site is made that way. `ui_nav` hears of those that are pages of the app.

> [!NOTE]
> Addresses end at a `#`: what comes after it is not given to the app. For a place within a page take a field after the question mark, as this site does.