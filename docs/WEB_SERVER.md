# 网页的服务器

`server/ui` 在每次请求时跑一遍应用，把页面写成 html，数据没到齐就先发，到一份补一份。例子是 `apps/stories`：`scripts/web.py serve stories`。

## 一次请求怎么走

1. 在服务器上用这个地址开始应用，得到第一屏，和它声明要的数据（`wants`）。
2. 声明了就马上要的，服务器同时去取。等 `hold`（30 毫秒），已经到的直接写进第一屏。
3. 发出页面。之后每到一份，应用再走一步，发一小段脚本：这份数据，和页面因此哪里变了。应用还没下载完时，页面已经能看、能打字，数据也会补上。
4. 浏览器里的应用到了，按同样的次序、同样的时刻重走服务器走过的每一步，所以得到同一个页面，不用再取一次数据。之后来的数据直接交给应用。
5. 过了 `patience`（10 秒）还没到的，浏览器自己去取。中途断线也一样：Chrome 对断掉的页面什么都不说，所以页面自己也计时，比 `patience` 多 1 秒。

只发一次的命令（`todo.work`）和要等一会儿才开始的工作不在服务器上做，留给浏览器。

应用自己写出来的地址和请求的不同时（`/story/03`），回 307，只算这一次。**地址永久改了**：页面旁边写 `was: "/stories/:id"`（见 NAVIGATION.md，各系统的旧链接也靠它），并在 `ui_server.Addresses` 那一层写 `fn moved(from, to) { routes.moved<Screen>(from, to) }`，旧地址就回 308，搜索引擎会改记新的。要那一页和里面的东西都没变才算；应用把人带去别的页（如登录）、或同一页但内容不同，仍是 307。内容已经删了的，在 `hold` 之内知道就直接回 404，不先转过去。旧地址后面的 `?…` 和 307 一样，只留应用自己写出来的。308 让浏览器记一天，写错了改得回来。它只能指到应用自己的页，指不出别的网站。脚本请求（`Sec-Fetch-Dest: empty`）碰到不存在的地址，回 404，不给页面。

## 没有这一页

- 路由认不出的地址不用管：`ui_nav` 画一页“Page not found”，地址不变，服务器回 404。以前是悄悄回到首页。
- 地址认得、内容没有（文章删了）：视图里写 `u.nowhere()`，画自己要画的说明。
- **状态码只能在第一段之前定。** 数据在 `hold`（30 毫秒）之内到，就回 404；晚了已经发出 200，改不了。这时页面里补一条 `<meta name="robots" content="noindex">`，会执行脚本的搜索引擎照样不收；只看状态码的程序看到的是 200。一定要 404 的应用把 `hold` 调大，代价是慢的页面都晚这么久才出第一段。

## 说明和分享

标题和网址从 `u.here` 来（用 `ui_nav` 的不用写）。其余写一处，按请求写的（`ui_server`）和事先写的（`ui_site.write`）都有：

```blood
u.about(ui_host.About { text: story.summary.clone(), picture: my_assets.harbour.source(), picture_says: "港口的早晨", kind: .Article })
```

| 写了什么 | 页面里有什么 |
|---|---|
| `text` | `description`、`og:description`，换行和多余的空格合成一个 |
| `picture`、`picture_says` | `og:image`（应用自带的图取最大的一张）、`og:image:alt`、`twitter:card`。也可以写 `/` 开头的路径或 `https://` 地址，别的报告一次、不写 |
| `kind` | `og:type`：`website` 或 `article` |
| `counts_as` | `canonical` 改指这里。同一份东西有几个地址时才写，如换了排序的列表指 `"/stories"` |

