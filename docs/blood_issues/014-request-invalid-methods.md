# 014 一个函数里登记的方法太多：`the request is invalid`

- 类别：检查通过，编译或测试拒绝
- 见过的版本：0.0.22、0.0.23
- 0.0.25：好了

## 现象

`blood check` 通过，`blood test` 和 `blood build` 只说：

```
refused c.many: the request is invalid
```

一个函数给自己的类登记二十几个方法，每个都带闭包，用的又是整个 AppKit。登记的函数是 `@inline` 的，所以都算进这一个函数。0.0.23 上拒绝，0.0.25 上通过。只用小的绑定（60 个方法、300 个服务）两版都通过，所以例子要复制苹果绑定。

## 最小的例子

`NsWindowDelegate` 的 31 个方法全登记在一个函数里。

## 怎么跑

```sh
scripts/blood_issues.py --show 014
```

它跑的是 `blood check p`、`blood test p`。

## 应该怎样

应该通过；真有上限，也该说是什么的上限。

## 我们怎么办

拆成几个函数。**现在可以试着合回去**：

- `hosts/apple/ui_appkit/resize.blood` 的 `asks_loop`；
- `hosts/apple/ui_uikit/edge.blood` 的 `gesture_class`（连同 `classes.blood` 里先建的那个父类）；
- `hosts/windows/ui/voice.blood` 的 `speaker`。Windows 上没有再试。

这三处都没有真的合回去试。
