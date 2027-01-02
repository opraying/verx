# 系统能力：接口和各平台的层

能力写成 `caps/` 里的 `service`，每个平台给一个 `layer`，同一个包里再放一个测试用的。
**要不到时都答 `core/trouble` 的 `Trouble`**：五种，怎么取消，测试里怎么造，见 `ASKING_THE_DEVICE.md`。应用只依赖 `caps/` 的包，在入口用
`provide` 选层。规则见 `PACKAGES.md`。

`hosts/` 里其余的能力不集中迁移：做 GTK、WinUI 等平台的会话用到哪个，就由它照这个写法迁哪个（用户 2026-12-24 定）。

| 接口 | 测试用 | macOS | iPhone、iPad | Linux | 安卓 | Windows | 说明 |
|---|---|---|---|---|---|---|---|
| `data/database` | `Memory`（真的 SQLite，在内存里） | `data/database_sqlite` | 同左 | 同左 | 同左 | 同左 | 各平台同一份，见 `DATABASE.md` |
| `caps/clipboard` | `Clipboard.Memory` | `hosts/apple/clipboard_appkit` | `hosts/apple/clipboard_uikit` | `hosts/linux/clipboard` | `hosts/android/clipboard` | `hosts/windows/clipboard` | |
| `caps/file_panel` | `FilePanels.Scripted([…])` | `hosts/apple/file_panel_appkit` | `hosts/apple/file_panel_uikit` | `hosts/linux/file_panel` | `hosts/android/file_panel` | `hosts/windows/file_panel` | 读文件另用 `Files`，路径能用的平台给 `Files.ByPath`，安卓给 `file_panel_android.ByAddress`；重开以后再打开、写回原件用 `Originals` 和 `Kept`，见下 |
| `caps/photo_panel` | `PhotoPanels.Scripted([…])`，`PhotoPanels.Without(为什么)` | `hosts/apple/photo_panel_appkit` | `hosts/apple/photo_panel_uikit` | | | | 从照片库里选，用相机拍一张；读用 `Files` |
| `caps/notices` | `Notices.Memory`，`Notices.Without(为什么)` | `hosts/apple/notices` | 同左 | `hosts/linux/notices` | `hosts/android/notices` | `hosts/windows/notices` | 通知：发、撤回，和每一条后来怎样了 |
| `caps/outward` | `Outward.Quiet` | `hosts/apple/outward_appkit` | `hosts/apple/outward_uikit` | `hosts/linux/outward` | `hosts/android/outward` | `hosts/windows/outward` | 交给系统：打开地址，在文件管理器里显示，分享菜单，别熄屏 |
| `caps/playing` | `Players.Scripted([…])` | `hosts/apple/playing` | `hosts/apple/playing_uikit` | `hosts/linux/playing` | `hosts/android/playing` | `hosts/windows/playing` | 正在播放什么，和媒体键 |
| `caps/emblem` | `Emblem.Memory` | `hosts/apple/emblem_appkit` | `hosts/apple/emblem_uikit`，只有数字 | `hosts/linux/emblem` | 无：数字由通知决定 | `hosts/windows/emblem` | 应用图标上的数字、进度，和“请用户过来” |
| `caps/device` | `Device.Fixed(电量…, 网络)` | `hosts/apple/device_appkit` | `hosts/apple/device_uikit` | `hosts/linux/device` | `hosts/android/device` | `hosts/windows/device` | 电量、省电、发热、网络，和这是什么设备 |
| `caps/sounds` | `Sounds.Still(多长)`、`Microphone.Scripted`，不许的是 `Microphone.Without(为什么)` | `hosts/apple/sounds` 的 `Player` 和 `Recorder`，加 `audio_apple.Mac` | 同左，加 `audio_apple.Phone` | `hosts/linux/sounds` 的 `Sounds` 和 `Recorder` | `hosts/android/sounds` 的 `System` 和 `Recorder` | `hosts/windows/sounds` 的 `Player` 和 `Recorder` | 放声音文件，录音；`note`、`tone`、`wav` 是纯计算 |
| `caps/spoken` | `Reader.Quiet([语言])`、`Ear.Scripted([话])` | `hosts/apple/spoken` 的 `Voice` 和 `Dictation`，加 `audio_apple.Mac` | 同左，加 `audio_apple.Phone` | `hosts/linux/spoken` 的 `Voice`；听写没有，`Deaf` 会说明 | `hosts/android/spoken` 的 `Aloud` 和 `Ear` | `hosts/windows/spoken` 的 `Voice` 和 `Dictation` | 朗读文字，听写。不叫 `speech`，因为苹果的绑定叫这个 |
| `caps/location` | `Locator.Fixed(在哪)` | `hosts/apple/location` | 同左 | `hosts/linux/location` | `hosts/android/location` 的 `Rough` 或 `Exact` | `hosts/windows/location` | 设备在哪，和两点的距离 |
| `caps/permissions` | `Permissions.Scripted([(哪种, 现状)], [(哪种, 回答)])` | `hosts/apple/permissions_appkit` | `hosts/apple/permissions_uikit` | 无 | `hosts/android/permissions` 的 `System([要问的])` | `hosts/windows/permissions` | 用户许可了什么：先看、再问、再去设置，八种 |
| `caps/identity` | `Identity.Always(方式, 答案)` | `hosts/apple/identity` 的 `Mac` | `hosts/apple/identity` 的 `Phone` | `hosts/linux/identity` | `hosts/android/identity` | `hosts/windows/identity` | 拿着设备的是不是主人：指纹、脸、锁屏密码 |
| `caps/safe` | `Safe.Memory`，`SafeTrial` 能锁上、能拒绝 | `hosts/apple/safe` 的 `Own`，没有签名的用 `Login` | `hosts/apple/safe` 的 `Own` | 无 | 无 | 无 | 存密钥、令牌和密码，只有这个应用拿得到 |
| `caps/formats` | `Formats.Plain`，写成数据那样，不分地区 | `hosts/apple/formats`，用 `hosts/apple/intl` | 同左 | `hosts/linux/formats` | `hosts/android/formats` | `hosts/windows/formats` | 按读者的地区写数字、钱、日期、列表和名称，比较大小，分词分句 |
| `caps/images` | `Images.Raw`，只认自己写的 | 无，见 `hosts/apple/pictures` | 无 | `hosts/linux/images` | `hosts/android/images` | `hosts/windows/images` | 从文件读图、写成文件、取影片里的一帧 |
| `caps/pads` | `Pads.Held([手柄])` | `hosts/apple/pads` | 同左 | `hosts/linux/pads` | `hosts/android/pads` | `hosts/windows/pads` | 游戏手柄：按了什么，摇杆在哪，震动 |
| `caps/around` | `Around.Fixed([别人提供的])` | `hosts/apple/around` | 同左 | `hosts/linux/around` | `hosts/android/around` | `hosts/windows/around` | 局域网里别人提供什么（Bonjour），和让别人找到自己 |
| `caps/lasting` | `Sockets.Scripted([(话, 怎么断)])`；服务器推送用 `http.Client.Stub` | `hosts/apple/lasting` 的 `Wires` | 同左 | `Sockets.Live` | `hosts/android/lasting` 的 `Wires` | `Sockets.Live` | 一直连着的：服务器推送（SSE，各平台都行，只要有 `http.Client`）和 WebSocket，断了自己接回来 |

`apps/gallery/abilities` 是画廊里都用到的几页，各平台共用；每个平台的画廊入口给它这些层，就能照着试：`apps/gallery/cmd/ios`、`linux`、`windows`、`android`。没有自己的页的入口直接用 `ui_abilities.Gallery`，它是画廊加上这几页。
`probes/abilities` 是同样几页单独的程序，等三个平台的画廊都在机器上看过就删。
页面没有打开之前不问设备，离开时停掉录音、定位和手柄；数据库也是那一页要用时才开。

