---
title: One loop, written twice
date: 2026-12-29
order: 4
description: Our interpreter for WebAssembly has its inner loop in C and in Blood, both generated from one table.
---
An iPhone does not let an app make code at run time. If a part of an app is to be replaced without a new release, something has to interpret it. We decided to write that ourselves, for one compiler: it has to run the WebAssembly that Blood makes, and run it well. Other modules may run too, but nobody tuned it for them.

## What it does

A function is translated once, when it is first called, into our own instructions: words of 64 bits with an operation and three places in a frame. Most functions of an app are never called, and so never translated. The frame of a called function begins where its arguments are, so a call copies nothing.

A comparison and the branch after it are one instruction. Forty other pairs and triples that come often are fused as well.

## Two loops

The innermost loop is what everything waits for. In C, with a compiler that has tail calls, each instruction can jump right to the next one and keep its values in registers. But that compiler is not there for every system we want to run on.

So a generator writes the loop twice from one table of instructions: in C for where that works, in Blood for everywhere else. The one in C allocates nothing and knows little. When it meets something it lacks, it goes back to Blood, which does it and calls it again.

Two programs that should do the same are a good test of each other. `scripts/guest.py check` runs both side by side and then compares every byte of the guest's memory. A guest that draws is also compared with what Node drew for the same file, for a wrong result is never fast.

## Cheating, carefully

Much of the time of an app goes into a few functions of the library: comparing bytes, asking for memory, reading JSON. The interpreter can do those itself, natively, if it is sure what they are.

It is sure because the packer compares them, instruction by instruction, with those that our own versions were written after. If the compiler changes them, the packer says so, and the guest's own functions run instead. It is then slower, and never wrong.

We learned that the hard way. The first version for JSON was written after sources that were newer than the compiler in use. A table had another layout, and every text came out empty. Since then a print of the function is compared, and not its name.
