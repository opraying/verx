# fx.stream：流与收集

`fx.stream` 在标准库之上补充 Effect 里 Stream、Channel、Sink 的能力。代码在 `fx/stream/`，本文的例子在 `guide_tests.blood` 里，每次测试都会编译运行。

## 和标准库的分工

| 场景 | 用什么 | 说明 |
|---|---|---|
| 同一线程内（默认） | `fx.stream` | 不开任务，不加锁，有终点来取才运行 |
| 同一进程，跨线程 | `std.sync.Channel` + `fx.stream` | Channel 原样使用，两头接流；`par_each` 和 `gather` 代为开任务 |
| 跨进程 | 文件、管道、套接字 | 读写放在来源函数或终点里 |

同一线程的队列、发布订阅和可观察的值见 `FX_QUEUE.md`。

标准库的 `Channel` 是线程间的队列，相当于 Effect 的 `Queue`；它的 `Sink` 是写入端，相当于 `Enqueue`。和 Effect 的 Channel、Sink 只是重名。

## 组成

| Effect | 这里 |
|---|---|
| `Stream<A, E, R>` | `Stream<S, P, A, B, X>`：来源 S、变换链 P、来源的项 A、产出的项 B、失败 X |
| `Channel`（上游到下游的变换） | `trait Pipe`，以及没有来源的流 `open()` |
| `Pull` | `Stream.pull`，答案是 `Step`：`Item`、`Wait`、`End`、`Failed` |
| `Sink<A, In, L, E, R>` | `Sink<K, A, R>` |
| 服务 `R` | 不在类型里：读写写在来源函数和 `each` 的闭包里，由函数的 `needs` 说明 |

## 用法

拉：从来源一路取到结果。

```blood
fx.stream.items(pieces)
    .decode_utf8()
    .lines()
    .may_fail(fx.stream.failure<BadLine>())
    .try_map(price)
    .filter_with(limit, cheap)
    .try_run(fx.stream.fold<i64, i64>(0, sum))?
```

推：来源是普通函数，自己读写，逐项交给链。

```blood
let p = open<i64, std.tasks.NoError>().map(twice).group(2)
defer p.close()                      // 或者用 p.finish(mut got) 取出最后没满的一组
ticks(5, { x => p.feed(x, mut got) })?   // ticks 有自己的 needs 和 fails
```

界面：每一轮取走现有的，不等待。

```blood
let progress = fx.stream.poll<i64>(ch).changes().map(label)
progress.ready(mut shown, 100)       // Wait：现在没有了；End：结束了
```

跨线程：一头 `into_channel(ch)`，另一头 `receive(ch)`。最后一个读取端停下时 Channel 会关闭，写的一方随之停止。Channel 关闭时不能带错误，所以会失败的流先 `to_results()`，另一头再 `raise()`。

## 时间

时间是传进来的数据：流自己不读时钟。所以同一个 `debounce`，界面每帧问一次、线程睡着等、测试里自己编时间，都能用。

界面：事件用 `put` 放进最前面的队列，每帧用 `ready_at` 取，`t.wakes()` 说最迟什么时候要再来一次。

```blood
let typed = fx.queue.stream<str, std.tasks.NoError>(fx.queue.unbounded<str, std.tasks.NoError>())
    .debounce(std.time.millis(300))
    .changes()
    .map(asked)
let _ = typed.put("blood")                  // 按键时
let t = fx.stream.at(now)                   // 每帧
typed.ready_at(mut t, mut asks, 10)         // 然后看 t.wakes()
```

线程里：用 `live_` 开头的终点，它们 `needs { std.sys.Clock, std.tasks.Tasks }`，没事做时会睡着，来了数据或到了时间才醒。所在的 `scope` 被取消时，它们关闭来源并以 `std.tasks.Cancelled` 失败，所以 `ui_work` 里不再需要的工作会真正停下。`live_each` 的闭包有自己的失败，因此它把取消放在返回的 `Result` 里。

```blood
fx.stream.receive<str>(lines)
    .group_within(100, std.time.seconds(1))
    .live_each({ move batch => .. })?
```

- 日程用 Blood 自己的 `schedule` 包（`exponential`、`spaced`、`recurs`、`jittered` 等），没有另写一套。用到它的 `paced` `on_schedule` `retry` `repeat` 在 `fx_sys` 包里，因为 `schedule` 要求时钟权限；`tick` 不用它。
- 用了时间的流没有 `collect`、`each`、`ready`，编译时就拒绝；用 `live_` 终点或 `ready_at`。
- `retry` 和 `repeat` 要重新造流，所以接收一个造流的函数：`retry(日程, 参数, { move with, n => .. })`。成功给出一项后，日程从头算起。带读写的整段操作请用 `schedule.retry` 包住。
- `merge`、`zip_latest`、`switch_map`、`halt_when` 两边都在等 Channel 时，第二个 Channel 每 4 毫秒看一次。嫌慢就让两边发进同一个 Channel。
- 测试时提供 `std.tasks.SimClock` 和 `std.tasks.Tasks.Deterministic`：时间是虚拟的，等待立刻结束，线程的交错由种子决定。

## 任务

```blood
fx.stream.items(pages).par_each(4, |move n: i64| -> Result<Page, Bad> { fetch(n) }, |move r: Result<Page, Bad>| { .. })
```

