# Writing for the website

For everything a visitor reads: pages, guides, posts, labels, descriptions.

## Who reads

A developer who has built an app before, with React, SwiftUI, Flutter or something like them, and has never seen Blood or Verx. They skim first and read when something is for them.

## How it sounds

- Plain, standard English, as good product documentation is written. Short sentences, but whole ones.
- Use the word the trade uses: component, state, props, event, render, layout, build, sign, deploy, dependency, server-side rendering, hydration, accessibility, screen reader. Do not paraphrase it ("what is read aloud", "the ground", "a word on it").
- Terms of our own (guest, turn, piece, host, layer) are explained the first time a page uses them, in half a sentence, or avoided.
- A title says what the part is about, so that it can be understood out of its context: "Ship to six platforms", not "Then it has to leave the house". A little wit is welcome where the meaning stays plain.
- The first sentence under a title says what the reader gets or can do. How it works inside comes after that, or on another page.
- Active voice, "you" for the reader. No riddles, no aphorisms, no sentence whose subject has to be guessed ("It goes on.").
- No superlatives and nothing that cannot be shown: a number has a source, a claim has an example.

## What is true

- The site is written for the day of the first release: `curl -fsSL https://verx.app/install.sh | sh` installs `verx`, and `verx new`, `verx dev`, `verx run`, `verx build`, `verx pack` are the commands. Nobody has to build the tool from the repository.
- What does not exist is marked "In preparation" (`stands`) or left out. Limits are stated once, where they matter, without apology.
- Studio Cloud and the prices of Pro and Enterprise are planned, and their pages say so.
- Every piece of code compiles, or is copied from something that does. `scripts/site_docs.py check` looks at the links.

## Comments in the sources

The reference is made from the comments above public names, so they follow these rules too.

- The first sentence says what the name does or is: "Returns whether…", "Options of a `x`.", "Scrolls to…". It is also what lists and the search show, so it has 110 characters at most.
- Then what the signature does not say: parameters whose meaning is not plain, units, what is returned when nothing is found, what happens on failure, and which systems do not support it.
- An example in a fence where it is shorter than an explanation. Say why, not how, in comments inside of functions.
- `scripts/site_docs.py check` refuses new public names without a comment. `scripts/site_docs_groups.txt` has the order of the names of `ui` and `ui_kit`: add new ones there.

## The shape of a guide

1. What it is for, in two or three sentences, and a small example that runs.
2. The common tasks, each under a title that names the task, with code.
3. What differs between systems, as a table if there is more than one difference.
4. Pitfalls and limits.
5. Where to go next.

A tutorial has numbered steps, and each step ends with something the reader can see.
