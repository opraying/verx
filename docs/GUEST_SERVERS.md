# 服务器编成 Wasm，放到 Cloudflare、Node、Bun

同一份业务（Blood 自带的 `http` 的 service）可以编成自己监听的程序（见 `SERVERS.md`），也可以编成 Wasm，由别人监听，把一个请求交进来。后一种用 `server/guest`。例子是 `e2e/hosts/app*`：业务里没有一行提到自己在哪里跑。

2026-12-28 只在本机试过：workerd 1.20261223.1、Node 26.14、Bun 1.4.4。**没有部署到 Cloudflare 试过。**

## 怎么用

Wasm 这一头，写明要什么能力（`e2e/hosts/cmd/guest/guest.blood`）：

```blood
@export("guest_call")
pub fn guest_call(n: u32) {
    provide { guest_side.Host } { provide { guest_side.ToHost } {
        provide { database.Database.Far, guest_clock.Time.Far } { provide { guest_clock.ToHost } {
            provide { notes.Kept } { provide { notes.Notes.Http.App } { guest_server.answer(n) } }
        } }
    } }
}
```

JS 这一头，应用自己写一个十行左右的入口，说每个请求有哪些能力（`e2e/hosts/hosts/`）：

```ts
const answer = serve(module)
export default { fetch: (request, env) => answer(request, [database(d1(env.DB)), clock(), environment(env, ['GREETING'], ['MAIL_KEY']), random()]) }
```

- 业务等数据库时，Wasm 停在原地（JSPI），请求的其余部分照样按顺序写。一个实例同时只答一个请求，来不及就另开一个；出错的那个不再用。
- **少给了能力**：`verx pack` 在 `app.wasm` 里写了它要哪些。Node、Bun 的 `listen` 在开始监听以前就比，少了就说出服务的名字，退出码 1；为此它拿一个自己造的请求（`GET /`）问一次入口，这个请求不进 Wasm。
  Cloudflare 没有“启动”，在第一个请求时比：少了就答 500，日志里写名字，补上以前每个请求都这样。不想给某些请求的能力也要给，让它失败。没有写这一段的 Wasm 不比，用到时才出错。
- 没收到回答不等于没写进去：对方断开时，请求可能已经做完并提交，不会因此撤回。会重试的写入，让对方带一个自己定的编号，同一个编号只写一次。
- Node、Bun 里同时最多答 64 个请求，再来的等，等过 5 秒就答 503；`listen(端口, answer, { at_once, wait })` 可以改。正文传得慢的也占一个位子，所以前面要有代理先把正文收齐。Cloudflare 自己管这件事。
- **关机**：Node、Bun 的 `listen` 自己接 SIGTERM 和 SIGINT。不再接新的，排队等位子的马上答 503，闲着的连接马上关；手上的最多再等 5 秒（`listen` 的 `drain`，毫秒），然后关 `sqlite()` 打开的数据库，退出码 0。
  到时还没做完的不等了：日志里记一行，开着的事务撤回，没放在事务里的几条写入可能只做了前几条。自己的程序不一样，那边会等写入做完。再来一个信号就立刻退，退出码 130 或 143。
  Bun 分不出一个连上来却什么都没发的连接，会为它等满 `drain`；Node 马上关掉。
- 正文整个收下再交进去，**一个接口最多 1 MiB**，和自己监听的程序一样；要更大的在那个接口上写 `max_body`（`@http.post(path: "/files/{name}", max_body: 8_388_608)`），超了答 413。
  宿主不认得接口，所以先问一次 Wasm 哪个接口收得最多，只读到那么多：`content-length` 写得更大的不收，没写的边收边数，一超过就答 413，不等它传完。交进去以后再按接口自己的上限查一次。所以有一个接口写得很大时，发给别的接口的也会先读到那么多，内存照这个算。
  自己写 `http.App` 的，接口的编号要从 0 连着排，不然问不出最大的那个。流式正文、队列还没有做。

## 数据库

| | 一次一条 | `sql.batch()` | 事务 | 超过 2^53 的整数 |
|---|---|---|---|---|
| 自己的程序，`database_sqlite` | 有 | 有 | 有 | 准 |
| Node、Bun，`sqlite()` | 有 | 有 | 有 | 准 |
| Cloudflare D1，`d1()` | 有 | 有 | **没有**，`begin` 失败（`Usage`），`why()` 说改用 `sql.batch()`（就是 `Database.together`）或 Durable Object | 失败 |
| Cloudflare Durable Object，`durable()` | 有 | 有 | 有 | 失败 |

