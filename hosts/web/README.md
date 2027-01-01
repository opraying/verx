# 网页

Blood UI 在浏览器里的那一半：`ui/`（TypeScript，跑在浏览器里）、`kit/`（包 `web_kit`，把样式类变成 CSS）、`types/`（包 `web_types`，给网页控件写类型）。
同一个页面，服务器用 `ui/html`（Blood）写，浏览器用 `hosts/web/ui/src` 写，两边写出的 html 和 CSS 必须一样：改了一边的 `element`、`assets`、`fonts` 或样式，另一边一起改。
怎么构建和部署见 `docs/WEB_SERVER.md`，嵌进别人网页见 `docs/WEB_EMBED.md`，自己的控件见 `docs/WEB_CONTROLS.md`，大小见 `docs/WEB_SIZE.md`。

## 最低支持的浏览器

| 浏览器 | 最低版本 | 在这个浏览器上试过没有 |
|---|---|---|
| Safari（Mac） | 18 | Safari 自己没有；同内核的 WebKit 18.0、26.0、27.2（Playwright 带的）跑过 `engines`，全过 |
| Safari（iPhone、iPad） | 18 | iPad 的 26.6 上看过 Reader 的试做版；正式的 Reader 2026-12-28 在 iPad 的浏览器里手动试过，版本没记：能用，收藏在刷新后还在，两个标签页各收藏一篇也都在 |
| Chrome（Mac、Windows、Linux） | 116 | Mac 上每次自动测试都跑，用的是当时的新版；Chromium 116、129、143、161 跑过 `engines`，116 上搜索那一项没试成（那一版 Playwright 不认测试用的按键），其余全过 |
| Edge | 116 | 没有；和 Chrome 同一个内核 |
| Firefox | 128 | 128 和 162（Playwright 带的）跑过 `engines`，全过 |

- 2026-12-28 定的：Safari 18 是 iOS 18 和 macOS 15 自带的，原生应用也只支持到这两个系统，不再往下。
- `scripts/web.py engines` 在 WebKit 和 Firefox 里用官网和画廊：按、打字、弹窗、拖、前进后退、到标题、中文那样分几步输入。要先装 Playwright，没装它会说怎么装；`web.py test` 不需要它。分步输入是照各引擎的次序发事件模拟的，不是真的输入法。
- 上表的旧版是 2026-12-31 在 Linux 上、没有窗口地跑的（`engines.mjs`，官网宽窄两种、画廊一种）。要再跑：装带那一版浏览器的旧 Playwright，用 `PLAYWRIGHT=文件夹` 指过去。WebKit 不是 Safari：真的 Safari、手指和真的输入法都不算试过。
- iPhone 和 iPad 上的 Chrome、Firefox 等，一般用的也是系统的 Safari 内核，看的是系统版本：要 iOS、iPadOS 18。
- 安卓上的 Chrome 没有单独查过，也没有试过。
- 各功能从哪一版起，取自 MDN 的浏览器兼容数据（2026-12-17 那一版）；最低版本本身在上表的旧版里跑过。
- 比这更旧的浏览器：页面底下有一条话，说这个浏览器太旧、要哪一版。

## 覆盖多少人

目标市场是日本和其他海外市场。下面是占全部网页访问的百分比（caniuse-lite 1.0.30001835，StatCounter 的用量，2026-12-28 算的）：

| 最低版本：Safari / Chrome、Edge / Firefox | 日本 | 美国 | 英国 | 欧洲 | 韩国 | 台湾 | 全球 | iPhone、iPad 里 |
|---|---|---|---|---|---|---|---|---|
| 不用 JS 补定位：26 / 129 / 147 | 91.6 | 89.2 | 91.2 | 92.4 | 92.9 | 90.9 | 90.0 | 75 |
| 17.4 / 116 / 128 | 96.9 | 96.5 | 96.9 | 97.0 | 97.8 | 96.8 | 94.9 | 95 |
| 极限：16.4 / 111 / 128 | 97.7 | 98.1 | 98.2 | 97.8 | 98.6 | 97.7 | 95.7 | 97 |

定下的 18 / 116 / 128 比上面 17.4 那一行略低一点，iPhone、iPad 里约 94%。
不补弹层定位的话要 Safari 26，每四台 iPhone、iPad 就有一台进不来，所以用 JS 补上了。

这些数的不足：各国 iPhone 的版本比例是数据方按全球推算的，所以各国几乎一样；安卓上的 Chrome 和 Firefox 只算作最新版，旧的看不出来。有了自己的访问数据以后，以自己的为准。

### JS 补得了的

| 功能 | 做了没有 |
|---|---|
| 后台工作原地等答案（JSPI） | 做了：见下表 |
| 弹层定位、选中标记跟着走（anchor positioning：Safari 26.2、Chrome 143、Firefox 147；Chrome 129 到 142、Safari 26.0 和 26.1 认得这个属性，却不认 `span-self-x-end` 这个词，也当作没有） | 做了：`ui/src/moors.ts` 量位置，滚动和改大小时跟着改；先放在要求的一边，放不下才换到另一边 |
| 后台写文件（`createWritable`，Safari 26） | 做了：先在旁边写一份，再写进原来的文件；写到一半断掉，两份里总有一份是好的 |
| 随自己的位置动（`ViewTimeline`，`u.follow_view`；Safari 26、Chrome 115 起，Firefox 没有） | 做了：没有时滚动中由脚本算，样子相同 |
| 图片遮罩、不让选中文字 | 做了：多写一份带 `-webkit-` 的 |
| 边写边上色（`u.stretches`，代码和 Markdown 编辑器） | 做了：`ui/src/inks.ts` 在输入框上盖一层同样的字，只显示颜色和下划线、删除线；字号、粗细和底色不显示，因为会让字移位。输入法组字时显示原来的字 |
| 输入框随内容变高（`u.grows`） | 做了：`ui/src/grown.ts` 量文字有几行，改 `rows`。不用 `field-sizing`：它没有最多几行，也不是每个浏览器都有 |
| 下拉刷新（`u.pulls_down`、`ui_kit.pull_to_refresh`） | 做了：`ui/src/pulls.ts`，手指在最上面往下拉才算；鼠标和触控板拉不动，所以应用要另配一个按钮 |

