---
title: A reference made of the sources
date: 2026-12-29
order: 3
description: Seven thousand names, their comments and their lines, read by one script each time this site is built.
---
The [reference](/api) of this site is not written. It is read out of the sources whenever the site is built, so it cannot say anything that the code does not say.

## What counts as public

Blood makes that easy: `pub` is public, and `///` above it is its documentation. The compiler can tell both, with `blood show NAME --docs --json`. We tried that first. For one symbol it is what you want. For seven thousand it is not: the first one took minutes, since the compiler reads the whole workspace to be sure of its answer.

So a script of a few hundred lines reads the files. It blanks out strings and comments, so that a brace in a text is no brace, and then looks for heads: from `pub` to the brace that opens the body. It takes a few seconds for all of it. For some of the symbols it asks the compiler too, and complains if they do not agree.

## What a reader wants to see

A list of symbols in the order of the alphabet is easy to make and hard to read. Some small decisions made more difference than we thought:

- Methods stand with their type, wherever in the package they are written.
- Services come first. In most packages they are the point, and the rest is what they take and give.
- A long signature gets a line for each argument.
- A private field is left out, but not in silence: a struct that has some says so.
- Each symbol has the line where it is written. Many questions end there.

Packages that are too long for one page are divided by their files, which is how whoever wrote them thought of them.

## It shows what is missing

The nicest effect is on the sources. A comment that made sense to whoever wrote it, above the code, looks quite different alone on a page. Some packages had no word about themselves at all, and nobody had noticed, since nobody sees that in an editor.