- **只写、中间不用判断**的，用 `sql.batch()`：要么都成，要么都不成。
- **先读、再决定写什么**的（同步、登录），在 Cloudflare 上用 Durable Object 自己的 SQLite，不用 D1。
- D1 和 Durable Object 把整数当 JS 的 `number` 给出来，超过 2^53 就可能已经不是原来的数，所以失败，不给一个差不多的；要存这样的数，存成文本。写进去也一样。
- D1 一次交一批时按列名给结果：两列同名的，只剩后一个。写 `as` 起不同的名字。
- 表由部署的人建，请求里不能跑 `exec_script`，所以 `sql.migrate` 在这里用不了。

### 事务里不要等外面的网络

一个事务开着，别的请求都等它。所以先把别处的东西问好，再开事务；要发出去的，提交以后再发。

Node、Bun、Durable Object 里，一个事务最多开 3 秒（`database(engine, 毫秒)` 可以改）。到时撤回，别的请求接着做；这个请求再用这个事务就是 `sql.Error.Timeout`，`why()` 和日志都写明原因。自己的程序（`database_sqlite`）没有这个时限。

### Durable Object 里的事务

它不让人写 `begin`，要一个函数把整个事务做完：

- `transactionSync` 不能用：函数得当场结束。交给它一个会等的函数，它在第一次等的时候就提交了，后面出错也不撤回，而且不报错。
- `transaction` 可以：它接受会等的函数。`durable.ts` 让这个函数从 `begin` 一直停到 `commit` 或 `rollback`，请求在旁边继续做。提交、撤回、中途等计时器和等别的请求都试过。
- 事务开着的时候，同一个对象的其他请求都等着，也就不会混进来。
- 忘了结束的，请求答完时撤回，并记一行。不撤回的话，后面的请求全都卡住。
- 超过大约 30 秒，Cloudflare 把对象整个重开，事务里写的都没了。我们的时限远短于它，见下。
- 事务里不能再开事务。

## 可以旧、可以丢的：`cached`

业务用 `data/cached` 的 `cached.Cached`；入口给哪一个，业务不用知道（`server/guest/hosts/cached.ts`）：

- Cloudflare：`kv(env.名字)`。别处可能过一分钟还读到旧的；同一个名字一秒只能写一次，写多了是 `Busy`。
- Node、Bun：`table(db)`，和自己的程序里的 `Cached.Table` 是同一张表；建表的语句是 `TABLE`，连在自己的后面交给 `sqlite()`。总共最多 1 万条、128 MiB（连名字一起算），超了先删最早到期的，`table(db, { entries, bytes })` 可以改。
- Durable Object 里也用 `kv`，不用 `table`：它会混进正开着的事务。
- 事务开着的时候不要用 `table`：它等的就是这个事务。

2026-12-28 写的，JS 这头**还没有跑过**。

## 往外发请求：`requests`

业务照旧用 `http.Client`（Wasm 这头是 `guest_http.ToHost`），入口给 `requests({ to: ['https://hn.algolia.com'] })`（`server/guest/hosts/requests.ts`）：

- **只去名单里的**：只许 https，origin 要完全相等，不许通配。名单空着，哪也去不了；名单写错，Node、Bun 不开始监听，Cloudflare 上每个请求都出错。
- **不跟跳转**：3xx 原样交给业务。
- 一次最多 8 秒、8 MiB，业务要得更短更小就按业务的。大小按解压后边读边数，超了就断，不看 `content-length`。Bun 会不会先整块解压再交出来，不知道；会的话数得准，但内存可能先涨上去。
- 请求头是业务给的那些，宿主自己再加 `user-agent`、`accept` 一类。正在回答的那个请求的 cookie 和 `authorization` 到不了这里。
- 请求答完时，没读完的都断掉。
- **拦不住内网地址**：自己的程序（`http.ClientFetch`）查域名解析出来的地址，是内网的就不连；这里只比名字，名单里的域名若解析到内网，照样会连。所以只写信得过的域名。

## 例子：Reader 的服务器

`apps/reader/cmd/worker`：业务和 `cmd/server` 是同一份，另有一个 Wasm 入口和三个宿主的 `.ts`，共用的在 `given.ts`。和自己的程序不同的：