- **网站的地址由部署的人写**：`Options.address`，或 `ui_site.write` 的 `address`，如 `https://news.example`。没写就没有 `canonical`、`og:url` 和分享图，`ui_server` 启动时说一次。不从请求的 `Host` 猜，那是访客能随便写的。
- **事先写的页面也要取数据**时用 `ui_site.write_done`，比 `write` 多一个 `work`：应用在 `wants` 里说要的，写页面的程序当场做完，答案放在页面里，浏览器接手时不再取。`after` 大于 0 的、`lasts` 的（一直开着的连接）、写了 `broke` 的（不能问两遍）和 `work` 答不出的留给浏览器；`ui_server` 也这样。它还收 `icon`，没写就是空的。答案长、或者许多页都一样时传 `apart: true`：答案不进页面，而在 `Written.answers` 里，每个是一个 `said/…txt`，名字由内容算出，写的程序把它们存在应用的文件旁边；页面预先要它们，浏览器读完才接手，读不到的当作没答过，由应用自己再取。`/said/` 不要写进 robots.txt 的 Disallow，运行页面的搜索引擎也要读。例子：`apps/verx-website/cmd/pages`。
- `canonical` 是网站的地址加应用自己说的那个，请求里多带的（`?utm_…`）不在里面。
- 用 `ui_nav` 时只听最前面那一页的，压在下面的列表说什么不算；`u.nowhere()` 也是。写在导航外面的是没有自己写的页用的。
- 写了 `u.nowhere()` 的页只有 `noindex`，别的都没有。
- **给机器读的**：`ui_site.write_done` 的 `tells` 收一份 `ui_html.Tells`：`site` 是 `og:site_name`；`facts` 写成 JSON-LD（`.Site`、`.Software`、`.Article`、`.Way` 是面包屑），只写页面上看得到的事实；`others` 是同一内容的别的样子（`<link rel="alternate">`），如 Markdown 原文和 feed。没有 `address` 时要网址的都不写。`ui_html.feed` 写 Atom。例子：`apps/verx-website/cmd/pages/tells.blood`。按请求写的（`ui_server`）还没有这一项。
- **要分享的页，标题和说明用的数据要在 `hold`（30 毫秒）之内到。** 晚到的说明由脚本补进页面，会执行脚本的搜索引擎看得到；分享时来抓页面的程序多半不执行脚本，只看到第一段，那里没有说明和图。做法：说明和图要用的那一份单独成一件工作，不要和评论这类慢的合在一起；从自己的数据库或内存里答；还是赶不上就把 `hold` 调大，代价是凡有数据没到的页面都晚这么久才出第一段。不按 `User-Agent` 认机器人。
- 浏览器里换页时，跟着改的只有 `description` 和 `canonical`；`og:` 不改，分享抓的是服务器写的那份。网站的地址服务器写在 `<html data-site>`，浏览器只读那一处；没写的（没有 `address`，或者只有 `index.html`）用浏览器打开的那个。
- 别的系统不用它，收到就丢。

### sitemap.xml 和 robots.txt

要让搜索引擎知道有哪些页，在 `ui_server.serve` 外面给一层 `ui_server.Addresses`（不给就没有，`/sitemap.xml` 是 404）。例子是 `apps/stories/cmd/server`：

```blood
layer Found: ui_server.Addresses needs { Shelf } {
    fn listed() -> bool { true }
    fn pages() -> … { …ui_html.Listed { url: routes.url<Place>(.Story { id }), changed: .Some(s.at) }… }
    fn moved(from: str, to: str) -> bool { routes.moved<Place>(from, to) }
}
```

