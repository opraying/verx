# 037 函数在自己交出去的闭包里调用自己：`bad_callback`

- 类别：检查通过，编译或测试拒绝
- 见过的版本：0.0.25
- 0.0.25：还在

## 现象

```
[solve] unsupported link: bad_callback (c:c.down) (in c.blood:5:1)
```

`blood check` 说没有问题，`blood test` 和 `blood build` 才拒绝。指的是函数开头，不是闭包那一行。画树的界面常这样写：一个块里有块，里面的画在折叠框的闭包里。

## 最小的例子

`cases/037/c.blood`：

```blood
fn once(body: || -> ()) { body() }

/// Calls itself in a closure that it hands on.
fn down(deep: u64) { if deep > 0 { once({ => down(deep - 1) }) } }

/// The same through another function: this one is fine.
fn steps(deep: u64) { if deep > 0 { once({ => again(deep - 1) }) } }
fn again(deep: u64) { steps(deep) }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 037
```

它跑 `blood check`，再把两条测试各跑一次。

## 应该怎样

通过：经过另一个函数就行，可见这样的递归是做得到的。或者 `blood check` 就拒绝，并指出闭包那一行。

## 我们怎么办

闭包里调用另一个函数，由它再调用自己，见 `ui/kit/menu.blood` 的 `deeper`。
