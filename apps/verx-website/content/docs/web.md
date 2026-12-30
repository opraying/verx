---
title: The web
category: Systems
order: 7
description: Run your app in the browser, with pages that are readable before the app has loaded.
---
In a browser, a Verx app is a WebAssembly module that produces ordinary HTML and CSS. Text can be selected and searched, links are links, and screen readers work as on any other page. This website is a Verx app.

## Build it

```sh
verx pack -t web --release
```

This writes the folder `dist/web/NAME`, which any host for static files can serve. An app made with `verx new` 0.14 or later needs nothing else. For an older app, see [below](/docs/web#add-the-web-to-an-older-app).

The linker `wasm-ld` has to be on your computer:

| System | How to get it |
| --- | --- |
| macOS | `brew install lld` |
| Linux | `clang` and `lld`, version 20 or later. On Ubuntu 24.04: `sudo apt install clang-20 lld-20` |
| Windows | `winget install LLVM.LLVM`, version 23 or later |

## Work on it

With `verx` 0.15.0 or later, this shows the app in your browser and loads it again after each change:

```sh
verx dev -t web
```

## Put it online

The host has to answer every address without a file of its own with `index.html`, so that a link to a page inside the app works. Files in `f/` have their content in their address and can be cached forever, except `f/marks.json`.

An address in `f/` that has no file has to be answered with 404 and not with `index.html`.

For Cloudflare, `verx` 0.14.1 or later writes these rules for you:

```sh
verx pack -t web --release --for cloudflare
```

In the folder, `npx wrangler dev` then shows the app on your computer as Cloudflare would serve it, and `npx wrangler deploy` puts it online. Files in `f/` go through a small Worker, so requests for them count towards the limits of your Cloudflare plan.

> [!WARNING]
> With `verx` 0.14.0, `wrangler` also uploads its own folder `.wrangler`, and in it a file with the name and the id of your Cloudflare account. Update `verx` before you use `--for cloudflare`.

If you have put a folder of 0.14.0 online, take the file off again:

1. Update `verx` and pack the app anew.
2. Add `"preview_urls": false` to `wrangler.jsonc`. Without it, the addresses of earlier versions still give out the file.
3. Run `npx wrangler deploy`.
4. Open `/.wrangler/cache/wrangler-account.json` on your site. You should see your app or an error, and no JSON.

Keep the preview addresses off: turned on again, they may give out the earlier versions. `verx pack` writes the folder anew, so repeat the second step after each time. If you would rather start clean, delete the Worker and deploy it again: then the earlier versions are gone too.

## Add the web to an older app

1. [Update the framework](/docs/project-structure#update-the-framework) to v0.14.0 or later.
2. Make a new app beside yours with `verx new`, and copy its folder `cmd/web`. Replace the name of the new app in it with the name of yours.
3. In `verx.jsonc`, add `"web": "cmd/web"` under `entry`.
4. In `workspace.blood`, add `"cmd/web"` to `members`.
5. In `app/package.blood`, add `Dep { name: "crossing" }` to `deps`, and in the app put `@derive(crossing.Wire)` above `Msg`. If the app has a type of its own for its work, that needs it too.

## Choose how to serve it

| Way | Use it for | What the server needs |
| --- | --- | --- |
| Client only | Apps behind a login | Any host for static files |
| Prerendered pages | Websites and documentation, where the pages are the same for everybody | Any host for static files |
| Server-side rendering | Pages that depend on the user or on data that changes | A [server](/docs/servers) written in Blood |

With the last two, visitors and search engines get readable HTML before the module has loaded.

## Prerender pages

Write a program that makes the pages, and name its folder in `verx.jsonc`. This needs `verx` 0.15.0 or later:

```json
"entry": {
  "web": "cmd/web",
  "ssg": "cmd/pages"
}
```

`verx pack -t web` runs it after the build, with the folder of the finished files as its argument. [`cmd/pages` of this website](https://github.com/opraying/verx/tree/main/apps/verx-website/cmd/pages) is a complete example.

`ui_site.write` runs the app for one address and returns the HTML. Call it for each page in `cmd/pages`:

```blood
let made = ui_site.write<Model, Msg, Act, Work>(Model.start(), "/pricing", ui_site.Visitor {}, "/", { _act => .None })
```

If a page loads data, use `ui_site.write_done`. It runs the work that the page asks for in `wants` and puts the answers into the HTML, so the browser does not load them again.

`ui_html.site_map` and `ui_html.robots` write `sitemap.xml` and `robots.txt`.

## Render on a server

`ui_server.serve` renders each request. It waits up to 30 milliseconds for data, sends what it has, and streams the rest into the same response as it arrives. [`apps/stories`](https://github.com/opraying/verx/tree/main/apps/stories) is a complete example.

## How hydration works

When the module has loaded, it repeats the steps the server took, with the same data, and arrives at the same tree. It then uses the existing elements instead of replacing them. What the visitor clicked or typed before is kept and handled afterwards.

For that to work, the first render must be the same in both places:

- Do not use the current time or a random number in `view`. Put them into the model.
- The size of the window and the preference for dark mode are not known on the server. Use breakpoints such as `md:` and `dark:`, which become CSS.

In a test build, `window.ui_web.page.dom.differs` lists the differences. It should be empty.

## Describe a page for search and sharing

```blood
u.about(ui_host.About { text: story.summary.clone(), picture: "/harbor.webp", picture_says: "The harbor in the morning", kind: .Article })
```

This becomes the description, the Open Graph tags and the canonical address. The title comes from `page_head` of [navigation](/docs/navigation). When there is nothing at an address, call `u.nowhere()`: the server answers 404, and search engines skip the page.

## Reduce the download

Split the module by page. In `verx.jsonc`, name one address for each kind of page that visitors open directly:

```json
"web": {
  "split": ["/", "/story/3"]
}
```

`verx pack -t web` then opens these pages in Chrome, records which functions run, and puts them first. The rest loads after the page has appeared. Your computer needs Node.js and Chrome for this, and `verx` has to be 0.15.0 or later.

When you put a new version online, visitors may still have a page of the old one open. `--after` takes the files of the last 30 days along from your site, so that those pages go on working:

```sh
verx pack -t web --release --after https://app.example
```

## Embed the app in another page

```html
<script type="module" src="https://app.example/blood_app.js"></script>
<blood-app at="/story/3" style="height: 600px"></blood-app>
```

The element uses a shadow root, so the styles of the page and those of the app do not affect each other. Set the property `data` to pass a value to the app, and listen for the event `said` to receive one. In the app, these are `u.from_page()` and `todo.to_page(…)`.

## Limits

- The app has one thread. Background work runs in a worker.
- [GPU content](/docs/gpu) needs a browser with WebGPU.
- A file panel can only open directly after a press, and notifications need permission and have no buttons.
- Only the [services](/docs/platform-services) that browsers offer are available.
- Values that the app stores belong to the website it is embedded in.

## Where to go next

- [Servers](/docs/servers): routes, sessions and deployment.
- [Accessibility](/docs/accessibility).
