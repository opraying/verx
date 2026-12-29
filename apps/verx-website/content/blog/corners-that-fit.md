---
title: Rounded corners that fit into each other
date: 2026-12-29
order: 2
topic: Interface
figure: nested-corners
description: A button inside a rounded card needs a smaller radius than the card. Why we let the layout compute it, and the rules it follows.
---
Put a rounded button into the corner of a rounded card. If both have a radius of 16, the button looks wrong: the gap between the two curves is wider at the corner than along the edges. The curves are parallel only if they share a center:

> inner radius = outer radius − distance between the edges

With a card of radius 16 and a padding of 6, the button needs 10. Designers know this rule. In code it is usually a number that somebody typed, and that nobody changes when the padding does.

## Let the layout compute it

In Verx, you write `rounded-fit` instead of a number:

```blood
u.col("rounded-2xl p-1.5 bg-card") { mut u =>
    u.col("rounded-fit px-3 py-2 bg-primary") { mut u => u.text("Save", "text-primary-foreground") }
}
```

The radius is computed after the layout, when the distances are known. Since a radius does not influence the layout, nothing has to be computed twice.

## The simple rule is not enough

Subtraction alone gives bad results in real interfaces. These are the cases we found, and what happens now:

| Case | Result |
| --- | --- |
| There is a gap on all sides | All four corners use the smallest gap, so all rows of a menu look the same |
| The element touches the edge | Only the corners that meet a corner of the container are rounded |
| The gap is larger than half the outer radius | The radius stops at half of the outer one, without a jump |
| The result would be almost sharp | It does not go below the smallest radius of the theme |
| The rows are too low for the curve of the container | The **container** gets a smaller radius, and the inner one is computed again |
| Nothing around it is rounded | The radius for controls from the theme |

The fifth case is special. A menu with a large radius and thin rows cannot be fixed from the inside. Apple describes the same idea in a session of WWDC25: the relationship goes both ways.

## A number you type stays

There is one rule above the others: Verx never changes a value that you wrote. `rounded-[4px]` is 4, wherever it is. Only a class that asks for a computed value gets one. A theme with square corners, such as `8bit`, has a radius of 0, and everything computed from it is 0 as well.

We compared the result with macOS, where AppKit computes concentric corners in the same way, and the radii within the gap are equal.

## Limits

CSS has no way to express this relationship, so in an exported stylesheet the class has the radius of the theme. Containers with a dashed or image border, and corners that animate while a finger moves, are not covered yet.

The components of [ui_kit](/docs/components) use `rounded-fit`, and a test checks menus, tabs and segmented controls in every theme.
