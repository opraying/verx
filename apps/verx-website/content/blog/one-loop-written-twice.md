---
title: One interpreter loop, generated twice
date: 2026-12-29
order: 7
topic: Runtime
figure: two-loops
description: iOS does not let apps compile code at run time, so we wrote an interpreter for WebAssembly. Its inner loop exists in C and in Blood, both generated from one table.
---
In Verx, a part of an app can be a [guest](/docs/guests): a WebAssembly module that is replaced without a new release. iOS does not allow an app to compile code at run time, so there an interpreter has to run it. We wrote one for exactly one kind of module, those that the Blood compiler produces.

## From WebAssembly to our own instructions

A function is translated when it is called for the first time. Most functions of an app never are, so they cost nothing.

Our instructions are 64 bits wide: an operation and three places in the frame of the function. Three decisions make them fast:

- The frame of a called function begins where its arguments already are. A call copies nothing.
- A comparison and the branch after it are one instruction.
- Forty other pairs and triples that often follow each other are combined as well.

## Why there are two loops

Everything waits for the innermost loop, which reads an instruction and performs it. In C, a compiler with guaranteed tail calls can jump from each instruction directly to the next, and keep the important values in registers. That works for arm64 and x86-64, but not everywhere we want to run.

So a generator writes the loop twice from one table of instructions: in C where that is possible, and in Blood for everything else. The C version allocates no memory and knows only the common instructions. When it meets another one, it returns to Blood, which performs it and calls the C loop again.

## Two implementations test each other

`scripts/guest.py check` runs both loops side by side and compares every byte of the guest's memory. For guests that draw something, the result is also compared with what Node.js produces from the same file.

## Shortcuts, and how one failed

Much of the time goes into a few library functions: comparing bytes, allocating memory, reading JSON. The interpreter can perform these natively, if it is certain that it knows what they do.

We learned to be careful. The first native version for JSON was written after sources that were newer than the compiler we used. One table had another layout, and every text came out empty.

Since then, the build compares the function in the guest with the one our native version was written for, instruction by instruction. If the compiler changes it, the guest's own function runs instead. That is slower, but correct.