```blood
// 应用
provide { appkit.AppKit, bell.Ringing, std.sys.SystemFs, clipboard_appkit.AppKit, file_panel_appkit.AppKit, file_panel.Files.ByPath } { app() }
// 测试：用户选了一个文件，下一次离开
provide { std.sys.MemFs, clipboard.Clipboard.Memory, file_panel.FilePanels.Scripted([.Chooses(["/a.json"]), .Leaves]), file_panel.Files.ByPath } { … }
```

## 文件面板

- 打开得到编号，打不开就失败，带着 `Trouble`（见 `ASKING_THE_DEVICE.md`）。用户答了，铃 `file_panel.ANSWERED` 响，再问 `answer(编号)`。铃不说是哪一个。
- 同时只有一个：开新的，旧的就结束。结束了的编号答 `Over`。
- 要保存就用 `save(名字, 内容)`，由层来写；写不进去答 `Not(原因)`，用户离开也是 `Not`，种类是 `Cancelled`。`place` 只问路径，给反复保存的文档和自己写文件的东西
  （例如打印成 PDF），没有路径的平台失败，种类是 `Missing`，先看 `has_paths`。
- 选中的是 `File { name, address }`。只有 `has_paths` 时 `address` 才是路径，所以读要用 `Files.read`，它可以在别的线程上做。
- 文件可能很大时用 `Files.first(f, 最多多少字节)`；选中的是文件夹时用 `Files.list(文件夹)`，得到 `Item { file, folder, bytes }`，按名字排好，文件夹里的文件夹再列一次。
  两个都会等磁盘，请放到后台：`apps/gallery/abilities` 的 `reading.blood` 是例子。
- 地址只在这次运行里有效。“最近打开”和写回原件用 `Originals` 和 `Kept`，现在只有 Mac、iPhone 和 iPad 有（`hosts/apple/file_kept` 的 `Mac`、`Phone`）：
  - `Originals.pick` 和 `choose` 是同一个面板，答案也从 `FilePanels.answer` 来，但给的是原件；iPhone 上 `choose` 给的是副本，留下它或写回它答 `Refused`。别的平台的面板本来就给原件，用 `Originals.OfPanels`。
  - `Kept.keep` 得到一段文字，存起来；下次启动用 `Kept.again` 打开，文件改了名、搬了家也找得到。返回里有 `renewed` 就换掉旧的那段。文字只在这台机器、这个应用里有用，不要给别人。
  - `Kept.write` 先写好新文件再替换，失败时原件不变；只读的答 `Refused`。别的程序在这期间改过文件，它不会发现。
  - `pick` 在主线程；`Kept` 会等磁盘和 iCloud，放到后台。两个都不给 guest。
  - `scripts/files.py` 在 iPhone 模拟器里用真的触摸试。真机没有试过；模拟器的权限比真机松，所以它不能说明权限在真机上留得住。
- 几方都要开面板时（应用自己和各个 guest），每一方套一层 `FilePanels.For(编号, owners)`，互相看不到也关不掉；通知同样有 `Notices.For`。见 `GUEST_INTERPRETER.md`。
- **`Files.ByPath` 不限制路径**：应用能读的任何文件，拿到这个服务的 guest 都能读，不只是用户选的那些。现在没有加限制，所以只给自己写的 guest 用。
- iPhone、iPad 上，旧面板还在收起、或应用还没到前面时，UIKit 会丢掉新面板；层会等到能显示再显示。第一次打开要几秒。
- macOS 的沙盒只许写用户选的那一个文件，旁边不能放临时文件。`save` 遇到这种情况原地写，用 `sandbox-exec` 试过。
- 在输入框里粘贴文件或截图（Mac、iPhone、iPad、网页），外面一层的 `files_dropped` 一样听得到；粘贴的是字就照常进输入框。Linux、Windows、安卓还没有。别的应用和网页给的东西不可信：读之前先看类型和大小。
- **网页**用浏览器的面板（`hosts/web/ui/src/given.ts`）：只有用户刚按过什么时才打得开，否则失败，种类是 `NotNow`。地址是 `blob:…#/名字`，页面和后台都能读；页面里读会停住，大文件请放到后台。
  拖进来的（`files_dropped`）也是这种地址，用 `File.at` 变成 `File`；文件夹的以 `/` 结尾，可以 `Files.list`。
  没有路径，`place` 答 `Missing`；`button` 和 `from` 不起作用；空文件夹和没选分不出来，都答 `Cancelled`。`save` 在没有保存面板的浏览器里、或在别人的网页里，改成下载，那时浏览器不说写成了没有，直接答 `Saved`。

## 照片

- `PhotoPanels.choose(Wanted { most, largest })` 打开系统的照片库，`take(largest)` 打开相机拍一张。编号、铃（`photo_panel.ANSWERED`）、`answer`、`end`、`PhotoPanels.For` 都和文件面板一样。
- 选照片不用许可：选择器是系统的，应用只拿到用户选的那几张。相机要许可，还要在 `verx.jsonc` 里写用途（`camera`）；没写、没有相机答 `Missing`，用户不许答 `Refused`。
- 答案是 `Photos { files, missed }`，照点选的顺序；`missed` 是没取到的张数，例如照片还在 iCloud、又没有网。一张都没取到才答 `Not`。选完到取到之间答 `Waiting`，铃会响好几次。
- 文件是临时的，`end` 时删掉，应用要留就先拷走。读用 `Files.read`，路径能用的平台给 `Files.ByPath`。
- 得到的是 JPEG、PNG 或 GIF，HEIC 变成 JPEG。位置、时间、相机型号都去掉，只留方向标记：按它显示就是正的。`largest` 大于 0 而照片更大时重新编码，这时才真的转正；看得透的存成 PNG，会动的 PNG、GIF 不缩。
- 只有照片，没有影片；实况照片只给静态的那张。
- Mac 没有拍照的面板，`take` 答 `Missing`，先看 `can_take`。Linux、Windows、安卓还没有真的层，给 `PhotoPanels.Without(trouble.missing(photo_panel.NOT_HERE))`。
- 网页（`hosts/web/ui/src/photos.ts`）打开浏览器自己的选择框，只在用户点按或按键时能开；选多了只取前 `most` 张。JPEG 和 PNG 去掉位置、时间和文字，不重新压缩；要缩小的才重画，`take` 总给 JPEG。会动的 PNG 和 WebP 也去掉这些，仍然会动；GIF 原样给。只有手机的浏览器能直接开相机（`can_take`）。
- `scripts/photos.py` 在 iPhone 模拟器里用真的触摸试选择、取消和下拉。模拟器没有相机，真的拍还没有试过；Mac 的面板只试过不显示出来的那部分。

## 剪贴板

- `kinds` 只问有哪几种，不读内容。粘贴按钮用它决定能不能按，因为 iOS 一读就可能提示用户。
- `write` 没有可写的就答 `false`，原来的留着。`secret` 给密码用，保存剪贴板历史的程序会跳过它。
- 组件里复制文字照旧用 `ui_host` 的 `.Copy`，不需要这个服务。
- **网页**：只有在用户按了按钮、选了菜单或按了快捷键的那一次更新里才读得到，别的时候 `read` 答空的，控制台有说明。浏览器可能先问用户，这时应用停着等；不许就答空的。没读过以前 `kinds` 把可能有的都列上，
  因为浏览器不肯先说。文件不能复制，`secret` 没有标记可用；别的应用复制了什么，旧一点的浏览器只有回到页面时才当作变了。

## 通知

- `Notices.post` 发出去就回来，结果之后在 `news()` 里：显示了、点了、按了哪个按钮、关掉、没显示和原因。铃 `notices.NEWS` 响就去取；
  有的系统要几步才显示得出来，下一步就在取的时候走，所以铃响了一定要取。
