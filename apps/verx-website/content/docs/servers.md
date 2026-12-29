---
title: Servers
category: Data and servers
order: 3
description: A server in the same language and the same repository, with an interface that both sides share.
---
An app can have a server of its own: a program without a window that shares its types.

## The interface, once

```blood whole
namespace chores

@derive(std.Json, Eq, Show)
pub struct Chore { pub id: u64, pub text: str }

@derive(std.Json)
pub struct Draft { pub text: str }

@derive(http.Api)
pub shareable service Chores {
    @http.get(path: "/chores")
    fn list() -> Vec<Chore>

    /// Fails for a text without a word in it.
    @http.post(path: "/chores", status: 201)
    @http.body(draft)
    fn add(draft: Draft) -> Chore fails { std.Malformed }
}
```

Blood makes two things of it: `Chores.Http.App`, the routes for the server, and `Chores.Http.Client`, what asks for them. The app calls `Chores.list()` and does not see that there is a network between. If the interface changes, both sides stop compiling until they agree.

> [!NOTE]
> That is true of two sides built together. Apps that are out already still ask as before, so keep an old path as long as they need it.

## The folder

| Folder | What is in it |
| --- | --- |
| `api/` | The types and the service. App and server both use it |
| `app/` | The app, which knows only `api` |
| `cmd/server/` | The layer with the real data, and `main` |

```sh
verx run -C apps/errands -t server
verx pack -C apps/errands -t server-linux-x64 --release
```

`pack` gives a `.tar.gz` with one program in it.

## What serving does

[serving](/api/serving) is what every server needs around its answers:

- One line of JSON for each request, with the pattern of the route and never the address, the body or a token.
- `/healthz` says that the process is there, `/readyz` whether it can work. The second one is asked in the background, not by whoever calls.
- Slow operations are marked `body_plan: .Worker` and run on threads of their own, so that the quick ones do not wait for them. When too many wait, the next ones get a 503.
- At a signal to stop it finishes what it is doing, then the database closes, then the program ends.

[serving_data](/api/serving_data) adds the database: it brings the tables up to date first and opens the port only if that worked. Settings come from the environment into a struct, and all that are missing are named at once.

## Who is signed in

[sessions](/api/sessions) hands out tokens, knows them again and lets them go. [sign_in](/api/sign_in) is the way there. `e2e/sessions` and `e2e/sign_in` are small servers that use them.

## Where it runs

The server speaks plain HTTP and listens to `127.0.0.1` unless told otherwise. A proxy such as Caddy or nginx stands before it and does the TLS. That is on purpose: the TLS that comes with Blood has not been audited.

The same service can also be compiled to WebAssembly and be called by a host that listens:

| Target | Host |
| --- | --- |
| `server-node` | Node |
| `server-bun` | Bun |
| `server-cloudflare` | Cloudflare Workers, with D1, KV or a Durable Object |

This was tried on one machine, with the runtime of Cloudflare too. It has not been deployed there yet.

## Following a request

[traces](/api/traces) notes what a press led to, from the app through the server to the query, and how long each part took. It is off unless you turn it on, stays in memory, and leaves out addresses, bodies and values.