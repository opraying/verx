# fx.queue、fx.pubsub、fx.subscription_ref、fx.fresh

前三个模块都分两种：同一线程用的是普通值，不加锁；跨线程用的建在 `std.sync` 上。本文的例子在 `fx/queue/guide_tests.blood` 和 `fx/fresh/fresh_tests.blood` 里，每次测试都会编译运行。

## 选哪个

| 要做的事 | 同一线程 | 跨线程 |
|---|---|---|
| 一方放，一方取 | `fx.queue.Queue` | 标准库的 `Channel`，加上 `fx.queue` 里的几个函数 |
| 每个订阅者都收到每条消息 | `fx.pubsub.PubSub` | `fx.pubsub.SharedPubSub` |
| 一个值，变了要知道 | `fx.subscription_ref.SubscriptionRef` | `fx.subscription_ref.SharedSubscriptionRef` |

同线程的版本从不等待：没有东西时答 `Wait`，满了就把东西退回来。要等待，就用跨线程的版本。

## 同一线程

```blood
let _ = s.clicks.offer("open")          // Taken、Full { value } 或 Ended { value }
s.progress.set(10)
s.progress.set(20)

// 每一帧
for click in s.clicks.take_up_to(100) { … }
if s.progress.changed(mut s.shown) is .Some(n) { … }   // 只看到 20，看过就不再报
```

- **`Queue`**：`unbounded`、`bounded`（满了退回）、`sliding`（满了丢最旧的）。`end` 和 `fail` 之后，先取完剩下的，再得到结束或失败；`shutdown` 直接清空。
- **`PubSub`**：消息只存一份，所有订阅者都读过才删。`subscribe` 得到一个号码，用完要 `unsubscribe`，不然消息会一直留着。新订阅者可以先收到最近的 `replay` 条，这几条不占容量。
- **`SubscriptionRef`**：观察者只是一个版本号，不用退订。只能看到最新值；每次变化都要的话，用 `PubSub`。

接到流上：

```blood
let s = fx.queue.stream(move q).map(tenfold).group(2)   // 队列归流所有
s.with_source({ mut q => let _ = q.offer(3) })          // 边读边放
s.ready(mut got, 100)

chain.feed_all(p.take_all(me), mut got)                 // PubSub 的一个订阅者喂给 open() 的链
```

## 跨线程

```blood
let state = fx.subscription_ref.shared<i64>(0)
let log = state.changes()      // 现在的值，然后每次变化
let bar = state.latest()       // 读得慢时只剩最新值，适合界面
scope {
    let t = fork { work(state) }
    std.tasks.Task.join_ok(move t)
    let _ = state.end()        // 变化到此为止，读的一方会读到结束
    shown = fx.stream.receive_from<i64>(move bar).map(label).collect()
}
state.release()
```

- **订阅得到的就是一个标准库 `Channel`**，归订阅者所有。用 `receive_from`（等待）或 `poll_from`（不等待）变成流，流用完时自动释放。释放就是退订。
- **慢的订阅者**由订阅时的 `Full` 决定：`Wait` 让发布者等，`Drop` 丢新的，`Slide` 丢旧的。只影响这一个订阅者；但 `Wait` 会拖住发布者。
- **顺序**：所有订阅者看到的消息顺序相同。`SharedSubscriptionRef` 的变化顺序就是修改的顺序，更新不会丢。
- **句柄**：`fork` 可以直接借用；任务活得更久时用 `share` 再拿一个。每个都要 `release`，最后一个释放时结束。
- **`update` 的闭包里不能再用同一个值**，会一直等下去。闭包失败时值不变，锁也会放开。

`Channel` 缺的几个函数：`send_sliding`、`send_dropping`、`send_all`、`send_failure`（发一个失败再关闭，另一头用 `receive(ch).raise()`）、`receive_between`、`receive_all`。

**编译器误判：** `receive_from` 后面接 `map` 这类存函数的步骤时，要在 `scope` 里面读，或者放进另一个函数。同一个函数里、`scope` 之后再读，如果 `fork` 用到了外面的变量，Blood 0.0.22 会报 `UseUninit`。`blood check` 查不出来，`blood test` 才会报。

## 数据变了就重读：`fx.fresh`

对应 Effect 的 `Reactivity`。写的一方说碰了什么，读的一方拿一个序号；序号变了，就该重新读。没有回调，也不用退订。

```blood
fresh.touch("user")              // 这一类都可能变了
fresh.touch_one("user", "1")     // 只有用户 1 变了
fresh.touch_all()                // 全部作废，比如断网之后
fresh.stamp("user")              // 读列表时用
fresh.stamp_one("user", "1")     // 读单个时用
```

