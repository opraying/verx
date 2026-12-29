# 032 `cannot read safe package tree`，清理时把取来的包一起删掉

- 类别：工具链和缓存
- 见过的版本：0.0.23
- 0.0.25：没再见到

## 现象

编译出来的东西超过 10 GB 时，Blood 自己清理，把取来的包也删了，然后只说 `cannot read safe package tree`。

0.0.25 上，包不在时说得很清楚：

```
package.lock: official dependency ansi is not cached (missing or invalid workspace receipt); run blood pkg fetch
```

10 GB 以上的清理没有试，所以不知道它还删不删。

## 最小的例子

**没有放例子**：要动仓库外面的缓存。报错是这样看到的：把 `BLOOD_PKG_CACHE` 设成一个空的文件夹（要在仓库外面），再跑 `blood check`。

## 应该怎样

清理不该删掉 `package.lock` 里写着的包。`docs/compiler-workflow.md` 只说 `blood cache prune` 会清 `v1/pkgs/`。

## 我们怎么办

跑一次 `blood pkg fetch`。把 `BLOOD_PKG_CACHE` 设成别的文件夹（不能在仓库里）就不会碰到。
