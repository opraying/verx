# 动画

**怎么动只写一次，怎么播由各平台用自己最原生的能力做。** 分包规则见 `PACKAGES.md`。

| 平台 | 怎么播 | 包 | 状态 |
|---|---|---|---|
| macOS、iOS | Core Animation | `ui_motion_ca` | 已有，两个平台都在用 |
| Web | CSS 过渡，加 Web Animations（WAAPI） | `hosts/web/ui/src/moves.ts` `shares.ts` | 已有，见下文“网页” |
| 没有合成器可用的平台、测试 | `ui_motion.Sampler` 逐帧计算 | `ui_motion` | 已有 |

用 Core Animation 时，动画在系统的渲染进程里播，主线程忙也不掉帧。

## 已有的：`ui/engine/motion`

没有依赖，也没有 `ffi`。15 项测试通过；弹簧和缓动与 MBT 代码打印出的 56 个参考值一致（误差小于 1e-9）。

| 文件 | 内容 |
|---|---|
| `spring` `ease` `curve` | 曲线：立即、定时、弹簧。可比较的数据，可以当属性传 |
| `track` | 一个数值的轨迹，中途改目标不跳变；给拖拽、滚动用 |
| `change` | `Change`：哪个通道、从哪到哪、什么曲线、接管还是叠加 |
| `playable` | `Change.playable()`：变成合成器能直接播的形式 |
| `sampler` | `Sampler`：逐帧算出每个通道的当前值，并报告谁已退场 |

`playable()` 取最简单而又正确的形式：

- 定时曲线是一段贝塞尔，直接对应 `CABasicAnimation` 或 WAAPI 的两个关键帧。
- 弹簧直接对应 `CASpringAnimation`。只有两种情况例外：过阻尼（系统会改成临界阻尼），和规定了时长的弹簧。
- 例外的弹簧拟合成带贝塞尔的关键帧，误差在该通道看不出来的范围内。测试比较了 7 条曲线各 401 个时刻。

和 MBT 不同的地方：

- 速度由公式直接给出，不用差分估算；停下的时间把初速度算在内。
- MBT 退场播完时调用回调。Blood 不能保存闭包，改成事件。
- 没有 MBT 的 `PresenceEffect`。进场和退场写在样式里：`starting:opacity-0 leaving:translate-y-2`，见下文。
- 变换矩阵以视图**左上角**为原点，y 向下，和 `fabric` 的命中测试一致。

## 怎么接进 UI

动画不另设接口，和布局、样式走同一批 `HostOp`。尺寸和动画要在同一个 `CATransaction` 里生效，分开就保证不了顺序。

1. `HostOp.Animate { node, changes }`：视图已经是最终值，`changes` 说明怎么过去。**已完成。**
2. `HostOp.Retire { node, changes }`：节点已离开布局，但留在屏幕上。播完后平台发 `HostEvent.Retired`，`Scene` 才发 `Destroy`，回收**整棵子树**。祖先被删除、窗口关闭时立刻回收，不等播完；播放途中重新声明同一个 key，得到的是新节点。**已完成。**
   - 进场：`starting:` 是起点，和 `transition-*` 一起写才会播。布局之后才发出，因为位移可以按自身尺寸算。
   - 依次进场：外层写一句 `u.in_turn(40.0)`，直接在里面、同时出现的几个就隔 40 毫秒一个接一个进来，也可以从最后一个或中间开始。之后单独加的不等；再多也只等半秒；要求减少动态效果时一起出现。规则在 `ui_host/turns.blood`，网页的在 `moves.ts`。
   - 另外两种等法：`u.one_by_one(gap)` 前一个停下后一个才开始，`u.end_together()` 短的晚些开始、和最长的同时停下。三种都能管退场：`u.in_turn(40.0, .First, leaves: .Some(.Last))` 是最后一个先走（写 `leaves` 时前一个参数也要写），`end_together` 写 `true`。等着退场的从删掉那刻起就点不到，也不占位置。等待只加在 `Change` 的延迟上，发给平台的先后不变；宿主读不懂的写法当没写。网页一样，只是停不下来的弹簧在那里按样式表里写的时长算。
   - 要求减弱动态效果时，进出场不移动；只写了移动、没写透明度的，改成 200 毫秒的淡入或淡出，不会突然出现或消失。平时的状态变化不加淡入。
   - 退场：`leaving:` 是终点。只有被删除的那个节点会播，随父节点一起消失的不单独播。