- 每次有人要就从应用自己的数据列一遍，在可以等的线程上。**只列谁都能看的页**；写了 `u.nowhere()` 的、`counts_as` 指到别处的不要列，框架看不出来。
- 地址和那一页的 `canonical` 是同一个拼法，所以也要有 `Options.address`，没有就是 404。
- 数据取不到回 503，过一会儿再来问；不回空表，那等于说这些页都没有了。地址写错回 500，原因写在标准错误里，不悄悄少几页。
- 一份最多 5 万个地址、50 MB。放不下时 `/sitemap.xml` 自己变成目录，指向 `/sitemap-1.xml`、`/sitemap-2.xml`……，应用不用管。每一份都从头列一遍，所以**旧的列在前面**：新的加在末尾，已有的不会从一份挪到另一份。
- `robots.txt` 默认什么都让看，并说 sitemap 在哪。`Options.keep_out` 写不要去看的开头，如 `"/find"`。**不要写应用自己的接口**：没赶上的数据由浏览器向接口要，不让去看，会执行脚本的搜索引擎看到的页就缺一块。**写了 `u.nowhere()` 的页不要放进去**：不让抓，就看不见页上的 `noindex`，地址反而可能留在搜索结果里。它只是请求，拦不住人，要拦用登录。
- `robots.txt` 只在域名的根上有人读。`address` 带路径（`https://a.b/app`）时这里没有它，启动时说一次：要由根上的那一份写出 `https://a.b/app/sitemap.xml`。
- 应用自己的接口里有这两个地址的，用应用的。
- **站点放在子目录下**（`https://a.b/docs/`）：事先写成文件的可以。`ui_site.write` 的 `from` 写 `"/docs/"`，应用的文件也放那里，页面里以 `/` 开头的链接就都写成 `/docs/…`，浏览器里的应用按 `ui_web.js` 所在的文件夹认，不用另说；应用自己还是说 `/story/3`。`address` 写全 `https://a.b/docs`。**`ui_server` 不行**：它写的链接、脚本和跳转都当自己在根上，启动时会说，请给它一个自己的域名。
- 事先写成文件的站点自己写：`ui_html.site_map(address, pages)`（超过一份时是目录，每一份用 `site_map_part(address, pages, 1)` 起，到没有为止）、`ui_html.robots(address, keep_out, listed)`，给什么出什么文字。

## 几种语言

```blood
ui_server.Options { languages: ["en", "ja", "zh-Hans"], address: "https://news.example", … }
```

第一种语言的地址不变（`/story/3`），别的在前面加一段（`/ja/story/3`）。应用不知道有这一段：路由照旧，链接照旧写 `/story/3`，框架按这一页的语言写成 `/ja/story/3`。`languages` 空着时什么都不变。

- **应用怎么知道是哪种语言**：服务器上是 `begin` 收到的 `Visitor.lang`，浏览器里是 `formats.Formats.languages()` 的第一个（可能带地区，如 `ja-JP`）。例子是 `apps/stories`。
- **日期和数字**：服务器按 `Accept-Language` 选出同一种语言里访客自己的写法（英语页面上的 `en-GB`），放在 `Visitor.locale`，也写进页面；浏览器用同一个，所以两边写出来一样。只有一种语言的网站，页面上有日期或数字，也写 `languages: ["en"]`。
- **换语言是一个普通链接**：地址写 `"/ja${现在的地址}"`，第一种语言也带上，写 `"/en…"`。`/en/story/3` 不是一页，服务器记下选择，转到 `/story/3`。没有脚本也能用。浏览器会重新加载，没存的东西会丢。
- **只有首页会自己转**：从外面打开 `/` 时，先看以前选过的，再看浏览器的语言；都没有就是第一种。从网站里面回到 `/` 不转。别的地址说什么就是什么。
- **选择记在 cookie 里**：`ui_language`，由服务器写，只有语言，一年，`SameSite=Lax`，`address` 是 https 时加 `Secure`。从网站里面点链接换到另一种语言才写；从搜索结果或别人的链接进来不算选过。
- **怎么对语言**：`ja-JP` 算 `ja`；中文分简繁，`zh-CN`、`zh` 算 `zh-Hans`，`zh-TW`、`zh-HK` 算 `zh-Hant`，两种不互相代替。`/JA` 转到 `/ja/`。
- **搜索引擎**：每一页写出各种语言的地址（`hreflang`，`x-default` 指第一种），`canonical` 是自己这种语言的，`sitemap.xml` 里每种语言各一条。这些要有 `Options.address`。一份 5 万个的上限按地址算，三种语言就是一万六千多页，再多自动分成几份。
- **有的页没有某种语言**：在 `ui_server.Addresses` 里写 `fn languages(path) { if … { ["en"] } else { [] } }`，空的是都有。页面的头和 sitemap 都问它。没有日语的那一页，`/ja/story/8` 仍然画出来（界面是日语，内容是应用给的那种），但 `canonical` 指到有的那种，也不进 sitemap。想要 404 的，应用自己写 `u.nowhere()`。
- **不加这一段的链接**：`/api/` 下面的、最后一段带点的（文件）、已经以某种语言开头的、别的网站的。应用自己的接口如果不在 `/api/` 下面，又要用链接打开，现在会被加上，打不开。
- **和应用的地址撞了**：应用已经有一页在 `/ja`，启动时就拒绝，说是哪一个。什么词都收的路由（`/:name`）只提醒一句，因为分不出它要不要 `ja`。接口的路由不查。
- 事先写成文件的站点：`ui_site.write` 最后一个参数是 `ui_html.Languages { all: … }`，这一页的语言是 `Visitor.lang`，文件自己放到 `/ja/` 下面；`ui_html.site_map` 也收这几种语言。首页不会自己转。
- 嵌进别人网页的那一块没有这些地址，语言按浏览器的来，里面不要放换语言的链接。

