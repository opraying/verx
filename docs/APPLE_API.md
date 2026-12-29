# Apple 绑定的接口形状

2026-12-23 定。新生成器（`gen/apple/bindgen`）按这份规范输出，手写层也照此写。`scripts/verify.sh` 从 SDK 头文件一路跑到真实调用。

## 写出来的样子

```blood
let panel = appkit.NsView.new()
defer panel.release()
let button = appkit.NsButton.new()
defer button.release()

panel.get().add_subview(button.get())
button.get().as_ns_view().set_hidden(true)

manager.get().remove_item_at_path(path.get())?      // fails { objc.CocoaError }
```

## 规则

1. **每个类一个结构**，里面套着父类：`pub struct NsButton { priv parent: NsControl }`，最里层是 `objc.Ref`。不可复制，方法直接挂在类型上。
2. **`objc.Owned<T>` 是一份引用**，`linear`，必须 `release`。`.get()` 借出 `view T`。漏了释放、释放后再用，编译时就被拒。
3. **返回对象一律是 `Owned<T>`**，可空的是 `Option<Owned<T>>`。临时对象在返回时就接管一份引用，所以带出自动释放池也有效。
4. **父类的方法不重复生成。** 先 `as_ns_view()` 再调用，借出的父类不能比对象活得久。
5. **参数要某个类时，子类可以直接传**：`fn NsView.add_subview<V: AsNsView>(v: NsView, sub: V)`。传无关的类，编译时被拒。可空参数写 `Option<view T>`，这里子类要先自己转成父类。`id` 和协议类型的参数接受任何对象，可空时是 `Option<view NsObject>`。
6. **`NSError` 是失败**：`fails { objc.CocoaError }`，带 `domain`、`code`、`message`。错误直接从出参读，不再为每个方法生成一个回调。
7. **枚举就是 Blood 的 `enum`**，可以用 `match`，派生 `Copy, Eq, Hash, Show`。系统可能返回头文件里没有的值，这时是 `.Unlisted(raw)`。和系统的数值互转用 `to_raw`、`from_raw`。
   **选项（`NS_OPTIONS`）用标准库的 `std.Flags`**：`std.Flags.of(NsWindowStyleMask.Titled).with(.Closable)`，判断用 `contains`。读回来时，头文件里没有的位会被丢掉。
8. **名字**：参数用蛇形；不再有 `nsfilemanager_…` 这种函数；类名保留 `Ns`、`Ca` 前缀，方便按苹果文档查找。`initWithFrame:` 是 `with_frame`，`init` 是 `new`；`copy` 是 Blood 的保留名，写作 `make_copy`。
9. **一个框架一个 `bundle`**：调用方写 `needs { appkit.AppKit }`，不用逐个列服务。生成的方法自己只要用到的那一两个服务，这样检查快得多。底层的 `extern service` 仍然公开，参数是 `objc.Ref`。手写文件里的服务会自动并进来。上层的总包包含下层的，所以 `main` 里只 `provide` 一个 `appkit.AppKit`。
10. **别的框架的类型只引用，不重新声明。** 因此 `CaLayer` 只有 `quartzcore.CaLayer` 一个。
11. **结构体**派生 `Eq, Show`；64 字节以内的可复制，更大的（`CaTransform3d`）要写 `clone`，免得不知不觉多次复制。字段名、嵌套的结构体和大小都取自头文件；头文件里压紧排列、和 Blood 布局不一样的不生成。
12. **一份包给所有有这个框架的系统用**，名单在 `gen/apple/frameworks.tsv`。只有部分系统才有的接口，签名里要说明是哪些系统，见“iOS 和其他系统”。已弃用的写明原因。

13. **C 的对象也是类。** 有 `…GetTypeID` 的（`CGPathRef`、`CGColorRef` 等）和 Objective-C 对象一样用 `Owned` 管理，相关函数是它的方法：`CGPathAddLineToPoint(path, …)` 是 `path.get().add_line_to_point(…)`。名字里有 `Create`、`Copy` 的，返回值归调用方。`CFStringRef`、`CFArrayRef` 等就是 `NsString`、`NsArray`。`const CGAffineTransform *` 写作 `Option<CgAffineTransform>`，`.None` 是不变换。
14. **每个系统的头文件各读一遍再合并**，枚举值取 Apple 芯片上的。AppKit 的 `NSTextAlignment` 和 `NSImageResizingMode` 在 Intel Mac 上各有两个值对调，`to_raw`、`from_raw` 按处理器取（`gen/apple/bindgen/enums.blood` 的 `swapped_on_intel`）。返回大结构体的调用由 Blood 自己处理（`objc_msgSend_stret`）。

15. **方法除结果外还写出的值**：数字和结构体的参数写作 `mut x: T`（`color.get().get_red_green_blue_alpha(mut r, mut g, mut b, mut a)`），传入的值方法也看得到；对象跟结果一起返回：`let (found, text) = scanner.get().scan_string(…)`。要写进一整个数组的见下一条。

16. **Foundation 和 Security 可以在任何线程上用**：它们的服务，还有 `bloodobjc` 里管引用、方法体、回信和自动释放池的，都是 `shareable`，所以能用在 `shareable service` 的层里（`hosts/apple/http` 就是）。一个对象同一时刻只归一个线程，这一点编译器不管。AppKit、UIKit 等仍然只在主线程。由 `gen/apple/bindgen/writer.blood` 的 `anywhere` 决定。

## 自己的类

```blood
let c = objc.Subclass.new("BoardView", SysV.ns_view_class())
NsView.on_is_flipped(mut c, Bodies.to_bool(|_| true))
NsView.on_hit_test(mut c, Bodies.of_point_to_optional { this, move at =>
    if at.x > 60.0 { return .None }
    NsView.super_hit_test(this, SysV.ns_view_class(), at)
})
let board = c.finish()?.make<NsView>()
```

