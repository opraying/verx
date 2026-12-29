# 001 循环里 `fork` 以后，外面传进来的闭包参数不能再用

- 类别：检查通过，编译或测试拒绝
- 见过的版本：0.0.22、0.0.23、0.0.25
- 0.0.25：还在

## 现象

`blood check` 通过，`blood test` 和 `blood build` 拒绝：

```
[lower] unsupported ownership: BIR ownership rule UseUninit: reading from an uninitialized or already-moved slot
```

要三样一起才会这样：`fork` 在循环里，函数有一个闭包参数，`scope` 以后又用到这个参数。`fork` 里用不用它都一样（例子里的 `beside`）。不在循环里只 `fork` 一次就通过（`once`），普通的变量在后面用也没事。

以前记成两条：“循环里 `fork` 一个带闭包参数的泛型函数”和“长函数里就地写 `scope`”。把 `field_host` 的 `crowd` 写回原处再编译，被拒绝的正是后面用到的闭包参数，所以是同一个问题。

## 最小的例子

`cases/001/c.blood`：

```blood
namespace c

fn work(f: |u64| -> str from {}) -> u64 { f(1).len() }

/// The forks borrow `f`, and it is called after them.
fn many(f: |u64| -> str from {}) -> str needs { std.tasks.Tasks } {
    scope { for i in 0..2 { let t = fork { work(f) }; std.tasks.Task.cancel(move t) } }
    f(3)
}
/// The forks have nothing to do with `f`.
fn beside(f: |u64| -> str from {}) -> str needs { std.tasks.Tasks } {
    scope { for i in 0..2 { let t = fork { 1u64 }; std.tasks.Task.cancel(move t) } }
    f(3)
}
/// One fork, not in a loop, is taken.
fn once(f: |u64| -> str from {}) -> str needs { std.tasks.Tasks } {
    scope { let t = fork { work(f) }; std.tasks.Task.cancel(move t) }
    f(3)
}

test "one fork" { provide { std.tasks.PoolTasks } { assert once(|i| "$i") == "3" } }
test "forks that borrow it" { provide { std.tasks.PoolTasks } { assert many(|i| "$i") == "3" } }
test "forks beside it" { provide { std.tasks.PoolTasks } { assert beside(|i| "$i") == "3" } }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 001
```

它跑的是 `blood check`、`blood test`。

## 应该怎样

应该通过。`scope` 结束时任务都已经收回（`blood-src/docs/guide/concurrency.md`：`scope` joins on exit），`fork` 只是借用 `f`，借用到那里就完了（`docs/features/ownership-spec.md` 第 3 条）。就算要拒绝，也该由 `blood check` 说出来。

## 我们怎么办

- 不用循环，用递归，一层一个任务：`server/ui/server.blood` 的 `open`，`fx/stream/tasks.blood` 的 `crew`。
- 把 `scope` 拆成一个没有闭包参数的函数：`e2e/field/host/suite.blood` 的 `crowd`。
- 闭包参数在 `scope` 里就要调用时，给函数加 `@inline`：`e2e/field/host/server.blood` 的 `with_server`。旧的记录说 `ui_server` 那里加 `@inline`、在外面再包一层闭包都没有用。
