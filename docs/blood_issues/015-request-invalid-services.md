# 015 一个程序里的服务太多：`the request is invalid`

- 类别：检查通过，编译或测试拒绝
- 见过的版本：0.0.19
- 0.0.25：没再见到

## 现象

`blood check` 通过，`blood test` 和 `blood build` 拒绝整个程序，只说 `the request is invalid`。当时 AppKit、AVFoundation、WebKit 三个完整的 `bundle` 一起用（约 1445 个服务）会这样，少一个框架（约 1173 个）就没事。

现在看不到了：旧的绑定（1459 个服务）和例子里造出来的 1600 个，在 0.0.23 和 0.0.25 上都通过。旧的那次几乎没有调用它们，所以不能说一定好了。

## 最小的例子

`make.py` 写出 1600 个服务，都调用一次。

## 怎么跑

```sh
scripts/blood_issues.py --show 015
```

它跑的是 `blood check`、`blood test`。

## 应该怎样

应该通过，或者说出上限。

## 我们怎么办

程序自己的 `bundle` 只列用到的服务：`hosts/apple/web/page.blood`、`hosts/apple/film/film.blood`、`hosts/apple/sounds/player.blood`。**不必拆掉**：服务少，编译也快，见 `BLOOD_DEFECTS.md`。
