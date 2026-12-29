---
title: A page that is there before the app
date: 2026-12-29
order: 1
description: How a page is written beforehand, and how the app takes it over without touching an element.
---
This site is an app. It is written in Blood, compiled to WebAssembly, and has the same views, router and motion as an app on a phone. A module of two megabytes is a poor thing to wait for when somebody only wants to read. So every page is there before the app.

## The same app, run once more

There is no second renderer that knows how to make HTML. A program runs the app for each address, on a host that writes elements down as text, and saves what comes out.

```blood
let made = ui_site.write_done<Model, Msg, Act, Work>(Model.start(), route, ui_site.Visitor {}, "/", { _act => .None }, { w => .Some(work(w)) })
```

The last argument does the work that a page wants. The article you are reading is a file; the app says that it wants the text, the program reads it, the answer goes into the model as a message, and the view runs again with the text in it.

## Taking over is walking the same way

When the module arrives, the usual thing would be to draw everything again. That costs a flash, the place where one was reading, and whatever was typed.

Here the browser does what the program did, in the same order. It starts the same model at the same address. The answers that the program had are in the page, under the names of the work that asked for them, and are given to the app one by one. Every step is the same, so the tree at the end is the same, down to the number of each node. The app then finds its elements by those numbers and says nothing, because nothing is different.

There is a list for whatever did not match, `window.ui_web.page.dom.differs`, and our tests want it empty.

## Where it can go wrong

Anything that differs between the two runs breaks it. The clock is one, the language of the reader another, the size of the window a third. So the app never reads them on the side. They are asked for in the view or come as messages, and what only the browser knows is settled after the page has been taken over.

One such mistake was in this very section of the site. Links to a heading have the name of the heading in the address, and the file of a page is the same for every heading. The first version marked the heading in the list at the right while it took the page over, and the list of differences was no longer empty. Now it is the scrolling that marks it.

## The next page

After that the site behaves like an app. A press on a link changes the model, and the model wants one more text. Only that text is fetched. Going back asks for nothing, since the last dozen are kept.

And without the module? The links are links, and the pages are pages.