- **方法体就是闭包。** 不用 `@c_fn`、C 符号，也不用手写类型编码。闭包能用外面已经 `provide` 的服务，能记住数字和 `objc.Ref`，不能记住有主人的值。
- **`Bodies` 里每种签名一个入口**，名字就是参数和结果：`of_object_to_bool`、`to_rect`。编译器只收闭包字面量，所以没法把它藏进 `on_…` 里。结构体参数要写 `move`，不写编译不过；枚举是数字，用 `from_raw` 转。
- **哪些有 `on_…`**：所有协议，和苹果本来就让人继承的类（`NSView`、`NSResponder`、`NSWindow`、`CALayer` 等，名单在 `overrides.blood`）。选择器和签名对不上，编译不过。继承来的方法在声明它的类上：`NsResponder.on_mouse_down`。
- **其他方法**，比如按钮的动作，用 `c.on(c"clicked:", Bodies.of_object {…})`。运行时会和父类或协议的签名核对。
- **装配中的错误**（重名、签名不符、同一方法写了两次）都从 `finish()` 出来，`fails { objc.SubclassError }`。
- **`super_…`** 调用父类自己的实现，第二个参数是建类时给的父类。
- **每个对象带一个数字**：`set_tag`、`tag`，用来对应到你自己的数据。
- **存一个别的对象**：`o.set_kept(.Some(other))`、`o.kept()`，用的是 `Ref`。换新的或自己销毁时会释放旧的；两个对象互相存着就都不会销毁。
- **对象销毁时**：`c.on_dealloc(Bodies.plain(|this| …))`，按 `this.tag()` 清掉自己那份数据。这时不能再保留或传出这个对象。
- **收到的 block**（委托里的 `completionHandler`）是 `objc.Handler<…>`，用 `Calls` 里同名的入口调用：`Calls.of_i64(allow, …)`，方法说明里写了用哪个。方法体返回后它就失效，要晚点再答就先 `keep()`，答完 `drop()`。
- 委托：`NsWindowDelegate.adopt(mut c)`，再写 `NsWindowDelegate.on_…`。

## 回调

```blood
list.get().enumerate_objects_using_block(Blocks.of_object_u64_stop { o, at, stop =>
    if at == 2 { stop.now() }
})

let app = workspace.get().open_url_configuration_wait(url, config, std.time.seconds(10))?
```

- **`Blocks` 和 `Bodies` 是同一套规则**，只是没有开头的 `this`。每个方法的说明里写了该用哪一个。不带参数的写 `Blocks.plain(|| …)`。
- **block 交给方法就不用管了**，由方法放手；对方要留着用，会自己复制一份。可空的写 `.Some(Blocks.…)` 或 `.None`。
- **闭包可能在别的线程上、可能很久以后才被调用**，所以只能记住数字和 `objc.Ref`。
- **`…_wait`**：完成回调最后带 `NSError`，或者参数名、选择器以 `completionHandler` 结尾，而方法本身没有返回值的，多生成一个等结果的版本，直接返回结果，`fails { objc.CocoaError, objc.NoAnswer }`；回调不带错误的只有 `objc.NoAnswer`。在主线程上等的时候，事件循环照常转；在后台任务里等，只占住那个线程。超时不会取消已经开始的事。
- **C 函数的错误码也是失败**：返回 `OSStatus`、`CVReturn` 的，或者最后一个参数是 `CFErrorRef *` 的，都是 `fails { objc.CocoaError }`；错误码的 domain 是 `NSOSStatusErrorDomain`，`code` 就是原来的数。交出来的对象直接当结果：`CvPixelBuffer.create(w, h, format, .None)?`。名字里没有 `Create` 的，成功了也可能没有对象，结果是 `Option`。`CFAllocatorRef` 参数不用写。
- 自己要等一个回调，用 `objc.Reply`：`let to = r.to()`，闭包里 `to.put(0, …)`、`to.finish()`，外面 `r.wait(…)?`。`finish` 只能调用一次。
- 返回任务的方法（`NSURLSession`）要先 `resume`，不能自动生成。取网址内容用手写的 `session.get().data(url, within)`，超时会取消。

## 转换和比较

- `NsButton.downcast(view_)`：是按钮就给 `Some(Owned<NsButton>)`，多一份引用，要 `release`。
- `NsView.upcast(move button)`：把整个 `Owned<NsButton>` 变成 `Owned<NsView>`。`NsObject.upcast` 什么对象都收，包括 `CgColor`，用来放进数组或传给 `id` 参数。
- `objc.same(a, b)`：是不是同一个对象。`a.handle()` 得到 `objc.Ref`，可以比较，也能取 `address()`。
- `objc.release_some(move x)`：不要一个可空的结果时用，返回原来有没有。

## 和标准库互转

| Foundation | Blood | 写法 |
|---|---|---|
| `NsString` | `str` | `from_str`、`to_str` |
| `NsData` | `[u8]`、`Vec<u8>` | `from_bytes`、`to_vec` |
| `NsDate` | `std.time.Timestamp` | `from_timestamp`、`to_timestamp`（1677 到 2262 年以外是 `None`，精确到约 1 微秒） |
| `NsUuid` | `std.Uuid` | `from_uuid`、`to_uuid` |
| `NsUrl` | `str` | `from_str`、`from_path`、`to_str` |
| `NsArray` | `[Owned<T>]`、`Vec<str>` | `of`、`of_strs`、`to_strs`，遍历用 `each<T>` |
| `NsDictionary` | `[(str, str)]` | `of_strs`、`at`、`str_at` |

手写在 `foundation/values.blood` 和 `collections.blood`。

## 数组和指针

C 里一个指针加一个数，这里只写一个数组，长度由绑定填：`c.get().fill_rects([a, b])`。

