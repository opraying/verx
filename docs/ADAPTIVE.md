# 适应屏幕大小、平台和手指

三件事分开问，不要用一个代替另一个：

| 想知道 | 怎么问 | 不要 |
|---|---|---|
| 这一块有多宽 | `@container` 和 `@md:`，结构不同时用 `u.size()` | 用平台或窗口宽度猜 |
| 在什么系统上 | `u.platform()`，类名 `ios:`、`macos-26:` | 用宽度猜是不是手机 |
| 现在用手指还是鼠标 | `u.by_touch()` | 用平台猜：平板接了鼠标、电脑有触摸屏 |
| 东西该做多大 | `pointer-coarse:`、`pointer-fine:`：设备主要用手指还是鼠标，和 CSS 一样，不会变来变去 | 用 `u.by_touch()`：手指一碰页面就挪位 |

预先写好的网页不知道谁来打开它，写的时候 `u.by_touch()` 是假的。只为大小而问的，改用 `pointer-coarse:`；只给鼠标的拖动写 `u.drag(ui_host.Grip { mouse: true })`，手指碰到时照样滚动页面。这样写好的那一页对两种人都对。

## 容器

组件按自己所在的地方有多宽来排，放在侧栏、面板、手机上都对。

```blood
u.col("@container w-full") { mut u =>
    u.row("flex-col @md:flex-row gap-2") { … }
}
```

- 和 CSS 一样：`@md:` 问的是外面最近的一个 `@container`，量的是它的内容宽度（去掉内边距和边框），写在容器自己身上的不算。`@container/card` 起名字，用 `@md/card:` 问；另有 `@max-md:`、`@[420px]:`、`@max-[420px]:`。
- 外面没有容器时问的是窗口。这一点比 CSS 宽松。
- 里面的内容不会把容器撑宽（`min-width` 自动是 0），所以变宽了还能变窄。容器要有自己的宽度：`w-full`、`flex-1` 或写明；外面的盒子也不能只由内容决定宽度（`w-auto`、`w-fit`），否则容器宽度是 0，和浏览器一样，会写进 `scene.problems`。
- 第一次显示就是对的，不会先闪一下别的样子；之后变宽变窄时 `transition` 照常。

## 平台

`core/platform`，不带系统调用。各后端启动时填好，视图里用 `u.platform()`。

```blood
let p = u.platform()
match p.os { .Ios => …, .Android => …, _ => … }     // 漏了哪个系统，编译器会说
if p.since(.MacOs, 26) { … }                         // 版本
if p.can(.LiquidGlass) { … }                         // 能力：有名字的用这个，不要写版本号
let gap = p.select(platform.Choice { or: 8.0f64, ios: .Some(20.0), tablet: .Some(32.0) })
```

- `os`：macOS、iOS、watchOS、tvOS、visionOS、安卓、Windows、Linux、Web。iPad 是 `.Ios` 加 `kind: .Tablet`，和 React Native 一样。
- `kind`：手机、平板、桌面、电视、手表、头显。`version` 是人们说的那个数：安卓 14、Windows 11；API 级别和 Windows 的构建号在 `build`。Linux 的桌面在 `desk`。
- `select` 的先后：系统，设备（`phone`、`tablet`），`apple`，`desktop` 或 `mobile`，最后 `or`。
- 类名：`ios:`、`apple:`、`mobile:`、`desktop:`、`tablet:`、`ios-26:`、`macos-26.1:`、`liquid-glass:`、`mica:`，都可以加 `not-`。说得越细越优先，和书写顺序无关。iOS 26 以前写 `ios:not-ios-26:`。
- 安全区：`pt-safe` 一类，或 `u.safe_area()`。`p-4 pt-safe` 是两者相加，和先后无关；按行首行尾写的 `ps-safe`、`pe-safe` 也一样。
- 手机上没有、写了也不起作用的，先问：`.Hotkeys`（别的应用在前面时的快捷键；没有就马上回 `.Refused`）、`.Tray`、`.FullScreen`、`.ToFront`、`.HoldsOpen`（关窗前先问应用，和 `todo.quit`）、`.WindowSteps`（`todo.window`）。Linux 还没有后两项，网页只有 `.ToFront`。
- 视图以外（文件、网络）用服务 `platform.Here`；入口给 `platform.Here.On(ui_appkit.here())`，测试随便给一个。
- 要调新系统才有的接口，照旧由编译器把关：`needs { objc.Os26 }`、`provide { objc.Os26.Checked } { … }`。
- 应用能用哪些系统能力（通知、分享等）还不能这样问，等系统能力那一轮一起做。

## 弹出来的东西

| | 有地方，或用鼠标 | 小窗口（窄于 600）用手指，或手机 |
|---|---|---|
| 日期、时间、一张小表单、长列表、要搜索的列表 | 按钮旁的浮层 | 从底部升起的面板 |
| 菜单、最多 8 项的列表 | 按钮旁的浮层 | 同左，行高 44 |

- 自己写用 `ui_kit.flyout`，内容写一遍，两种形式共用；里面有要放大的，问 `ui_kit.comes_from_below(u)`。`date_picker`、`time_field`、`select`、`combobox` 已经这样做，应用不用改。
- iPhone 和安卓用系统的面板（`p.can(.Sheets)`），别的系统用自己画的 `ui_kit.sheet`。
- 面板和内容一样高：`WindowLook { height: 0.0, attached: true }`，内容变了跟着变，键盘来了、放不下了，里面能滚的部分滚。一边找一边变短的列表用 `stops`（`Flyout.tall`），免得面板上下跳。

## 手指和滚动

规则在 `ui_host/drag.blood`，对应浏览器的 `touch-action`，各后端共用。只管手指，鼠标一按下就开始拖。

- 只走一个方向的（分隔条、列宽、横着的滑块）：手指先走 6 点再看方向。顺着它的方向归它；另一个方向归外面的滚动，值不变。没有动就抬手算点一下，这时才跳值。
- 写法：`Grip { axis: .Horizontal }`；一按下就要有值、又只管一个方向的写 `Grip { threshold: 0.0, along: .Horizontal }`。
- 两个方向都要的（取色的方块、画布）不写 `along`，按下就归它，页面不滚。
- 列表里的行写 `rests: true`：按住一会儿才能拖，直接划就是滚动。
- 外面没有往另一个方向滚的容器，不等，按下就开始。容器里的内容够不够长不影响。