### JS 补不了的，只能定底线或者明说

| 功能 | 从哪一版起 | 怎么办 |
|---|---|---|
| Wasm 的 SIMD 指令，我们的代码到处用 | Safari 16.4、Chrome 91、Firefox 89 | 底线 |
| CSS 的 `@property`、`color-mix()`，主题和动画靠它们 | Safari 16.4、Chrome 111、Firefox 128 | 底线 |
| 显卡画面（WebGPU） | Safari 26 | 应用知道没有显卡，自己决定画什么 |
| 震动、选保存位置、Firefox 的分享菜单 | 见下表 | 应用得到“没有”的回答，或者换一种方式 |

## 到了最低版本，仍然不是每个浏览器都有的

| 功能 | 从哪一版起 | 没有时怎样 |
|---|---|---|
| 后台工作原地等答案（JSPI） | Safari 27、Chrome 137、Firefox 153 | 照样能用：这一次先作废，答案到了从头重算，已有的答案直接给，不会做两遍。分很多段读的长回答会慢 |
| 显卡画面（WebGPU） | Safari 26；Chrome 和 Firefox 要看系统和显卡 | 应用会知道没有显卡，由应用决定画什么。一帧最多 1600 万个顶点、100 万个计算组，间接绘制不行，和各系统的 guest 一样 |
| 选整个文件夹 | iPhone、iPad 要 18.4 | 只能选文件 |
| 挪动元素时里面的状态不丢（`moveBefore`） | Chrome 133、Firefox 144，Safari 没有 | 用普通的办法挪，里面的影片和嵌入的网页可能重新开始；正在用的那一个（焦点在里面）不动，别的让开，所以焦点和写了一半的字都在 |
| 系统的分享菜单 | Firefox 没有 | 应用得到“没有”的回答 |
| 保存文件时选位置 | 只有 Chrome 和 Edge | 直接下载 |
| 震动 | 只有 Chrome 和 Edge，而且要设备能震 | 不震 |

## 系统能力和别处不同的地方

- `formats`：用浏览器的 `Intl`，和各系统同一套核对（`formats.trial()`）在 Chrome 里全对。写 `""` 是浏览器的第一种语言。服务器先写的页面要设 `ui_server.Options.languages`，浏览器才接着用服务器选的那种（`Visitor.locale`），见 `docs/WEB_SERVER.md`“几种语言”。
- `location`：只有 `https`（和本机）的页面问得到；用户不同意答 `Refused`，之后再同意，要应用再 `follow` 一次。后台工作里没有。
- `sounds`：地址只能是 `https`、用户给的文件；页面里还没有人按过东西时，浏览器不放声音，答 `NotNow`，按过以后再 `play` 就行。iPhone 上 `set_level` 不起作用，音量归用户。录音（`Microphone`）要写进一个路径，页面没有，答 `Missing`。
- `spoken`：长的文字切成几段接着读，不然 Chrome 读十几秒就停。听写只有 Chrome、Edge 和 Safari 有，声音多半会送到别处去写；`alone` 要求不离开这台设备，浏览器做不到时答 `Missing`。
- `playing`：页面真的在出声时，系统才显示。
- `pads`：页面开着时，要先按一下手柄上的键，浏览器才说有它，`pads.CHANGED` 那时才响。只有 `https`（和本机）的页面问得到。浏览器说不出排法的手柄（`mapping` 不是 `standard`）照样在名单里，按键和摇杆一律当作没动，免得按错。没有电量。震动要浏览器有 `vibrationActuator`，没有时 `shakes` 是假；一次最长 5 秒，更长的由我们接着震。Tab、方向键这些还是键盘的事，手柄不会按到页面上的东西。后台工作里没有。

## 网页还没有接的系统能力

应用用了没接的，打开时就停下，并说出是哪几样（`ui/src/guest.ts`）。

| 能力 | 包 | 浏览器有没有 |
|---|---|---|
| 一直开着的连接（SSE、WebSocket） | `lasting` | SSE 能用：`lasting.follow` 加 `guest_ui.serve_saying`，例子是 `e2e/telling`。每个标签页各连各的，浏览器用 HTTP/1.1 时同一个网站只给大约 6 条，前面的代理要开 HTTP/2。没有接的是 WebSocket（`lasting.keep`）：往上发的用普通请求 |
| 应用图标上的数字 | `emblem` | 只有装到桌面的网页有 |
| 密码、令牌 | `safe` | 没有对等的：页面里存的，页面里的脚本都读得到 |
| 是不是本人 | `identity` | 只有通行密钥，要服务器一起做 |
| 附近的设备 | `around` | 没有 |
| 终端里的程序 | `shell` | 没有 |

## 用新的浏览器功能时

1. 先查它从哪一版起有，看表里的浏览器是不是都有。
2. 不是都有，就要有别的办法；做不到的，在页面上说明。不能让人一直等，也不能悄悄没反应。
3. 测一次没有它的样子。`WITHOUT=new node scripts/web/kept.mjs …` 把上面三样都拿掉再跑同一套测试；`scripts/web.py test` 两种都跑。
4. 最低版本变了，这张表和 `ui/src/page.ts` 里的 `OLD` 一起改。