- **只读的数组**写作 `xs: [T]`，**要写入的**写作 `mut into: [T]`，长度就是它现在的长度，所以要先放满：`let widths = [0i32, 0]`。
- **几个数组共用一个长度**时，长度不等会断言失败，不会读写越界。
- **头文件写明长度的**（`const CGFloat[3]`）也断言。
- **一组对象**写作 `[view T]`，可以有空位的写作 `[Option<view T>]`：`run.get().set_buffers([.Some(a.get()), .None, .Some(b.get())], [0, 0, 4], NsRange { location: 0, length: 3 })`。用 `withRange:` 说明放到哪几格的，数组要和范围一样长，否则断言失败。
- **写出一组对象的**（`getObjects:range:`）不生成，用 `NsArray.each`。
- **`context`、`userData` 这类只是原样传回的指针**写作 `u64`。
- 靠参数名配对（`count`、`length`、`max…`）。看不准的不生成，规则在 `gen/apple/bindgen/bindgen/arrays.blood`。
- 手写文件里已有同名函数时，生成器让开。

头文件里查不到长度但常用的，手写在各包的 `arrays.blood`、`pointers.blood`、`streams.blood`：

| 要做的事 | 写法 |
|---|---|
| 画到内存里，读出像素 | `CgContext.bitmap(w, h)`、`c.get().bitmap_bytes()` |
| 用像素造图 | `CgImage.from_rgba(w, h, bytes)`、`CgImage.create(…)` |
| 空白位图 | `NsBitmapImageRep.rgba(w, h)`，读写用 `bitmap_bytes`、`set_bitmap_bytes`、`pixel`、`set_pixel` |
| 带位置的渐变 | `NsGradient.with_colors_at_locations(colors, [0.0, 0.3, 1.0], space)` |
| 路径里有什么 | `CgPath.elements()`、`NsBezierPath.element_with_points(i)`、`line_dash()` |
| 正在重画的矩形 | `view.rects_being_drawn()`，只在 `drawRect:` 里 |
| 下标 | `NsIndexSet.to_vec()`、`NsIndexPath.to_vec()` |
| 弱引用数组 | `NsPointerArray.add_object`、`object_at`、`insert_object`、`replace_object` |
| 存档里的字节 | `coder.decode_bytes(key)` |

| 纹理里的像素 | `t.get().get_bytes(mut pixels, bytes_per_row, MtlRegion.make_2d(x, y, w, h), 0)`，写入用 `replace_region` |
| `MTLBuffer` 里的字节 | `b.get().read(at, mut out)`、`b.get().write(at, bytes)`，超出范围返回 `false` |

| 声音的采样 | `b.get().read_f32(channel, at, mut out)`、`write_f32`，另有 `i16`、`i32`；格式不对或超出范围返回 `false` |
| 压缩过的声音 | `b.get().read(at, mut out)`、`write`、`packet(i)`、`set_packet` |
| 视频画面的像素 | `b.get().read(plane, at, mut out)`、`write(plane, at, bytes)`，自己加锁解锁；超出范围返回 `false` |
| `CMBlockBuffer` 里的字节 | `CmBlockBuffer.with_bytes(bytes)`、`read(at, mut out)`、`write(at, bytes)` |

监听属性变化（KVO）：`let watch = o.get().as_ns_object().observe("fractionCompleted", options, Blocks.of_object(|change| …))`，不要了就 `watch.end()`。闭包里用 `change_new(change)`、`change_old(change)` 取值。监听期间它留住对象。

## iOS 和其他系统

同一个包在 macOS、iOS、tvOS、watchOS、visionOS 上都能编。只有部分系统才有的接口，签名里多要一个词，编译时就拦住：

| 签名里写着 | 意思 | 谁来给 |
|---|---|---|
| `objc.MacOs`、`objc.Ios` | 只有这个系统有 | 只在这个系统上跑的程序，写进自己的 `bundle`。`appkit.AppKit` 已带着 `objc.MacOs` |
| `objc.NotTvOs` 等 | 除了这个系统都有 | `objc.Ios` 等已包含别的系统的 `Not…`；框架在那个系统上本来就没有时，框架的 bundle 自带 |

```blood
// 只给 iPhone 和 iPad：什么都能用。
bundle App = { objc.Runtime, objc.DarwinAutoreleasePool, uikit.UIKit, objc.Ios }
// 也给 Apple TV 和 Vision Pro：用了 Apple TV 没有的 `UiColor.system_background_color`，编译不过。
bundle App = { objc.Runtime, objc.DarwinAutoreleasePool, uikit.UIKit }
```

- **几个大框架一起用时，只列用到的服务。** 完整的 AppKit、AVFoundation 和 WebKit 放在一起，0.0.19 的编译器会拒绝整个程序。现在没再见到，但服务少编译得快，见 `blood_issues/015-request-invalid-services.md`。
- **先起名字再 `provide`**。直接写 `provide { A, B }`，两个里有相同的服务时会报 `ambiguous_provider`；写成一个有名字的 `bundle` 就会合并。
- AppKit 和 UIKit 都有的类（`NSLayoutConstraint`、`NSTextStorage` 等约 64 个）是两个不同的类型。UIKit 这边转父类写 `as_uikit_ns_layout_anchor()`，因为 Blood 按名字在整个工作区里找方法。
- `NsValue.value_with_point` 等六个在苹果那边只有 macOS 有，这里手写成各系统通用的（`foundation/geometry.blood`）。
- visionOS 上有些接口比 iOS 晚几年才有，只在说明里提示，不检查。
- watchOS 只有 Foundation 和 CoreGraphics。界面要用 WatchKit，还没做。

**UIKit 程序的开头**：为窗口场景写一个类，交给 `UiApplication.run_scenes`。完整例子在 `probes/apple/uikit_demo`。

```blood
@export("app_main")
pub fn app_main() -> i32 {
    provide { App } {
        let scene = try scene_class()          // UiSceneDelegate.on_scene_will_connect_to_session 里显示窗口
        match scene {
            .Ok(c) => uikit.UiApplication.run_scenes(c)
            .Err(_) => 1
        }
    }
}
```

**打包和启动都交给 `scripts/apple.py`**，不用开 Xcode，也不用手动操作模拟器。Blood 给这些系统只出静态库，其余由脚本完成：

