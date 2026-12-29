# 006 闭包改过一个带函数的结构以后，这个结构就算已经移走

- 类别：拒绝对的代码
- 见过的版本：0.0.22、0.0.23、0.0.25
- 0.0.25：还在

## 现象

```
[lower] unsupported ownership: BIR ownership rule UseUninit: reading from an uninitialized or already-moved slot
```

结构里有一个 `fn(…)` 字段。闭包以 `mut` 改它，之后再把它移走，就被拒绝，`blood check` 就会说。字段换成 `str` 就通过。

## 最小的例子

`cases/006/c.blood`：

```blood
namespace c

fn ticks(emit: |i64| -> bool) { let _ = emit(1) }

struct P { f: fn(i64) -> i64, n: i64 }
fn P.feed(mut p: P, x: i64) -> bool { p.n += x; true }
fn P.finish(move p: P) -> i64 { let P { f, n } = move p; f(n) }
fn twice(x: i64) -> i64 { x * 2 }

struct Q { s: str, n: i64 }
fn Q.feed(mut p: Q, x: i64) -> bool { p.n += x; true }
fn Q.finish(move p: Q) -> i64 { let Q { s: _, n } = move p; n }

/// Refused at `p.finish()`.
test "with a function" { let p = P { f: twice, n: 0 }; ticks({ x => p.feed(x) }); assert p.finish() == 2 }
/// Taken.
test "with a text" { let p = Q { s: "", n: 0 }; ticks({ x => p.feed(x) }); assert p.finish() == 1 }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 006
```

它跑的是 `blood check`。

## 应该怎样

应该通过。闭包只是在 `ticks` 里借用了 `p`，借用到调用结束为止（`ownership-spec.md` 第 3、5 条）。换一个字段的类型不该改变结果。

## 我们怎么办

给调用闭包的函数加 `@inline`。`fx/stream/sources.blood` 的 `open` 上面写着，`stream_tests.blood` 的 `ticks` 就是这样；去掉那个 `@inline`，0.0.25 照样拒绝。
