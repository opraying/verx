# 038 编成库的程序里，任务等着时每 20 ms 醒一次

- 类别：工具链和缓存
- 见过的版本：0.0.25
- 0.0.25：还在

## 现象

两个任务各等一个标志，什么事也没有。直接编成程序，每秒醒 2 次（运行时自己的）；编成静态库、由 C 的 `main` 调进去，每秒醒 90 多次。iPhone 和安卓的应用都是这样编的，所以只要有一个任务常驻，手机就歇不下来。

没有报错，要从外面数才看得到：Mac 上读 `proc_pid_rusage`，或者像例子那样读 `getrusage`。

| 怎么等 | 编成程序，每秒 | 编成库，每秒 |
|---|---|---|
| `WaitFlag.wait_cancel`、`Channel.recv`，两个任务 | 2 | 90 到 94 |
| `WaitFlag.wait_timeout`、`std.tasks.sleep`、`CancelToken.wait` 和 `wait_timeout`，两个任务 | 2 | 2 |
| `Semaphore.acquire`，两个任务 | 40 | 40 |

安卓也一样：模拟器上的画廊静止 60 秒，每秒 48 次，照下面改了以后 0.25 次，空应用 0.22 次。

## 原因

从源码看：

- `std/tasks.blood` 的 `park_cancel_inner` 和 `std/sync/wait_flag.blood`：在 `@export` 的函数底下（`TLS_EXPORT_DEPTH` 不是 0），可以取消的等待不登记到作用域上，改成每 20 ms 醒来看一次。出错时会跳过那一层的 `defer`，登记了没有人去掉。
- `compiler/llvm/ffi/cdylib_embed.blood` 的 `write_cdylib_run_job`：编成库时，线程池的每一个任务都先进这样一层，好接住它的错误。所以这和任务从哪里开始无关，换一条线程也没有用。
- 可是 `CancelToken.wait` 在同样的地方照常登记，出错时由 `std.rt.cancel_wait_unwind` 去掉。所以另外几个也做得到。

## 最小的例子

`cases/038/p/p.blood`：

```blood
namespace p

fn told(f: std.sync.WaitFlag) { let _ = f.wait_cancel(.None) }
fn hears() needs { std.tasks.Tasks } { scope { std.tasks.scope_token().wait() } }

/// Two tasks with nothing to do for four seconds. `which` 0: they wait for a flag and for a cancel, 1: for a cancel alone.
fn waits(which: i32) needs { std.tasks.Tasks, std.sys.Clock } {
    let flag = std.sync.WaitFlag.new()
    scope {
        let a = fork { if which == 0 { told(flag) } else { hears() } }
        let b = fork { if which == 0 { told(flag) } else { hears() } }
        std.sys.Clock.sleep(std.time.millis(4000))
        flag.notify_all()
        std.tasks.Task.cancel(move a)
        std.tasks.Task.cancel(move b)
    }
}

@export("waits_for")
pub fn waits_for(which: i32) -> i32 { provide { std.sys.Host, std.tasks.PoolTasks } { waits(which) }; 0 }
```

`cases/038/host.c` 在另一条线程上调用它，数两秒里醒了几次。

## 怎么跑

```sh
scripts/blood_issues.py --show 038
```

要在 Mac 上，用 Xcode 的 `clang`。

## 应该怎样

和编成程序时一样，只在有人叫时醒。

## 我们怎么办

常驻的任务不用 `recv` 和 `wait_cancel`：

- 等频道的用 `waits.Bell` 和 `waits.next`（`core/waits`），发的人按一下铃；取消由旁边一个任务用 `CancelToken.wait` 听。见 `ui/engine/work/work.blood` 的 `serve`、`guest/ui_host/shelf.blood`。
- 只等取消的直接用 `std.tasks.scope_token().wait()`，见 `ui/web_pictures` 的 `serve`。

两处要当心：

- `std.tasks.Task.cancel` 取消的是那个任务所在的整个作用域，所以听取消的任务和干活的任务要分在两层 `scope` 里，不然收尾时正在保存的也被打断。
- 编成库时，任务出错以后别的任务照常跑，它自己的 `defer` 不执行。完全不听取消的等待，这时没有人叫醒，结束时会卡住；所以 `Stop.listens` 每 10 秒仍看一次。

还没有改的：`data/database/changes.blood` 的 `Changes.wait`，和工作里说了一句、等应用收下的 `Line.say`（很快就完）。短暂的等待不值得改。