| 要做的事 | 命令 |
|---|---|
| 装进模拟器启动，并截图 | `scripts/apple.py app probes/apple/uikit_demo --name UikitDemo --on ios --run --picture demo.png`（`--on` 还可以是 `tvos`、`visionos`） |
| 签过名的 Mac 程序 | `scripts/apple.py app probes/apple/ui_demo --name UiDemo --on macos --run` |
| 往 Info.plist 里加内容，比如麦克风的用途说明 | 再加 `--info 文件.plist` |
| 多平台的库，给 Swift、Objective-C 用 | `scripts/apple.py library 包 --name NAME --on ios,tvos,watchos,visionos`，得到含真机和模拟器切片的 `NAME.xcframework` |
| 在模拟器里跑绑定的测试 | `scripts/apple.py test --on ios`，可以再写包名 |

真机的 App 不给 `--profile` 就没有签名。要装到设备上：用同一个应用标识建一个空的 Xcode 工程，`xcodebuild -destination id=设备 -allowProvisioningUpdates -allowProvisioningDeviceRegistration build` 一次，把产物里的 `embedded.mobileprovision` 留下，以后就用它（见下）。免费的开发者账号：描述文件七天过期，一台设备最多三个这样的应用，第一次要在设备的“设置 → 通用 → VPN 与设备管理”里信任开发者。

有 `verx.jsonc` 的应用，一条命令编译、签名、装上、打开，并显示它写的日志，到应用结束为止（Ctrl-C 也行）：

```sh
export VERX_APPLE_MOBILEPROVISION=FILE.mobileprovision VERX_APPLE_SIGN_IDENTITY=auto
verx run -C apps/gallery -t ios-arm64 --release -d 设备的名字或编号 -- 给应用的参数
```

- `verx` 自己不碰钥匙串。`VERX_APPLE_SIGN_IDENTITY` 是把最后一步交给系统的 `codesign`，写身份的名字，或 `auto`，即描述文件里的第一张证书；第一次 macOS 会问让不让它用私钥。另一条路是用 `VERX_APPLE_CERT_PEM` 和 `VERX_APPLE_KEY_PEM` 指两个文件。
- 用 Developer ID 证书签的，`verx pack` 和 `verx sign` 会向苹果要时间戳（公证要它；证书过期后签名也还有效），`verx inspect` 能看到。发出去的只有签名的哈希，苹果的服务器只有 `http://`。不想联网就加 `--no-timestamp`；`verx run`、`verx dev` 从来不要。提交公证还没有做：要付费账号才能试。
- 编译之前就查：描述文件过期没有，是不是这个应用的，有没有这台设备。不写 `-d` 时用第一台连着的，`verx devices` 列出有哪些。
- 设备要解锁；同一个标识的应用会被换掉。
- `verx dev -t ios-arm64` 也一样装到设备上：改了就重编、重装、再打开，编不过时旧的继续开着。设备看不到这台 Mac 的文件夹，所以只改 guest 或文字时也是整个重来，不像 Mac 和模拟器那样当场换。

## 应用自带的图片和字体

各个系统都一样，不只是苹果。`verx.jsonc` 里写一个文件夹，它也要写进 `workspace.blood` 的 `members`（没写时 `verx` 会说该加哪一条）：

```jsonc
"app": { …, "resources": "assets" }
```

```
assets/logo.png  assets/logo@2x.png  assets/logo@3x.png  assets/icons/arrow-left.webp
```

`verx build`、`pack`、`run`、`dev` 和 `release` 编译之前在这个文件夹里写两个文件，`package.blood` 和 `assets.blood`，内容变了才写。两个都要提交，不要手改；`verx check` 只看不写，过期了就报错。
包名是 `app.slug` 加 `_assets`，应用依赖它，用里面的名字：

```blood
pub const icons_arrow_left: ui_host.Asset = ui_host.Asset { name: "icons/arrow-left.webp", width: 24.0, height: 24.0 }
```

- **只收 PNG、JPEG、WebP、GIF**，看文件开头的内容，不看名字；名字的结尾也要对得上。一个文件最大 64 MiB，每边最多 20000 像素。SVG 和 PDF 还不收。隐藏文件和 `*.blood` 跳过；别的文件报错，放到 `app.assets` 去，那里的照原样复制。两边的文件夹不能重叠。
- **尺寸**是 1 倍那张的像素数。只有 `@2x` 或 `@3x` 时用最小的那张除，除不尽就报错。同一张图的几个倍数要是同一种格式，尺寸也要对得上，最多差一个像素。JPEG 里 EXIF 写的旋转方向不看：竖拍的照片先转好再放进来。
- **名字**是路径去掉结尾，字母和数字以外的都变成 `_`，大写变小写，数字开头的前面加 `_`。Blood 的关键字（`match`、`loop`、`test`…）不行，两个文件得出同一个名字也不行，都会说出是哪个文件。
- **在应用里**，图片在 `assets/` 下，路径不变，和 `app.assets` 的文件在一起：Mac 上是 `Contents/Resources/assets`，iPhone 上在应用的最外层。旁边的 `assets/assets.json` 列出每张图、它的几个倍数、大小和 SHA-256。同样的图片得出同样的字节。
- **入口不用写什么**：Mac、iPhone 和 iPad 上 `ui_appkit.run`、`ui_uikit.run` 在第一次显示之前读包里的清单。清单坏了会在标准错误里说一句，图片不显示。别的系统上入口自己写一行，`folder` 是应用放文件的地方加 `/assets` 的完整路径，最后不带 `/`；`list` 是那里 `assets.json` 的内容：

  ```blood
  app.scene.assets = ui_host.Assets.read(folder, list)?
  ```

  `format` 不是 1、缺尺寸或文件、路径跑出这个文件夹，整份清单都不收。
