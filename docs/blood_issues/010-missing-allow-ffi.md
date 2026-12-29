# 010 漏写 `allow_ffi` 的包通过，被它用的包却被拒绝

- 类别：报错不对或误导
- 见过的版本：0.0.23、0.0.25
- 0.0.25：还在

## 现象

`top` 用 `mid`，`mid` 用带 C 的 `kern`。`top` 的 `Dep { name: "mid" }` 漏了 `allow_ffi: true`。`blood check top` 通过，全部一起检查或检查 `mid` 时：

```
[check] rejected service_wiring: cannot provide `kern.Abs`: package does not declare capability `.Ffi` (mid.mid) at mid/mid.blood:5:14
```

`mid` 没有错。提示里有一句 “with `allow_ffi: true` on every `Dep` that leads to this package”，但不说是哪一个包。

## 最小的例子

三个小包 `kern`、`mid`、`top`。

## 怎么跑

```sh
scripts/blood_issues.py --show 010
```

它跑的是 `blood check top`、`blood check mid`。

## 应该怎样

应该在 `top/package.blood` 上报错。`docs/guide/ffi.md`：间接用到 C 的也要写 `allow_ffi`。一个包对不对，不该看谁用它。

## 我们怎么办

每一处都写。我们碰到时是 `guest_updates` 的测试被拒绝，漏写的是用它的包。
