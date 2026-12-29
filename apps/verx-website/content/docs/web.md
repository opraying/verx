---
title: The web
category: Web
order: 1
description: The same app in a browser: written beforehand or on a server, then taken over by WebAssembly.
---
In a browser an app is a WebAssembly module that writes HTML and CSS. Not a canvas: text can be selected, found and translated, links are links, and a screen reader has the same tree as for any page.

## Three ways to serve it

| Way | What it is for |
| --- | --- |
| Files alone | An app behind a sign-in, where nobody needs a page before it runs |
| Pages written beforehand | A site like this one, where the pages are the same for everybody |
| A server that writes pages | Pages that depend on who asks, or on data that changes |

In the last two the reader sees the page before the app is there.

## Written beforehand

`ui_site.write` runs the app for one address and gives back the HTML.

```blood
let made = ui_site.write<Model, Msg, Act, Work>(Model.start(), "/pricing", ui_site.Visitor {}, "/", { _act => .None })
```

`ui_site.write_done` also does the work that the page wants, such as reading a file, and puts the answers into the page. The browser then asks for none of them again. With `apart: true` the answers are files beside the page, one for all pages that need the same. The page you are reading was made that way: its text is not in the module, and when you go on, only the next text is fetched.

`ui_html.site_map` and `ui_html.robots` write the two files that search engines look for.

## On a server

`ui_server.serve` does the same for each request. It waits a moment for the data (30 milliseconds unless told otherwise), sends the page with what is there, and the rest as it comes, over the same connection. `apps/stories` is the example.

```sh
python3 scripts/web.py serve stories
```

## Taking over

When the module has come, it goes the same steps that the server went, with the same answers, and arrives at the same tree. So it takes the elements over as they stand. What was pressed or typed before that is kept and done then.

The page has to come out the same on both sides. What only a browser knows, such as the size of the window, is asked for in the view and settles after the first page. In a test build `window.ui_web.page.dom.differs` lists what did not match; it should be empty.

## What a page says of itself

```blood
u.about(ui_host.About { text: story.summary.clone(), picture: "/harbour.webp", picture_says: "The harbour in the morning", kind: .Article })
```

That becomes the description, the tags for sharing and the canonical address. The title comes from the page that `ui_nav` shows. `u.nowhere()` makes it a 404 on a server, and keeps search engines away from it.

## How much is loaded

This site loads about a megabyte in all, packed, and each page can be read before that. `scripts/web.py build APP --first / /story/3` opens those pages in Chrome, notes which functions run, and divides the module: what a page needs comes first, the rest once it stands.

## In the page of somebody else

```html
<script type="module" src="https://app.example/blood_app.js"></script>
<blood-app at="/story/3" style="height: 600px"></blood-app>
```

The element lives in a shadow root, so neither side changes the other's look. `data` hands it a value, and a `said` event tells what the app says.

## What a browser does not have

There is one thread for the app, and work in the background goes through a worker. The GPU is not connected yet. Of the [services](/docs/platform-services), those that browsers offer are there: files, the clipboard, notifications, sharing, formats, storage.
