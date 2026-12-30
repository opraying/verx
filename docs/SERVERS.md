# 应用的服务器

一个应用可以带一个自己的服务器：一个没有窗口的程序，和应用在同一个仓库里，接口只写一次。例子是 `apps/errands`，两个接口，没有界面。

**它只在 TLS 代理后面用。** Blood 自带的 TLS 没有审计过，所以服务器只说 http，默认只听 `127.0.0.1`；证书和 https 由前面的 nginx、Caddy 或托管平台管。
听哪个地址是一个设置（例子里是 `ERRANDS_HOST`），不设就是 `127.0.0.1`；写错时说出名字，退出码 2。只有在容器里，或者代理在别的机器上、那个网络又是自己的，才设 `0.0.0.0`。

## 怎么分包

```
apps/errands/
  verx.jsonc
  api/          errands         数据类型和一个 service，@derive(http.Api)
  cmd/server/   errands_server  给出真的数据，main 里开始听
  cmd/ask/      errands_ask     调用它的一方；有界面的应用里就是按钮做的事
```

- 两边都只依赖 `api`。`errands.Errands.Http.App` 是路由，`errands.Errands.Http.Client` 是客户端，都由 Blood 自带的 `http` 生成，我们不另写一层。
- 网页里也用这个客户端，`base` 写空的，请求就发到页面自己的网站：`apps/errands/cmd/guest`（`provide { guest_http.ToHost }`，里面再 `provide { http.Call.FromClient }`）。
  不用照 `stories.Shelf.Far` 再手写一遍；2026-12-28 量过，两种写法的 Wasm 一样大（1020、1021 KB）。经过 `Msg` 的类型还要有 `crossing.Wire`，所以 `errands.Errand` 也派生它；`crossing` 只有编码，不依赖别的包，接口可以用。
- 接口改了，调用的地方就编译不过。这只管**同一次构建**的两边；已经装出去的旧应用还在用旧接口，要自己留着旧的。
- 没收到回答不等于没写进去：对方断开时，请求可能已经做完并提交，不会因此撤回。会重试的写入，让对方带一个自己定的编号，同一个编号只写一次。
- 测试在服务器的包里：它在本机随便一个端口上真的开起来，用 `errands_ask` 去问。反过来不行，应用不能依赖服务器。

## 慢的请求

`http.serve_on` 在收发网络的线程上回答，一个等 2 秒，别人也跟着等 2 秒。要查数据库、读大文件、问别的服务的接口，用 `server/serving`：

- 接口里给慢的那个写 `body_plan: .Worker`，service 写成 `shareable`；没写的照旧在网络线程上回答，所以它们不能等。
- 应用写一个三行的 `http.WorkerHandler`，里面 `provide { X.Http.App }` 再 `http.App.handle`；生成的接口就这样接上，写法在 `serving.blood` 开头。
  这一层不能由 `serving` 代写：`http.App` 不是 `shareable`，编译器不让它过线程。
- `main` 里用 `serving.serve_on_signals` 代替 `http.serve_on_signals`。同时做 8 件（`hands`），连等着的最多 256 件（`at_once`），再多的回 503，快的接口不受影响。没有慢接口的服务器写 `http.WorkerHandler.None`，例如 `apps/errands`。一个这样的回答，正文最多 16 MB（`most`），再多回 500；不然标准库会直接断开，对方分不清是不是网络坏了。
- 收到停止的信号后，手上的先答完再退出，最多等服务器的 `drain_ms`，退出码 0；SIGINT（Ctrl-C，有的镜像 `docker stop` 发的也是它）和 SIGTERM 一样。再来一个就马上退，退出码 130 或 143。`blood run serving_trial.main` 真的开一个进程、发这两种信号来查；它不在测试里，改了 `server/serving` 要自己跑一次。
- **接信号要在第一个 `fork` 之前**：Linux 上，先有的线程不知道这件事，信号会落到它头上，整个进程当场被结束，手上的请求就没了。前面有别的线程的（例如 `traces.beside`），在 `main` 里先 `Signals.open`，再用 `serving_data.attend_on`。

