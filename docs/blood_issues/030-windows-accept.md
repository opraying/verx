# 030 Windows 上叫不停一个从没接到过连接的 `accept`

- 类别：不结束或吃内存
- 见过的版本：0.0.22 或 0.0.23
- 0.0.25：没有再试

## 现象

`Task.cancel` 之后，`std.sys.Net.accept` 仍等着，外面的 `scope` 就不结束，也没有报错。接到过一次连接的能叫停，Mac 和 Linux 上都能。

## 最小的例子

**没有例子。** 只在 Windows 上有，0.0.25 没有再试。看得到它的地方：去掉 `e2e/field/host/server.blood` 的 `with_server` 里最后那几次连接，在 Windows 上跑。

## 应该怎样

`docs/guide/concurrency.md`：`Task.cancel` 以后由 `scope` 等它结束，所以它要能结束。

## 我们怎么办

收尾时给每个等着的任务连一次。
