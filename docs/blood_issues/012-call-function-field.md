# 012 直接调用字段里的函数：`construct: malformed`

- 类别：报错不对或误导
- 见过的版本：0.0.23、0.0.25
- 0.0.25：还在

## 现象

```
[load] rejected not_built_yet: construct: malformed (c.blood) at c.blood:4:26
```

`(m.look)(1)` 这样写就有。

## 最小的例子

`cases/012/c.blood`：

```blood
namespace c

struct M { look: fn(u64) -> u64 }
fn direct(m: M) -> u64 { (m.look)(1) }
/// Taken.
fn by_name(m: M) -> u64 { let look = m.look; look(1) }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 012
```

它跑的是 `blood check`。

## 应该怎样

应该通过，或者说“先放进一个变量”。`not_built_yet` 表示他们知道还没做，但 `malformed` 说不出是什么没做。

## 我们怎么办

`let look = m.look; look(1)`。