2026-12-28 在很忙的 Mac 上量的，慢的等 2 秒，同时问五次快的：以前第一次要 2005 毫秒，现在 1 到 25 毫秒。

## 日志和健康检查

```blood
provide { Real, Notes.Http.App, http.Exchange.FromApp, serving.Access, Hands, MyReady } { serving.serve_on_signals(move server, signals)? }
```

- `serving.Access`：每个请求答完后往标准错误写一行 JSON：`time` `id` `method` `route` `status` `ms`。`route` 是模板（`/notes/{id}`），没有这个路由时是空的；正文、cookie、令牌和真的地址都不写。
  `id` 从进程启动时数起；`status` 是 0 表示没来得及回答。Blood 在认出路由之前就拒绝的（400、408、413、431）和正文没发完就断开的，没有这一行。
  一个连接上同时只有一个请求：HTTP/1.1 连着发来的几个按顺序答，Blood 的 `http.Exchange` 不接 HTTP/2。每个请求各记各的。
- `/healthz` 和 `/readyz` 由 `serve` 自己加上，都不进日志。`/healthz` 只说进程在；`/readyz` 说应用给的 `serving.Ready` 上一次的回答，不行就回 503，不说原因，原因由应用自己记。没有要查的写 `serving.Always`。
- `Ready` 在单独一个线程上每 2 秒问一次（`ready_every`），不是来一个 `/readyz` 问一次。它 2 秒没有回答（`ready_limit`），`/readyz` 就回 503，直到它回答；卡住时 `/readyz` 和别的请求都不用等。
  刚启动、它还没答过时也是 503。它一直不回来，进程收到信号后也退不出去，要靠外面强行结束，所以它自己最好也有时限。
- 只在 `http.Exchange` 上有用，`http.serve_on` 不经过它们。`apps/errands` 已经接上。

## 同一个地址上给出网页

`serving.Pages` 把一个文件夹里的网页和文件放在接口旁边，不在服务器上画页面。写法在 `server/serving/pages.blood` 开头；例子是 `apps/reader/cmd/server`，设 `READER_PAGES` 就有网页，不设就只有接口。

网页那一份的入口是 `apps/reader/cmd/web`：同一个 `ui_reader`，留下的东西放在浏览器里，新闻问页面自己的服务器。在本机打开：

```sh
scripts/web.py build reader
READER_DB="$PWD/.scratch/web/reader.db" READER_PORT=8080 READER_PAGES="$PWD/.scratch/web/reader" blood run apps/reader/cmd/server   # http://localhost:8080
```

- **先是接口，再是文件。** `/` 和应用自己画的那几个地址（`Pages.open` 的第二项，如 `/stories/{id}`）给 `index.html`，别的不存在就是 404，不拿首页顶替。和接口同名的，启动时就说出来。
- **长期缓存只给对得上的**：地址带 `?v=` 加上文件内容 SHA-256 的前 16 位（没压缩的那份），对得上才让浏览器一直留着；标记在启动时算好，启动后变过的文件按没有标记处理；不带或者对不上的每次来问，没变就回 304。接口的回答一律 `no-store`。
- 旁边有 `.br`、`.gz` 就直接用，不在这里压。整个要的文件最大 16 MB，再大回 413。影片不受这个限制：浏览器用 `Range` 分段要，要得太长就先给 4 MB，它自己接着要。
- `Content-Security-Policy` 只让网页用本站的东西（影片和声音另许 `data:` 和 `blob:`），也不让别的网站把它放进框里（`serving.POLICY`），要别的就在 `Pages.open` 的最后一项给自己的。默认也不许 `u.web_page` 放别的网站，要放就写明是哪个：`policy: "${serving.POLICY}; frame-src https://maps.example.com"`；应用自己写的 `.Html` 不受影响。`ui_server` 写的页面不限图片从哪来；想限制外站图片，自己加 `img-src`。
- 每个回答，接口的也算，都带 `serving.HEADS` 那几个头；`ui_server` 用的是同一张表。
- **出不了那个文件夹**：`..`、编码过的、符号链接、点开头的（`.env`）都是 404。文件夹自己可以是链接，只在启动时看一次。
- **换版本：整个文件夹换掉再重启，不要在原处覆盖。** `.br` 和原文件不是同一版时服务器看不出来，浏览器会把旧的一直留着。
- **数据库不能放在里面**：它的路径交给 `Pages.open` 的第三项，在里面就不启动，退出码 2。只认得交给它的那几个；别的备份、密钥自己别放进去，里面的东西人人都能下载。
- 2026-12-28 写好，`server/serving` 的测试跑过；**没在浏览器里看过**。

