---
title: Work that is still wanted
date: 2026-12-29
order: 2
description: Why an app here does not start and cancel its background work, but says which work it wants.
---
A search field asks a server with every letter. The answers come back in any order. Everybody who has written one knows the mistake: the answer for "blo" arrives after the one for "blood", and covers it.

The usual cure is a token. You keep it, cancel the old one, start the new one, and remember to cancel it again when the panel closes. It works until somebody adds a second way to close the panel.

## Saying it instead

The view of an app says what is on the screen, and nobody removes a button by hand. We do the same with work.

```blood
fn wants(m: Model) -> Vec<ui_work.Job<Work>> {
    if m.query.is_empty() { return [] }
    [ui_work.Job { key: "find ${m.query}", cmd: Work.Find(m.query.clone()) }]
}
```

After each turn the keys are compared with those of the turn before. A new one begins. One that is gone is stopped, and its answer is dropped. That is the whole rule.

Type another letter and the key is another one: the old search stops. Clear the field, close the panel, go to another page, and there is no key: it stops. None of these places has a line about it.

## What falls out of it

**Waiting for the typing to end** is a wait at the beginning of the work. If the next letter comes in time, the work is stopped while it waits, and the request never goes out.

**Reading again** is a number in the key. When a note was saved, the number is raised, and all the lists that carry it are read anew.

**A clock** is work that waits and answers, and waits again.

**A server can do it too.** It runs the app for an address, looks at what it wants, does that, and writes the page. It needs no list of what to load for which route, since the app has just said it.

## And what must not stop

Saving is different. If you press Save and close the window at once, it should still happen. Such work goes to `todo.work` in `update`: done once, and never stopped because the screen has changed.

Two words for two things. In our experience the second one is the exception: most of what an app does in the background is only there because somebody is looking.
