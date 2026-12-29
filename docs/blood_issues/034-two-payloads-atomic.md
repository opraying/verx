# 034 枚举值里有两样东西、其中一样带 `Atomic` 时，不能同时取出

- 类别：拒绝对的代码
- 见过的版本：0.0.23、0.0.25
- 0.0.25：还在

## 现象

```
[access] rejected not_copyable: `.clone()` on a type parameter needs `std.Clone` in its bounds (`<T: std.Clone>`); `.copy()` needs a bitwise-copyable value: use `.clone()` for an owner, …
```

代码里没有 `.clone()`，也没有类型参数。`match t { .Run(n, f) => … }` 里 `t` 是自己的（`move` 参数、本地变量或函数刚返回的），两个都起了名字就拒绝。
只给一个起名、另一个写 `_`，就通过；元组同样的两样东西能拆开；把 `Atomic` 换成 `Vec` 也通过。`Mutex` 和 `Atomic` 一样；`let … else`、`is`、带名字的字段都一样。

## 最小的例子

`cases/034/c.blood`：

```blood
namespace c

struct Flag { on: std.sync.Atomic<u64> }
struct Both { n: u64, f: Flag }
enum Two { Run(u64, Flag), Leave }
enum One { Run(Both), Leave }
enum Plain { Run(u64, Vec<u64>), Leave }
fn Flag.get(f: Flag) -> u64 { f.on.load(.Acquire) }

/// Refused: two values are named, and one of them holds an `Atomic`.
fn both(move t: Two) -> u64 { match t { .Run(n, f) => n + f.get(), .Leave => 0 } }
/// Taken: only one is named.
fn second(move t: Two) -> u64 { match t { .Run(_, f) => f.get(), .Leave => 0 } }
/// Taken: a tuple of the same two.
fn pair(move t: (u64, Flag)) -> u64 { let (n, f) = t; n + f.get() }
/// Taken: no `Atomic`.
fn plain(move t: Plain) -> u64 { match t { .Run(n, v) => n + v.len(), .Leave => 0 } }
/// What helps: one struct in the variant.
fn whole(move t: One) -> u64 { match t { .Run(b) => b.n + b.f.get(), .Leave => 0 } }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 034
```

它跑的是 `blood check`。

## 应该怎样

应该通过：`t` 是自己的，两样都可以移出来，和元组一样。

`t` 是**借来的**时，只取一个也拒绝，报同一句话。这多半是有意的：`compiler/own/check/calls.blood` 不许把带 `Atomic` 的东西读成一份副本。但那句话仍然没有说中，该说“这里不能取出带 `Atomic` 的值”。

## 我们怎么办

枚举值里只放一个结构，或者整个不用枚举：`caps/app_updates/trial.blood` 的 `Began` 是结构，`leave` 说是哪一种。借来的时候用结构的字段，不用 `match` 取。