**界面里**，把 `Fresh` 放进 model，把序号放进 `wants` 的键。键变了，旧任务停掉，新任务开始：

```blood
ui_work.Job { key: "user:${id}@${m.fresh.stamp_one("user", id)}", cmd: Work.Load(id.clone()) }
```

在 `update` 收到写入成功的消息时 `touch`；失败时不碰。同一轮里碰多次，只重读一次。

**跨线程**，放进 `SharedSubscriptionRef`，读的一方从变化里取序号：

```blood
let shared = fx.subscription_ref.shared<fx.fresh.Fresh>(fx.fresh.new())
fx.stream.receive_from(shared.changes()).map(posts).changes()    // posts：fn(move f) { f.stamp("post") }
```

- 序号只在这个 `Fresh` 和它的副本里有意义，不要存到磁盘，也不要用作 `fx.persist` 的键。
- 每个 `touch_one` 过的 id 会记到下一次 `touch` 同名为止。
- Effect 让 `{ users: [1] }` 失效时，只读 `{ users: [2] }` 的查询也会重跑；这里不会。

## 几个人共用一份：`fx.loader` 和 `fx.rc_map`

| 要共用的 | 用什么 |
|---|---|
| 可以复制的数据，跨线程 | `fx.loader.Loader`：有就给，没有就读一次，同时要的人等同一次读取 |
| 要关闭的东西，一个键一份，大家一起用 | `fx.rc_map`（对应 Effect 的 `RcMap`） |
| 要关闭的东西，一个键几份，一次只给一个人用 | 标准的 `pool` 包 |

**`Loader.try_get_together`** 把不同线程在很短时间内要的不同键合成一次读取，对应 Effect 的 `RequestResolver`。适合"查一个和查一百个一样快"的来源，比如数据库：

```blood
users.try_get_together(id, |ids: [i64]| -> Result<Vec<(i64, User)>, DbError> { find_users(ids) })?
```

第一个来的人等 2 毫秒（可改），收齐后替大家读；满 100 个（可改）就立刻读。他中途被取消时，其他人会自己重新读。同一个线程里已经知道要哪些键时，直接用 `try_get_all`。

**`RcMap`**（同一线程）不会自己关东西：该关的会作为返回值还给你，资源标了 `linear` 时忘记关会编译不过。

```blood
let lease = m.get_or(path, open)?          // Option：None 是满了
m.with(lease, { f => f.size() })
match m.give_back(move lease, now) { .Some(f) => close(move f), .None => () }
for f in m.expire(now) { .. }              // 到期的；m.wakes() 说下次什么时候来
```

**`SharedRcMap`**（跨线程）在一次调用里借出、使用、归还，不会忘记还：

```blood
let r = dbs.try_use(path, open, close, |db: Db| -> i64 { count(db) })?
```

- 同一个键只打开一次，后来的人等着；打开失败时，等着的人各自再试。
- 没有专门的线程看时间：到期的由下一个来用的人关掉，也可以自己调用 `expire`。
- 标了 `linear` 的类型不能跨线程共用；含有 `Channel` 这类部件的普通 struct 可以。
- 没有容量上限；要限制个数，用标准库的 `Semaphore`。

## 和 Effect 不同的地方

- 同线程没有挂起，所以 Effect 的 `bounded` 和 `dropping` 在这里是同一个。
- 任务被取消时，正在等 `Channel` 的 `recv` 会在约 10 毫秒内返回，结果和 Channel 关闭了一样，但 Channel 其实还开着。这是标准库的行为（0.0.22）。
- `takeN(n)` 写成 `take_between(n, n)`。
- `SharedPubSub` 订阅者的容量不会小于 `replay`，而且重放的消息占容量。
- 没有 `awaitShutdown` 和容量为 0 时的直接交接。

## `fx.lock`

跨线程的两个模块内部用它。标准库的 `Mutex` 把值借给闭包，但在泛型代码里，闭包只要调用别的函数，Blood 0.0.22 大多会拒绝编译（`block_expand`）。`fx.lock` 改成把值取出来、再放回去。普通代码请用 `Mutex`，它能发现同一线程重复加锁。

被取消的任务也能等到锁，所以可以在停下之前收拾好自己留下的东西。

## 速度

开发机负载很高时测的，只作参考。`Queue` 每项约 3 纳秒，同样的操作用 `Channel` 约 37 纳秒。`PubSub` 有两个订阅者时每条约 11 纳秒，`SharedPubSub` 约 320 纳秒。