- 同一个 `id` 再发一次就是替换。点了通知，应用的窗口会到前面来。
- `Notices.plan(n, when)` 以后再显示，应用没开着也一样：`After` 过多少秒，`At` 某个时刻，`Daily` 和 `Weekly` 每天每周，按用户当地的钟，换时区、换夏令时都跟着钟走。`planned()` 是还没到的那些。
  `remove` 和 `remove_all` 也取消它们。时间不对或已经过了，`news()` 里是 `.Not`，不会替你改。苹果的系统、安卓和 Windows 做得到，Linux 和网页一律答 `.Not`，原因是 `Missing`：
  Linux 的桌面没有这样的接口，应用没开着就没人来发；网页关了也一样。
- 安卓上由应用自己记着还没到的，只向系统要最近一条的闹钟，到点系统在后台把应用叫起来发，没有窗口。为了省电会晚几分钟；应用自己在清单里要了准点闹钟的许可、用户也给了，就准时。错过几次只补一次。
  到点时铃照样响，应用要照常去取 `news()`，不取就不发，也不挂下一条。用户在设置里强行停止应用以后，要再打开一次才接着来。
  重启手机、更新应用以后闹钟就没了，再打开一次应用才接着来；改了时区也要打开一次才跟上。要一直准（比如闹钟应用）就用 `notices_android.ThroughRestarts` 代替 `System`：多一项不问用户的许可 `RECEIVE_BOOT_COMPLETED`，
  每次开机、更新、改时间时应用在后台被叫起来一次，只重新挂闹钟。没用它的应用没有这项许可。`scripts/android_notices.py` 在安卓 13 以后的手机或模拟器上试这些，`--made` 只查许可。
- Windows 上由系统记着，到点它自己弹，程序没开着也一样；那时弹的没有 `Shown`，点击和按钮照样有。Windows 不会重复，所以 `Daily` 一次排 60 天、`Weekly` 排 26 周，以后每次启动，少了一半就补满，
  换了时区就重排：**应用 60 天（每周的 26 周）没打开过，就不再来了**。从没发过通知的程序，Windows 会把它排的悄悄丢掉（文档没写，试出来的），所以这次运行第一次排之前，层先发一条不弹出、5 秒就过期的。
- 苹果：iPhone 最多留 64 条没到的，再多答 `.Not`。应用没开着时到的，下次打开不一定有 `Shown`；点击和按钮不会丢，在第一次 `news()` 里。iPhone 上按通知的按钮，应用在后台启动，
  当场就能在 `news()` 里看到，用户看不见它的窗口。层要在开窗口以前就提供，见 `notices_apple.Un`。`scripts/notices.py` 在 iPhone 模拟器里用真的触摸试这些。Mac 上没开着时点击还没有试过。
- **推送令牌**（`caps/events` 的 `Pushes`，现在只有苹果的有，也是 `notices_apple.Un`）：每次启动调用 `register()`，铃 `events.TOKEN` 响了就用 `token()` 取，得到小写的十六进制，由应用交给自己的服务器。`register` 不问用户，
  问用户的是 `allow`。没有推送签名和没打包的答 `Not`，种类是 `Missing`；没有网时可以一直是 `Waiting`。令牌算用户数据，不要写进日志，所以 `Token` 没有 `Show`，写 `"$token"` 编译不过；层只把它留在内存里。
  没签名时的回答在 iPhone 模拟器和 Mac 上都试过，真的令牌和真的推送还没有试过。
- Windows 走 `Windows.UI.Notifications`，层写成 `notices_toast.Toasts("Tea")`，这个名字是用户看到的。没有安装过的程序要在注册表
  `HKCU\Software\Classes\AppUserModelId\程序名` 里报上名字，层会写，连同程序在哪。程序退出以后留在通知中心里的，点消息或按钮会重新启动它，`news()` 里照样有 `Opened` 或 `Chosen`；
  卸载前调用 `notices_toast.forget_us()` 把登记撤掉。显示、替换、撤回在真机上试过；点击是照系统的做法直接调用激活接口试的，开着和没开都到了，没有用鼠标点过真的横幅（测试机上横幅不弹）。
- Linux 走 D-Bus 的 `org.freedesktop.Notifications`。Flatpak 沙盒里要改走 portal，还没有做。
- **网页**用浏览器的通知（`hosts/web/ui/src/notices.ts`）：第一次会问用户，不许答 `Refused`，没回答就关掉答 `NotNow`。没有按钮。网页关掉以后就没有人听结果了。

## 交给系统，和媒体键

- `Outward.open("https://…")` 答 `false` 是没有应用能开。做不到的一律答 `false` 或 `None`，应用据此说明。分享另说，见下面。
- `stay_awake` 得到编号，用完给 `may_sleep`。Linux 走 `org.freedesktop.ScreenSaver`，桌面没有它就答 `None`。
- `Players.listen` 之后媒体键才归这个应用，`end` 还回去。开始、暂停、跳转时 `show` 一次，中间系统自己数。铃 `playing.WISHED` 响了一定要取 `wishes()`：
  Linux 上面板问的问题也在那时回答。
- Linux 用 `playerctl` 试过曲目、进度、下一首、跳转和暂停；“在文件管理器里显示”和“别熄屏”只跟扮演的服务试过，没在 GNOME、KDE 上试。
- Windows 的 `open` 先看有没有程序登记过这个方案，没有就答 `false`：不看的话系统会请用户去商店里找一个，还算成功。只认地址，`notepad.exe` 这样的程序名不会被启动。
  分享菜单由 `ui_winui.share` 打开，它开着的时候应用的窗口点不了。媒体键走 `SystemMediaTransportControls`，用系统自己的控制接口从外面试过曲目、进度、下一首、跳转和暂停；
  真的键盘上的媒体键没有试。

### 分享出去，收进来

```blood
.Share => h.shared = outward.Outward.share(outward.Shared { title: "茶", address: "https://example.org/tea", made: [outward.Made { name: "tea.png", bytes }] })?
// `outward.SHARED` 响的时候：
match outward.Outward.shared(h.shared) { .Waiting => (), .Taken(by) => …, .Not(t) => if t.worth_saying() { … }, .Over => … }
```

- `Shared` 里 `text`、`address`、`files`（用户给的文件）和 `made`（只在内存里的，名字带后缀）可以一起给；`title` 是邮件的主题，单独一个 `title` 不算东西。`end_share` 关掉菜单、忘掉答复。一次只开一个，新的顶掉旧的。
- **Mac、iPhone、iPad** 都能给，也说得出结果。Mac 说的是应用的名字；iPhone 只说得出系统自己的几个（Mail、Messages、AirDrop、Print），别的是 `""`。
  Mac 上有的应用拿走了不说一声，就一直是 `Waiting`：不要让界面等它。
- `made` 先写进临时文件夹，提供这一层的程序结束时才删，因为对方可能过很久才读。程序被强行结束时留给系统清理。
- iPhone 上，`Info.plist` 没写 `NSPhotoLibraryAddUsageDescription` 就不显示“存储图像”：写都没写而用户点了它，系统会结束应用。
- **Windows、安卓**现在只收文字和地址，给文件答 `Missing`；菜单一出来就答 `Taken("")`，系统不说后来怎样。**Linux** 没有这种菜单。**网页**用 `navigator.share`，能给 `made`，不能给 `files`；分享完同样响铃 `outward.SHARED`。
- **收进来**：用我们的应用打开的文件、拖到图标上的文件、点开的链接，都从 `u.opened()` 来，应用没开着时也是。`file_panel.File.opened(地址)` 把文件的地址变成 `File`，交给 `Files.read`；链接得到 `None`。
- 应用能打开什么，写在 `Info.plist` 的 `CFBundleDocumentTypes`（文件）和 `CFBundleURLTypes`（链接）里，样子见 `probes/abilities/verx.jsonc`。用 `verx` 时写在 `verx.jsonc` 的 `info_plist`，用 `scripts/apple.py` 时用 `--info`。Mac 上不写就拖不到图标上。
- iPhone、iPad 上写了 `LSSupportsOpeningDocumentsInPlace`，得到的是别人的原件，`ui_uikit` 替应用拿着读写它的许可，直到界面关闭；没写时（有时写了也是）得到 `Documents/Inbox` 里的一份拷贝，用完自己删。模拟器里试过的是拷贝，原件要真机才试得到。
- 在别的应用的分享面板里直接选我们的应用：`verx` 能把第二个程序装进应用包（`verx.jsonc` 的 `apple.extensions` 和 `apple.groups`），示例是 `apps/inbox`。
  扩展是一个单独的程序：自己登记 `BloodExtension` 这个类，再调 `foundation.run_extension()`；和应用只经过 `foundation.shared_folder("group.…")` 这个共用文件夹交换东西。
  iPhone 模拟器里跑过。真机要给两个程序各配一份描述文件，都写明同一个 group，还没试过；Mac 版只测了布局和签名，没有装上跑过。
  扩展里还不能用我们自己的界面（`ui_uikit` 要一个窗口），现在直接用 UIKit，这是 P4。