- `verx dev` 时换一张图会重新打包、再打开；名字和尺寸没变就不重新编译。
- `verx assets -o 文件夹` 只写图片和清单，和应用里 `assets/` 下的一样，给 `verx` 自己不打包的东西用，例如网页。那个文件夹整个被换掉，所以要是新的、空的，或者上次这样写出来的，否则拒绝。
- 扩展（`apple.extensions`）和服务器没有这些图片。

字体放在同一个文件夹里，收 TTF 和 OTF，一个文件一种字体；WOFF 和 TTC 不收。名字按字体自己写的家族名来，不按文件名，一个家族的几个字重和斜体合成一个：

```blood
pub const open_sans: ui_host.Typeface = ui_host.Typeface { family: "Open Sans" }
u.text("早上好", "${reader_assets.open_sans.class()} text-2xl font-bold")
```

- 字体里没有的字，由系统的字体补。缺的字重由系统挑最近的，所以用到 `font-bold` 就放一个粗体文件，或者用一个带字重轴的可变字体。
- **入口不用写什么**：`verx` 把它们写进 `Info.plist`（Mac 上是 `ATSApplicationFontsPath`，子文件夹里的也算；iPhone 上是 `UIAppFonts`，每个文件一条），系统在应用运行之前就登记好。不经打包、直接 `blood run` 的程序没有这些字体，用的是系统的。
- 同一个家族里两个文件字重和斜体都相同，或者家族名里有逗号、引号、`_` 这类 class 写不出的字符，都报错。
- 清单里字体是 `"kind": "font"`，写着每个文件的字重和斜体；字体里读得出时还有 `ascent`、`descent`、`gap`（行高用的三个数，照字体里的正负号，`descent` 在基线以下是负的）和 `width`（英文字母按常用程度平均的宽度，没有英文字母就不写），都以千分之一字号为单位。网页也读它（`docs/WEB_SERVER.md`）；Linux、Windows 和安卓还不读，guest 自己带字体也还没有做。

## 比 macOS 15.0 和 iOS 18.0 新的接口

最低支持 macOS 15.0、iOS 18.0、tvOS 18.0、watchOS 11.0、visionOS 2.0，都是 2024 年秋天那一代。Blood 编 Mac 程序默认就是 15.0。iPhone 上 iOS 18 到 27 合起来约占 98%（TelemetryDeck，2026 年 11 月底）；macOS 15 各小版本的占比没有公开数据。更新的接口在签名里多要一个版本，没查过系统就调用，编译不过：

```blood
try {
    provide { objc.Os26.Checked } {
        let glass = NsGlassEffectView.with_frame(area)
        …
    }
} catch { objc.TooOld { .. } => plain_background() }
```

- `provide { objc.Os26.Checked }` 当场查系统版本，太旧就以 `objc.TooOld` 失败。要在好几个函数里用，就写 `needs { objc.Os26 }` 往下传。
- **一个名字管所有系统，按 iOS 编号**：各系统的新接口总是同一代推出。26 以后各系统号码相同；之前 `objc.Os18_4` 就是 macOS 15.4、tvOS 18.4、watchOS 11.4、visionOS 2.4。只想问一句，用 `objc.released_with(18, 4)`；要按这个系统自己的号码问，用 `objc.system_is(15, 4)`。
- 名字都写在 `bloodobjc/system.blood`；SDK 出现新版本号时要加一段，不加编译不过。
- 新类只有创建、类方法和 `downcast` 要版本：手里已经有对象，系统就一定有这个类。给新类写子类用 `objc.class_named(c"NSGlassEffectView")`，它没有 `…Sys.class()`。
- 新的 C 函数和新类都不做强引用，否则程序在旧系统上根本启动不了。函数经 `sdk/newer.c` 跳过去，类在运行时按名字找。
- **枚举值不检查**，只在说明里写 `since version 26`；常量在旧系统上是 `None`。
- 用 `MACOSX_DEPLOYMENT_TARGET` 把最低版本调到 15.0 以下时，12 到 15.0 之间的接口不会被拦，只能看说明里的 `since`。

## Metal

`MTL…` 协议也有上下级：缓冲和纹理都是资源，要一组资源的地方写 `[a.get().as_mtl_resource(), t.get().as_mtl_resource()]`。跑一段着色器的完整代码在 `metal/live_tests.blood`。

`MTLDevice`、`MTLTexture` 这些在苹果那边是协议，对象没有公开的类。这里照样是类型：`MtlTexture` 直接带着父协议的方法（`label`、`end_encoding`），可空的参数写 `.Some(texture.get())`。

不开窗口，把图层画进纹理（完整代码在 `metal/live_tests.blood` 的 “layers are drawn into a texture without a window”）：

```blood
options.get().set_object_for_key(queue.get(), key.get())     // key 来自 quartzcore.ca_renderer_metal_command_queue()
let r = quartzcore.CaRenderer.renderer_with_mtl_texture(texture.get(), .Some(options.get().as_ns_dictionary()))
r.get().set_layer(.Some(root.get()))
r.get().set_bounds(root.get().bounds())
quartzcore.CaTransaction.flush()
r.get().begin_frame_at_time(quartzcore.ca_current_media_time())
r.get().add_update_rect(r.get().bounds())
r.get().render()
r.get().end_frame()
// 再提交一个空的命令缓冲并等它完成，前面的就都画完了，可以 get_bytes。
```

- 一个图层只在一处画。已经在窗口里的，先用 `set_content_view(.None)` 把视图取下来，画完再放回去，见 `ui_appkit/snapshot.blood`。留在窗口里画出来是空白。
- 不要为了上下方向去翻根图层的 `geometryFlipped`：图标等已经画好的内容会颠倒。画完再翻整张图。

## 声音和语音

包是 `avfaudio`，五个系统都有。例子都在 `avfaudio/live_tests.blood`。

