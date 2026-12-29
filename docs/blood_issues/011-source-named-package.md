# 011 名叫 `package.blood` 的源文件不声不响地被漏掉

- 类别：报错不对或误导
- 见过的版本：0.0.21、0.0.23、0.0.25
- 0.0.25：还在

## 现象

包里面的文件夹中有一个叫 `package.blood` 的源文件，它定义的东西都不见了，只说：

```
[load] rejected unbound_name: c.a
```

没有一个字提到那个文件。子目录里名叫 `workspace.blood` 的源文件在 0.0.25 上照常读入，不再被漏掉。0.0.21 上整个包变成“没有源文件”，现在只少那一个 `package.blood`。

## 最小的例子

`cases/011/c.blood`：

```blood
namespace c

test "one" { assert c.a() == 1 }
```

`cases/011/inner/package.blood`：

```blood
namespace c

pub fn a() -> i64 { 1 }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 011
```

它跑的是 `blood check`。

## 应该怎样

`package.blood` 这个名字留给 Blood 是可以的（`docs/guide/packages.md`：One `package.blood` per package）。但子目录里的这个文件如果不是清单，应该说出来。

## 我们怎么办

生成器把 `package` 改成 `package_kind`。手写的源文件不用 `package.blood` 这个名字。