### 只有 Mac 有的三样

| 做什么 | 用什么 | 怎样不留残余 |
|---|---|---|
| 全局快捷键 | `u.hotkey("cmd+shift+p")`：`.Pressed`，或者 `.Refused`（别人占着） | 视图里不再写它，或者应用退出，系统就收回 |
| 登录时打开 | `computer.at_login()`、`open_at_login(开关)`、`open_login_settings()` | 登录项会留到 `open_at_login(false)`；要打包后才能用，没打包答 `.Never` |
| 移到废纸篓 | `computer.throw_away(路径)`，答现在在哪里 | 用户可以放回去；应用用答的路径也可以 |

登录项没有真的登记过：测试会在运行它的 Mac 上留下一条。

## 设备

- 先问一次 `Device.power()`、`network()`，之后变了会响 `device.CHANGED`，再问就是。不要定时问。
- `Power.battery` 是 `None` 就是没有电池。`heat.is_hot()` 起应用该少做事。`Network.metered` 是用户可能要按量付钱：大文件先等等或先问。
  `Network.works` 是系统真的连上过互联网，酒店的网没登录时是 `false`。
- 安卓：模拟器上用系统命令改过电量、拔电源、省电、过热、断网和恢复，界面都跟着变。Android 9 不说发热，一直答 `Usual`。
- Linux：电量问 UPower，省电问 power-profiles-daemon，网络问 GLib 和内核，发热看内核的传感器离厂家定的界限多近。发热没有人通知，别的变了或应用问时才看。
  用扮演的 UPower 试过电量、充电、省电的变化；真的电池没有试（测试机是 WSL，没有电池，也没有厂家和型号）。
- Windows：电量和省电问系统的 `PowerManager`，网络问 `NetworkInformation`，变了都会响。发热看系统为了降温把处理器压到了几成，没有人通知，问时才看。
  在一台没有电池、接网线的台式机上试过；电池、省电、按流量计费的网络没有试。

## 声音

- `Sounds.open(路径或地址, .Music)` 就能 `play`，不用等它读好；播不了的原因在 `now(s).state` 里。`.Signal` 是短的提示音，不会让别的应用停下。
- 放的时候要听 `sounds.CHANGED` 并问 `now`：播完、来电话、拔耳机都在那时处理，界面也就跟着变。
- `Microphone.start("….m4a")` 第一次会问用户，答了响 `sounds.ALLOWED`；录着的时候一秒问几次 `now`，得到长度和音量。`stop` 之后文件才完整；`end` 是不要了，文件会删掉。
- 安卓：在模拟器上试过放、停、播完、录音的许可、暂停和继续、放录下来的；用模拟的来电试过自动停，挂断后接着放。模拟器的麦克风没有声音，
  音量没有验证过；拔耳机没有试。应用不在前面时系统会关掉麦克风，长时间在后台放要加 `playing_android`。
- Linux 用 GStreamer。几个应用同时出声是平常的，拔了耳机就从别处接着放，都不会自动停；麦克风没有许可要问。录成 AAC 的 `.m4a`，
  发行版没装 AAC 的编码器就用 Opus。声音服务可能不回答，所以打开和停下都在另外的线程上，窗口不会跟着卡住。在 PipeWire 上试过放、停、播完、录音、
  暂停和继续、放录下来的；网上的电台没有试。
- Windows 放用 `MediaPlayer`，录用 `MediaCapture`，录成 AAC 的 `.m4a`。试过放、放到末尾、跳到中间，播不了的说得出原因。**录音没有试过**：代码写了，没有在测试机上开过麦克风。
- 苹果用 `sounds_apple`。iPhone 上声音同一时刻归一个应用，要先说拿来做什么，这件事在 `audio_apple`：手机提供 `Phone`，Mac 提供 `Mac`（什么都不做），朗读也用它。
  `.Music` 让别的应用停下，静音开关不管它；`.Signal` 和别的一起响，静音时不响；录音时自己放的声音走扬声器。都用完了才还给别的应用。
  录音要 `NSMicrophoneUsageDescription`，没有就答 `Not`（`Refused`），不会问。后台接着放要 Info.plist 的 `UIBackgroundModes` 有 `audio`。
  Mac 上自动测试真的放完、重放、暂停、跳过；iPhone 模拟器里真的放完、录音、停下再重放录音；来电话、拔耳机没有试。
- 应用自己一直响的合成音（按住就响、换音高不断开）和波形轮廓仍在 `hosts/apple/sound`，只有苹果有。


## 朗读和听写

- `Reader.read(文字, "en-US", 1.0)` 接替正在读的，读完或读不了都响 `spoken.READ`。语言写 `""` 是设备的语言。
- `Ear.listen` 之后每次 `spoken.HEARD` 响就取 `hear()`：`Began`，几次 `Words`（每次都是到现在为止的全部，前面的可能会改），最后一定有一个 `Over`。
  没人说话时有的系统会自己结束，安卓就是。`alone` 是声音不许离开设备。
- 安卓：这两样都是别的应用做的，清单里要用 `<queries>` 写明，`scripts/android.py` 看到程序里有它们的名字就会写；用别的工具打包要自己加。
  在模拟器上试过读完、停下、听写打开和没听到时结束。模拟器的麦克风没有声音，所以没有验证过真的写出字来。
- Linux 朗读用 Speech Dispatcher，就是读屏软件用的那个，好不好听看装了什么声音（一般是 eSpeak）。没有哪个桌面带听写，`Deaf` 照实说。
- Windows 朗读用系统装着的声音，试过读完和没有那种语言的声音。听写用系统的识别器，要用户在设置里打开“联机语音识别”，`alone` 一律答不行，因为声音会送出去；**没有真的开麦克风试过**。
- 苹果用 `spoken_apple`，和 `sounds_apple` 一样要 `audio_apple`。朗读时别的声音变小，读完恢复。听写要 `NSMicrophoneUsageDescription` 和 `NSSpeechRecognitionUsageDescription`，
  没有就答一个带原因的 `Over`。Mac 上自动测试无声地读完、停下过；iPhone 模拟器里读完会自己复原，对着它念一句英语，一字不差地写了出来。


## 在哪，和是不是主人

- `Locator.follow(100.0)` 是“知道到一百米以内就够”，数字越小越费电。`location.MOVED` 响了问 `now()`；不用了要 `end`。
- 安卓有两个层：`Rough` 只要大概位置，`Exact` 才要精确的，用户仍可以只给大概的。选哪个层，清单里就写哪个权限，所以不需要精确就用 `Rough`。
  不到 100 米时才用卫星。模拟器上试过许可、换地方、系统里关掉和打开定位、用完不再占用；模拟器没有网络定位，所以大于 100 米的没有收到过位置。
- `Identity.ask("显示笔记")` 打开系统的对话框，`identity.ANSWERED` 响了问 `answer()`。答案留到下一次问或 `end`，所以锁上时要 `end`。
  `way()` 是 `None` 就是设备没有锁，应用要自己决定怎么办。它只是问一次，不会加密数据。