## 带数据库的

`server/serving_data` 管所有这样的服务器都一样的那几步；用哪个数据库、有哪些表、要哪些设置，由应用给。`e2e/serving` 是一个完整的例子。

```blood
let settings = config.Loader.new().with_env_keys(["NOTES_DB", "NOTES_KEY"]).decode<Settings>() …   // 不行就把它印出来，退出码 2
provide { database_sqlite.File(settings.db.clone(), database_sqlite.Options { setup: "pragma synchronous = full" }) } {
    provide { Kept, Notes.Http.App, http.Exchange.FromApp, serving.Access, Hands, serving_data.Asks } { serving_data.attend(STEPS, http.ServerConfig { port: settings.port }) … }
}
```

- **设置**用 Blood 自带的 `config`：一个 `@derive(config.Config)` 的 struct，从环境变量读。缺的、写错的一次全说出来，只说名字，不说值。密钥的类型写 `std.Redacted<str>`，不小心印出来也只是个记号。没有再包一层。
- **先升级，再听端口**：`attend` 先 `sql.migrate(steps)`，成功了才开端口，并在标准错误说做了几步、听哪个端口。有一步失败时端口从没开过，那一步整个退回，前面做完的留着；应用拿到 `Refused`，自己以不是 0 的退出码结束。
- **数据库最后关**：数据库的 `provide` 写在最外面，`attend` 回来时所有请求都结束了，然后才关。
- `serving_data.Asks`：`/readyz` 问数据库 `select 1`。
- 超过 `drain_ms`（5 秒）的写请求，对方会被断开、得不到回答，但**那次写入照样做完**，进程等它做完才退出。所以对方没收到回答不等于没写进去。

## 追踪：一次点击做了哪些事

`core/traces` 把一次请求从应用到数据库的每一段记下来：谁做的、多久、成没成。**默认关着；打开了也只留在内存里，不往外发。**
只记方法、路由的模板（`/lists`）、状态码和语句本身（值写成 `?`）；地址、请求头、正文、查的词、参数的值都不记。值直接拼进语句的会被记下，所以一律写 `sql"… ${值}"`。
完整的例子是 `apps/reader`：

- **服务器**（`cmd/server/main.blood`）：最外面按设置给 `traces.Kept("reader server", …)` 或 `traces.Off`；数据库外面套 `traces_data.Queries`；`http.Exchange` 那一串里，`serving.Access` 后面写 `traces.Answering`，`Hands` 后面写 `traces.Working`；
  `serving_data.attend` 放进 `traces.beside`。要等别的网站时自己加一段，见那里的 `Told`。
- **应用**（`cmd/macos/main.blood`）：`traces.Asking("http://localhost:8080")` 套在系统的客户端外面、`http.Client.Redirects` 里面。只有发给这一个地址的请求带上编号（`traceparent`），发给别处的一个字不多。guest 里不用写，它的请求都经过这里。
- **看**：两边各在一个自己的端口上给出自己那几段，只听 `127.0.0.1`，`Host` 不对的不答。`probes/traces` 是一个窗口，问这几个端口，合成一整条，用 `ui_o11y` 画。

在仓库的根上，三个终端各一段。应用的数据另放一处，不碰平时用的 Reader：它的数据库、guest 的缓存和崩溃报告都放在 `HOME` 下面，所以给它另一个 `HOME`。**只给应用，别给 `verx`**：编译要用真的那个。

