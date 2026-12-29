# 036 交给 Objective-C 的块里用了外面的 `str`：`invalid BIR: rule 4`

- 类别：检查通过，编译或测试拒绝
- 见过的版本：0.0.25
- 0.0.25：还在

## 现象

```
refused p.a block that holds text: [lower] rejected emit: invalid BIR: rule 4 (dev)
```

`blood check` 说没有问题。没有行号，只有那条测试的名字，块写在它调用的函数里。换成 `let own = what.clone()` 再用 `own`，一样拒绝；块里用的是数就通过。别的类型（`Vec`、结构）没有试。

## 最小的例子

`cases/036/p/p.blood`：

```blood
/// Captures a number: this one is fine.
fn with_number(what: u64) needs { Kit, std.Unsafe } {
    foundation.NsTimer.scheduled_timer_with_time_interval_repeats(9.0, false, foundation.Blocks.of_object({ _ => seen(what) })).release()
}

/// Captures text.
fn with_text(what: str) needs { Kit, std.Unsafe } {
    foundation.NsTimer.scheduled_timer_with_time_interval_repeats(9.0, false, foundation.Blocks.of_object({ _ => seen(what.len()) })).release()
}
```

## 怎么跑

```sh
scripts/blood_issues.py --show 036
```

它跑 `blood check` 和 `blood test`，要 Mac。

## 应该怎样

或者两条都通过，或者 `blood check` 就拒绝，并说是哪一行、哪个值。

## 我们怎么办

块里只用数、`bool` 和 `objc.Ref`。要带文字时先记成一个数，在块里再换回来，见 `hosts/apple/ui_uikit/field_tests.blood` 的 `change`。
