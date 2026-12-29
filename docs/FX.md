# fx：我们的常用标准库

照 Effect 的思路，在 Blood 自带的 `std` 上补充常用能力。`std` 已有的不重做，类型也直接用 `std` 的（`Timestamp`、`Duration`、`Channel`、`json.Value` 等），所以两边可以混用。

## 两个包，同一套名字

| 包 | 权限 | 内容 |
|---|---|---|
| `fx` | 无（`caps: []`），任何包都能依赖 | `fx.schema` `fx.stream` `fx.queue` `fx.pubsub` `fx.subscription_ref` `fx.deferred` `fx.loader` `fx.rc_map` `fx.fresh` `fx.history` `fx.lock` `fx.duration` `fx.store` `fx.persist` `fx.jobs` |
| `fx_sys` | `.Clock` `.Fs` | 时区和日历（`fx.datetime.Zone`）、`fx.cron`、按日程的流（`paced` `on_schedule` `retry` `repeat`）、`Store.Database`、`Store.Table`（存进应用自己的数据库） |

分开是因为 Blood 自带的 `time`、`schedule`、`kv` 三个包要求权限，而权限会传给每一个依赖者。界面和核心包只用 `fx`。

说明：`FX_SCHEMA.md`、`FX_STREAM.md`、`FX_QUEUE.md`、`FX_TIME.md`、`FX_PERSISTENCE.md`、`FX_HISTORY.md`。

## 和界面框架一起用

`probes/fx_notes` 是一个可以运行的小例子（`blood test probes/fx_notes`）：

- 数据用 `fx.schema` 定规则，用 `fx.store` 保存。
- 写完一条就 `fresh.touch("notes")`；`wants` 里任务的 key 带着 `fresh.stamp("notes")`，于是列表自动重读。
- 后台任务里用 `fx.loader` 共享结果；任务不再需要时，`fx` 里的等待都会随之停下。
- 分享一条笔记是往 `fx.jobs` 的队列里放一个任务：没有网络会一直重试，程序中途关掉，下次启动接着发。`wants` 里始终有一个等待发送的任务，它的 key 只在收到结果后才变，这样新放进来的任务不会打断正在发送的那个。
- 正在写的笔记是一个 `fx.history`：能撤销重做，停手一秒后自动保存。
- 存在哪里、怎么发送、用什么线程、什么时钟，都由启动它的一方提供，测试里换成内存和虚拟时间。

## 和标准库互通

- 只有 `std.Json` 的类型放进 schema：`fx.schema.ByStd<T>`。有 schema 的类型交给 `std.json`：`fx.schema.BySchema<T>`。一个类型也可以两个都派生。
- 跨线程的订阅得到的就是 `std.sync.Channel`；`into_channel` 和 `receive` 在流与 Channel 之间转换；`iter` 接受任何 `std.Iter`。

## 平台

规则：**纯数据的部分直接用 `std` 和 `fx`；碰到外界的（时间、文件、线程、网络）只写在 `needs` 里，由平台入口用 `provide` 给出。** `std` 的这些能力本来就是可以替换的服务，不必再包一层。

2026-12-24 实测（Blood 0.0.22）：

| 平台 | 结果 |
|---|---|
| wasm32-unknown-unknown，在 Node 里运行 | `schema`、同线程的流、`ready_at`、`fresh`、内存 `Store`、`Zone.utc` 和 cron 计算、`SharedSubscriptionRef` 都能用，模块不需要宿主提供任何函数 |
| 同上，提供真实时钟和线程层 | 要宿主提供时钟和文件函数才能链接。`fork` 在原地依次执行；`sleep` 不等待就返回；`ui_work.Line.serve` 会一直挂住；文件不能用 |
| iOS arm64 | 编译成静态库成功，没有在设备上运行 |
| Linux、Android | 没有验证：这台机器缺 `llvm-ar` 和 Android NDK |

各平台的并发：

- macOS、iOS、Linux、Android、Windows 有真正的线程：`fork` 用 `std.tasks.PoolTasks`，等待会让线程睡着。
- Web 上只有一个线程，而且不能等待。模型、视图、`wants` 都不用改，但执行后台任务的那一层要换：由浏览器的事件循环发起异步请求，完成后把结果作为消息送回来。这一层还没有写。
- 测试用 `Tasks.Deterministic` 和 `SimClock`：线程交错由种子决定，时间是虚拟的。