```sh
mkdir -p .scratch/traces-look/home
READER_DB="$PWD/.scratch/traces-look/server.db" READER_TRACES_PORT=8092 verx run -C apps/reader -t server

verx pack -C apps/reader -t macos-arm64 -f app -o "$PWD/.scratch/traces-look"
HOME="$PWD/.scratch/traces-look/home" READER_TRACES=http://localhost:8080 READER_TRACES_PORT=8091 \
  .scratch/traces-look/macos-arm64/Reader.app/Contents/MacOS/reader        # 设置页的服务器填 http://localhost:8080

blood run probes/traces/cmd/macos -- 8091 8092                             # 在应用里点一下，这里按 Look again
```

- 看完删掉 `.scratch/traces-look` 就干净了。系统按应用的编号自己记的东西（窗口的位置、网络缓存）不跟着 `HOME` 走，仍和平时的 Reader 共用；里面没有 Kept、读过的和设置。

- 点一个列表，应该看到：应用的 `GET`，下面是服务器的 `GET /lists`，再下面是查缓存的 `select`、`Hacker News`、写缓存的几句。一分钟内再点，就没有 `Hacker News` 那一段。
- 端口被占时不启动，并说出是哪个端口。服务器在容器里时这个端口外面看不到，这是有意的：看追踪就把服务器直接在本机上跑。
- 几个人同时要同一个列表时只问一次 Hacker News，那一段记在第一个人的那条里，别人的只显得久。
- 最多留 2000 段，旧的先丢；进程结束就没有了。2026-12-28 写好，**还没有在窗口里看过**。

## 谁登录着

`server/sessions` 管登录**以后**的事：发令牌、认令牌、过期、退出。怎么证明自己是谁不在里面，见下一节。页面由 `ui_server` 写的，见 WEB_SERVER.md 的“登录的人看到自己的页”。完整的例子是 `e2e/sessions`，那里说什么名字就信什么名字，**只能用在测试里**。

- 登录成功后 `Sessions.start(用户, 设备名, 原来的令牌)`，总是给新的，原来的作废。令牌是 32 个随机字节，库里只有它的 SHA-256。
- 网站的地址从设置来，不从请求里取。启动时先 `sessions.Site.of(设置)`，不对就说原因、不开始听：要 https，只有 `localhost`、`127.0.0.1`、`[::1]` 可以用 http；只写名字和端口，结尾没有 `/`，不带路径。
- 每个请求先过 `sessions.come_in(req, site)`，再把 `sessions.Me.Of(…)` 给处理函数，写法在 `sessions.blood` 开头。最外面给 `sessions.Me.Nobody`，忘了写 `body_plan: .Worker` 的接口谁也不认识，回 401。
- 浏览器用 cookie（`with_cookie`、`without_cookie`），应用用 `Authorization: Bearer`；两样一起来回 400。会改东西的请求，来源不是本站的回 403。**GET 不查来源，所以 GET 一律不许改东西。**
- 查和改都在语句里带上用户（`where id = … and user = …`），别人的东西就和不存在的一样，回 404。
- 七天不来、或者满三十天就要重新登录，都在 `sessions.Rules` 里改；改短了对已经登录的也马上生效。`Me.just_signed_in` 给删账号这类事用，要求十五分钟内登录过。
- 只用 `Database.together` 和单句，不用 `begin`，所以 SQLite 和 D1 是同一份代码；**D1 上没有跑过**。

## 用邮件验证码登录

`server/sign_in`：填邮箱，收 6 位数字，填进去就登录；没有账号的就新建，两种人得到的回答一样。没有密码。完整的例子是 `e2e/sign_in`，网页和应用各走一遍。

