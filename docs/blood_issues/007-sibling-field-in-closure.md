# 007 改一个字段的同时，闭包不能读旁边的字段

- 类别：拒绝对的代码
- 见过的版本：0.0.23、0.0.25
- 0.0.25：还在

## 现象

```
[access] rejected call_aliases: call mutably borrows `s` while another argument also uses it (borrowed at expr 4) — hoist one argument into a `let` before the call
```

`put(mut s.sizes, |i| s.nodes[i])`：闭包只读 `s.nodes`，却算作用了整个 `s`。直接传 `s.nodes[0]` 就通过。

## 最小的例子

`cases/007/c.blood`：

```blood
namespace c

struct S { nodes: Vec<f64>, sizes: Vec<u64> }
fn put(mut sizes: Vec<u64>, f: |u64| -> f64) -> f64 { sizes.push(1); f(0) }
fn put_value(mut sizes: Vec<u64>, n: f64) -> f64 { sizes.push(1); n }

/// Refused: the closure counts as if it read all of `s`.
fn S.by_closure(mut s: S) -> f64 { put(mut s.sizes, |i| s.nodes[i]) }
/// Taken.
fn S.by_value(mut s: S) -> f64 { put_value(mut s.sizes, s.nodes[0]) }
/// Taken, and the closure reads the same.
fn S.by_view(mut s: S) -> f64 { let nodes = s.nodes.view_of(); put(mut s.sizes, |i| nodes[i]) }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 007
```

它跑的是 `blood check`。

## 应该怎样

应该通过。`ownership-spec.md` 第 4 条：锁住的是那个位置，不是旁边的；第 5 条：`mut` 调用只和它会改的地方冲突。先取一个 `view_of()`，再让闭包读它，编译器就同意，读的是同一个地方。

## 我们怎么办

`ui/engine/host/scene.blood` 的 `lay_out` 用 `std.mem.take` 把 `nodes` 取出来，用完放回去。更简单的是先写 `let nodes = s.nodes.view_of()`（例子里的 `by_view`）；真的代码里没有试。