## 压缩、脚本的规矩、别的网站

- **压缩**：页面用 zstd，每发一段都冲一次，所以不会把后来的数据压住；不认 zstd 的浏览器拿到不压的。文件用 `web.py build` 写在旁边的 `.br` 和 `.gz`。
- **CSP**：每一页有自己的 nonce，只有页面自己的脚本能跑，混进来的不能。`strict: false` 关掉。`u.web_page` 里直接给的 html 也在这条规矩之下，它自己的脚本因此不跑；给地址的不受影响。样式不管：应用的元素本来就写 `style`。
- **放进框里**：别的网站默认不能把整页放进 `<iframe>`（`frame-ancestors 'none'`，`strict: false` 时也一样），免得有人把它垫在别的东西下面骗点击。要允许就写 `framed_by: ["https://example.com"]`。它和下面的“嵌入”没有关系，那不是框。
- **每个回答都有的头**：`X-Content-Type-Options` 和 `Referrer-Policy`，和 `serving.Pages` 用同一张表（`server/serving/heads.blood`）。去别的网站时，对方只知道从哪个网站来，不知道是哪一页。给别人嵌入的那一块（`application/vnd.blood.part`）没有这两个头，也没有 CSP：它不是网页，而别人的服务器可能把收到的头一起抄到自己的页面上。
- **嵌入**：`others: ["https://example.com"]` 让那个网站读应用的文件、调应用的接口，不带用户的 cookie；`["*"]` 是谁都可以。默认谁都不行。
- **嵌入的那一块**：请求带 `Accept: application/vnd.blood.part` 时只回放进别人网页的那一块，不是整页；最多等 `hold_part`（300 毫秒）的数据，一次发完。见 `docs/WEB_EMBED.md`。

## 应用自带的图片和字体

写法和别的系统一样：`u.asset(web_trial_assets.logo, "w-24")`，见 `docs/APPLE_API.md`“应用自带的图片和字体”。网页这边不用在入口加一行，也不用别的设置：