- 两步：`SignIn.ask(邮箱, 来源, 原来的票)` 发信并给一张票，`SignIn.prove(票, 数字)` 给出用户号，再交给 `Sessions.start`。用户号是随机的，不是邮箱。
- 数字只和要它的那个浏览器或应用手里的票一起才有用。网页的票放 cookie（`with_ticket`、`ticket_in`、登录后 `without_ticket`），应用的放在回答里。
- 10 分钟有效，错 5 次作废，只成一次；同时来两个也只有一个成。同一个邮箱先 3 封，之后隔 1 分钟起加倍，最长 1 小时，安静一天后重来；同一个来源先 20 封，之后一样。换新码、登录成功都不清零。超过回 429 和 `Retry-After`。都在 `sign_in.Rules` 里改。
- **别人可以替你把次数用掉**，那样你最多要等 1 小时才能再收一封；已经收到的码不受影响。
- 密钥从设置来，`Key.of(设置)`，用 `openssl rand -hex 32` 生成；没有或不对就说原因，这时不要启动。库里只有用它算过的摘要，光拿到数据库试不出数字，也看不出谁从哪里来过；`sign_in_users` 里有邮箱原文。换密钥只让正在路上的码失效。
- **服务器自己不知道连接从哪里来**（Blood 的 `http` 不给）。`source_of(req, 请求头的名字)` 只认前面的代理写的那个头，多个地址时取最后一个；前面的代理必须自己写它。没有代理时名字留空，这时所有人算一个来源。
- **来源是空的时候，那 20 封是全站共用的**：任何人都能把它用完，让别人最多等 1 小时。上线前必须设好代理写的那个头，或者把 `from_one` 调大。启动时调一次 `sign_in.unsure(请求头的名字, 网站)`，网站是 https 而名字没设时它给出一句提醒，打到日志里。
- 发信是接口 `sign_in.Post`，**真的发信服务还没有接**；接之前要先加一个全站每天最多寄多少封的设置，免得被人刷出账单，现在没有。测试用 `Post.Memory`；本机试用 `Post.Log`，把数字写进日志，要先过 `TriedHere.of(打开了没有, 监听的地址, 网站)`：明确打开、只听 `127.0.0.1`、而且网站不是 https，三样都对才行。只看监听地址不够，因为前面可能有代理。
- 建表用 `sign_in.TABLE`。只用单句和 `Database.together`，SQLite 和 D1 是同一份代码；**D1 上没有跑过**。

## 图片和文件

`data/blobs`：按名字存一整块内容，一次最多 8 MiB。自己的程序用 `blobs.Blobs.Folder("/var/lib/notes/files")`，测试用 `Blobs.Memory`。编成 Wasm 时 Cloudflare 上用 R2，Node、Bun 用同样的文件夹，见 `GUEST_SERVERS.md`。

- **收文件的接口要明写 `max_body`**：不写时一个请求的正文最多 1 MiB，原生和 Wasm 都一样，超了答 413。例子是 `e2e/hosts/app/jots.blood` 的 `store`。算的是整个正文，放在 JSON 里的比文件本身大一些。
  带 `body_plan: .Worker` 或 `.Spool` 的接口，自己监听的程序还要把 `http.ServerConfig` 的 `config.max_body` 也放大：Blood 对这两种取两者里小的。Wasm 只看接口上写的。
- **一个文件夹只给一个进程用。** 第二个打开它的在启动时就被拒绝（`Taken`）；几台服务器不能共用一个。
- 名字只是名字：`..`、`/` 不会走出文件夹，`A` 和 `a` 是两个。文件名是名字的 SHA-256，真的名字、类型、版本和内容写在同一个文件里，一次改名换上去，所以中途被杀也不会对不上。没写完的下次打开时清掉。
- 只在没被改过时才写：`write(名字, 类型, .Same { version }, 内容)`，或者 `.Absent`。几个人同时写，只有一个成功，其余的得到 `Changed`。
- 有一个文件坏了，整个文件夹打不开，并说出是哪个文件：从备份放回来，或者拿走它。打开时只看每个文件的开头和大小；内容变了的，一次读完整个时才查得出来，分段读查不出。
- 每个的名字、大小、版本都放在内存里，打开时把每个文件的开头读一遍。
- **给浏览器看时，类型是上传的人说的，没有人核对过。** 一律带上 `content-disposition: attachment` 和 `x-content-type-options: nosniff`；不然有人传一个网页，它就在你的网站里跑起来，带着看它的人的 cookie。
  要直接显示在页面里的，类型从自己写死的几种里选（例如 `image/png`、`image/jpeg`），不用传上来的那个，`nosniff` 照样要；或者放到另一个没有 cookie 的域名下。
