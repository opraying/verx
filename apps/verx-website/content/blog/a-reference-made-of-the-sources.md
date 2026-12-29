---
title: An API reference generated from the source
date: 2026-12-29
order: 9
topic: Tools
figure: comments-to-page
description: The reference on this website is read from the source code at every build. How a script finds the public symbols, and what makes the pages easy to read.
---
Nobody writes the [API reference](/api) of this website. A script reads it from the source code whenever the site is built, so it always describes the current version.

## Finding the public symbols

In Blood, `pub` marks what is public, and lines with `///` above it are its documentation. The compiler can report both with `blood show NAME --docs --json`, and we tried that first. It is right for one symbol. For all of them it was too slow, because the compiler reads the whole workspace to be certain.

So the script reads the files itself. It first blanks out strings and comments, so that a brace in a text is not mistaken for code. Then it looks for declarations, from `pub` to the brace that opens the body. That takes a few seconds for the whole repository. For a sample of the symbols it also asks the compiler, and the build fails if the two disagree.

## Making it readable

An alphabetical list is easy to produce and hard to use. These decisions helped:

- Methods are listed with their type, in whichever file they are written.
- Services come first. In most packages they are what you came for.
- A long signature gets a line for each parameter.
- Private fields are not shown, but a struct says that it has some.
- Every symbol links to its line in the source.
- A package that is too long for one page is divided by file, the way its authors divided it.

## What it did for the source

A comment that makes sense above its code can be useless on a page of its own. Reading the generated pages showed us packages without any description, and comments that explain the implementation but not what a function is for. Nobody notices this in an editor.

The examples in the [guides](/docs) are checked as well: those that are complete are compiled, and their tests run.