- `scripts/web.py build APP` 看 `apps/APP/verx.jsonc` 里有没有 `app.resources`，有就让 `verx assets` 把图片和 `assets.json` 写进应用文件夹的 `assets/`；没有就写一份空清单。
- 页面和 `ui_server` 读的是同一份 `assets.json`。各个倍数都写进 `srcset`，由浏览器挑，因为服务器不知道访客的屏幕。
- 写好的页面里，应用自带的图前 4 张马上要，后面的写 `loading="lazy"`：快看到时、或不再隐藏时才下载。应用接手时不改它；应用自己后来画的图和以前一样，出现就下载。
- 图片没下载时就占好位置，页面不会跳。只写一边的大小，另一边按比例；什么都不写就是 1 倍的大小。
- 用 `ui_site.write` 事先写页面的程序，要把 `ui_host.Assets` 作为最后一个参数给它；不给的话，图片要等应用起来才出现，也没有预留位置。
- 网址后面带着文件内容的标记（`logo.png?v=…`，`assets.json` 里 SHA-256 的前 16 位）。`ui_server` 看标记和手上的文件对得上，才让浏览器存一年、不再来问；对不上或者没有标记，照旧每次都问。图变了，网址就变了。文件放在别的服务器上时不要照着设：那里不核对标记，换新版的那一刻，新网址可能拿到旧文件，浏览器就一直留着。照旧每次都问，没变就回 304。
- 放进别人网页的那一块，图片写完整的地址，应用还没到就看得见。地址从请求的 `Host` 来；如果是别人的服务器用内部名字来取这一块，就在 `Options.address` 写浏览器用的地址，如 `https://app.example`。

字体也在同一份清单里，写 `web_trial_assets.wide_test.class()` 就用上了，入口同样不用加什么：

- 页面里的 `@font-face` 由 `ui_server`、`ui_site.write` 或浏览器里的应用按清单写。浏览器只下载页面上真的用到的那几个文件。
- 字体没下载完时，先用 Arial（Linux 上是 Liberation Sans），并按清单里这个字体的行高和平均字宽调到一样大，换上时行长和行高差不多不变。没有 Arial 的系统（安卓）、欧洲文字以外的字、没有英文字母的字体不调，用页面平常的字体。字体里没有的字也用平常的字体。
- 收的是 TTF 和 OTF，和别的系统同一个文件；`scripts/web.py build` 另外压缩一份，由 `ui_server` 发。中文字体也整份引用，不拆分，压缩后仍有几 MB。
- 放进别人网页时，字体要登记在外层页面上，因为影子树里的不算数。所以那个网页如果有同名的字体，两边会混在一起；应用的网站也要允许那个网页来取（`Options.others`），没允许就用平常的字体。

例子：`e2e/web`，页面 `/pictures`。

## 同一个应用开了两个标签页

`fx.store` 在同一个浏览器里是同一份。读和写用浏览器的锁排队，一次读写不会看到写到一半的东西；`write_all` 和 `clear` 各算一次。但读最多等 0.3 秒：后台的标签页很慢，手机上还会停在中间，看得见的那个不能跟着停。等不到就直接读，每个值仍是完整的一份，只是一起写的几个可能有的已经是新的、有的还是旧的。写一直等，所以**先显示、再存**：取来的东西存完才交给页面的话，别的标签页写多久，这一页就空多久。存也只让一件在路上：同时能做的工作只有四件，都在等锁就没有地方取东西了，而且先取到的旧内容不会盖掉新的。`apps/reader/app/reader.blood` 的 `Model.unsaved` 是这样做的。同一个键两边都写，后写的算数；先读出来改了再写回去是两次，中间别的标签页可能已经写过。别的标签页改了什么，应用不会得到通知，要自己再读。

还没做到的一处：Reader 的 Kept 里有丢了的旧文章要补时，是先补（取来、存好，一次最多 20 篇）后显示。

## 写一个