- **同时来几个相同的就问几次**，三种宿主都不合并；要合并的用自己的程序。问到以后留着，后来的不再问。
- Cloudflare 的 KV 免费档一天写 1000 次。写不进去时照常回答，只是每次都去问 Hacker News。
- Cloudflare 免费档每个请求 10 毫秒 CPU，等网络不算。很长的讨论解不解得完，**没有量过**。
- 没有 `/healthz`、`/readyz` 和访问日志：Cloudflare 自己有日志，Node、Bun 由前面的代理记。
- Node、Bun 只听 `127.0.0.1`，不认 `READER_HOST`。没设 `READER_DB` 时缓存只在内存里，启动时说一句；没设 `READER_PORT` 是 8080。设置写错时退出码是 1，不是 2。
- Cloudflare 上 KV 的绑定叫 `CACHED`。仓库里没有 `wrangler.jsonc`：KV 的编号有了账号才知道。

## 图片和文件：`blobs`

业务用 `data/blobs` 的 `blobs.Blobs`，要注意的（给浏览器看时的头、先写内容再写那一行）见 `SERVERS.md`。

- Cloudflare：`r2(env.名字)`（`server/guest/hosts/blobs.ts`）。“没被改过才写”用 R2 自己的 `onlyIf`，看和写是一步。同一个名字一秒只能写一次，写多了是 `Busy`。`version` 是 R2 的 etag，和文件夹里的不是一种，不要拿去别处比。
- Node、Bun：`folder("/var/lib/notes/files")`（`hosts/folder.ts`），在 `listen` 以前叫一次，每个请求用同一个。文件和自己的程序里的 `Blobs.Folder` 一样，可以轮流用同一个文件夹。
- **一个文件夹一个进程**，自己的程序、Node、Bun 都算：三边锁同一个 `.folder.lock`，用的都是 `flock`。第二个在启动时失败，说 `in use by another program`；进程没了，锁就没了，`kill -9` 也一样。
  Linux 上靠系统的 `flock` 命令（在 util-linux 里，BusyBox 也有），没有就不启动并说出来。别的系统（Windows）没有办法，也不启动。网络上的文件夹（NFS 一类）没有试过，不要用。

2026-12-28 用 `e2e/hosts` 经过 Wasm 整条跑过，R2 和 KV 用 Miniflare。另外用脚本单独试过：文件夹在 Mac 上用 Node、Bun，在 Linux 容器里（arm64，Debian 和 Alpine）用 Node 26.15、Bun 1.5。**没有在真的 R2 上试过。**

## 时间、设置、密钥

- `guest_clock`：业务照旧用 `std.sys.Clock`。Cloudflare 上，不等东西的时候时间不走，所以量不出一段计算花了多久。
- `guest_env`：业务照旧用 `std.sys.Env.var`。只有入口写了名字的才问得到，别的一律当没有。
- 密钥的值不进我们写的日志：`say` 写之前把每个密钥的值换成 `***`。数据库的报错会重复语句里的字，这条路也试过。应用自己直接用 `console` 写的，或者先变了样的（例如编成 base64），不管。

## 检查

```sh
python3 e2e/hosts/hosts/check.py        # 编译，再把同样的问题拿去问原生程序、Node、Bun；end.mjs 另查怎么启动、怎么关，files.mjs 查三边共用一个文件夹，torn.mjs 查写到一半被停或失败
MINIFLARE=…/miniflare/dist/src/index.js python3 …    # 还有 workerd，D1 和 Durable Object 各一次
```

`check.py` 里的 `requests.mjs` 直接查往外发请求的规矩（http、名单外、跳转、大小、时间），不经过 Wasm。

```sh
python3 e2e/reader_hosts/run.py         # Reader 的服务器：同样的问题问程序、Node、Bun，答的字要一样；设了 MINIFLARE 还有 workerd
```

假的 Hacker News 在本机，不连外网。Node、Bun 用真的入口，启动时先加载 `lead.mjs`，把 `fetch` 引过去。原生的是另一个小程序（`e2e/reader_hosts/main.blood`），**不是 `cmd/server` 的 `main`**：它为了连本机放开了 http 和内网地址，所以真的那个怎么拒绝它们，这里没有查。workerd 那份（`workerd.mjs`）2026-12-28 用 Miniflare 跑过；它往外的请求先经过一个小 Worker 引到本机，写成 Node 里的函数就听不到中途断开。

类型由 `scripts/web.py check` 查（`tsc -p e2e/hosts/hosts`，那里和 Reader 的入口一起）。Node、Bun、Cloudflare 自己的那些写在 `server/guest/hosts/platform.d.ts`，只有用到的，是照文档手写的；多用一样就添一样。

Miniflare 不在仓库里，也不在每次都跑的测试里。跑它要用干净的环境变量，`check.py` 已经这样做：它会把记录发到 `OTEL_EXPORTER_OTLP_ENDPOINT` 指的地方。
