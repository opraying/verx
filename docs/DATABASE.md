# 数据库

2026-12-24。第一个按"服务 + 各平台的层"做的系统能力，别的 `caps` 照它迁移。

| 包 | 内容 |
|---|---|
| `data/database` | 接口：`shareable service Database`；`Changes` 和 `Live`，数据改变时界面跟着变；`Sql`，把它变成 Blood 自带 `sql` 的 `sql.Db`；`Absent`，给没有数据库的平台 |
| `data/database_sqlite` | 用 SQLite 实现：`File(路径, 选项)` 和 `Memory(选项)`，会说出改了什么的 `TellingFile` 和 `TellingMemory`。SQLite 3.55.0 的源码编进程序 |

## 怎么用

```blood
@derive(sql.Row)
struct Note { id: i64, text: str }

fn notes() -> Vec<Note> needs { sql.Db } fails { sql.Error } { sql"select id, text from notes order by id".query_as<Note>()? }

// 后台任务里：
fn perform(w: Work) -> Option<Msg> needs { database.Database } {
    provide { database.Sql } { .Some(.Notes(notes() catch { why => return .Some(.Failed(why)) })) }
}

// 只有应用入口知道用哪一个：
provide { database_sqlite.Engine, database_sqlite.File("${folder}/notes.db", database_sqlite.Options {}) } { app() }
// 测试：同一个引擎，不写文件。
provide { database_sqlite.Engine, database_sqlite.Memory(database_sqlite.Options {}) } { … }
```

查询、行、事务、表结构升级（`sql.migrate`）都是 Blood 自带的 `sql`，这里没有另写一套。

## 为什么这样

- **为什么多一个 `Database`**：`sql.Db` 不是 `shareable`，编译器不让 `ui_work` 的后台任务使用它（0.0.22）。`Database` 的操作和它一样，可以共享；`Sql` 不保存任何东西，套在一次查询外面也行。
- **为什么自带 SQLite，不用系统的**：每个平台版本相同、功能相同。系统的版本随系统变，有的裁掉了功能，安卓的还要经过 JNI。发布版大约多 1.3 MB。
- **为什么不用 Blood 自带的 `sql.sqlite`**：2026-12-27 拿 0.0.23 又比了一次。它的引擎 `bsqlite` 是用 Blood 重写的，还没有递归查询、`RIGHT/FULL JOIN`、一般的相关子查询、`json_group_array`、R 树和插件；全文搜索有了，但没有中文要用的 `trigram`。它不需要 C，做 Web 时用它（`probes/guest_sqlite`）。查询都写在 `sql.Db` 上，以后要换只改入口。
  - 同一段程序，十万行，Mac 上发布版各跑三次，机器同时在忙别的，只看大概（毫秒）：

  | | `database_sqlite` | `sql.sqlite` |
  |---|---|---|
  | 一个事务写入十万行 | 160–220 | 820–1130 |
  | 单独更新 500 次 | 4–9 | 11–22 |
  | 按编号读五万次 | 130 | 300–770 |
  | 读 100 个一千行的列表 | 115–250 | 56–61 |
  | 全表找字 10 次 | 127（一次 900） | 39–44 |
  | 分组 | 108（一次 660） | 7 |
  | 程序大小 | 1.9 MB | 5.1 MB |

  - 数据库有几十 MB、又常读长列表的应用，可以 `setup: "pragma cache_size = -16000"`（每个连接最多 16 MB，原来 2 MB）：读列表大约快一倍。

## 文件放在哪里

安卓放在应用自己的文件夹，`ui_android.own_folder()`，在第一个界面出现之前就能问，所以可以直接用在 `provide` 里，例子是 `probes/abilities/cmd/android`。

## 和 `fx` 一起用

`fx.store.Store.Table("app")`（在 `fx_sys`）把设置、缓存、任务队列存进同一个数据库文件的一张表。

几条语句要么都成、要么都不成，中间又不用先看结果的，用 `sql.batch()`：一次交过去，不占着事务等。只有这一种在 Cloudflare 的 D1 上也能用，见 `GUEST_SERVERS.md`。别的 `Database` 实现不用写它，`together` 默认就是开事务、逐条做、提交；自己能一次交一批的才另写。

