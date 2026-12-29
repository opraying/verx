# 021 `blood check` 会拒绝的代码，`blood test` 一直编译下去

- 类别：不结束或吃内存
- 见过的版本：0.0.23
- 0.0.25：又见到，2026-12-28 在 `ui_host` 上两次，小的例子仍然马上结束

## 现象

`ui_host` 里有两个错：闭包读了正在改的东西（`call_aliases`），又在没有 `Eq` 的枚举上用 `==`。`blood test` 编译了 14 分钟还不结束，也不报错，`blood check` 十几秒就说出原因。

在 0.0.25 上把两个错都放回 `ui/engine/host/scene.blood`，`blood test ui/engine/host` 正常结束，说出拒绝的理由（116 秒，其中 32 秒在排队）。小的例子两版都马上结束。

2026-12-28 又有两次，都是 `blood test ui/engine/host`，当时 `turns.blood` 和它的测试里有被拒的定义：
- 八个：`view_escapes`、`untyped_literal`、`dot_call`、`unsupported_type`。十分钟没有结束，占 132% CPU 和 1.4 GB；取样看，编译器一直在自己的存储里读。
- 两个，都是 `Map.get` 的 `unhandled_failure`。240 秒后停掉。

两次 `blood check` 都说出了原因。同一天别的拒绝（一个 `untyped_literal`、一个 `dot_call`）`blood test` 几秒就报了，差别在哪没有查。

## 最小的例子

`cases/021/c.blood`：

```blood
namespace c

pub enum Kind { A, B(str), D { n: i64 } }
pub struct N { kind: Kind, w: f64 }
pub struct S { nodes: Vec<N>, sizes: Vec<u64> }
fn put(mut sizes: Vec<u64>, f: |u64| -> f64) -> f64 { sizes.push(1); f(0) }
/// Two mistakes: `s` is changed and read by one call, and `Kind` has no `Eq`.
fn S.measure(mut s: S) -> f64 { put(mut s.sizes, |i| if s.nodes[i].kind == .A { s.nodes[i].w } else { 1.0 }) }

test "measure" { let s = S { nodes: [N { kind: .A, w: 2.0 }], sizes: [] }; assert s.measure() == 2.0 }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 021
```

它跑的是 `blood test`。

## 应该怎样

应该像 `blood check` 一样说出错误。

## 我们怎么办

先 `blood check`。这个习惯留着：它更快，说得也更清楚。