- 应用本身照旧。取数据的服务写 `@derive(http.Api)`，浏览器和服务器用同一个接口。
- `X_guest`：在浏览器里，数据向服务器要。
- `X_guest` 里要用语言的，多一个 `formats.Formats`（见 `apps/stories/cmd/guest`）。
- `X_server`：给出真的数据、`X.Http.App`，和一层 `ui_server.Works`，然后调用 `ui_server.serve`。
- 接口里要等的写 `body_plan: .Worker`，再给一层 `Hands`（照抄 `apps/stories/cmd/server`），它就在别的线程上答，不挡别人；不写的在收发网络的线程上答，只适合马上就有的。
- 还要给一层 `serving.Ready`：`/readyz` 说它的回答，如数据库通不通；没有要查的写 `serving.Always`。`/healthz` 只说进程在。每个请求答完往标准错误写一行 JSON，不写真的地址。这几样是 `serving` 的，细节见 SERVERS.md。

## 登录的人看到自己的页

登录和会话见 SERVERS.md 的“谁登录着”。写页面时用 `sessions.look_in` 从访客的 cookie 认人，业务照旧问 `sessions.Me`：

```blood
layer Jobs(site: sessions.Site): ui_server.Works needs { sessions.Sessions, Notes } {
    fn work(t: ui_server.Task) -> ui_server.Answer {
        let came = try sessions.look_in(t.who.cookie, site)
        t.done<Msg, Work>({ w => match came { .Ok(c) => provide { sessions.Me.Of(c) } { .Said(work(w)) }, .Err(_) => .Elsewhere } })
    }
}
```

- **“我是谁”也写成一件工作**，不要在 `begin` 里从 cookie 算：浏览器里的应用从头开始，读不到这个 cookie，两边画的就不一样。
- **这些工作只能读，不能改**：别的网站上的一个链接也会让浏览器带着 cookie 来要这一页。
- 数据库坏了时答 `.Elsewhere`，由浏览器自己去问接口；不要当成没登录。
- 页面都是 `no-store`，浏览器和代理不留。放进别人网页的那一块不带 cookie，里面谁也没登录。
- 例子：`e2e/own_pages`。

## 标准库的 http：能取消什么，什么会超时

网络、连接、分段发送都用标准库的 `http`，我们只写了两层：`http.Exchange`（继续发的部分）和 `http.WorkerHandler`（第一段和文件）。

| | 标准库 | 我们补的 |
|---|---|---|
| 访客走了 | `Exchange.on_close` 会说，正在等下一段时也会（试过） | 停掉这个页面正在取的数据 |
| 请求迟迟不来 | `Config.idle_ms`，60 秒（没有试） | |
| 对方不收 | `Config.write_ms`，30 秒；一个连接最多存 256 KB，再多就关掉（没有试） | |
| 页面一直没有下一段 | **没有时限** | `patience` |
| 处理得太慢 | 线程都占满时回 503 | 页面在几张“桌子”（`desks`）上做，取数据另有线程，每张桌子最多 `jobs` 件 |
| 停机 | SIGINT、SIGTERM 后不再接新的，最多等 `drain_ms`，5 秒；退出码 0（试过）；再来一次信号立刻结束（`serving` 的测试） | 停掉所有还在取的 |

数据那一头能不能中途停下，看它自己：等在网络、时间上的会停，一直在算的不会。

## 现在的限制

- 一个文件或一个接口回答最多 64 MB，再大的回 500。
- 处理请求时崩了，整个进程就停，要由外面的东西再拉起。
- TLS 由前面的代理做，标准库自己的还不成熟。
- 标准库的路由里，“其余全部”写 `/*page`，不是 `/{*page}`。

## 量过的

2026-12-28，M 系列 10 核，没有用 `--release`，数据立刻就有，20 个连接同时要，共 6000 次：每秒约 570 页，中位 25 毫秒，内存停在 32 MB 左右。
每页的数据要 450 毫秒、100 个同时要、共 400 次：都是 200，第一段最慢 133 毫秒，整页最慢 0.68 秒。

## 应用的文件怎样留在浏览器里

