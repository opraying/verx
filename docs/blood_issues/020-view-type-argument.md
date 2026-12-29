# 020 类型参数推断成 `view T`：`invalid BIR (rule 15)`

- 类别：检查通过，编译或测试拒绝
- 见过的版本：0.0.21
- 0.0.25：没再见到

## 现象

`blood check` 通过，编译时报 `invalid BIR (rule 15)`。写 Windows 绑定时碰到。例子里从字段、`Option`、`Vec<view T>` 拿到的 `view` 都试了，0.0.23 和 0.0.25 都通过。Windows 上没有再试。

## 最小的例子

`cases/020/c.blood`：

```blood
namespace c
trait Interface { fn handle(o: Self) -> u64 }
pub struct Btn { h: u64 }
impl Interface for Btn { fn handle(o: Btn) -> u64 { o.h } }
pub linear struct Owned<T> { priv h: u64, priv of: Option<T> }
pub fn keep<T: Interface>(o: T) -> Owned<T> { Owned { h: Interface.handle(o), of: .None } }
pub fn drop<T>(move o: Owned<T>) -> u64 { let Owned { h, of: _ } = move o; h }
struct Bag { b: Vec<Btn>, one: Option<Btn> }
fn peek(b: Bag) -> view Btn from { b } { b.b[0] }
pub fn go(b: Bag) -> u64 { let n = drop(keep(peek(b))); if b.one is .Some(x) { n += drop(keep(x)) }; let v = b.b.get_view(0); if v is .Some(x) { n += drop(keep(x)) }; let w: Vec<view Btn> = [b.b[0]]; for x in w { n += drop(keep(x)) }; n }
test "views" { assert go(Bag { b: [Btn { h: 2 }], one: .Some(Btn { h: 1 }) }) == 7 }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 020
```

它跑的是 `blood check`、`blood test`。

## 应该怎样

应该通过，或者由 `blood check` 说出来。

## 我们怎么办

写明类型：`win32.keep<Button>(…)`。写明并不坏，不必改掉。
