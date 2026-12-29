# 009 函数里提供一个层，报错说错了要持有的服务

- 类别：报错不对或误导
- 见过的版本：0.0.22、0.0.23、0.0.25
- 0.0.25：还在

## 现象

```
[access] rejected service_wiring: cannot provide layer `c.Store.OnDisk` in a non-entry function without holding its service: declare `needs { c.Store }` on this function
```

层 `Store.OnDisk` 需要 `std.sys.Fs`。函数写上 `needs { std.sys.Fs }` 就通过，哪怕外面套着 `MemFs`。

## 最小的例子

`cases/009/c.blood`：

```blood
namespace c

pub service Store { fn get() -> str }
layer Store.OnDisk(at: str): Store needs { std.sys.Fs } { fn get() -> str { std.sys.Fs.read_text(at) ?? "none" } }

/// Refused. The message wants `needs { c.Store }`.
fn wrong() -> str { provide { std.sys.MemFs } { provide { Store.OnDisk("a") } { Store.get() } } }
/// What helps is the service that the layer needs.
fn right() -> str needs { std.sys.Fs } { provide { std.sys.MemFs } { provide { Store.OnDisk("a") } { Store.get() } } }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 009
```

它跑的是 `blood check`。

## 应该怎样

拒绝是有意的：`skills/blood/references/language.md` 说 “helpers need authority for the host services they provide (`service_wiring`)”。所以该说的是 `needs { std.sys.Fs }`。

## 我们怎么办

函数写 `needs { std.sys.Fs }`。