- 安卓：在模拟器上用 PIN 试过通过、离开和没有锁屏的情况；指纹、脸，和 Android 10 以前走锁屏确认页的那条路没有试。
- Linux 的位置来自 GeoClue。GNOME 对所有应用只有一个开关，新装的是关着的，这时答的是用户不让；只有沙盒里的应用才一个一个问。
  在 GNOME 上试过开关两种情况，位置是写在文件里的，没有用真的 Wi-Fi 试。
- Linux 问是不是主人用 polkit，由桌面弹窗要指纹或密码。它只问事先登记过的事：应用要把 `<id>.policy` 装进 `/usr/share/polkit-1/actions/`，
  动作叫 `<id>.identity`，样子见 `probes/abilities/cmd/linux`。窗口上的话也写在那里，`why` 看不到；Flatpak 里装不了。
  用扮演的 polkit 试过通过和离开；真的只试过 root，它总是直接通过，所以没有见过真的弹窗。
- Windows 的位置来自 `Geolocator`：设置里不让应用知道位置时答的是用户不让。
- Windows 问是不是主人用 Windows Hello，对话框由系统弹在窗口前面。没有设过 Hello（至少一个 PIN）就没有 `way()`，测试机就是这样，所以没有见过真的弹窗。
- 苹果的位置在 `location_apple.Core`，Mac 和 iPhone 同一个。Info.plist 要有 `NSLocationWhenInUseUsageDescription`（Mac 是 `NSLocationUsageDescription`），没有就答 `Not`，不会问。
  用户还没回答时答 `Looking`；用户可以只给大概位置，那时 `within` 是几公里。iPhone 模拟器里试过询问、答应、收到地点；拒绝、只给大概、真机没有试。
- 苹果的“是不是主人”在 `identity_apple`，`Mac` 和 `Phone` 两个层，差别只是 Mac 把 `why` 接在“某某想要”后面，所以第一个字母改成小写。
  用 Face ID 要写 `NSFaceIDUsageDescription`，不写就直接问锁屏密码。iPhone 模拟器里试过脸认出、认不出后取消；锁屏密码、Touch ID、真机没有试，Mac 上没有真的弹过。


## 密钥和令牌

```blood
provide { safe_apple.Own("org.example.notes") } { … }        // 名字用应用自己的 id

safe.Safe.keep("token", bytes, safe.Rule {})?                // 换掉原来的
safe.Safe.read("token")?                                     // Option<Vec<u8>>，None 是没有
safe.Safe.remove("token")?                                   // 没有就是 false
safe.Safe.names()?                                           // 只有自己的
```

- **几种结果分得开**：没有是 `None`；要不到是 `Trouble`（见 `ASKING_THE_DEVICE.md`）：`NotNow` 是设备锁着，过一会儿再读，**不要当成没登录**；`Refused` 是系统或用户不让，再试也没用；别的是 `Failed`。
- `Rule` 说什么时候能读：`.Unlocked`（默认）只在解锁时，`.SinceUnlocked` 是开机后解锁过一次就行，给后台用。默认只在这台设备上，`moves: true` 才跟着加密备份到新设备。
- 从不弹窗问用户。大的东西不要放进来：存一把钥匙，东西加密了放在文件里。
- 应用升级以后还在。iPhone 和 iPad 上删掉应用再装，通常也还在，所以第一次启动时可能读到以前的，要先看它还能不能用。
- Mac 上两个层。`Own` 是和 iPhone 一样的钥匙串，别的应用问不到，`Rule` 有用，但应用要签名并带钥匙串组或应用 id；没有时 `keep`、`remove` 答 `Refused`，**`read` 和 `names` 却只说没有**，系统就是这么答的。
  `Login` 是登录钥匙串，不用签名。认的是存它的那个程序，新版本由同一个开发者签名才认；没签名的每次编译都算另一个程序，读旧的要用户点头，这里不问，直接答 `Refused`。`Rule` 对它没有用。
- 测试：`Safe.Memory` 加 `SafeTrial.lock(true)`、`SafeTrial.refuse(.Some("…"))`。
- **guest** 默认拿不到。应用允许时，宿主给每个 guest 提供一个名字不同的层，例如 `Own("org.example.notes.guest.ID")`，在里面用 `Safe.reply` 回答；guest 那边是 `Safe.Far`。
  名字由宿主定，不能用 guest 自己说的，否则它读得到别人的。删掉 guest 时，宿主在它的层里把 `names()` 都 `remove` 掉。这一步还没有接到 `guest_ui_host`。
- 试过的：Mac 的 `Login` 存、换、删、列名字，和别的名字互相看不见；没签名的 `Own`；iPhone 模拟器里的 `Own`，装一遍新的和删掉再装以后都还读得到（`e2e/safe`）。**没有试过**：真的 iPhone、iPad，签了名的 Mac 应用里的 `Own`，锁着时读。安卓、Windows、Linux 还没有。

## 按地区写，和读写图片

- 地区写 `""` 是用户的地区，否则是 `"de-DE"` 这样的标签。排序用 `formats.sort`，数字按大小排时写 `numbers: true`。
- `Images.read(文件, 640)` 得到最长边不超过 640、已经转正的图；`write` 写成 PNG、JPEG、WebP，不是每个系统都会写 HEIC，安卓就不会，会说明原因。
  两样都可以在任何线程做，大图应放到后台。
- **检查一个平台的层**：`formats.trial()` 和 `images.trial()` 返回做得和约定不一样的地方，空的就是都对。
  安卓的在 `probes/android/trials`，用 `scripts/android.py app probes/android/trials --run --there --log 8` 跑，在 Android 15 的模拟器上两样都是空的。
  `frame` 要有一部影片，不在里面，另外用录屏的 mp4 试过。照片只试过转 90° 的（EXIF 6），其余方向和真的 HEIC 照片没有试。
- Linux 的格式用系统的 ICU（67 起，运行时才找，没有就和 `Plain` 一样）；用户可以给数字和日期另选一个国家，`""` 照那个。
  图片用 gdk-pixbuf，影片用 GStreamer。WebP 和 HEIC 要发行版装了读它们的插件，HEIC 只能读不能写。广色域的图会换成 sRGB。
  两个 `trial()` 都是空的；另外试过影片的开头、中间、末尾和转了 90° 的，Display P3 的 PNG 和 JPEG，真的 HEIC 和 WebP。
- Windows 的格式用系统自带的 ICU（Windows 10 1903 起），图片用系统的解码器，影片用 Media Foundation。WebP 能读不能写；HEIC 和 AVIF 要装商店里的扩展，广色域的图换成 sRGB。
  两个 `trial()` 都是空的；另外试过影片的开头、中间和末尾。转了方向的影片、真的 HEIC 和广色域照片没有试。

## 手柄和局域网

- `Pads.follow()` 之后，`pads.CHANGED` 在接上、拔掉时响；按键和摇杆没有铃，要每帧问 `now()`。跟着的时候手柄的键只归应用，不会按到界面上的东西，
  `end` 之后又由系统当方向键和返回键用。
- 安卓只把手柄的事件告诉有焦点的界面，所以由 `ui_android` 记着，别的包用 `ui_android.hold_pads(true)` 和 `held_pads()`。
  在模拟器上用系统的 `uinput` 造了一个 Xbox 手柄，试过接上、两根摇杆、按键、扳机、十字键、震动和拔掉。真的手柄、电量，和 Android 12 以前的震动没有试。
- Linux 直接读内核的 `/dev/input`，坐在电脑前的用户本来就有权限，Flatpak 要 `--device=input`。用 `uinput` 造的 Xbox 手柄试过接上、摇杆、按键、
  扳机、震动和拔掉。真的手柄没有试；内核只当成老式摇杆、说不出哪个键是哪个的，不算在内。
- `Around.look("_ipp._tcp")` 开始找，`around.CHANGED` 响了问 `now`；在哪要另外用 `find_out` 问。`stand` 只是公布，端口要应用自己听。
- 安卓：只有蜂窝网络时没有局域网，`standing` 一直是 `Waiting`，连上 Wi-Fi 就继续。撤回以后，系统记着的旧消息可能还会被找到一会儿。
  在模拟器的 Wi-Fi 上试过公布、找到自己、问出地址和附注、撤回；没有和另一台设备互相找过。