- `web.py build` 给 `ui_web.js`、`work.js` 和每一份 Wasm 的网址加上 `?v=`，后面是没压缩的内容的 SHA-256 前 16 位，和图片一样。内容变了，网址就变了；没变的不用再下载。
- 应用没有自己的 `ui_server`、只放静态文件时，标记写在路径里：`/f/标记/app.wasm`，这一份的各个部分也在同一个文件夹。`f/` 下的文件从不改动，服务器可以让浏览器一直留着（`Cache-Control: public, max-age=31536000, immutable`）；`said/` 下的答案也是。新旧对不上时那里没有文件，浏览器得到 404，不会把旧文件当成新的留下。上一版的 `f/` 最好再留一阵，开着旧页面的人还会来取剩下的部分。
- 事先写好的页面用 `ui_html.Files.read` 读 `f/marks.json`，交给 `ui_site.write` 或 `write_done`，页面里写的就是这些网址。根目录下没有标记的那几份也在，给没有读到 `f/marks.json` 的网页用。
- 标记写在 `index.html` 里，它自己不带标记，每次都要问服务器。拆开的 Wasm，其余各份的标记写在第一份里；`blood_app.js` 没有自己的页面，打开时去读旁边的 `f/marks.json`：各文件的标记（`files`）、是不是放在 `f/标记/` 里（`apart`）、有没有服务器写网页（`served`）。这两个文件每次都要问服务器。没有这份清单时，照没有标记、没有服务器办。
- 网页打开了却一直不能用时，在浏览器的控制台里看 `[...ui_waits]`：它列出应用起步时正在等什么，比如 `app.wasm`、`the guests`。没有 `ui_waits` 就是 `ui_web.js` 根本没跑，或者是旧的一份。`ui_web.js` 没取到时（浏览器报了错），服务器写的和事先写好的页面过 1 秒换成 `…?again` 再取一次，只一次。同一件事等了 30 秒，控制台也会说。Wasm 已经下载完而浏览器约 4 秒还没编译好时，会换一种办法再编译一次，先好的算数。
- 所以 `ui_web.js`、`blood_app.js`、`work.js` 对每个应用都一样，只有自带控件（`own.ts`）的除外。做好的放在 `hosts/web/ui/built/`，打包时不用装 bun。改了 `hosts/web/ui/src` 以后跑 `scripts/web.py scripts` 重写；`scripts/web.py check` 会比对。
- 让不让浏览器长期留着由服务器定：`serving.Pages` 算一遍，对得上才让留一年。`ui_server` 写的页面还没有带这些标记，照旧每次问一句“变了没有”。
- 应用自己的某一份 Wasm 没取到（手机上断一次就够）：服务器写的页面照原样留着，样式也留着，底下说一句没有连接；这期间按的、打的字记下来，那一份到了再补做。`web_kit` 的那一份没取到时应用照常能用，服务器的样式留到缺的规则都有了才拿掉。

## 哪些浏览器能用

- 最低版本、每样新功能从哪一版起、没有时怎样：见 `hosts/web/README.md`。比最低版本更旧的，页面底下有一条话，说这个浏览器太旧、要哪一版。
- **Wasm 不能原地等答案的浏览器**（没有 JSPI：Safari 27、Firefox 153、Chrome 137 之前）：后台工作要等请求、存储、剪贴板时，这一次调用先作废，应用的内存退回原样，答案到了再用同样的输入重来，已经得到的答案直接给它，所以什么都不会做两遍。应用不用管。代价是每等一次就重算一次，分很多段读的长回答会慢。
- 为此 `web.py build` 让每个 Wasm 导出自己的全局变量；旧的构建要重新做一次。
- 后台工作出错，或者 `work.js` 起不来，页面底下会说，不再让人一直等。
- 用了新的浏览器功能：先查哪些版本有，没有的要么另有办法，要么在页面上说明。`WITHOUT=new node scripts/web/kept.mjs …` 在缺这些功能的样子下跑同一套测试，`web.py test` 两种都跑。