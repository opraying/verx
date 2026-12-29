---
title: Servers
category: Data and servers
order: 3
description: Write the server of your app in Blood, share its types with the app, and deploy it.
---
An app can have a server in the same repository, written in the same language. Both sides share the types and the interface, so if one changes, the other stops compiling. You can deploy the server as a native program, or as WebAssembly on Node, Bun and Cloudflare Workers.

## Define the interface

A service with `@derive(http.Api)` describes the routes:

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

Blood generates two things from it: `Chores.Http.App` with the routes for the server, and `Chores.Http.Client`, which calls them. In the app you write `Chores.list()`, and the network is an implementation detail that the entry package provides.

> [!NOTE]
> The compiler can only check two sides that are built together. Users keep older versions of your app, so do not remove or change a route they still use. Add a new one.

## Organize the project

| Folder | What is in it |
| --- | --- |
| `api/` | Types and services that both sides use |
| `app/` | The app. It depends on `api` only |
| `server/` | What only the server knows |
| `cmd/server/` | The entry: configuration, database, `main` |

```json
"entry": { "macos": "cmd/macos", "server": "cmd/server" },
"server": {
  "env": { "NOTES_PORT": "8080" },
  "secrets": ["NOTES_KEY"]
}
```

`env` has default values for your own computer. `secrets` lists only names; the values come from the environment, and `verx run` refuses to start if one is missing. `verx check` makes sure that no app depends on `server/`.

## Run it

```sh
verx run -t server        # build and start it here
verx dev -t server        # rebuild and restart when a file changes
```

If a change does not compile, the last version keeps running.

A complete example is [`apps/errands`](https://github.com/opraying/verx/tree/main/apps/errands): an interface, an app and a server with a database.

## What serving does for you

The package [serving](/api/serving) handles what every server needs:

- **Logs**: a line of JSON for each request, with the pattern of the route. Addresses, bodies and tokens are never logged.
- **Health checks**: `/healthz` says that the process runs, `/readyz` that it can work.
- **Slow requests**: a route with `body_plan: .Worker` runs on its own threads. If too many wait, new requests get status 503 instead of piling up.
- **Shutdown**: on SIGTERM it finishes the requests in progress, closes the database and exits.

[serving_data](/api/serving_data) adds the database: it runs the migrations first and opens the port only if they worked.

A request body may have 1 MiB. For uploads, set `max_body` on the route.

## Sign users in

| Package | What it does |
| --- | --- |
| [sessions](/api/sessions) | Creates, checks and revokes session tokens |
| [sign_in](/api/sign_in) | Sign-in with a six-digit code by email, without passwords |

`sign_in` limits attempts and gives the same answer whether an account exists or not. You connect your own mail provider by implementing the service `sign_in.Post`. [`e2e/sign_in`](https://github.com/opraying/verx/tree/main/e2e/sign_in) is a small server that uses both.

## Store files

[blobs](/api/blobs) stores files under a name, in a folder or in R2 on Cloudflare. A file has 8 MiB at most. When you send an uploaded file back to a browser, set `content-disposition: attachment` and `x-content-type-options: nosniff`, so that an uploaded HTML page cannot run on your domain.

## Deploy it

```sh
verx pack -t server-linux-x64 --release
```

You get a `.tar.gz` with one program and its assets. Run it behind a reverse proxy such as Caddy or nginx, which terminates TLS: the server speaks plain HTTP and listens on `127.0.0.1` by default, because the TLS implementation of Blood has not been audited.

The same service can run on other hosts:

| Target | Host | Database |
| --- | --- | --- |
| `server-linux-x64`, `server-linux-arm64` | Any Linux server | SQLite |
| `server-node` | Node | SQLite |
| `server-bun` | Bun | SQLite |
| `server-cloudflare` | Cloudflare Workers | D1, KV or a Durable Object |

> [!NOTE]
> The Cloudflare target has been tested with Cloudflare's local runtime and not yet in production.

## Back up the database

`database_backup.save(path)` writes a consistent copy while the server keeps running. Call it from a second command of your program and start that with cron.

## Trace a request

[traces](/api/traces) records what a press in the app led to, through the server to the SQL query, with the duration of each part. It is off by default and never records bodies or values.

## Where to go next

- [Data and queries](/docs/data) for the app's side.
- [Web](/docs/web) to render HTML on the server.