3. 哪些属性怎么动由样式决定：`transition-*`、`duration-*`、`ease-*`。`fabric` 给出每个通道的 `Curve`，`Scene` 比较新旧样式和位置，产生 `Change`（`ui_host/transitions.blood`）。**已完成。** 第一次出现只播 `starting:`；窗口改大小时视图直接跟上，不播。和浏览器不同：`transition-all` 的视图被别的内容挤动时也会滑过去，浏览器里是跳过去。
4. `ui_appkit` 把节点的图层交给 `hosts/apple/motion`；`Platform.Fake` 用 `Sampler`，不开窗口也能测动画。**已完成。** `ui_motion_ca` 只认 `CALayer`，不依赖 AppKit。几个要点：
   - 接管（`Replace`）时从屏幕上当前的值开始，不会跳。Core Animation 不告诉速度，所以播放器自己记着每段变化，由公式算出打断时的速度：弹簧接着走；定时曲线只有变形（`Transform`）接着走，时长不变，开头多走一点再转向，最多约“速度 × 时长 × 0.15”。透明度、圆角、阴影等定时变化照浏览器，不带速度；颜色一律不带。
   - 叠加（`Add`）的动画各有自己的键，互不影响。
   - 退场播完后停在最后一帧，直到视图被移除，否则会闪回原样。何时结束按媒体时钟计算，事件循环到时会自己醒来。
   - **静止的变换也是一段动画**（`hold`）：AppKit 会随时重置图层的 `transform`，直接写会丢。
   - AppKit 按未变换的位置判断点击。按在**原生控件**上时，`ui_appkit/bent.blood` 把这次按下和随后的拖动、松开都换算到 AppKit 以为的位置。滚轮和鼠标指针的样子还没有换算。普通视图由 `Scene` 判断，不受影响。
5. 跟手的动作（拖拽、惯性）由 `Scene` 每帧驱动，不经过上面这些。

## 渐变、裁切和遮罩

2026-12-30。背景和文字里的渐变、`clip-path`、遮罩，写了 `transition-*` 就过去，弹簧也行，和颜色、阴影是同一套：每个数、每个颜色各是一个通道（`Channel.Painted`），中途改向从看见的样子接着走。规则在 `ui/engine/host/paintings.blood`。

| 写什么 | 什么会动 |
|---|---|
| `transition`、`transition-colors` | 渐变里的颜色 |
| `transition-all` | 渐变的颜色、位置、角度，裁切，遮罩 |
| `transition-[background-image]`、`transition-[clip-path]`、`transition-[mask-image]` | 只有那一样 |

两边不同类的，中间没有东西可看，立刻换掉，和 CSS 一样：

- 从无到有、从有到无；直线、圆形、锥形之间；写成角度的（`to-r`、`45`）和朝着角的（`to-br`）之间。
- `inset`、`circle`、`polygon`、`path` 之间；顶点数不同的 `polygon`；半径一边是 `closest-side` 之类的字，一边是长度。
- 层数不同的背景或遮罩。

渐变的**色标数可以不同**：少的那边在对方有色标的地方补一个，颜色就是那里本来的颜色，所以看不出来，`via-*` 从原来的颜色里长出来，也缩回去。位置写成长度（`10px`）的不补，立刻换。

要求减弱动态效果时，颜色照样过渡，位置、角度、裁切和遮罩的边直接到位。

- **网页**：由 CSS 自己播。`from-*`、`via-*`、`to-*` 和遮罩的变量用 `@property` 登记成颜色、长度或角度，所以能过渡；它们也因此不再传给里面的元素。自己写的 `bg-[linear-gradient(…)]`、`[mask-image:…]` 在浏览器里不过渡，在别处过渡：要到处一样，就用上面的类。`in … longer hue` 的渐变里 `via-*` 来去是立刻的。`radial` 和 `conic` 的圆心在网页上也是立刻换。
- **Linux、Windows、Android**：引擎算每一帧，`ui_host.paintings_with` 把这一刻的值放进样子里。
- **macOS、iPhone**：渐变和单独的 `clip-path` 事先算好每一刻的颜色、位置、两端和轮廓（一秒 60 个，中间由系统连上），交给 Core Animation 自己播，应用忙着也不停。遮罩、文字和边框里的渐变、平铺的小块只能画成图片，过渡期间逐帧重画，所以又大又长的遮罩过渡要省着用。代码在 `hosts/apple/paint/paintings.blood`。
- 半路又换成色标数不同的第三种渐变时，从正要去的那个样子出发，不是从看见的样子。

