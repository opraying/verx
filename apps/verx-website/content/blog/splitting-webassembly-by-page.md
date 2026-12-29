---
title: Splitting a WebAssembly module by page
date: 2026-12-29
order: 6
topic: Web
figure: split-module
description: The first page should not load the code of all the others. We record which functions a page really runs, and divide the module by that.
---
JavaScript bundlers split code at `import()`: you decide which part loads later. A WebAssembly module is one file. All functions of all pages are in it, and the browser needs the whole file before it can run any of them.

We wanted to load only what the first page needs, without asking developers to mark the places.

## Measure instead of guessing

It is hard to tell from the source which functions a page uses. A button may lead to code that never runs until it is pressed, and generic components are used everywhere. So the build asks the browser. You name one address for each kind of page:

```sh
python3 scripts/web.py build stories --first / /story/3
```

The script opens each of them in Chrome, twice: in a wide window, and in a narrow one with dark mode and a slower processor. The module counts which functions are called. Then it is divided:

| File | What is in it | When it loads |
| --- | --- | --- |
| `app.wasm` | Functions that at least a tenth of the pages ran, and all data | First |
| `app.0.wasm`, `app.1.wasm`, … | What only one page or a few of them ran | The one for this page first, the others in the background |
| the last one | What no page ran | When the first page is ready |

Parts smaller than 64 KB are merged into `app.wasm`, because a request has a cost too.

## When a function is missing

The recording cannot be complete. Somebody will press a button before its code has arrived. There are two cases:

- **After a press or a key**, the page waits until the part has loaded. The browser wants to know at once whether the app handles the event, so there is no way to answer later.
- **After a timer or an answer from the network**, the page does not wait. The app is set back to the state before this step, and the step is repeated when the part is there.

To go back, a copy of the app's memory is made before each step, but only until everything has loaded.

If the network is gone, the page stays as it is and says so. What the visitor types is kept, and the app continues when the connection is back. An incomplete recording therefore makes a page slower, but never wrong.

## The result

These are the limits that our tests enforce, in KB after compression with Brotli. They are about 5% above the measured sizes:

| App | Before the first page | Everything |
| --- | --- | --- |
| Gallery, with a page for each component | 950 | 2980 |
| Stories | 530 | 880 |
| This website | 1160 | 1190 |

The Gallery gains most, because its pages have little in common. For this website the split brings almost nothing: most of it is code that every page needs. That is worth knowing before you spend time on it.

A test fails when an app gets larger than its limit. Whoever wants to raise it has to change the table and give a reason in the commit.