| 要做的事 | 写法 |
|---|---|
| 播放文件 | `AvAudioPlayer.with_contents_of_url(url)?`，`play`、`pause`、`set_current_time`；播完由 `AvAudioPlayerDelegate.on_audio_player_did_finish_playing` 告知 |
| 读写声音文件 | `AvAudioFile.for_reading`、`for_writing`，配 `AvAudioPcmBuffer` |
| 混音、效果 | `AvAudioEngine`；不出声地算结果用 `enable_manual_rendering_mode(.Offline, …)` |
| 改采样率、压成 AAC | `AvAudioConverter.convert(into, from, is_last)` |
| 朗读 | `AvSpeechSynthesizer.speak_utterance`；要数据不要声音用 `write_utterance`，最后一块长度为 0 |

- 朗读期间要留住 `AvSpeechSynthesizer`，放掉就没声音了。
- 录音要在 Info.plist 里写麦克风用途，用 `apple.py app … --info`。录音和真的放出声音都还没有自动测试。
- 在音频线程里逐帧算声音的 `AVAudioSourceNode`、`AVAudioSinkNode` 没有生成；自己算出来的声音放进缓冲，交给 `AvAudioPlayerNode.schedule_buffer`。

## 视频

四个包：`avfoundation`（播放、读写、拍摄）、`avkit`（带控件的播放视图）、`coremedia`（时间、样本）、`corevideo`（画面）。例子在 `avfoundation/live_tests.blood`：写一段视频，再逐帧读回、播放、截一帧。

| 要做的事 | 写法 |
|---|---|
| 时间 | `CmTime.new(1, 30)`、`CmTime.from_seconds(2.5, 600)`、`CmTime.zero()`；`t.seconds()` 是 `Option`，时长还不知道时为 `.None`。加减比较用 `cm_time_add`、`cm_time_compare` 等 |
| 播放 | `AvPlayer.with_player_item(.Some(item))`、`play`、`pause`、`seek_to_time_completion_handler_wait` |
| 知道何时能播、多长 | 用 `observe("status", …)` 等到 `.ReadyToPlay`，再取 `item.duration()`。刚建好时取不到 |
| 播放进度 | `add_periodic_time_observer_for_interval`，返回的对象要自己留住，用完交给 `remove_time_observer` |
| 放进窗口 | macOS 用 `AvPlayerView`，iOS、tvOS、visionOS 用 `AvPlayerViewController`；当视图用时写 `v.handle().to<appkit.NsView>()`。不要控件就用 `AvPlayerLayer` |
| 文件里有什么 | `AvUrlAsset.with_url(url, .None)`、`load_tracks_with_media_type_wait` |
| 截一帧 | `AvAssetImageGenerator.copy_cg_image_at_time_actual_time`；visionOS 没有它，用 `generate_cg_image_asynchronously_for_time` |

- watchOS 能播放，不能读写视频文件。
- 测试里的视频没有声音，也没有打开摄像头：拍摄和录音要用户授权，没有试过。

## 钥匙串和密钥

包是 `security`，五个系统都有。

```blood
let k = security.Keychain.new("dev.blood.demo")
k.set("ada", secret)?            // [u8]
let secret = k.get("ada")?       // Option<Vec<u8>>
k.accounts()?                    // Vec<str>
k.remove("ada")?                 // 没有就是 false
```

- macOS 上 `Keychain.new` 用的是登录钥匙串。别的程序来取，系统会问用户；没签名的程序每次重新编译都算“别的程序”。`Keychain.protected` 是 iOS 那种钥匙串，不会问，但 app 要带钥匙串组的权限签名，否则存和删失败，错误码 -34018，读和列名字只说没有。
- `readable(.SinceUnlockedHere)` 说存的东西什么时候能读，`quiet()` 要问用户时直接失败（-25308）；登录钥匙串另外要 `login_asks(false)`，它管整个程序。应用里用 `caps/safe`，见 `SYSTEM_SERVICES.md`。
- iOS 模拟器里的 app 用 `scripts/apple.py app` 打包就能用，它会写好所需的权限。
- 别的条目用 `sec_item_add`、`sec_item_copy_matching` 等自己拼字典。找不到时失败，`code` 是 -25300。
- 签名、加密、证书：`SecKey`、`SecCertificate`、`SecTrust`，例子在 `security/live_tests.blood`。这些是 C 的对象，没有 `downcast`，从数组里取出来用 `item.handle().to<SecCertificate>()`。
- 早已废弃的 `CSSM…` 没有生成。

## 登录时启动

包是 `servicemanagement`，只有 macOS 有。`SmAppService.main_app_service()` 是自己这个 app，`register()?`、`unregister()?`、`status()`。登录项要用户在系统设置里同意时，`status` 是 `.RequiresApproval`，用 `open_system_settings_login_items` 带用户过去。测试只看状态，没有真的登记过。

## 联网状态

包是 `network`，各系统都有。Network 框架全是 C 函数，生成器不读，所以这个包是手写的，只包含联网状态。

```blood
let monitor = network.PathMonitor.start()
// 以后随时问
if monitor.path() is .Some(p) { p.is_open() }   // 还有 is_expensive、is_constrained、uses_wifi、uses_cellular、uses_cable
monitor.end()
```

- 刚开始时 `path()` 是 `None`，主循环转起来后很快就有。在主线程上用。
- 想在变化时立刻知道：`PathMonitor.start_telling(PathBlocks.of_path(|path| … Path.read(path) …))`，闭包在主线程上调用。
- 要存进自己的状态里：`into_ref`、`from_ref`，和 `Observation` 一样。
- `needs { network.Network }`；`package.blood` 里写 `Dep { name: "network", allow_ffi: true }` 就行，不用再写系统框架。

## 语音识别

包是 `speech`，macOS、iOS、visionOS 能用；tvOS 只有几个类型。

1. `Info.plist` 写 `NSSpeechRecognitionUsageDescription`（用麦克风再写 `NSMicrophoneUsageDescription`），没写就问用户，系统会直接结束程序。
2. `SfSpeechRecognizer.request_authorization_wait(within)?`。
3. 从麦克风：`SfSpeechAudioBufferRecognitionRequest`，把 `avfaudio` 录到的缓冲交给 `append_audio_pcm_buffer`，说完 `end_audio`。从文件：`SfSpeechUrlRecognitionRequest`。
4. `recognition_task_with_request_result_handler(request, Blocks.of_optional_optional { result, error => … })`，结果会来很多次，`is_final` 的是最后一次，文字在 `best_transcription().formatted_string()`。