- Linux 问 Avahi；没装或没开，`now` 会说。名字被占时自动改成 `名字 #2`。试过找到、问出地址和附注、公布和改名，都在同一台电脑上。
- Windows 的手柄用 `Windows.Gaming.Input`，只有应用在最前面时才有数。**没有接过真的手柄**，只试了没有手柄时的答案。
- Windows 的局域网用系统自带的 DNS 接口。试过公布、找到、问出地址和附注、撤回，也找到过 Mac 公布的。系统不说谁走了，所以要等下一次 `look` 才消失；
  防火墙不放多播进来时，后来才出现的也要等系统再问一次。Windows 公布的，那台 Mac 看不到，多半也是防火墙，没有改设置去验证。
- 苹果的手柄在 `pads_apple.Controllers`，只算有两个摇杆的。系统不给编号，是层自己记的：连着时不变，断开再接上是新的编号。没有真手柄，只用系统造的假手柄测过。
- 苹果的局域网在 `around_apple.Bonjour`。Info.plist 要有 `NSLocalNetworkUsageDescription` 和 `NSBonjourServices`（列出每一种），没有就直接失败并说明原因。
  用户还没回答时 `now` 是空的列表，`standing` 是 `Waiting`。自动测试照系统的回调试过来、去、被拒；iPhone 模拟器里发出去的，旁边的 Mac 看得到，应用自己也找得到。


## 一直连着的

```blood
// 都在后台的工作里用，不要在窗口的线程上：它们会等。
let over = lasting.follow(http.ClientRequest.get("https://example.com/news")) { n => …; true }   // 编成 Wasm 的应用和网页也能用，见 e2e/telling
let over = lasting.keep(lasting.Call { url: "wss://example.com/room" }) { t => …; true }
```

- `follow` 听服务器推送，`keep` 是 WebSocket。回调答 `false` 就结束，工作被停也会结束；为什么结束在答案 `Over` 里。
- 断了先等一会儿再连：1 秒起，每次加倍，最多 30 秒，其中一半靠随机，免得大家同时回来。等多久、试几次用 `Patience` 改。
- `follow` 会带上最后一条的编号（`Last-Event-ID`），服务器支持就能从那里接着发；编号也可以存下来，下次启动时给 `from`。`POST` 断了不会再发一遍。
  超过请求的 `idle_ms`（默认 60 秒）没有动静就算断了，很少说话的服务器要不时发一行注释。
- `keep` 断开时没送到的话两边都没了，每次 `.Open` 后要自己把该说的再说一遍。30 秒没动静会问一声对方还在不在。
  对方用 1000 挂断是 `.Finished`；1002、1003、1007 到 1010 和 3000 以上是 `.Refused`，不再连；其余的会再连。
- 别的线程可以拿 `.Open` 给的 `Line` 用 `Sockets.say` 说话，它不等。`close` 最多等一秒：iOS 和 macOS 26 只有在这条连接的回答里才肯说再见，所以要先问一声。
- **试过什么：** Mac 上对着自己写的服务器：两种内容、子协议、对方带号码挂断、突然断、401、503 后再连、不回答 ping，macOS 26 和 27 都过。推送对着自己写的服务器试过一次次断开（一半断在一条的中间）后续接，不少也不重：官方的 `http`，和 Node 里网页用的那份代码（`scripts/web.py work`）。推送在 Linux 的 Chromium 142 里也试过，有和没有 JSPI 各一遍（`scripts/web.py following`）：离开那页和去别的网页时线真的关了，回来从编号接上，没人看的标签页里照样收。
  **没有试过：** `wss://` 对真的服务器、iPhone、切换网络和睡眠醒来、推送在 Safari 和 Firefox 里。
- **安卓：** 系统没有现成的，协议用官方 `http.WsClient`，连接、证书和清单里的规定用系统的；`ws://` 要清单允许，`wss://` 的证书名字不符就连不上。在窗口的线程上也能 `say`，最多晚二十分之一秒发出。
- **Windows、Linux 的 WebSocket** 用 `lasting.Sockets.Live`（2026-12-29），下面是官方 `http` 的 `WsConn`，不用系统的接口。几个协议只报第一个；TLS 只有 1.3，没有按系统的代理走。在 Mac 上对自己的服务器试过，Linux、Windows 上和真的 `wss` 还没有试。
- 每个系统的 WebSocket 都跑同一套 `caps/lasting_trial`：来回说话、怎么断的、一边听一边说、断了再接。

## 应用的图标

- `Emblem.count(3)`、`Emblem.progress(.Some(0.4))`、`Emblem.call()`。桌面不显示也不会说，窗口里要有同样的内容。应用在最前面时 `call` 不做事。
- Linux 发 `com.canonical.Unity.LauncherEntry` 的信号，Ubuntu 的 Dock 和 KDE 会听，原本的 GNOME 不听；要装了名字和 `Shell.id` 一样的 `.desktop` 文件。两个桌面上都看过（`scripts/linux_ui.py run … --desktop ubuntu|plasma`）。
- Mac 的进度是盖在图标下沿的一条，自动测试在真的 Dock 上试过数字和进度有没有放上去、收回来，没有截图看过样子。
- Windows 上是任务栏里第一个窗口的按钮：数字是盖在图标上的红圈（自己画的，超过 99 写 `99+`），进度是按钮下沿的一条，`call` 让按钮闪几下后一直亮着，直到用户过来。系统都收下了，红圈单独画出来看过，没有看过它在任务栏上的样子。

## Linux 上别的包怎么用界面的循环

GTK 只有一个循环，由 `ui_gtk` 转。自己接信号的包把 `ui_gtk.rings(名字)`、`rings_when_done(名字)` 或 `rings_from_bus(名字)` 当 token：
信号来了，带来的内容存着，名字那个铃响；用 `Views.said(名字)` 取走。自己在总线上放一个对象用 `ui_gtk.serve(…)`，别人的调用也从 `said` 来，用 `answer_call` 回答。`ui_gtk.wait_for(名字, 毫秒)` 等一个马上就有的回答，等的时候窗口照常画。

Windows 也一样：WinUI 的事件都到 `ui_winui` 的循环里。别的包把 `ui_winui.rings(名字, 编号)` 当 token 交给 `on_…` 或 `tell`，用 `Views.said(名字)` 取走带来的东西，
`Views.ring(名字)` 让自己的铃响。

## 安卓上别的包怎么用界面的循环

和 GTK 一样是铃：`ui_android.rings(名字)` 当 token 给监听器，`Views.said(名字)` 取走带来的内容。另外几样在 `ui_android/bells.blood`：
`ask_for(名字, intent)` 打开别的程序等结果，`ask_leave(名字, 权限)` 问用户，`later(…)` 是以后才用到的 intent（通知的点击、按钮），
`lend(路径)` 把自己的文件借给别的程序，得到 `content://` 地址。权限、提供文件的类、接收器都由 `scripts/android.py` 写进清单，程序不用管。

- **剪贴板**：图片和文件放上去的是地址，粘贴的程序来取时才读，所以程序要还在。模拟器会把自己的剪贴板和电脑的互相同步，只传文字，
  复制了图片、HTML 马上就被一份纯文字盖掉；真机没有这回事。
