---
title: An update that has to prove itself
date: 2026-12-29
order: 5
topic: Runtime
figure: two-versions
description: A broken update must not leave users with an app that does not start. How Verx tests a new version on the device and goes back without a network.
---
If a website breaks, you deploy the previous version. If an app update breaks at launch, the app cannot download the fix, because it does not start. So Verx never replaces a working version before the new one has shown that it runs.

## Two places

An updated app has room for two downloaded versions, A and B. One holds the last version that worked. A new one is always written to the other:

```
          A              B
start     8 good         –
download  8 good         9 on trial
passed    8 previous     9 good
download  10 on trial    9 good
```

The version that was installed with the app is always there as well.

## The trial

At the next start, the new version runs on trial. It is accepted when its first page has appeared and it has run for 20 more seconds. If it does not get that far twice in a row, the previous version is used again. No network is needed, and nobody has to do anything.

Why twice? A single failure can have another reason, such as a user who quits at once or a computer that is shut down. A version that cannot be loaded at all is given up after one attempt.

The order of writing matters. The attempt is recorded **before** the version starts. If it crashes immediately, the count is already on disk. If the record cannot be written, for instance because the disk is full, the trial does not begin, since the app could crash again and again without ever noticing.

## The power can fail at any step

Every file is written under a temporary name, flushed to disk and renamed. The file that says which version is good is written last. After a power failure, the app therefore finds either the old state or the new one. We test this with a file system in memory that fails at each single step.

## Numbers only go up

A release is signed, but a signature does not say whether it is still current. An attacker could offer an old signed version with a known security hole. So each release has a number, and an app never accepts one that is not higher than the highest it has seen, even if that version failed.

It also means that you cannot withdraw a release by offering the previous one. You publish the old content under a higher number.

## What it does not solve

- **Data.** After a rollback, the old version reads what the new one has written. Changes to the database must stay readable for the previous version. We cannot check that for you.
- **A version that hangs.** If the first page appears and the app then stops responding without ending, it counts as running.
- **Stores.** The Mac App Store does not allow apps to update themselves, and other stores have rules of their own.

The guide to [updates and crash reports](/docs/updates-and-crashes) shows how to use it.
