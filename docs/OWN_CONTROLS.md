# 应用自带的原生控件

框架没有的系统控件（地图、PDF、相机预览……），应用自己写一个包就能放进界面，不改框架。网页的一半见 `WEB_CONTROLS.md`。

## 用

```blood
u.own(pdf.KIND, pdf.Look { file, page: m.page }, "w-full h-80 rounded-xl")
if u.own_said(pdf.KIND) is .Some(.Page(n)) { msg = .Some(.At(n)) }
```

- 样子是**一个值**。和上次不同才整个交过去，控件自己看改了什么。
- 值很大时用 `u.own_kept(KIND, 号, 类名) { => 值 }`：号没变就不算、不打包、不比较，滚动时每帧都省。`u.own` 每次跑 `view` 都要打包比较一次。
- `u.has_own(KIND)` 是假就画别的。第一次问总是假，有的话在显示之前会再跑一次 `view`。

## 写一个：值和做法分两个包

第一个包不碰系统，只有名字和两个类型，能进 guest：

```blood
pub const KIND: ui_host.Own<Look, Said> = ui_host.Own.named("org.example.pdf")
@derive(Eq, crossing.Wire) pub struct Look { pub file: str, pub page: u64 }
@derive(Eq, crossing.Wire) pub enum Said { Page(u64) }
```

第二个包给出一层 `ui_craft.Craft`，Mac 和 iPhone、iPad 是同一个服务：

| | |
|---|---|
| `kind()` | `KIND.kind()`，名字加两个类型的号。类型改了号就变，两头不一样时当作没有，报告说是另一个版本 |
| `make(node, first, ear)` | 新的视图，引用归调用的人。`KIND.look(first)` 读出值 |
| `update(node, view, now, was)` | 换了一个值 |
| `measure(node, view, room)` | 类名没写的边要多大；默认 300 × 150 |
| `end(node, view)` | 要拆了：摘掉代理和观察者 |
| `takes_keys()` | 有键盘时，除了带 Command 的都归它；默认不是 |
| `is_harmless(now)` | 不可信的应用能不能给这个值；**默认不能** |

- 控件说话用 `ui_craft.say(ear, view, ui_host.own_bytes(Said.Page(3)))`，自己的大小变了用 `ui_craft.resized(ear, view)`。在哪个回调里、哪个线程都行，`update` 里面被系统同步叫到也行：它只给主线程留一条消息，不碰平台的锁。拆掉以后说的没有人听。
- 回调里拿不到 Blood 的服务，所以把 `ear` 带进去：block 直接捕获，代理对象把 `ear.address()` 放在自己的 tag 里。
- 位置、边框、圆角、内边距、动画、滚动都在外面的盒子上，控件不用管。里面不能再放我们的节点。

应用的入口，每个控件套一层：

```blood
provide { ui_appkit.AppKit } { provide { pdf_apple.Pdf, ui_craft.Crafted } { provide { maps_apple.Map, ui_craft.Crafted } { … } } }
```

绑定的 bundle 和后端的 `Kit` 有重复的服务，在应用里合成一个：`bundle Mine = { ui_appkit.Kit, pdfkit.PDFKit }`。

整的例子：
- `ui/pdf` 和 `hosts/apple/pdf`，系统的 PDF 视图，Mac 和 iPhone 同一份。
- `e2e/own_controls/app`，一排星，三处各用各的控件：Mac 是 `e2e/own_controls/cmd/macos`（`NSLevelIndicator`），iPhone 和 iPad 是 `e2e/own_controls/cmd/ios`（`UISegmentedControl`），网页是 `e2e/own_controls/web`。按了只告诉应用，应用改了值星才变。

不写 `Crafted` 就没有这一层。写了的，每批操作多看一遍名字。

## 没有人做的名字

界面照常，那里是一个空盒子，`Scene.problems` 里每个名字一行，Mac 和 iPhone 写到 stderr，正式版也写。没有打包的 Mac 程序和模拟器里另外画出虚线框和名字（`Scene.shows_missing`）。
Linux、Windows、安卓还没有 `Craft`，`has_own` 总是假。

## 列表

一行里有自带的控件时，不能把它直接换给另一行用：要先 `end` 再 `make`。

## 测试

`Platform.Fake` 默认什么都做得出。`FakeScreen.own(node, KIND)` 读回值，`KIND.event(said)` 是一个事件；`FakeScreen.lacks(name)` 之后没有这个，`FakeScreen.makes(name, .OtherVersion)` 是另一个版本。

## guest

guest 只能叫名字，做法在宿主里。`Scene.guarded` 的应用只有 `Scene.allowed` 里列出的名字，默认一个都没有。没许可的，名字和值都不会到平台。
许可了的，每个值先问 `is_harmless`：它要确认这是一个完整的 `Look`，而且不会替应用打开它自己不能开的东西（例如别的文件的路径）。不行的值不用，报告一行。一个值最多 1 MB。