## 停下了、走掉了

```blood
u.col("transition duration-300 …") { mut u => … }
if u.ended() { msg = .Some(.Settled) }              // 前面那个元素停下了
u.col("") { mut u => if m.toast { u.text("Saved", "transition leaving:opacity-0"); u.id("toast") } }
if u.gone() is .Some(id) { msg = .Some(.Gone(id)) }  // 直接在里面的一个走掉了，id 是它的 u.id
```

- `ended` 在这个元素自己的过渡和进场全部停下时来一次。中途改向，被打断的那几段什么也不说，只有最后一段停下时说。中途被删掉的不说。
- 鼠标移上去、按下引起的过渡也算。循环的 `animate-*`、里面的东西、手指拖着的不算。
- 要求减弱动态效果时也会来，只是立刻来，所以不会有人一直等。什么都没变，或者那一样没写 `transition-*`，就没有。
- `gone` 问的是外面那个盒子，因为走掉的已经不再声明。每走一个来一次；没走完又回来的不算；外面的盒子一起没了，就没人听了；没写 `leaving:` 的立刻就没了，不说。
- 原生平台由 `Scene` 自己数时间（`ui/engine/host/ends.blood`），可能差一两帧；网页听浏览器的（`hosts/web/ui/src/ends.ts`）。

## 滚到眼前

2026-12-29。两件事，两种写法；视图都不重跑，也不发消息。

**第一次看见时出现一次，之后不再动**：只写 class，和 `starting:` 一样用。

```blood
u.col("transition-[transform,opacity] duration-700 ease-out unseen:opacity-0 unseen:translate-y-[20px]") { mut u => … }
```

- `unseen:` 是还没看见时的样子，看见后按自己的 `transition-*` 过去。外层写了 `u.in_turn(80.0)` 的，同时看见的几个依次出现。
- 什么算看见：上边越过窗口高度的 7/8，或者整个都在下边以上（页尾的东西滚不到更高）。滚过去的也算，往回滚时上面不会再冒东西出来。滚动框里的滚动框以自己的整个边为准，并且外层也要看得见。周围没有滚动框的，一开始就算看见。
- 焦点进到里面立刻算看见。要求减弱动态效果时一开始就是平常的样子。
- 同时写了 `starting:` 的，等待期间以 `unseen:` 为准。
- 虚拟列表（`u.list`）的行上也能写：行滚出去就没了，但列表记得哪些看见过，回来的那些直接是平常的样子。列表整个没了再来，才重新算。
- 规则在 `ui/engine/host/unseen.blood`，网页的在 `unseen.ts`。

**跟着自己的位置走**：`u.follow_view(what, stops, by)`，写在那个东西后面，和 `follow_scroll` 一样，但不用事先知道滚到多少。

| `by` | 0 | 1 | 用在 |
|---|---|---|---|
| `.Through`（默认，CSS 的 `cover`） | 第一条边从下面进来 | 最后一条边从上面出去 | 视差：一路匀速 |
| `.Enters`（`entry`） | 第一条边进来 | 整个都进来，或占满窗口 | 要让人读的东西 |
| `.Leaves`（`exit`） | 第一条边开始出去 | 全部出去 | 页头收起、散开 |
| `.Stays`（`contain`） | 开头到了顶上 | 末尾到了底下 | 一篇文章读了多少 |

