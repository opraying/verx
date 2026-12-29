---
title: Describe background work, do not manage it
date: 2026-12-29
order: 4
topic: Interface
figure: cancelled-searches
description: In Verx, a component lists the background work it needs for its current state. Starting, cancelling and restarting follow from that.
---
A search field sends a request for each letter, and the answers come back in any order. The answer for "blo" arrives after the one for "blood" and replaces it. Everybody who has written a search field has seen this bug.

The usual fix is a cancellation token: keep it, cancel it before the next request, and cancel it again when the panel closes. That works until somebody adds a second way to close the panel.

## Say what you need

A view describes what is on the screen, and you never remove a button by hand. We apply the same idea to background work. A component has a method `wants`, which returns the jobs it needs now:

```blood
fn wants(m: Model) -> Vec<ui_work.Job<Work>> {
    if m.query.is_empty() { return [] }
    [ui_work.Job { key: "find ${m.query}", cmd: Work.Find(m.query.clone()) }]
}
```

After each change of the model, Verx compares the keys with those from before. A new key starts a job. A key that is gone stops its job, and a late answer is dropped.

Type another letter, and the key changes: the old request is cancelled. Clear the field, close the panel or go to another page, and there is no key: it is cancelled. None of these places contains code for it.

## What else follows from this rule

- **Debounce**: a job can wait before it starts. If the next letter arrives first, the job is cancelled while it waits, and no request is sent.
- **Reload**: put a number into the key and increase it. All jobs with that number run again.
- **Polling**: a job that waits, answers, and is wanted again.
- **Server-side rendering**: the server runs the app for an address, performs the jobs it wants, and writes the page. No list says which route loads which data.

## When work must not stop

Saving is different. If you press Save and close the window at once, it should still happen. This work goes to `todo.work` in `update`. It runs once and does not depend on what is on the screen.

| | `wants` | `todo.work` |
| --- | --- | --- |
| Asked for by | the current state | an event |
| When the screen closes | cancelled | continues |
| Use it for | loading, searching, polling | saving, sending |

Two separate mechanisms make the decision visible in the code: a reviewer sees at once whether something survives the end of a screen.

You can try the search in the guide to the [app model](/docs/app-model), and [recipes for data](/docs/recipes-data) has the complete code.
