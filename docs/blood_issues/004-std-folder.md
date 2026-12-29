# 004 工作区里有 `std` 包时，标准库不见了

- 类别：工具链和缓存
- 见过的版本：0.0.19、0.0.22、0.0.25
- 0.0.25：还在

## 现象

根目录有一个带 `package.blood` 的 `std`，`workspace.blood` 没有列它：

```
[load] rejected unbound_name: Option (p/c.blood)
```

没有一个字提到 `std` 这个目录。里面没有 `package.blood`、只有文本文件的 `std` 没有关系。包大一点时很久不结束：把工具链的 `std` 放进本仓库，`blood check core/platform` 过了 40 秒还没完，占 2.2 到 2.5 GB。那是另一个问题，见 [013](013-unknown-names-square.md)。

## 最小的例子

`std` 里只有一个空的命名空间，`p` 里用 `Option`。

## 怎么跑

```sh
scripts/blood_issues.py --show 004
```

它跑的是 `blood check`。

## 应该怎样

没有列进 `members` 的目录不该起作用；要不然就说“这里的 `std` 盖住了标准库”。

## 我们怎么办

根目录不留 `std`。`scripts/verify.sh` 每次先删掉它。