- 它不在数据库的事务里：先写内容，用一个没人用过的名字，再写指向它的那一行。中途断了，多出来的只是一个没人要的文件。

## 备份

`data/database_backup`：`database_backup.save("/var/backups/notes/2026-12-28.db")` 把已提交的全部内容写成一个新文件，写的人不用等。先写到旁边的 `.part`，落到磁盘后才改名，所以那个名字下的文件总是完整的；失败了，原来的那份还在。
应用给自己的服务器加一个 `backup 文件` 的用法，十来行，见 `e2e/serving/main.blood`；它是另一个进程，由定时任务启动。只有 SQLite 能这样做；用 `Options.for_guest()` 打开的不行。
怎么装、换版本、备份和恢复，见 `SERVER_DEPLOY.md`。

## verx.jsonc

```jsonc
"entry": { "macos": "cmd/macos", "server": "cmd/server" },
"server": {
  "env": { "NOTES_PORT": "8080" },      // 在这台电脑上跑时的默认值，环境里有的以环境为准
  "secrets": ["NOTES_KEY"],             // 只写名字
  "formats": ["program", "tar.gz"],     // 不写就是 tar.gz
  "assets": ["pages"],                  // 服务器要读的文件；app.assets 是应用的，不会带上
  "private": ["store"]                  // 除了服务器谁也不能用的包；server/ 里的不用写，本来就算
}
```

密钥的值不写进任何文件。写成 `"KEY=值"`、或者同一个名字又出现在 `env` 里，读配置时就拒绝，报错里也不带那个值。

## 命令

| 命令 | 做什么 |
|---|---|
| `verx run -t server -- 参数` | 编译并在这里跑，最后的退出码是程序自己的。缺密钥时编译前就拒绝，说出名字。Ctrl-C 传给服务器，等它做完手上的，最多 10 秒 |
| `verx dev -t server` | 改了就重编、重启；编不过时旧的继续跑 |
| `verx build`、`verx pack -t server-linux-x64` | 还有 `server-linux-arm64`、`server-macos-arm64`；`server` 是这台电脑。可以和应用的目标用逗号写在一起 |
| `verx pack -t server-node`、`server-bun`、`server-cloudflare` | 同一份业务编成 Wasm，由 Node、Bun 或 Cloudflare 监听，见下面。`verx run -t server-node` 在这里跑 |
| `verx check` | 应用的其他入口、扩展和 guest，隔多远也不能依赖服务器的包和 `private` 里的包，否则说出是哪条路。Blood 不认识的入口（不在 `workspace.blood` 里）只提醒 |

- 包里只有一个文件夹：程序，和 `assets` 按原来的路径放在旁边。`verx run` 在应用的文件夹里启动程序，所以两处用同样的相对路径；部署时也要在那个文件夹里启动。
- 同样的文件打出同样的字节。`env` 不进包，`verx pack` 会说运行的机器上要设哪些变量。
- 服务器自己要接 SIGTERM，见 `apps/errands/cmd/server/main.blood` 的 `attend`。

## 编成 Wasm，由 Node、Bun、Cloudflare 监听

业务怎么写、`.ts` 入口怎么写，见 `GUEST_SERVERS.md`。`verx.jsonc` 里：

```jsonc
"server": {
  "hosts": {
    "guest": "cmd/server_guest",             // 有 guest_call 的那个包；没有 entry.server 也可以只写它
    "node": "cmd/node/main.ts",              // 每个宿主一个 .ts 入口，用到哪个写哪个
    "bun": "cmd/bun/main.ts",
    "cloudflare": "cmd/cloudflare/worker.ts" // 旁边有 wrangler.jsonc 就一起带上，里面的 main 写 worker.js
  }
}
```

