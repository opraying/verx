---
title: A tester that presses everything
date: 2026-12-29
order: 3
topic: Tools
figure: shortest-path
description: ui_wander uses an app at random, checks it after every step, and shortens a failure to the few steps that cause it.
---
Most tests check what the author thought of. Many bugs are in what nobody thought of: open a menu, make the window narrow, press the same button twice. `ui_wander` tries such things. It is a function that you call from a test:

```blood
test "nothing breaks" {
    assert ui_wander.wander(ui_wander.Trip {}) { width => ui.window(Model {}, width, 800.0, 2.0) } == ""
}
```

It opens the app on a platform that exists only in memory, and presses, types, drags, scrolls and resizes it. By default it starts four times, takes 40 steps each time, and uses windows of 1100, 390 and 820 points.

## A small bug

This list uses the text of an item as its key:

```blood
for i in m.items { u.item(i) { mut u => u.text(i, "") } }
```

It works in every demonstration, until somebody adds "Bread" twice. The test above reports:

```
two items next to each other have the key "Bread"
    in a window 1100 wide, press "Add Bread", press "Add Bread"
```

It may have taken 30 steps to get there. You see two, because the steps are shortened: `ui_wander` leaves steps out and repeats the rest, as long as the same problem still appears.

## What counts as a problem

A random walk does not know what your app should do. But there is a lot that no app should do:

- two rows with the same key
- a view that changes although nothing happened, or never comes to rest
- an animation that jumps
- focus on an element that nobody can see
- a control without a name for screen readers
- something that a real system would crash on

The check for names is useful for new screens, because a missing label cannot be seen.

You can add your own rules. `wander_with` takes a description of the outside world, and answers requests late, in a different order, with an error, or twice. After each step it asks you whether something is wrong, for instance whether the results on the screen belong to the text in the search field.

## Why it can be exact

Two properties of Verx make this practical. The whole state of an app is one value that only changes through messages, so the same steps always lead to the same result. And elements are found by role and name, as a screen reader does, so a step such as `press "Add Bread"` is something you can do yourself.

The random numbers come from a seed. The same seed takes the same way, on your computer and in CI.

[Testing](/docs/testing) shows how to add it to your app.