- **文件面板**：选到的是 `content://` 地址，没有路径。选的文件夹也只有地址，用 `Files.list` 列出里面有什么。模拟器上读 60 MB 用 1.8 秒，这期间界面照常动。
- **网站的链接**：打包时写 `--link https://example.org/tea`，那一段网址就由应用打开。安卓要先在 `https://example.org/.well-known/assetlinks.json` 找到证明，内容就是打包时写在 apk 旁边的 `NAME.assetlinks.json`；换了签名要重新放。没找到证明时，用户要自己在系统设置里允许，否则仍由浏览器打开。
- **长按图标的菜单**：视图里写 `u.dock_menu([…])`，和 Mac 的 Dock 菜单、Windows 的任务栏列表是同一句。选了什么从同一句收到，应用没开着也收得到；条目前面是应用的图标，分隔线、灰掉的和子菜单安卓都没有。应用退出后菜单还在。
- **用户离开和回来**：视图里写 `u.presence()`，每次变化答一次：`.Front` 正在用；`.Beside` 看得见但用户在忙别的（旁边的应用、最近任务、来电）；`.Away` 看不见。刚启动时算在前台，不说。`.Away` 时存该存的：手机只再给几秒，这时发出的 `todo.work` 会做完，iPhone 上由宿主向系统要时间（`beginBackgroundTask`），做完就还；Windows 上用户注销或关机时也会先说 `.Away`，等这些工作做完，最多 4 秒。`wants` 只看模型，要随之停下的就把它记进模型。
- **系统结束应用**：Mac 上用户注销、重启、关机，或在程序坞里选退出时，应用先收到一次 `.Away`，做完该存的才结束；是系统结束的，`u.resumes` 写下的那段下次启动时给回来。用户自己退出的不给，除非他们在系统设置里关了“退出应用程序时关闭窗口”。
- **同一个应用开着几份时，`u.resumes` 各回哪里**：
  - Mac：每份各留各的，不用写 `Shell.id`。下次先开的那份回到用户最后按过键或点过的那份所在的页，再开一份回到其次的，每条只给一次。第一份打开 10 分钟以后，或它已经退出，剩下的就不再给，免得几小时后另开一份时冒出旧页面。打了包的应用按包名分开；没打包的程序按完整路径分开，挪了位置就从头开始。
  - iPhone、iPad 由系统按窗口保管，安卓按 activity 保管，网页写在每个标签自己的历史记录里：各是各的。
  - Linux 只有一个位置，文件夹是程序名（写了 `Shell.id` 就是它）。没写 `Shell.id` 的应用开两份，后结束的盖掉先结束的，先开的那份拿到；两个程序同名也会拿错。写上 `Shell.id` 就只运行一份，没有这个问题。
  - Windows 也只有一个位置，注册表里按程序的文件名，`Shell.id` 不改变它：两个应用的程序文件同名就会拿错。没写 `Shell.id` 时可以开两份，同样互相盖掉；写了就只运行一份。
- **内存紧张**：视图里写 `if u.short_of_memory() { … }`，系统每说一次答一次，放掉能再读、再算出来的东西。看不见的图片由界面层自己放掉。iPhone、iPad 是系统的内存警告，Mac 是 libdispatch 的内存压力（警告和严重两级）。安卓是 `onTrimMemory`，只是切到后台不算（安卓 14 起系统只在应用退到后台、快被清理时说）。Windows、Linux 还没有接。Mac 上真的内存压力没有试成：系统的模拟开关连普通的 Swift 程序都收不到，自动测试只试到收到之后的部分。
- **铺满屏幕**：`if u.full_screen(m.full) is .Some(now) { msg = .Some(.Full(now)) }`。`true` 时应用的第一个窗口盖住整个屏幕，没有标题栏；用户自己进出（系统的按钮，Windows 和 Linux 上按 F11）时答一次，把它记进模型。以用户为准：同一个值不会再要一次。不再声明就回到原处。手机上应用本来就铺满，写了没有作用。macOS 进出有过渡，中途又变了，等停稳再照最后一次做。
- **窗口开在上次的地方**：第一个窗口 `Shell.remembered`，别的窗口 `WindowLook.remembered`，名字在一个应用里各不相同。那块屏幕拔掉了就落回看得见的地方。附属窗口和跟着内容变高的窗口不记。Linux 上只记大小和是否最大化，窗口在哪由桌面决定。
- **窗口最大多大**：`Shell`、`WindowLook` 的 `most_width`、`most_height`，0 为不限。平台做得到才限：Windows 和 macOS 限得住，GTK 4 没有这个接口。
- **窗口保持宽高比**：`Shell`、`WindowLook` 的 `ratio`，内容的宽除以高，如 `16.0 / 9.0`，0 为不限。标题栏和放进标题栏的页头不算在内。用户拖哪条边，另一边跟着变，拖角时对角不动；和最小、最大尺寸一起用时，先到的那个限制算数。最大化、铺满屏幕、被系统贴到一边时不管。打开、恢复上次的大小、比例改变时以宽为准重新算高，屏幕放不下就整个缩小。跟着内容变高的窗口不要写。Windows 和 macOS 已接，别的平台写了没有作用。
- **控制第一扇窗**：`todo.window(…)` 可以最小化、最大化、还原、隐藏，或放到某块屏幕的某一点（从可用区域左上角起算，单位是点）；`todo.to_front()` 拿回来。隐藏以后程序照样运行，配 `u.tray` 就是常驻程序。其余的窗口不用这个：视图里写了就在，不写就没有。
- **关窗前问一句**：写着 `u.holds_open(true)` 时，用户关第一扇窗或退出，系统什么都不做，只告诉程序是关窗（`.Window`）还是退出（`.App`）；程序决定问用户、隐藏，或 `todo.quit()`。收到 `.App` 不要隐藏。注销和关机时 Windows 不问，所以离开（`.Away`）时就要存。macOS 注销、重启时也问：程序 `todo.quit()`，或存好后写 `u.holds_open(false)`，就照上一条「系统结束应用」存下位置并退出；20 秒没有回答、用户也没有碰过它，同样这样退出，不会卡住注销；用户碰过就等他们决定，系统等不及会自己取消注销。Windows 和 macOS 已接；Linux 还没有，手机不适用。
- **被系统结束后回到原处**：视图里写 `u.resumes(文字)`，安卓用 `onSaveInstanceState` 保管，冷启动时在第一帧之前送回。用户自己划掉应用就没了。所有应用共用的地方很小，超过 200 KB 的不存，记一条错误。Windows（2026-12-26，`ui_winui/resuming.blood`）：注销、关机或更新重启时存进注册表，下次启动在第一帧之前送回，只送一次；崩溃后不让系统自动重开。用发给窗口的消息试过，没有真的注销过。Linux（2026-12-26，`ui_gtk/ending.blood`）：收到 `SIGTERM`、`SIGHUP` 或 GNOME 说会话结束时存进状态文件夹，也只送一次。
- **当前页的网址**：`Look.site` 或 `u.here(标题, 网址)`。最近任务里的卡片上会出现链接按钮，可以复制和分享；只有 `http(s)` 的网址才给。标题同时告诉读屏，换页时报出来。
- **链接**：打包时写 `--link tea`，`tea:` 开头的地址就由这个应用打开，从 `u.opened()` 收到，应用没开着时也收得到。应用只有一个界面，
  再次打开的都交给它，所以 `Shell.id` 用不着。
- **通知**：安卓 13 起第一次发时才问用户，问的时候发的先等着。同一个程序的通知有四条以上时系统会合成一组，点整组只是打开程序，
  不会说是哪一条。图标用打包时放进去的 `res/drawable/ic_notice.xml`，没有就用系统自带的。安卓只取它的形状，所以要另画一张白色的，不能用应用图标。
- **交给系统**：`open` 给 `file://` 的地址时，把自己的那个文件借给对方。没有文件管理器能指出文件在哪里，`show` 总是 `false`。
- **正在播放**：下拉的通知里和锁屏上是系统自己的播放控件，拖进度、上一首、下一首都有。第一次 `show` 正在放的东西以后，程序带着一个前台服务，
  到 `end` 为止，所以没人看着、从最近任务里划掉以后也接着放，点控件回到原来的样子。媒体键只给最近真的出过声音的程序，这是安卓的规则，
  所以“通知与图标”那一页没有声音，收不到键，用真的声音试过。别的包也能这样在后台继续：`ui_android.go_on(…)`、`go_no_further()`，
  清单里的服务和权限由 `scripts/android.py` 按程序里写的权限名写进去。`u.film` 在程序看不见时会停，要在后台放声音得有自己的播放。