```blood
let all = sql.batch()
let made = all.returning_one<Id>(sql"insert into notes (text) values ($text) returning id")
all.exec(sql"update counts set n = n + 1")
let said = all.run()?
let id = said.one(made)?
```

`database.Within(t.id())` 让里面的代码加入外面的事务，包括只认识 `Store` 的代码。例如"存笔记"和"记下要发送的任务"要么都成功，要么都不发生：队列用 `prepare` 写下，事务成功后再 `start`。例子见 `FX_PERSISTENCE.md`。

```blood
provide { database_sqlite.Engine, database_sqlite.File(path, database_sqlite.Options {}), fx.store.Store.Table("app") } { app() }
```

## 数据改变时界面跟着变

写数据的代码什么都不用说。数据库在提交成功以后，自己说出哪张表的哪几行变了；模型里写明每条查询用到哪些表，只有用到的查询重跑。例子：`probes/live_notes`。

```blood
provide { database_sqlite.Engine, database.Changes.Board, database_sqlite.TellingFile(path, database_sqlite.Options {}) } { app() }

// 模型里有一个 database.Live。显示什么，就写明它的查询用到什么：
let live = database.Live.new(database.Changes.since(0).upto)
m.live.show("list", [.Table("notes")])       // 任何一行变了都要重跑
m.live.show("note 5", [.Row("notes", 5)])    // 只有这一行；关掉时 m.live.drop("note 5")

// wants：每条查询一个任务，另有一个任务等变化。
[ui_work.Job { key: m.live.key("list"), cmd: Work.List }, ui_work.Job { key: m.live.waits(), cmd: Work.Wait(m.live.seen) }]
// 那个任务在自己的线程里等：
.Wait(since) => .Some(.Changed(database.Changes.wait(since)))
// update：
.Changed(c) => m.live.heard(c)
.Listed(all) => { m.notes = move all; m.live.answered("list") }   // 查询失败也要说 answered，否则它不再重跑
```

- **什么时候说**：语句返回、事务真的提交以后。回滚了、提交失败了（别人占着、磁盘满、外键不过），什么都不说。触发器和外键级联改到的表也说。
- **哪一行**：SQLite 的 `rowid`，有 `integer primary key` 时就是它。
- **整张表都算变了**：`without rowid` 的表；一次提交改了 256 行以上；全文搜索和 R 树的表。
- **全部都算变了**：建表、改表、删表；一次提交改了 64 张以上的表；`exec_script`，只要它提交过东西。
- **会多说，不会少说**：里层的事务回滚、外层提交时，里层改过的行也会说。
- **查询在跑时又变了**：不打断它，等它答完再补跑一次。所以连写一百次也只多跑几次，最后显示的是最新的。
- 列表里没变的行用 `u.unless_same` 跳过。最外层的 `view` 每次都跑。
- 普通的 `File` 和 `Memory` 不记也不说。
- 听不到别的程序对同一个文件的写入。客人（guest）里的应用还没有接。

- 已经用 `answers.Book`（见 `UI.md`）的应用不用 `Live`，收到变化时自己对一下：`if c.touches(.Row("notes", 5)) { m.notes.again(5) }`。`again` 会让正在读的重来，不像 `Live` 那样等它答完；写得很密的表用 `Live`。

**漏写用到的表，界面会一直显示旧数据，不会报错。** 所以给每条查询写一个测试：用 `tells_reads: true` 打开数据库，它会说出查询真正读了哪些表（视图算它底下的表），`forgot` 列出漏写的：

```blood
provide { database_sqlite.Engine, database.Changes.Board, database_sqlite.TellingMemory(database_sqlite.Options { tells_reads: true }) } {
    let _ = work(.List)
    assert m.live.forgot("list", database.Changes.looked_at()).is_empty()
}
```

它只比对表名。写了 `.Row("notes", 5)` 却读了别的行，它查不出来。

**花费**（2026-12-28，Mac，发布版，机器同时在忙别的，取三十轮里最快的一轮）：

| 一万次写入，毫秒 | `File` | `TellingFile` |
|---|---|---|
| 每次写入单独提交 | 102 | 120 |
| 都在一个事务里 | 3.6 | 4.1 |

