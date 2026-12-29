# 018 `objc` 的块带了一个 `view`，报错说的却是存起来的闭包

- 类别：报错不对或误导
- 见过的版本：0.0.23、0.0.25
- 0.0.25：还在

## 现象

```
[lower] unsupported closure: a closure or function can be stored or returned only as a `fn(T) -> R`, and only if it captures nothing: … If it moves a captured value, let it move a `.clone()`, …
```

闭包就写在调用里，没有存起来，也可以带变量。错在它带的 `it` 是 `p.get()` 得来的 `view`。提示的 `.clone()` 也没有用：克隆一个 `view` 得到的还是 `view`。换成 `.to_owned()` 就通过。

以前记的是“不能写在 `.Some(…)` 里或作为 `if` 的值”。那不是原因：不带 `view` 时这样写通过，带了 `view` 时单独写一行也被拒绝。

## 最小的例子

`cases/018/p/c.blood`：

```blood
namespace c

extern service Blocks {
    @objc_block("repeatable")
    fn of(f: |objc.Ref| -> ()) -> objc.ObjcBlock<fn(objc.Ref) -> ()>
}
struct Panel { it: u64 }
fn Panel.get(p: Panel) -> view u64 { p.it }
fn told(n: u64) {}

/// Refused at the closure. `it` is a view of `p`.
fn of_a_view(p: Panel) needs { Blocks, objc.BlockSys } {
    let it = p.get()
    let b = Blocks.of({ r => told(it) })
    provide { objc.DarwinBlockRuntime } { objc.block_release(move b) }
}
/// Taken.
fn of_a_copy(p: Panel) needs { Blocks, objc.BlockSys } {
    let it = p.get().to_owned()
    let b = Blocks.of({ r => told(it) })
    provide { objc.DarwinBlockRuntime } { objc.block_release(move b) }
}
```

## 怎么跑

```sh
scripts/blood_issues.py --show 018
```

它跑的是 `blood check p`。

## 应该怎样

拒绝有道理：块比 `view` 活得久。但应该说“`it` 是一个 `view`，写 `.to_owned()`”。

## 我们怎么办

`hosts/apple/file_panel_uikit/file_panel_uikit.blood` 的 `later` 是一个以对象为参数的函数，参数不是 `view`，所以通过。真的代码里没有试过 `.to_owned()`；就地写 `.Some(…)` 在 0.0.25 上仍被拒绝。