- `par_each(limit, work, done)`：最多 `limit` 个 `work` 在别的线程同时跑，`done` 在当前线程按原来的顺序收结果。最后加 `false` 则先完成的先给。相当于 Effect 的 `mapEffect` 加并发数。
- `gather(senders, cap, send, read)`：几个线程往一个 Channel 里发，当前线程读。一个发送者就是 Effect 的 `buffer`，多个就是并行的 `merge`。读的一方提前停下，发送者也会停。
- `broadcast(readers, cap, read)`：每一项都发给 `readers` 个线程，流在当前线程运行。慢的读者会拖住别人；提前返回的不会；全都返回后，流就停下。读者中途进出的，用 `fx.pubsub` 的 `SharedPubSub`，见 `FX_QUEUE.md`。
- 这三个都要 `needs { std.tasks.Tasks }`。只有一个线程可用时（包括测试层 `Tasks.Deterministic`），改为依次执行，结果一样。

## 规则

- **必须用完**：流和 Sink 是 `linear`，忘记运行或关闭会编译不过。终点都会关闭来源，中途失败也一样。
- **两套终点**：不会失败的流用 `collect`、`run`、`each`；会失败的用 `try_collect`、`try_run`、`try_each`，结果是 `Result`。
- **`Wait` 不会被误当成结束**：`poll` 和 `open` 的流没有 `collect` 这类终点，编译时就拒绝；用 `ready` 或 `feed`。
- **`each` 的闭包可以失败**：它的失败直接成为所在函数的失败，后面不写 `?`。

## 已有的

- 来源：`items` `iter` `unfold` `broken` `receive` `poll` `receive_from` `poll_from`（后两个用完会释放 Channel） `open` `from_source` `empty`；和时间有关的 `tick`，以及 `fx_sys` 里的 `on_schedule` `retry` `repeat`；还有 `fx.queue.stream`
- 变换：`map` `map_with` `try_map` `filter` `filter_with` `filter_map` `map_state` `take` `take_while` `take_through` `drop` `drop_while` `with_index` `group` `sliding` `changes` `flatten` `intersperse` `decode_utf8` `lines`；`scan` `with_previous` `take_right` `drop_right` `split`（在满足条件的项处切开） `group_adjacent`（相邻的同键项合成一组） `transduce`（反复运行一个 Sink） `read_as(json<T>())`（每行一个 JSON，按 schema 读）
- 时间：`debounce` `throttle`（多的等一等） `throttle_drop`（多的丢掉） `throttle_by`（按大小算） `group_within` `timeout` `timeout_or`；`fx_sys` 里还有 `paced(流, 日程)`，它是函数，不能用点来调用
- 合并：`switch_map` `halt_when` `zip_latest` `concat` `zip` `interleave`（严格轮流） `merge` `flat_map` `or_else` `map_error` `may_fail` `to_results` `raise`
- Sink：`to_list` `first_items` `count` `fold` `fold_while` `first` `last` `find` `some` `every` `join`，以及 `map` `beside` `from_taker`
- 终点：`run` `collect` `count` `each` `into_channel`，对应的 `try_` 版本（`count` 对应 `try_drain`），`ready` `feed` `feed_all` `finish` `with_source` `pull` `close`；带时钟的 `live_each` `live_run` `live_collect` `live_into_channel` 及其 `try_` 版本；`ready_at` `pull_at` `put` `put_end`；`par_each` `try_par_each` `gather` `broadcast` `try_broadcast`

## 还没有的

- `groupBy`：每个键一条流。这里的流是要用完的值，不能一边产出一边交给别人；相邻的用 `group_adjacent`，按键汇总用 `fold` 加 `Map`，分给线程用 `par_each`。
- `aggregateWithin`：带时间的 `transduce`。按个数和时间分批用 `group_within`。
- `share`：几个读者共用一个来源，最后一个走了就停。读者固定时用 `broadcast`，否则自己用 `SharedPubSub` 接。

## 取消

在被取消的 `scope` 里，标准库 `Channel` 的 `recv` 不再等待，而是像 Channel 关闭了一样返回（0.0.22 实测）。所以 `receive` 的流这时会像正常结束那样结束，用 `collect` 得到的可能只是一部分。需要分清的，用 `live_` 终点：它们会以 `Cancelled` 失败。

## Blood 的限制

在 0.0.22 上逐条重测过，都还在。

- 带捕获的闭包不能存起来，所以 `map({ x => x * k })` 不行，用 `map_with(k, f)`。
- trait 里的函数不能写 `needs`，所以变换链中间不能读写。
- 函数要返回一条链时，必须写出完整的类型。多数时候让函数返回结果，或者把链写在使用的地方。
- 给 `feed` 喂数据的函数要标 `@inline`，否则编译器会把存了函数的链误判成已移走（`UseUninit`）。

- 在循环里写 `fork`，之后再用闭包参数或存了函数的值，会被误判成已移走。`tasks.blood` 因此每层只 `fork` 一次，再递归。这类错误 `blood check` 不报，`blood test` 才报。

## 速度

开发机负载较高时测的，只作参考：`map` 加 `filter` 每项约 16 纳秒，手写循环不到 1 纳秒；经过 Channel 每项约 67 纳秒，直接收发约 52 纳秒。密集计算请写循环。

80 项、每项睡 5 毫秒，`par_each` 开 8 个约 70 毫秒做完（依次做要 400 毫秒）。它每项的开销在未优化时约 2 微秒，太小的活不值得分出去。
