# 019 里层闭包用外层闭包的参数：`malformed` 或 `UseUninit`

- 类别：检查通过，编译或测试拒绝
- 见过的版本：0.0.19
- 0.0.25：没再见到

## 现象

写 Linux 绑定时碰到，有时报 `malformed`，有时报 `UseUninit`。例子里照那个样子套了三种，0.0.23 和 0.0.25 都通过。原来的代码要在 Linux 上试，没有再试。

## 最小的例子

`cases/019/c.blood`：

```blood
namespace c
@inline fn item<T>(n: u64, make: |u64| -> T) -> Option<T> { if n > 9 { .None } else { .Some(make(n)) } }
fn outer(f: |str, u64| -> Option<str>) -> str { f("a", 1) ?? "" }
@inline fn outer2<T>(f: |str, u64| -> T) -> T { f("a", 1) }
pub fn a() -> str { outer(|this, at| item(at, |n| "$n$this$at")) }
pub fn b() -> Option<str> { outer2(|this, at| item(at, |n| "$n$this$at")) }
pub fn d() -> Option<Vec<str>> { let k: Vec<str> = ["z"]; outer2(|this, at| item(at, |n| { let v = k.clone(); v.push("$n$this$at"); v })) }
test "nested" { assert a() == "1a1"; assert b() == .Some("1a1"); assert d() == .Some(["z", "1a1"]) }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 019
```

它跑的是 `blood check`、`blood test`。

## 应该怎样

应该通过。

## 我们怎么办

中间拆成一个普通函数。`bindings/linux/gio/models.blood` 开头的注释写着；要在 Linux 上去掉它试过才能说好了。
