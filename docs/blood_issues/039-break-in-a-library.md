# 039 编成库的程序里，一个任务出错，外面各层作用域里的任务都被取消

- 类别：工具链和缓存
- 见过的版本：0.0.25
- 0.0.25：还在

## 现象

直接编成程序，任何一处 trap 都结束程序（`_exit(101)`）。编成静态库、由 C 的 `main` 调进去，就不结束：出错的任务停了，它所在的作用域和外面的每一层都被取消，别的线程照常跑。

iPhone 和安卓的应用都是这样编的。对它们就是：正在做的保存被打断，以后交代的保存没有人做，界面还能点，什么也不说。

给每个任务一层自己的作用域没有用，例子里就是这样写的。

## 原因

从源码看：

- `compiler/llvm/ffi/cdylib_embed.blood` 的 `write_cdylib_run_job` 接住线程池里每个任务的 trap，任务的线程留着。
- `std/rt/sync.blood` 的 `scope_meta_publish_trap_chain` 把它记到任务所在的作用域和所有祖先上，并且逐层取消，一直到最外面。
- 次序在 `compiler/llvm/llvm_rt_prelude.blood` 的 `push_trap_catch_ir`：先用 `snprintf` 把说明写进 `blood_last_trap_msg()` 那块内存，再退栈、取消，最后 `_longjmp`。

## 最小的例子

`cases/039/p/p.blood`：

```blood
namespace p

fn saves() needs { std.tasks.Tasks, std.sys.Stdio } { std.sys.Stdio.eprintln(if (try std.tasks.sleep(std.time.millis(500))).is_ok() { "saved" } else { "broken off" }) }
fn reads(all: [u64], n: u64) -> u64 { all[n] }

/// The task that breaks has a scope of its own, which does not help.
fn both(n: u64) needs { std.tasks.Tasks, std.sys.Clock, std.sys.Stdio } {
    scope {
        let a = fork { saves() }
        scope { let b = fork { std.sys.Stdio.eprintln("${reads([1, 2], n)}") }; std.sys.Clock.sleep(std.time.millis(1000)); b.join_ok() }
        a.join_ok()
    }
}

@export("breaks")
pub fn breaks() -> i32 { provide { std.sys.Host, std.tasks.PoolTasks } { both(7) }; 0 }
```

`cases/039/host.c` 调用它；带一个词时，出错的线程在写说明那一刻停住。

## 怎么跑

```sh
scripts/blood_issues.py --show 039
```

要在 Mac 上，用 Xcode 的 `clang`。

## 应该怎样

出错只取消它自己那一层；或者像编成程序时一样结束，并说明原因。

## 我们怎么办

`core/ending`：应用自己的 `snprintf` 认出那条说明（写在那块内存的开头，格式以 `trap: %s in ` 开头），让出错的线程停住，于是什么也没有被取消；等已交代的保存做完，最多 2 秒，再带着原因结束。`ui_uikit.run_with` 和 `ui_android.run_with` 已经接上，应用不用写什么。见 `docs/CRASHES.md`。

不让应用继续跑下去，是因为停住的线程可能拿着锁，别人会一直等。

**这靠的是上面那个次序，换 Blood 版本时两处都要跑**，次序变了它们会错：

- `scripts/blood_issues.py 039`：不再是 `still so`，就是取消变了，或者说明不再写在取消之前；
- `scripts/crashes.sh`：编成库的那一遍，正在做的、后来交代的、自己出错的保存各是怎样结束的。