- 三个宿主用同一个 `app.wasm`，它和入口放在一个文件夹里，所以入口里写 `new URL('./app.wasm', import.meta.url)`，Cloudflare 上写 `import module from './app.wasm'`。
- 需要 `bun`，它把入口和它引用的 TypeScript 合成一个文件；加 `--release` 会压缩，并把函数的名字留在 `.verx/symbols`。
- Node 和 Bun 出一个 `tar.gz`，`server.assets` 也在里面；`formats` 有 `program` 时另给一个不带它们的文件夹。Cloudflare 只出文件夹，交给它自己的工具；verx 不部署。
- 打包时会说出这个 Wasm 向宿主要哪些能力，和入口里给的对一下：少给了，Node、Bun 不开始监听，Cloudflare 从第一个请求起答 500，都说出名字，见 `GUEST_SERVERS.md`。
- 2026-12-28 用 `e2e/hosts` 试过：Node 和 Bun 打包后都能启动、回答请求。收到 SIGTERM 时先答完手上的，最多 5 秒，见 `GUEST_SERVERS.md`；这是后来加的，那次没有试到。Cloudflare 的文件夹只打出来了，**没有用 verx 跑过，也没有部署过**。
- `verx dev` 不管这几个，平时用 `verx dev -t server`。

## Linux 上的程序

有 `zig` 时编成静态的（musl），不要系统里的任何库，哪个发行版都能放，在 Mac 上就能编。例子加 `--release` 是 0.6 MB 的包，解开 1.2 MB；带 SQLite 的是 2.1 MB，解开 3.9 MB。不加 `--release` 时带着调试信息，大得多（1.6 MB 和 8 MB 的包）。没有 `zig` 时和应用一样用 glibc，最旧到 `linux.min_glibc`（2.28），并且说一声。

- 2026-12-28：在 Mac 上编出 x64 和 arm64，文件里确实没有要的库；两个都在 OrbStack 的容器里跑过 `apps/errands`（x64 是转译着跑的，**没有在真的 x64 机器上试过**）：
  列出、新增、`/healthz`、`/readyz`、一行一条的日志都对；没设端口、端口写错时说出名字，退出码 2；端口被占是 1；`docker stop` 不到一秒就退，退出码 0。只读的文件系统、没有任何特权的普通用户也行。
- **io_uring**：`serve_on_signals` 从不用它，用的是 epoll（Blood 的 `run_on_signals` 就是这样），所以按上面写的服务器不受影响。
  只有不接信号的 `serving.serve` 会先试它。Docker 默认不让用（`EPERM`），转译的 x64 里没有（`ENOSYS`），这两种都自己退回 epoll，不报错也不出声，请求照常回答；放开限制后确实用上了。
- 在容器里 `127.0.0.1` 是容器自己，外面访问不到：设 `ERRANDS_HOST=0.0.0.0`，端口只映射到本机，见 `SERVER_DEPLOY.md`。
- x64 的程序要 2013 年以后的处理器（AVX2，即 x86-64-v3）：Blood 0.0.25 编 x64 时固定这样，没有选项。租用很老的机器时用 arm64 或先看 `/proc/cpuinfo` 里有没有 `avx2`。
- 包里有 C 的也行，例如带 `data/database_sqlite` 的服务器：`zig` 对处理器有自己的叫法，`verx` 会换过来。
  `e2e/serving` 用 `verx pack` 打出的四种（arm64 和 x64，加不加 `--release`）都在 OrbStack 里跑过，十项都对：旧库升级后内容还在，坏脚本时不开端口，写到一半收到 SIGTERM 的先答完，数据库最后关。
- musl 自带的内存分配在很多线程同时要内存时比 glibc 慢，没有量过。

## 没有做的

- 没有容器镜像，没有 Windows 的服务器，`verx new` 不会带一个服务器。
- 不在终端里开的 `verx dev`（脚本、CI）被 `kill` 掉时，它开的服务器还留着。终端里按 Ctrl-C 两个都结束。