第 2 步以后要用户同意，没有实际试过。

## 通知

包是 `usernotifications`。例子在 `usernotifications/live_tests.blood`。

- **只能在打包好的程序里用**：`current_notification_center` 在没有打包的程序里会直接让程序结束。Mac 上用 `apple.py app … --on macos`，会签好名。
- 次序是：`request_authorization_with_options_wait` 问用户，`UnNotificationRequest.request_with_identifier(id, content, trigger)` 做一条，`add_notification_request_wait` 排上。`.Provisional` 不问用户，通知只静静地进通知中心。
- 程序在前台时通知默认不显示。要显示就自己写委托，答 `on_user_notification_center_will_present_notification`，并在程序启动时就 `set_delegate`。中心不留住委托，要自己留住。
- 已在 Mac 上打包试过读设置和待发列表；授权、排上、到点、委托收到，这一整套是在 iPhone 模拟器里测的。模拟器刚启动时，系统的通知服务有时一直不答，测试会说 `waited in vain for an answer`，再跑一次就好。

## 网页

包是 `webkit`，macOS、iOS、visionOS 都有。例子在 `webkit/live_tests.blood`。

| 要做的事 | 写法 |
|---|---|
| 放进窗口 | `WkWebView` 在 macOS 上是 `NSView`，在 iOS 上是 `UIView`，这个包两个都不依赖。当视图用时写 `web.handle().to<appkit.NsView>()` 或 `to<uikit.UiView>()` |
| 加载 | `load_request`、`load_html_string`、`load_file_url`；加载完由 `WkNavigationDelegate.on_web_view_did_finish_navigation` 告知。`title` 会比页面晚一点更新 |
| 执行脚本 | `evaluate_java_script_wait(script, within)?`，得到 `NsString`、`NsNumber` 等；脚本出错时失败，domain 是 `WKErrorDomain` |
| 网页发消息过来 | `user_content_controller().add_script_message_handler(handler, name)`，网页里写 `webkit.messageHandlers.NAME.postMessage(…)` |
| 自己回答某种地址 | `configuration.set_url_scheme_handler(handler, scheme)`，要在建网页视图之前 |
| 截图、PDF、查找、Cookie | `take_snapshot_with_configuration_wait`（给 `NSImage` 或 `UIImage`，用 `to<…>()`）、`create_pdf_with_configuration_wait`、`find_string_wait`、`WkHttpCookieStore` |

- 网页视图只能在主线程上用，也不留住委托，要自己留住。
- 同名的类只能注册一次。`WkScriptMessageHandler.adopt` 返回 `false` 只表示系统没登记这个协议，消息照样能收到。
- 旧的 `WebView` 和 `DOM…` 没有生成：只有 macOS 有，10.14 起就废弃了。

## Touch ID、位置、正在播放、文件类型、PDF、认图、手柄、快速查看

每个包的 `live_tests.blood` 里有例子。会弹窗问用户的几步没有实际试过。

| 要做的事 | 写法 |
|---|---|
| 用 Touch ID 或密码确认 | `LaContext.new()`，`can_evaluate_policy(.Authentication)?` 看能不能问，`evaluate_policy_wait(.Authentication, why, within)?` 弹窗并等结果：通过就返回，取消或不对是 `objc.CocoaError`，没等到是 `objc.NoAnswer`。只要指纹用 `.WithBiometrics`。等的时候可以从别处调 `invalidate()` 收回 |
| 位置 | `ClLocationManager` 加 `ClLocationManagerDelegate`（写法同别的委托），`Info.plist` 写 `NSLocationUsageDescription`（iOS 是 `NSLocationWhenInUseUsageDescription`）。`authorization_status()` 只看不问。中心不留住委托 |
| 控制中心里的“正在播放” | `MpNowPlayingInfoCenter.default_center().set_now_playing_info(.Some(dict))`，键是 `mp_media_item_property_title()` 等；macOS 上还要 `set_playback_state` |
| 播放键、耳机上的键 | `MpRemoteCommandCenter.shared_command_center().play_command().add_target_with_handler(Blocks.of_object_to_i64 { _ => MpRemoteCommandHandlerStatus.Success.to_raw() })`，得到的东西交给 `remove_target` 就不再听 |
| 文件类型 | `UtType.type_with_filename_extension(ext)`、`conforms_to_type`，常用的有 `ut_type_png()` 等 |
| PDF | `PdfDocument.with_data`、`page_at_index`；打印用 `print_operation_for_print_info(info, 缩放方式, 自动旋转)`，得到的 `NsObject` 在 macOS 上就是打印操作：`op.get().handle().to<appkit.NsPrintOperation>()` |
| 蓝牙、照片 | `corebluetooth`、`photos`。`Info.plist` 没写用途就去找设备或读照片，系统会直接结束程序 |
| 认图里的文字、条码、人脸 | `vision`：`VnImageRequestHandler.with_cg_image(image, options)` 或 `with_url`、`with_data`，`perform_requests(requests)?`，做完后 `request.get().as_vn_request().results()` 里是各自的 Observation，用 `each<VnRecognizedTextObservation>` 走一遍。这一步会占住线程，放到后台做。文字用 `.Accurate` 时，一台机器上第一次可能要一两分钟（系统在准备模型），之后一秒左右；`.Fast` 没有这个等待。位置是 0 到 1，从左下角算 |
| 手柄 | `gamecontroller`：`GcController.controllers()` 是接着的，`gc_controller_did_connect_notification()` 和 `…_did_disconnect_…` 是接上和断开的通知，用 `NsNotificationCenter.add_observer_for_name` 听；`extended_gamepad()` 里有按键和摇杆，`set_value_changed_handler` 听变化，也可以每帧自己读 `value()` |
| 震动 | `corehaptics`：`ChHapticEvent` 组成 `ChHapticPattern`，手柄的 `haptics()` 给出 `ChHapticEngine`，没有就是 `None` |
| 快速查看 | `quicklookui`：给 `QlPreviewPanel.shared_preview_panel()` 一个数据源（`QlPreviewPanelDataSource` 的 `on_…`），`NsUrl` 本身就是可以显示的一项。面板去问响应链上的谁来管它：自己的窗口或委托要用 `Subclass.on` 回答 `acceptsPreviewPanelControl:`、`beginPreviewPanelControl:`、`endPreviewPanelControl:` |

