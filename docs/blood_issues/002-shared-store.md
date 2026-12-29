# 002 两个工作树共用一份缓存，测的是另一个的源码，还说通过

- 类别：结果错或崩溃
- 见过的版本：0.0.22、0.0.23、0.0.25
- 0.0.25：还在

## 现象

两个工作树的包名字相同、源码不同。在第一个里跑 `blood test`，再在第二个里用同一个 `--db`（或 `BLOOD_DB`）跑：第二个的测试本来应该失败，却说 `passed=1`，是缓存里的。加 `--release` 也通过，`blood check` 也说没事。只有一行警告：

```
warning: --db '…' belongs to workspace '…/one' (running in '…/two'); using its checkout root
```

## 最小的例子

`one` 里 `f` 返回 1，`two` 里返回 2，两边的测试都是 `assert f() == 1`。

## 怎么跑

```sh
scripts/blood_issues.py --show 002
```

它跑的是 `blood test`（在 `one` 里）、`blood test`（在 `two` 里）。

## 应该怎样

应该失败，或者干脆拒绝用别人的缓存。`blood-src/docs/compiler-workflow.md` 还建议把 `BLOOD_DB` 设在外面，让几份克隆共用。

## 我们怎么办

每个工作树一份缓存。新的用 `scripts/stores.py seed DIR` 从现成的复制。