用 `File` 的应用，加这个功能前后分不出差别（102 和 105，3.6 和 3.6，比几次之间的波动小）。`SQLITE_ENABLE_PREUPDATE_HOOK` 让程序的代码大 2.6 KB，整个功能大 8.5 KB。要重量一次，用 `blood build live_notes.main --release` 再运行。

## 功能

`Database.about()` 回答引擎、版本和支持的功能，应用据此决定，不要按平台判断。

| | `database_sqlite` | `Absent` |
|---|---|---|
| 全文搜索（FTS5；中文用 `tokenize = 'trigram'`，要三个字以上） | 有 | 无 |
| 范围和矩形（R 树） | 有 | 无 |
| JSON、数学函数 | 有 | 无 |
| 读的时候不等写的 | 文件有（WAL），内存无 | |
| 出错的原文 | `Database.why()` | |

实测过的平台：macOS 和 Linux（arm64，测试全过）。iOS、tvOS、watchOS、visionOS 只确认了 C 部分能编译，还没有在设备或模拟器上跑过。安卓（arm64，在模拟器里翻译着跑）：21 个测试全过，`scripts/android.py test data/database_sqlite --there`；应用里也试过，关掉再开数据还在。Windows 没有试。

## 插件

插件编进程序，不能在运行时装载。带插件的包提供它的 C 初始化函数的地址：

```c
#define SQLITE_CORE 1
#include "sqlite-vec.c"
uint64_t my_vec_plugin(void) { return (uint64_t)(uintptr_t)&sqlite3_vec_init; }
```

```blood
database_sqlite.Options { plugins: [database_sqlite.Plugin { run: Vec0.plugin() }] }
```

2026-12-24 用 `sqlite-vec` 0.1.9（向量搜索）原样试过，可用；还没有放进仓库，因为没有应用需要。

## 要注意的

- 语句不是应用自己写的（来自 guest 等），就用 `Options.for_guest()` 打开：碰不到别的文件（`attach`、`vacuum into`）和整个程序共用的设置，一条语句最多跑 30 秒（`query_ms`），一次结果最多 64 MiB（`rows_bytes`）。`Options {}` 没有这些限制。
- 同一个文件不要同时用两个 SQLite 打开，否则其中一个关闭时会放掉另一个的锁。
- 同时只有一个事务。另一个要等，超过 `wait_ms` 就是 `sql.Error.Busy`。同一个线程在事务里又从外面写，也会这样等。
- 程序崩溃不丢已提交的数据；突然断电可能丢最后几次提交，但文件不会坏。不能接受的，用 `setup: "pragma synchronous = full"`，每次提交都等磁盘写完。
  2026-12-28 量的，每次一条、写 1000 次、跑三遍（电脑很忙）：

  | 在哪里 | 不设 | `full` | 再加 `pragma fullfsync = on` |
  |---|---|---|---|
  | Linux 容器，OrbStack 虚拟机的磁盘 | 中位数 0.01 毫秒 | 中位数 1.5 到 2.6 毫秒，平均 2.4 到 4 毫秒 | 没有这一项 |
  | Mac 自带的磁盘 | 中位数 0.01 毫秒 | 中位数 0.07 毫秒 | 中位数 5.4 到 6.4 毫秒，平均 7.7 到 9.1 毫秒 |

  Mac 上 `full` 这么快，是因为 macOS 的 `fsync` 不等磁盘自己的缓存写完；Mac 上要防断电得两句都写。同时只有一个事务，所以这也是每秒能提交几次的上限。真的服务器的磁盘没有量过，也没有真的断过电。
- `query_as`、`query_one` 这些只读。会写又要返回行的语句用 `returning_one`、`returning_opt`、`returning_all`，否则是 `sql.Error.Usage`，内存里的数据库也一样。`explain` 不执行，所以后面跟什么语句都算只读。事务里不管这个。
- 带 `returning` 的语句，如果返回的文本不是 UTF-8，会报 `Decode`，但写入已经生效。
- C 直接读写文件，所以这个包没有申报 `.Fs`；要用它，得写 `allow_ffi: true`。

## 还没有做

- 数据改变时通知客人里的应用；听到别的程序对同一个文件的写入。