`CLLocation` 在 27 的 SDK 里搬到了 `_LocationEssentials`，绑定里仍在 `corelocation`。

## 泄漏和版本的检查

- `scripts/leaks.py`：把全部真实调用测试编成独立程序，每个跑 20 遍，再用系统的 `leaks` 查。`verify.sh` 会跑它，`verify.sh fast` 不跑。
- `scripts/oldest_system.sh 程序`：列出程序强引用了哪些比它声明的最低系统还新的符号，五个系统都行。`apple.py` 每次链接后会自动查。你自己的程序也可以拿它查。
- `leaks` 只报再也找不到的内存。窗口和图层要等事件循环转过才真正释放，所以自己写循环测内存时，每轮要让它转一下。
- `objc.Reply` 的回调如果一直没人调用，会留下约 200 字节：它可能迟到，不能替它释放。

## 文件怎么放

```text
appkit/
  package.blood          生成
  *.blood                手写：辅助函数、测试
  sdk/                   全部生成，不手改
    ns_window.blood      一个类一个文件
    bodies.blood         把闭包变成方法
    enums.blood          不属于任何类的枚举
    structs.blood  functions.blood  constants.blood  numbers.blood
    newer.c              旧系统没有的 C 函数从这里跳过去
    ns_string_additions.blood   这个框架给别人的类加的方法
    appkit.blood         总的 bundle
```

类文件里的顺序固定：类型、怎么创建、类方法、对象方法、来自各协议的方法、相关枚举、转换用的 trait、底层调用。枚举跟着名字对应的类走，`NSWindowStyleMask` 就在 `ns_window.blood`。

每个定义之间空一行，说明先写头文件里的注释，再写苹果的原名（`-[NSView addSubview:]`），搜文档时直接用它。超过 110 列就一个参数一行。

## 为什么不沿用 `objc.Id` 和 `objc.Retained`

- 方法不能挂在 `objc.Id<NsFont>` 上，编译器找不到，只能写成 `SysF.ns_font_point_size(f)`。
- 临时对象也是 `linear`，每个都要 `end_autoreleased`，`ui_appkit` 因此改用裸的 `u64` 地址，失去了检查。
- 试过可复制的句柄，写起来最短，但释放后再用会直接段错误，所以没有采用。

## 编译速度

| 包 | 方法和函数 | `blood check` |
|---|---|---|
| foundation | 6,203 | 5 秒 |
| coregraphics | 717 | 3.5 秒 |
| quartzcore | 832 | 3.5 秒 |
| metal | 2,935 | 5 秒 |
| avfaudio | 1,251 | 5 秒 |
| corevideo | 279 | 5 秒 |
| coremedia | 615 | 4 秒 |
| avfoundation | 4,379 | 4 秒 |
| avkit | 500 | 4 秒 |
| security | 936 | 4 秒 |
| servicemanagement | 23 | 4 秒 |
| speech | 121 | 4 秒 |
| usernotifications | 185 | 4 秒 |
| webkit | 813 | 5 秒 |
| appkit | 14,515 | 7 秒 |
| uikit | 11,050 | 5–9 秒 |

后来加的几个包没有单独量过。

原来所有底层调用在一个服务里，`appkit` 要 21 秒；改成一个类一个服务后是 12 秒，每个方法只写自己用到的服务后是 3.6 秒。**依赖 `appkit` 的包**改一行后，`check` 2–4 秒，`test` 3–4 秒，不用重查 `appkit`。

定方案前用假方法测过：

| 包一层的方法数 | `blood check` |
|---|---|
| 2,000 | 1–1.5 秒 |
| 10,000 | 约 5 秒 |
| 20,000 | 约 14 秒 |

现在 Foundation 生成 50,075 个方法，其中 34,952 个来自 `NSObject`，所以必须做到第 4 条。

## 还没做

- 跳过了 784 个：看不出长度的数组、返回的裸指针、C 函数指针、`va_list`，另有返回 block 的（UIKit 有 101 个）。block 里再套 block 的，最里层的参数是对象、`BOOL` 或整数、`CGFloat` 才支持。原因逐条写在各包的 `skipped.tsv`；其中常用的已经手写，见“数组和指针”。
- 父类的类方法不能直接问子类：`+[NSBitmapImageRep canInitWithData:]` 要写 `SysI.ns_image_rep_can_init_with_data(SysB.ns_bitmap_image_rep_class(), …)`。子类在头文件里重新声明的除外。
- `error:` 不在最后一个的方法返回一对值，不是失败，目前只有 `launchedTaskWithExecutableURL:arguments:error:terminationHandler:`。
- 少数名字不顺：`init…` 和类方法同名时后者带 `_2`（`file_url_with_path_2`）；`valueWithCATransform3D:` 成了 `ns_value_value_with_ca_transform_3d`；`NSGlyph` 被当成枚举。
- 值是结构体的常量（`CATransform3DIdentity`）没有生成；`CMTime` 的几个手写了。

## 还没定

- 自建的类不能加自己的实例变量，只有一个 `tag` 和一个 `kept`。
- `NSException`：默认不保护，需要时由调用方自己包一层（C 的意见，照办）。
- `objc.Object.wrap` 不查类型，也不保证对象还在。造 `Ref` 要 `std.Unsafe`，但从活对象取到的 `Ref` 不受限制。