- 跟着走的有 `.Opacity`、`.Scale`、`.ScaleX`、`.ScaleY`、`.TranslateX`、`.TranslateY`。缩放以中间为准，class 里写了 `origin-left` 之类的就以那里为准。
- **读到哪里的一条线**：`ui_kit.reading_line(mut u, "article")`，放在滚动区外面，`article` 是正文的 `u.id`。
- 分几段，是因为只有 `.Through` 不够：它的刻度随窗口高度变，页尾的东西又永远走不到 1，淡入会停在半路。`.Enters` 只和东西自己的大小有关，到了页尾也走得完。
- 按布局的位置算，不算变形，否则它会追着自己跑。竖着能滚按竖的算，不然按横的；没有东西可滚时就是 class 写的样子。
- 减弱动态效果时停在窗口中间该有的样子：前三种分别是 0.5、1、0。`.Stays` 说的是读了多少，不是动画，照样走。
- 点击按看见的位置判断，和 `follow_scroll` 相同。

## 网页

2026-12-27。时长和曲线都来自 class 和各皮肤的动作，浏览器来播；弹簧写成 CSS 的 `linear()`，每 1/60 秒一段，段再长就看得出速度一格一格地变。

- **进场和状态变化**：就是 CSS 的 `transition` 和 `@starting-style`，页面不插手。
- **退场**：`leaving:` 变成选择器 `[data-leaving]`。被删的元素脱离布局留在原处，点不到也得不到焦点，播完才从文档里拿掉。还没走完又重新声明的，从看见的样子接着回来，旧的那个立刻拿掉，不会同时有两个（`ways.ts` 的 `resumes`）；原生还是新节点从头进场。`:last-child` 这类选择器不把它算在内。哪些节点播，和 `Scene.ways_out` 一样。
- **换位置**：class 里写了 `transition-[place]` 的，从旧位置滑过来，中途改向不跳，速度也接着走。每个元素只有一段 `translate` 动画，几段没走完的路合成一条（`ways.ts` 的 `Glides`），所以由合成器播，不必每帧排版。元素自己的 class 正在动 `translate` 时才叠加，那时在主线程上。写死的 `left`、`top` 变了也这样滑。`transition-all` 不滑，和浏览器一样。
- **一起动**（`u.animate_layout`）：全部按皮肤的 `settle` 走。盒子改大小时用外边距抵消，周围的元素各走各的。盒子里的内容和原生一样，一开始就按最后的大小排好、固定住，所以文字不会在半路换行，标题也不动。中途再改，从看见的大小接着走。
- **选中的底块**（`u.marks`）：也由 `moves.ts` 播：位置用 `translate`，大小变了才每帧排版。用键盘切换时直接到位。
- 用户要求减弱动态效果时，只有颜色和透明度会动。CSS 自己开始的位移要到下一帧才能停掉，所以会有一帧在起点。

- **一个东西在两处**（`u.shared`，`shares.ts`）：飞的是它的一张活的副本，放在两处共同所在的盒子的最上面，所以不会被滚动框裁掉；本体留在原位，只是这段时间看不见。半路折返从看见的位置和速度接着走。本体自己歪着、抬着的（`rotate-6`），飞的时候也算在内，落地不会歪一下。位移、缩放、转动由合成器播；两处的高宽比、圆角或颜色不同时，那几样在主线程上。
- **从方块里出来的页面**（`u.zooms_to`、`u.zooms_from`）：从那个方块的位置、宽度和圆角开始放大，返回时缩回去。方块滚出去看不见时，照 class 自己写的方式走。规则同 `ui/engine/host/zoom.blood`。
- **第一次看见**（`unseen:`，`unseen.ts`）：选择器是 `[data-unseen]`，这个属性只由脚本加。服务器写好的 HTML 里没有它，所以没有脚本、搜索引擎来读，全都看得见；接管时已经在眼前的也不会闪一下。打印前全部显示。不用 `IntersectionObserver`：它按变形之后的位置算，等着的东西自己就挪开了。
- **跟着位置走**（`u.follow_view`，`hauls.ts`）：有 `ViewTimeline` 的浏览器由它自己播；没有的（Firefox、Safari 26 以前）滚动时由脚本算，结果相同。中间隔着 `overflow-hidden` 的盒子也一样：网页里它写成 `overflow: clip`，只裁切，不算滚动框（`ui/html/worn.blood`）。只写了一个方向的，或只在某些宽度才有的，仍是 `hidden`，那时走脚本。
- **松手**（`u.carried`）：从手里的位置回去。CSS 没有初速度，所以带速度的路线由 `web_kit` 用 `ui_motion` 算成一串位置。
- 有自己主题的部分（`u.theme`）用自己的动作。同名的 `@keyframes` 只有一份，以整页的为准。