## 做不到的

| | macOS | Linux | Windows | iPhone、iPad | 安卓 |
|---|---|---|---|---|---|
| `secret` | 有约定的标记 | 只有标记的名字，GDK 不交出内容（名字里没有斜杠） | 有：不进剪贴板历史，不传到别的机器 | 只留在本机，两分钟后消失；没有“别存进历史”的标记 | 13 起有标记 |
| `turn` | 系统计数 | 层数信号，Wayland 上不在前面时会漏 | 系统计数 | 系统计数 | 层自己数，程序没开着时会漏 |
| 面板的 `place` | 有 | 有 | 有 | 没有 | 没有 |

面板的 `from`（从哪个文件夹开始）在 Windows 上不起作用：Windows App SDK 1.8 的打开面板只认系统的几个文件夹，会从用户上次的地方开始。

## iPhone 和 iPad

- 打开的文件是系统复制进应用临时目录的一份，地址是路径，配 `Files.ByPath`。选的文件夹是原来那个，应用关掉之前都能读。
- `save` 先写到临时目录，再由用户挑地方放一份；用户把面板往下拉掉也算没选，答 `Nothing`。
- 从剪贴板拿文件，得到的也是临时目录里的一份。复制一个文本文件，剪贴板上同时有“文字”和“文件”。
- 别的应用复制的内容，`read` 时系统可能问用户；`kinds` 和 `turn` 不会。
- **交给系统**：`open` 问过系统才答，没有应用认得的地址答 `false`；给 `file://` 时把文件交给分享面板。`show` 在“文件”里打开那个文件所在的文件夹，
  只对应用自己 `Documents` 里的文件有用，plist 里还要写 `UIFileSharingEnabled` 和 `LSSupportsOpeningDocumentsInPlace`（样子见 `probes/abilities/verx.jsonc`），否则答 `false`。
  iPad 上分享面板弹在窗口中间，因为接口没说是按了哪里。
- **正在播放**：iOS 只给真的出声的应用显示控件，所以 `playing_uikit` 在第一次 `show` 正在放的东西时把音频会话设成“播放”（别的应用的声音会停，静音开关管不到它），
  `end` 时还回去并告诉别的应用。没人看着时也要接着放，plist 里写 `UIBackgroundModes` 的 `audio`。模拟器的锁屏上没有显示出控件，放着真的声音也没有，
  所以锁屏的样子和耳机的键还没有看过，要用真机。
- **图标上的数字**：要有通知许可，第一次显示数字时系统会问，和发通知问的是同一次；已经允许过通知的不再问。用户一允许，当时的数字就显示出来。
  图标上没有进度，也不能叫用户过来，那是通知做的事。
- `ui_uikit` 会听铃（`bell.RANG`）和别人要应用打开的链接（`u.opened()`），应用没开着时点链接也收得到。链接的方案写进 `--info` 给的 plist。
- `ui_gtk`：在 `ui_host.Shell` 里写 `id: "org.example.Tea"`，应用就只运行一份。再启动一次，或者桌面让它打开链接、文件，都交给正在运行的那份：`u.opened()` 收到地址（文件是 `file://…`），窗口到最前面。用的是 `org.freedesktop.Application`，所以 `.desktop` 里写 `Exec=… %U` 或 `DBusActivatable=true` 都行；链接的方案写在 `.desktop` 的 `MimeType=x-scheme-handler/tea`。不写 `id` 就和以前一样。用真的第二个进程和 `gio launch` 试过，`DBusActivatable` 没试。

三个服务都不是 `shareable`：只有窗口的线程能用，编译器会拦住别的线程。

## 权限

- 三步，各平台一样：`standing(哪种)` 只看，绝不弹窗；`ask(哪种)` 让系统问用户，答完响 `permissions.CHANGED`；答了“不”以后只剩 `open_settings(哪种)`。
- `ask` 答假就是没有人被问：以前答过了，或者系统不肯问。用到时再问，别一启动就问。
- 许可随时会被收回，所以真正用的时候仍要能接受“不行”。
- **安卓：** 要问的写在层里：`permissions_android.System([permissions_android.CAMERA])`，打包脚本据此写进清单；没写的答 `.Barred`。拒绝一次还能再问，两次以后是 `.Refused`。用户在设置里改了什么系统不说，回到前台时再看一次（`u.presence()`）。看别的窗口和操作别的应用答 `.Missing`。
- **macOS、iPhone、iPad：** `Info.plist` 要写每一种的用途（哪几个键见 `hosts/apple/permissions`），没写或没打包时 `ask` 答假，不会问。
  - 通知的许可系统要过一会儿才说，所以刚启动时可能先答 `.Open`，知道了会响 `CHANGED`。只许安静地送达时是 `.Partly`，只给大概位置、只给几张照片也是。
  - Mac 上看别的窗口（`.Screen`）系统只说有没有：问过一次还没有，就答 `.Refused`，直到应用重开。操作别的应用（`.Control`）不能问，没有就是 `.Refused`。
  - iPhone 上这两种都是 `.Barred`。用户在设置里收回时，系统会结束应用。
- **Windows：** 多数版本对没打包的程序只有一个总开关，不会逐个问，这时不会出现 `.Open`。新版本（2026-12 还在预览）会逐个问相机、麦克风和位置。
  - 查用 `AppCapability.CheckAccess`，Chrome 也这么查。位置用 `Geolocator.RequestAccessAsync` 问。
  - 相机和麦克风没有单独的询问，打开设备时才弹。所以 `ask` 会把设备打开到用户答完为止，相机灯会亮一下。
  - 听写还要看设置里的“在线语音识别”。这一项系统不会问，关着就是 `.Refused`。
  - 设置里改了，系统会通知。Chrome 不全靠这个通知，应用回到前面时最好再看一次。

### 用途的键和隐私清单，由包带来

每个能力包在 `package.blood` 旁边放一个 `native.json`，写它要系统给什么；`verx` 顺着应用的依赖收齐，写进 `Info.plist`、签名的权限和隐私清单（`PrivacyInfo.xcprivacy`）。
应用只在 `verx.jsonc` 里写给用户看的那句话，例子是 `apps/gallery/cmd/macos/verx.jsonc`。

```json
{ "apple": { "usage": { "NSLocationWhenInUseUsageDescription": "location" } },
  "macos": { "entitlements": ["com.apple.security.personal-information.location"] },
  "when":  { "microphone": { "apple": { "usage": { "NSMicrophoneUsageDescription": "microphone" } } } } }
```

- `usage` 的值是 `capabilities.reasons` 里的词，词表在 verx-toolchain 的 `verx_config/needs.blood`。应用没写这句话就不打包，也不填默认的；应用自己在 `info_plist` 里写了这个键就用它的。
- `apple` 是苹果各系统都要，`macos`、`ios` 只给一个。另有 `background`（`UIBackgroundModes`）和 `privacy`（为什么调用苹果要求说明的函数，只收苹果列出的编号）。
- `when` 里的只在应用写了那个词时才算：只放声音不录音的应用，不必说麦克风做什么。
- 隐私清单默认写“不跟踪、不收集”。应用把数据发出去的，自己在 `apple.privacy` 里照苹果的键写。`verx` 还在编好的 iPhone 程序里找这类函数，没有包说明的会提醒。
- `verx check` 列出每一项是哪个包要的。局域网要找哪几种（`NSBonjourServices`）只有应用知道，写在 `info_plist` 里。
- 只有 `verx` 读它。`scripts/apple.py` 和 `scripts/pack.py` 不读，安卓的打包也还没有接。
- `database_sqlite` 里的 SQLite 在 iPhone、iPad 上不再调用 `statfs`、`fstatfs`（苹果算作“查剩余空间”，它列出的理由没有一条合适）：见 `data/database_sqlite/engine.c`。代价是数据库只能放在应用自己的文件夹里，用户从 U 盘打开的要先拷进来。
