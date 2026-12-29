---
title: How this website loads before its app
date: 2026-12-29
order: 1
topic: Web
figure: page-and-app
description: Every page is prerendered by the app itself. In the browser, the app repeats the same steps and takes over the page without changing an element.
---
This website is a Verx app: written in Blood, compiled to WebAssembly, with the same components and router as an app on a phone. The module is about a megabyte when compressed. Nobody should have to wait for that to read an article, so every page exists as HTML before the app arrives.

This post explains how the HTML is made, how the app takes it over, and what can go wrong.

## The app renders its own HTML

There is no second renderer that knows how to produce HTML. During the build, a program runs the app once for each address, on a platform that writes elements down as text:

```blood
let made = ui_site.write_done<Model, Msg, Act, Work>(Model.start(), route, ui_site.Visitor {}, "/", { _act => .None }, { w => .Some(work(w)) })
```

The last argument performs the background work that a page asks for. The text of this article is a file. The app says that it wants the file, the program reads it, the answer goes to `update` as a message, and the view runs again with the text in it. This is what happens in a browser too, only that there the file comes from the network.

## The app repeats the steps instead of rendering again

When the module has loaded, the simple solution is to render everything again and replace the page. The visitor would see a flash, and lose their scroll position and what they had typed.

Instead, the app does in the browser what the build did, in the same order:

| Step | During the build | In the browser |
| --- | --- | --- |
| 1 | Start the model at an address | Start the same model at the same address |
| 2 | Do the work, pass the answer to `update` | Take the answer that was saved during the build |
| 3 | Run `view`, write elements as text | Run `view`, find each element that already exists |

Every step gives the same result, so the tree at the end is the same, down to the number of each element. The app finds the elements by these numbers. Nothing is different, so nothing changes on the screen.

Clicks and key presses that happen before the module is ready are recorded and handled afterwards.

## What breaks it

Anything that differs between the two runs: the current time, the visitor's language, the size of the window. An app must not read such values in passing. In Verx, they are asked for in the view or arrive as messages, and what only a browser can know is settled after the page has been taken over.

We made this mistake on this very site. A link to a heading contains the name of the heading, but the prerendered file is the same for every heading of a page. The first version highlighted the heading in the table of contents while it took over the page, and the two trees no longer matched. Now the highlight follows the scroll position, which is known a moment later.

To find such mistakes, a test build lists every difference in `window.ui_web.page.dom.differs`. Our tests require this list to be empty.

## After the first page

From then on, the site behaves like an app. A link changes the model, the model wants one more text, and only that text is loaded. The last twelve texts are kept, so going back needs no request.

If the module never arrives, the links are still links, and the pages can still be read.

The guide to [the web](/docs/web) shows how to do this in your own app.