网站的换页，`in_address` 打开时也播：`ui_nav.Chrome { moves: .Some(ui_kit.PageMoves.dissolve(.Plain)), ..ui_nav.Chrome.own() }` 是在原地淡入，不写就从旁边滑进来。
链接下面那条线：`if on { u.col("… transition-[transform] duration-300"); u.shared("here") }`，每一页各有自己的页头也照样滑过去，两页里的是同一个名字就行。

还没有：手指拖着翻页时（`u.led`）里面共享的东西跟着手走。

## 录下来看

```sh
scripts/film.py animations click:310:369@0,click:310:369@200 800 --part 288,340,520,365 --twice
```

在 Mac 上录画廊的一页，不开窗口。第二个参数写什么时候做什么：点、按、悬停，拖动用 `down`、`move`、`up`，`@` 后面是毫秒。时钟由录像自己拨，不受机器快慢影响，所以录两遍逐像素相同。

`tmp/film/PAGE/` 里有每一帧、0 到 100% 的五张、带毫秒数的长图 `strip.png`、每帧与前一帧差多少的 `far.tsv`，有 ffmpeg 时还有 `film.mp4`。
一帧的变化是前后两帧的两倍以上，就算跳变，命令会报出来，长图上标红。文字换掉、东西直接出现也会被标，要看图判断；一个小东西在很大的画面里跳，可能被别的动作盖住，用 `--part` 只录那一块。

网页用 `scripts/web/motion.mjs`，`scripts/web.py test` 里会跑。它也自己拨时钟，每帧记下每个元素的位置、大小、透明度，再判断：开头结尾跳不跳，有没有倒退、拉伸，盒子里的东西晃不晃，折返时丢不丢速度，同一个东西是不是有两个，走的挡不挡点击，焦点丢没丢，减弱动态效果时动不动。判断的规则在 `scripts/web/reel.mjs`。

测试里用 `ui_appkit.film`，例子在 `film_tests.blood`。系统自己的控件不听这个时钟。

## 改之前和改之后一样吗

```sh
scripts/screens.py keep     # 改之前：十二张代表页，深浅色、中英文、宽窄都有
scripts/screens.py check    # 改之后：有差别就按多少排好报出来
```

画廊的页面在 Mac 上离屏拍，用的也是能停的时钟，每页都停在第一秒，所以同一版拍几遍都逐字节相同，差两三级的颜色也报得出来。
每处差别在 `tmp/screens/mac/diff/` 里有一张三联图：原来、现在、标红的不同处。`--pages` 自己挑页面，`--all` 拍全部。

原来的图只留在本机，不进 git：一套很大，系统升级后字形也会变。别处拍的图（模拟器、iPad、Linux）放进一个文件夹，用 `--on 名字 --of 文件夹` 存和比；那些不是在停住的时钟下拍的，
只报看得出来的差别。比较用 `vendor/picture_diff`，它自己不碰任何系统。

## MBT 的代码怎么处理

行数不含测试。

| MBT 包 | 行数 | 处理 |
|---|---|---|
| `MotionCore` 的弹簧和缓动、`MotionCurve` | 605 | 已移植 |
| `MotionUi`（含采样后端） | 1,140 | 已移植 |
| `HostMotionCommon` | 1,274 | 进退场和位置过渡已由 `Scene` 完成 |
| `MotionLower` | 3,159 | 只要"曲线变关键帧"，已重写；场景部分以后再说 |
| `HostMotionSampler` | 1,463 | 计算已由 `Sampler` 代替，其余随需要它的平台做 |
| `MotionCa`、`HostMotionAppKit` | 3,272 + 1,575 | 图层动画已重写为 `ui_motion_ca`；场景、着色器和文字动画以后再说 |
| 场景引擎、`MotionSvg`、`MotionWidget`、`MotionQuery`、`MotionWaapi` | 约 16,500 | 这一轮不做 |

Blood 自带一个 `motion` 包，只作参考，不依赖。
