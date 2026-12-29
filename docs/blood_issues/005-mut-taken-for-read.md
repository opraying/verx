# 005 泛型函数的循环里，`mut` 参数被当成只读的

- 类别：拒绝对的代码
- 见过的版本：0.0.25（0.0.23 没有）
- 0.0.25：还在

## 现象

```
[access] rejected cannot_mutate_immutable_borrow: cannot mutate read parameter `b` — change it to `mut` or bind a `.clone()`
```

`b` 已经写了 `mut`。在 `for k in keys` 里先用元素 `k` 调用一个改 `b` 的函数，再改 `b` 的一个元素，就会这样。去掉类型参数（`Plain.show`），或按下标循环（`by_number`），就通过。**0.0.25 新出现的**：0.0.23 通过。

## 最小的例子

`cases/005/c.blood`：

```blood
namespace c

struct E<K> { key: K, shown: bool }
struct B<K> { all: Vec<E<K>> }
fn B.place<K: std.Clone>(mut b: B<K>, k: K) { b.all.push(E { key: k.clone(), shown: false }) }

/// Refused, though `b` is `mut`.
fn B.show<K: std.Clone>(mut b: B<K>, keys: [K]) {
    for k in keys { b.place(k); b.all[0].shown = true }
}
/// Taken: the same by number.
fn B.by_number<K: std.Clone>(mut b: B<K>, keys: [K]) {
    for i in 0..keys.len() { b.place(keys[i]); b.all[0].shown = true }
}

/// Taken: the same without a type parameter.
struct PlainE { key: str, shown: bool }
struct Plain { all: Vec<PlainE> }
fn Plain.place(mut b: Plain, k: str) { b.all.push(PlainE { key: k.clone(), shown: false }) }
fn Plain.show(mut b: Plain, keys: [str]) {
    for k in keys { b.place(k); b.all[0].shown = true }
}
```

## 怎么跑

```sh
scripts/blood_issues.py --show 005
```

它跑的是 `blood check`。

## 应该怎样

应该通过。`ownership-spec.md` 第 1 条：`mut` 参数可以写。不带泛型时编译器也同意。

## 我们怎么办

把循环体拆成函数，按下标循环：`core/answers/book.blood`。
