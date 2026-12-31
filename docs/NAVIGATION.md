# 路由与导航

2026-12-25，A。状态：路由与状态（`core/routes`）、自己画的呈现（`ui/nav`）、iPhone 和 iPad 的系统容器（`hosts/apple/ui_uikit/decks.blood`）已经能用；窗口栏在 Linux 上已经是 `AdwHeaderBar`（`ui_gtk/bars.blood`），在 macOS 上是 `NSToolbar`（`ui_appkit/bars.blood`），在 Windows 上是 `TitleBar`（`ui_winui/toolbar.blood`），例子 `probes/window_bar/app`（`probes/window_bar/cmd/linux`、`probes/window_bar/cmd/macos`、`probes/window_bar/cmd/windows`）。例子：画廊的 "Pages with addresses"（`apps/gallery/app/routes_page.blood`），画廊自己在窄窗口和手机上也是这样走的（`apps/gallery/app/shell.blood`）。用户要的是：声明 URL 和页面，自动得到能跳转、能传参数的页面；弹窗也是路由；页头（标题、返回、按钮）能声明；系统有原生导航就用原生的，没有的（macOS）用原生窗口栏加自己显示页面；创意应用用同一套路由，但完全自己画。

## 一句话

**路由是一个枚举，导航状态是一份数据，怎么显示由"呈现器"决定。** 三者互不依赖：换平台只换呈现器，状态、URL、测试都不变。

```
枚举 Screen ──派生──▶ 路由表 + 布局 ──▶ 路由树
                                      │
   go / back / open(url) ──▶ Nav（纯数据，可存可比）──▶ shown()：此刻该显示什么
                                                        │
              ┌─────────────────────┬───────────────────┴─────┐
          系统的导航容器         窗口栏归系统，页面归我们        全部自己画
          iPhone、iPad           macOS、GNOME、Windows      安卓、网页、创意应用
```

## 参考了什么

| 来源 | 取 | 不取 |
|---|---|---|
| Holt TS 主分支（`contracts/spec/navigation.ts`、`framework/navigation`） | 状态与归约是纯函数；每次变化算出一份与平台无关的"呈现"；声明 / 组合 / 后端三层；宿主按**槽位**报告能画什么，画不了的由我们画；工具项从外到内合并 | 宿主可以先动、事后再纠正；参数只有字符串；按文件生成路由 |
| Holt MoonBit `NavRouter`、`TypedRoutes` | 枚举与 URL 双向转换；弹窗是路由项的一种样式；跟手返回有进度 | 手写 `decode` / `encode`，两边会写岔；只能有一层弹窗 |
| Effect UI（`packages/effect/src/ui` 的 `Route`、`Router`、`RouterStack`，2026-12-26 重读） | 统一的动词；只改查询参数时页面不重建（它的 `patchSearch`）；改了名的旧地址仍能打开（`redirect`）；读不出来的可选参数当作没写；系统送来的链接也要先过“有没保存的内容”这一关（`blocked`）；换页后读屏念出新页面的名字 | 一张平的表，标签、分栏、弹窗、标题栏都要应用自己拼；遮罩网址（`mask`）：我们的弹窗本来就是有自己地址的一层；原生端的页面自己画、只有滑动一种动作，我们用系统的导航容器 |
| expo-router、Next.js | URL 就是层级；`_layout` 按路径前缀管一组页面；括号组不进 URL；弹窗有自己的 URL，直接打开时下面要补上父页面 | 靠文件名声明；要另外生成类型文件 |
| react-navigation 8 | 页头按钮是**数据**而不是组件，原生才画得出来；`go` 与 `push` 分开；拦截返回 | 选项散落在组件里，用副作用设置 |
| Jetpack Navigation 3 | 返回栈就是应用自己的数据；宽屏左右并排只是**同一个栈**换一种摆法 | — |
| TanStack Router | 查询参数也有类型和默认值；写错在编译时就知道 | 加载数据的那一套，我们有 `Component.wants` |
| UIKit（iOS 27） | `UINavigationController` 名字没变，仍是唯一的入栈容器；`UINavigationItem` 的左右分组、副标题、大标题、搜索框；`UITabBarController` 的 `tabSidebar` 模式；`UISheetPresentationController` 的停靠高度 | `UIArrangementViewController`（折叠屏）以后再说，它只影响摆法 |

MBT 的 `nav_overlay` 按节点编号工作，新的不建立在它上面；移植来的那一份没有谁用，2026-12-28 删了。

## 写法

```blood
@derive(routes.Page, Eq)
@routes.Page(layouts: arranged)
pub enum Screen {
    @routes.Page(at: "/mail", title: "Mail", icon: "tray") Mail
    /// 路径里的参数必须是字段；不在路径里的字段是查询参数：/mail/7?mark=true
    @routes.Page(at: "/mail/:id") Thread { id: i64, mark: bool = false }
    @routes.Page(at: "/library", title: "Library", icon: "books.vertical") Library
    @routes.Page(at: "/compose", title: "New message", way: .Sheet) Compose { to: str = "" }
}

fn arranged(mut l: routes.Layouts) { l.tabs("/"); l.split("/mail"); l.stack("/library") }
```

`*path` 放在最后，收下余下的全部。能放进路径的类型有 `str`、`bool`、`i64`、`u64`、`f64` 和它们的 `Option`；自己的类型实现 `routes.Arg` 就行，没有字段的枚举直接写 `@derive(routes.Arg)`：`MostRead` 写成 `most-read`，第一个是平常的那个，不写进地址。查询参数还可以是 `Vec`：`/find?tag=a&tag=b`。

问号后面读不出来的参数当作没写，页面照样打开；路径里读不出来的就不是这一页。

**地址改了**：在页面旁边写 `was: "/message/:id"`，几个之间用空格隔开。旧链接、存下来的状态（`Nav.written`）都还能到，显示的是新地址。

编译时拒绝：没写路径、路径里有参数却没有这个字段、两个页面在同一个地方（`/a/:x` 和 `/a/:y` 也算）、路径不以 `/` 开头、参数在路径里却有默认值。派生看不到布局，布局有没有毛病由应用自己的一个测试查：`assert routes.Tree.of<Screen>().problems().is_empty()`。

```blood
struct Model { nav: routes.Nav, … }                    // routes.Nav.new<Screen>()

fn view(m: Self, mut u: ui.Ui) -> Option<Msg> {
    let msg: Option<Msg> = .None
    let step = ui_nav.show<Screen>(mut u, m.nav) { mut u, page, mut at =>
        match page {                                   // 漏一个页面就编译不过
            .Mail => if inbox(m, mut at, mut u) is .Some(id) { msg = .Some(.Go(.Thread { id })) }
            .Thread { id, .. } => thread(m, id, mut at, mut u)
            …
        }
    }
    if step is .Some(s) { msg = .Some(.Nav(s)) }       // 返回、换标签、关弹窗，都是一个 routes.Step
    msg
}

fn update(mut m: Self, move msg: Msg, …) {
    match msg {
        .Go(page) => m.nav.go(page)
        .Nav(step) => m.nav.take(step)
    }
}
```

页面自己声明页头，按下的按钮当场回答：

```blood
fn thread(m: Model, id: i64, mut at: ui_nav.At, mut u: ui.Ui) {
    let hit = at.page(mut u, ui_host.Bar {
        title: t.subject, subtitle: "2 messages"
        items: [ui_host.BarItem { id: "flag", icon: "flag", label: "Flag", on_now: t.flagged }]
    }) { mut u => … }
    if hit is .Some(id) { … }
}
```

不调用 `at.page` 的页面没有页头，整页归它自己，返回按钮也自己放：`at.before()` 是上一页的名字，`at.back()`、`at.close()` 离开。`title` 空着时用路由表里的标题。

## 布局

| 布局 | 含义 | 窄 | 宽 |
|---|---|---|---|
| `stack` | 一层盖一层。没有声明布局时，根是它 | 推入 | 推入 |
| `tabs` | 几个平级的地方，各自记得走到哪 | 底部标签栏 | 侧栏或顶部标签 |
| `split` | 状态与 `stack` **完全一样** | 推入 | 第一页在左，其余在右 |
| `slot` | 同时只有一个，不留返回；切走的保持原样 | 换掉 | 换掉 |

- 布局管的是路径前缀下的页面，像 `_layout`。`/(work)/notes` 的 `(work)` 只用来分组，不出现在 URL 里。
- 宽窄看**自己所在的容器**，不看窗口，也不看平台：到 600 分两栏，到 840 标签移到侧边，`Look` 里可改。
- 分栏里在左边换一项，是替换右边，不是再盖一层。变宽变窄不改状态，所以旋转、分屏时不会丢页面。

## 状态与规则

`Nav` 是 `底层状态 + 盖在上面的层`。每个栈里的一项是 `路径样式 + 参数`，都是字符串，所以能存、能比、能打印，归约函数也不用按枚举各编译一份。

1. `go(page)`：到那个地方去。会切到它所在的标签；已经在最上面且参数相同就什么都不做；否则推入。
2. `push` 总是新加一项；`replace` 换掉最上面一项；`amend(page)` 只换查询参数，页面还是原来那个：搜索框里的字和焦点、列表滚到哪都留着，也不多出一步返回。它改的是看得见的那一页，或者它下面、旁边最近的同一页，所以两栏时左边列表的搜索也能用；`back` 退一步，最上层退到底就关掉这一层；`back_to(page)` 退到栈里已有的那一项。
3. 页面或布局声明了 `way: .Sheet` 等，去它那里就是**加一层**。弹窗里要能再推入，就给它声明布局：`l.stack("/compose", way: .Sheet)`；这时同一地址的页面不要再写 `way`，不然会叠两张面板，`Tree.problems()` 会说出来。
4. 层只装自己那棵子树。从弹窗里去一个不属于它的页面，先关掉弹窗，再在下面跳转；目标自己也是弹窗时叠上去。
5. 从 URL 直接打开（冷启动）时，按路径前缀补上父页面：打开 `/mail/7` 得到 `[Mail, Thread 7]`，返回有地方可去。应用已经开着时只推入目标。
6. 认不出的 URL 不进状态，`open` 返回 `false`，由应用决定显示什么。

## 弹窗的方式

| `way` | iPhone | iPad | macOS | GNOME | Windows | 安卓 | 自己画 |
|---|---|---|---|---|---|---|---|
| `.Push` | 推入 | 推入或右栏 | 换页 | 换页 | 换页 | 推入 | 推入 |
| `.Sheet` | 系统面板，可停在几个高度 | 居中表单 | 附在窗口上 | 附在窗口上 | 对话框 | 底部面板 | 底部或居中 |
| `.Dialog` | 居中 | 居中 | 居中 | 居中 | 居中 | 居中 | 居中 |
| `.Cover` | 全屏 | 全屏 | 盖住整页 | 盖住整页 | 盖住整页 | 全屏 | 盖住整页 |
| `.Window` | 当 `.Sheet` | 新窗口 | 新窗口 | 新窗口 | 新窗口 | 当 `.Cover` | 当 `.Dialog` |

都用已有的 `u.window`、`u.dialog`、`u.overlay`，不另做一套。

**不是路由的弹窗**：菜单、提示、气泡、确认框。它们没有地址，关掉也不算返回，继续用 `u.popover`、`u.alert`、`u.menu`。判断标准：重开应用时还该在那里吗？别人能把它的链接发过来吗？都不是，就不要做成路由。

## 页头

`ui_host.Bar` 是纯数据：标题、副标题、大标题、工具项。有没有返回、叫什么，由状态算出来，不用声明。工具项按位置分组：`Leading`、`Center`、`Trailing`、`Bottom`；种类有按钮、开关（`on_now`）、菜单和分段（`within`、`side_by_side`）。每项都有图标和文字，画得下就画图标，画不下进"更多"菜单，读屏时念文字。

同一个 `Bar` 画在哪里：

| 平台 | 标题与返回 | 工具项 | 标签 | 侧栏 |
|---|---|---|---|---|
| iPhone、iPad | `UINavigationItem` | 左右分组、底部工具栏 | `UITabBarController` | iPad 的 `tabSidebar` |
| macOS | `NSToolbar` 的标题、副标题、返回 | `NSToolbarItem` | 工具栏分段或侧栏 | `NSSplitViewController` |
| GNOME | `AdwHeaderBar` | 页头两侧 | `AdwViewSwitcher` | `AdwNavigationSplitView` |
| Windows | `TitleBar` | 命令栏 | `NavigationView` | `NavigationView` |
| 安卓 | `ui_material.top_bar` | 页头右侧 | `navigation_bar` / `navigation_rail` | rail |
| 其他 | `ui_kit` | `ui_kit` | `ui_kit` | `ui_kit` |

外层布局也能声明工具项，内层同 `id` 的盖掉外层的。

## 三种用法

1. **默认。** `ui_nav.show(…)`。有系统容器的平台（现在是 iOS 和 iPadOS）用系统的：导航栏、返回、跟手滑回、标签栏（iPad 在顶部）、面板里的导航栏都是 UIKit 的；其余平台由我们画。`Look.native = false` 时在哪里都由我们画。没有声明在栈里的单页也有系统的导航栏；对话框和没有 `at.page` 的页面除外。
2. **换掉一部分。** `ui_nav.show_with(…, mut 我的外观)`，`Look.chrome` 是三个函数：`bar`（页头）、`foot`（底部工具项）、`row`（一组标签，底部或侧边），外加 `moves`（换页时怎么动，`ui_kit.PageMoves`：给出一页的位置和手指拉了多远，答它的样式；只管样子，不碰去哪）。**`moves` 不写就跟平台走，和皮肤无关**：安卓上换任何外观都是安卓的动作，见 `PageMoves.of`。想要溶解的换页，写 `ui_kit.PageMoves.dissolve(.Wave)`（试用，安卓 13 起，其他地方淡入淡出）。`Chrome.own()` 是默认的，换其中一个就行。安卓的 Material 外观就这样接。
3. **全部自己画。** 不调用 `ui_nav`，只读 `m.nav.shown()`：现在是哪一页、下面还有什么、能不能返回、标签有哪些。路由、URL、返回键、状态恢复照样可用。应用也可以只让某个布局这样做：`l.tabs("/", bar: false)`。

## 宿主要做的

- 三种节点（`ui_host/bars.blood`）：`PAGE_STACK` 是一叠页面，`PAGE_TABS` 是并列的几处，`PAGE` 是其中一页，直接放在前两者里面，顺序就是上下或左右的顺序。应用里写作 `u.page_stack`、`u.page_tabs`、`u.page`；平常不用自己写，`ui_nav` 会用。
- 页面的样子是属性 `PAGE_LOOK`，用 `PageLook.read` 读出来：`bar`（没有就是没有页头）、`closes`（要一个关闭按钮）、`aside`（放在旁边那一栏，不在叠里）、`icon`（标签的图标，是线条，用 `outline_read` 读）。`BarItem.icon` 到这里也已经是线条。`PAGE_TABS` 现在在哪一处是属性 `PAGES_NOW`。
- 宿主报告三件事：页头的按钮 `PAGE_HIT`（带 `id`，关闭按钮是 `PAGE_CLOSES`），`PAGES_SHOWN`（一叠里还剩几页，或选了第几处）。
- **`#名字`**：平常应用不知道它，由浏览器的宿主管。应用要自己说得出（搜索结果、侧边目录），就给一个字段并写 `place: "at"`：`/guide/7#set-up` 是 `Chapter { id: 7, at: "set-up" }`，换一个 `at` 还是同一页；写在问号后面的旧地址 `?at=set-up` 也读得出。应用说了新的 `#名字`，浏览器就滚过去，不用 `todo.scroll_to`；别的系统上要自己滚。`u.id("set-up")` 在网页里就是 HTML 的 `id`（没有空格的才是），所以地址 `/guide#set-up` 在事先写好的页面里、应用还没到时就已经滚到那里；到了以后地址照旧，刷新、点同一页里的 `#名字`、后退也都对。`?query` 不同：应用自己读，事先写好的页面不知道，接管之后才变。
- 宿主**不改状态**。用户按了返回、换了标签，系统可以先动，但要报告；应用不同意时，下一次显示又照应用说的摆好。手指拖着时不动，松手后定了才报告。
- 栏盖住页面多少，用 `Scene.keep_page_clear` 告诉场景，页面里的 `pt-safe` 等就按它算。页面本身铺到栏的下面。
- 内容要滚到栏的后面，写 `Bar.behind = true`，页面自己在滚动框里用 `pt-safe`、`pb-safe` 让开；不写时 `ui_nav` 替整页让开。谁让开过了，就用 `u.edges_done("tb")` 说明，它里面的 `pt-safe` 等从此是 0，不会让两次。`Look.edges` 表示这些页面到窗口的边。
- iOS 26 起，在页面的任何地方往里滑都能返回。能横着拖、横着滑、跟着指针走的东西优先：`Scene.keeps_sideways` 列出它们，宿主让系统的手势等它们；从屏幕边缘滑总是返回。应用自己画的一叠页面在系统的页面里面时，先退里面的。
- 栏和进出的方向跟着文字的方向，从右到左时返回在右边。
- 系统的导航控制器里一页也没有时放一个空白页：真的清空，UIKit 会用空的参数来报告。两个控制器之间换页面时，原来的先放手，否则它的返回按钮不会更新。
- **窗口的工具栏**（没有页面容器的平台）：应用写 `Look.in_window = true`，表示窗口里就是这些页面。`ui_nav` 把看得见的那一页的页头放进属性 `WINDOW_BAR`（在一个普通盒子上，用 `WindowBar.read` 读）：`bar` 是标题、副标题和按钮；`back` 有值就要返回按钮，值是上一页的名字；`forward` 是能不能前进。列表在旁边时，列表的按钮并在最前面（`.Leading`）。底部的按钮和标签仍由我们画在窗口里。
  - 宿主做好了就在第一次 `render` 之前调一次 `Scene.draws_window_bar()`。没调的平台，页头照旧由我们画，所以三家可以各自接。三家都已经接了。
  - 用户按了什么，用 `PAGE_HIT` 报告给**那个盒子**：按钮的 `id` 原样送回，返回是 `BAR_BACK`，前进是 `BAR_FORWARD`。
  - 盒子没了，栏就空了，标题换回窗口自己的。栏的按钮放不下时由系统自己收进菜单。盒子可能在附属窗口里，`Scene.window_of` 说是哪一扇。
  - `WINDOW_BAR` 每次变化都是整条重来；按 `id` 对照，没变的按钮不要重建，否则开着的菜单会关掉。
  - 自己写也行：`u.has_window_bar()`、`u.window_bar(…)`。
- **应用画的窗口顶栏**（Linux 上 GNOME 以外的桌面；Windows 写了 `Shell.bar = .App` 才是）：同一句 `Look.in_window = true`，页面自己画的那条栏就是窗口的栏，窗口不再有桌面的标题栏。
  - 谁来画由 `Shell.bar` 定：`.Fits`（默认，GNOME 用 `AdwHeaderBar`，KDE、Xfce、sway 等由应用画）、`.System`、`.App`。
  - 按钮有哪些、在左在右还是两边都有、图标什么样，都跟桌面的设置，改了立刻生效。拖动、双击、右键的窗口菜单也是桌面的。
  - 宿主在第一次 `render` 之前调 `Scene.leaves_window_head()`（不和 `draws_window_bar` 一起），看到 `WINDOW_HEAD` 就去掉标题栏，把按钮放在内容上面，用 `keep_clear` 说占了多少。属性的值是 `h` 加窗口现在的名字。
  - 别的外观的栏会处理 `Top.heads` 时写 `Chrome.heads = true`：整条能拖动窗口，两头按它留空。不写就排在按钮下面。
  - 没有用 `at.page` 的页面用 `pt-safe` 让开按钮。自己写：`u.can_head_window()`、`u.heads_window(名字)`。
- 大标题（`Bar.large`）配 `Bar.behind` 时随滚动收起：页面里占满它的那个滚动框带着栏走，停手时不会停在一半。标题变小不改页面让开的距离，里面的东西不会跳。冷启动、转屏后都重新量。自己画的也收起：页头盖在页面上面，`Top.rides` 说跟谁走（占满这一页的那个滚动框），页头用 `Ui.follow_scroll` 跟着，不重跑视图；`Ui.covered` 让页面里的 `pt-safe` 让开页头，键盘移焦点和 `scroll_to` 也不会停在页头底下。别的外观会处理 `Top.rides` 时写 `Chrome.rides = true`，不写就还是原来那样，一直是大的。自己画的在停手时要不要接着收完，是各平台的手感：页头用 `u.never_rests(从, 到, 谁)` 说哪一段不该停，宿主在手指离开、滚动停住之后问 `Scene.rests_at(滚动框)`，有值就滚过去；应用自己滚到那里的不动。目前安卓问，别的平台不变。
- 再点一次正在看的标签：里面还有别的页就回到第一页，已经在第一页就滚到最上面。自己画的用 `u.rewinds(次数, 谁)`：次数一变，那一块里主要的滚动框滑回开头，手指一碰就停，要求减少动态效果时直接到。
- **搜索框**：`Bar.search = .Some(ui_host.Search { text, hint })`，文字由应用留着；`at.page` 之后问 `at.sought()`，用户打了字就答整段新文字。iOS 是 `UISearchController`（系统自己放位置，点开时占掉标题那一行，一直看得见）；自己画的宽时在页头里，窄于 460 或大标题时在页头下面一行。窗口自己的栏（`WINDOW_BAR`）现在还不带它，由 `framed_page` 画在页面最上面。外观会自己画时写 `Chrome.seeks = true`，按下答 `Hit.Seek(文字)`；不写就由 `ui_nav` 放在页头下面。`ui_material` 自己画：窄时是标题下面的圆角一条，宽过 600 的小标题旁边有它的位置（`ui_material.search_bar`，页面里也能单独用）。平台自己画的用 `PAGE_HIT` 报 `PAGE_SEEKS` 加整段文字。有搜索框的页面，自己画的大标题先不收起。
- **从按下的地方放大出来**：在图片、卡片这类来源上写一句 `ui_nav.opens<Screen>(mut u, .Photo { id })`，紧跟在那个盒子后面。去那一页时它从这里长出来，返回时缩回去；不用另起名字，认的是页面的地址。来源没了、滚出去了，就照平常那样换页。盖住整页的 `.Cover` 也一样，例如点封面看大图；它在各平台都由我们画，自己也可以写 `moves`。
  - iOS 用系统的 zoom（`UIViewControllerTransition`）：`PageLook.from` 是页面的地址，`ZOOM_TO` 是来源指向的地址。能从屏幕边缘滑回；页面写了 `Bar.holds` 时手指退不动。系统另外还有往下拖和捏合两种退法，在 x86Sim 上往下拖没有反应，还没有查清是我们挡的还是模拟器的问题，要在真机上看。这种页面从中间横滑不返回。
  - 其余平台由场景算：`u.zooms_to(名字)`、`u.zooms_from(名字)`，位置取当时看到的，来源挪了地方就缩到新的地方。手指往回拉时页面先缩小一点、变圆角，松手后缩回来源。两栏并排时，右边第一页不放大。
- **这一页怎么进出**：写在页面旁边，`@routes.Page(at: "/you/card", moves: .Fade)`；一整组页面写在 `l.stack("/x", moves: .Fade)`。`.System`（默认）照平台的样子；`.Fade` 在原地淡入，适合同一件东西的另一种看法；`.Still` 直接出现。写了后两种，就不再从按下的地方放大。
  - iOS：`PageLook.moves`，淡入是系统的 `crossDissolve`，手指照样能滑回。`.Still` 由应用换页时没有动画；用户按系统的返回按钮时 UIKit 总要动一下，给的是它最短的淡出。
  - 自绘：`ui_kit.PageComes`；手指往回拉时，页面跟着变淡。
- 藏起来的、被盖住的东西不留焦点，屏幕键盘跟着收（和浏览器一样）。
- 没有页头的页面也能用手指退回：UIKit 藏了导航栏就不让退，这时由我们说可不可以，横着能滚的地方仍然先滚。
- 盖住的页面和没在看的标签不在 Tab 的顺序里。
- **有没保存的内容时，先问再走**：页面写 `Bar.holds = true`，再写一句 `at.ask(mut u, ui_kit.Question { … })`。返回按钮、手指、Esc、关面板、再点一次当前标签，只要会丢掉这一页，`show` 就答 `Step.Asks(怎么走)`，`Nav.take` 只记下来，页面还在；用户说走是 `Step.Leaves`，留下是 `Step.Stays`。换到别的标签不算离开，不问。应用自己调 `Nav.back`、`Nav.close` 不问。
  - 宿主：没有页面容器的什么都不用做，手指退到底而应用没有动，页面自己放回去。有容器的读 `Bar.holds`：返回按钮只报告 `PAGE_HIT` 带 `BAR_BACK`，手指退不动（也不会变成外面那叠退），面板拉不走，拉了报告 `Dismiss`。
- 附在窗口上的面板带着 `WindowLook.bare`：里面已经有标题和关闭按钮，宿主不要再画一条标题栏。

## 返回、链接、恢复

- 返回键、`Esc`、鼠标侧键、边缘滑动、安卓预测式返回，都走已有的 `u.back`，最后都成为 `Step.Back`。
- **跟着手指返回不重跑视图**：听返回的盒子里面，用 `u.led(到底时的类)` 说明一路退到底是什么样子的，场景自己在两头之间插值（位置、大小、转角、圆角、透明度），应用收不到 `.Move`，只收 `.Start`、`.Done`、`.Cancel`。退到底而页面走了，从手指停下的地方接着出场；页面留下（取消，或者 `Bar.holds` 要先问），按自己的过渡放回去。中途因为别的原因重跑视图，仍停在手指那里。里面另有听返回的盒子，那一叠不跟着动。没有写 `u.led` 的和以前一样收 `.Move`。`PageMoves` 的页面已经用上，应用什么都不用写。
- **键盘和底部标签**：键盘出来时标签留在原处被盖住，页面用上它的位置。宿主在 `keep_clear` 之前调 `Scene.keyboard_covers(没有键盘时底部被盖住多少)`；自己写用 `u.keyboard()` 和 `u.edges_done("k")`。没调的平台不变。
- 系统送来的链接：写 `Look.opens = ["myapp://", "https://mail.example"]`，`ui_nav` 就自己打开对应的页面（`Step.Open`）。会冲掉没保存的内容时照样先问（`Bar.holds`）。没有对应页面的不动，要自己处理就用 `u.opened`，再交给 `m.nav.open(url)`，这样不问；`routes.without(["myapp://"], url)` 去掉前缀。
- **读屏**：桌面上换到另一页时念出它的名字，刚启动时不念，盖在上面的层由它自己的标题说。手机上由系统的导航或 `u.here` 说。
- 链接常在应用显示之后才到。还停在起点时，`open` 像 `start` 一样补上父页面；已经走到别处就只推入目标。
- `nav.written()` 是一段文本，下次 `Nav.read(…)`。里面有这个版本不认识的页面时，丢掉那一项。
- **系统结束了应用，再打开时回到原处**：视图里写一句 `if u.resumes(m.nav.written()) is .Some(was) { msg = .Some(.Restore(was)) }`。文字由系统保管，用户自己关掉应用就没了。宿主：每次 `render` 之后看 `Scene.to_resume()`，变了就交给系统；启动时在第一次 `render` 之前 `w.hear(.Resumed(文字))`，所以不会先闪一下首页。iOS 是 `stateRestorationActivity`，安卓是 `onSaveInstanceState`；Windows 在注销或关机时写进注册表，并请系统下次登录时重开应用（要用户在设置里开着“自动保存可重启的应用”），自己重新打开也回得去；macOS 在注销、重启、关机时写进应用的偏好设置，每份各写一条，只给下一次启动（开着几份时各回哪里：`docs/SYSTEM_SERVICES.md`）（AppKit 自己的状态恢复只在 `-[NSApplication run]` 里才会问，我们用自己的循环，用不上）。
- **标签上的角标**：`Look.badges = [("/mail", "3")]`，前面是标签那一页声明的地址，后面是数字或一两个字，`""` 是一个小圆点。系统标签用系统的角标，自绘的标签自己画，读屏读成“Inbox, 3”。别的外观从 `Place.badge` 取。
- **告诉系统用户在哪一页**：`Look.site = "https://mail.example"`，`ui_nav` 就写出标题（页头上的那个）和网址；自己写是 `u.here(标题, 网址)`。宿主每次 `render` 之后看 `Scene.here()`。iOS 是 `NSUserActivity`（接力、搜索；接力要在 `Info.plist` 的 `NSUserActivityTypes` 里写上 `包名.page`），安卓是最近任务里的分享和读屏报的页名。
- **在浏览器里，每一页都有网址**：`Look.in_address = true`（写了 `Look.site` 也算），别的什么都不用写；在别的平台上没有作用。
  - 认不出的地址：显示“Page not found”和回首页的按钮，网址不变，`Nav.lost` 是那个地址；服务器回 404。要用自己的页，写 `Look.lost = "/404"`（那一页声明的地址）：画的是那一页，网址仍是用户输入的。
  - 历史里的一项是网址加上整个导航状态（`nav.written()`）。后退、前进、一次退两步，都是 `Step.Return(文字)`：和现在一样的那几页保留原来的键，所以页面里的状态、滚动位置都在，进出的方向也对；其余的是新的一页。
  - 换到别的路径才新增一项；路径没变，只是查询参数或状态变了，就改写当前这一项。所以在搜索框里打字不会塞满历史，网址里仍有要找的字。应用自己退回上一项时，浏览器的历史也跟着退。
  - 直接打开一个网址时，第一次显示就是那一页，父页面已经补好。这个版本读不懂的旧状态按网址走，没有这一页就到首页，不报错。
  - 有没保存的内容（`Bar.holds`）时照样先问：问的时候网址退回这一页，用户说走才过去。关掉整个标签页还不会问。
  - 事先写好的页面（服务器写的，或 `cmd/pages` 一次写好的）只知道网址，所以浏览器先照网址打开、原样接过来，再听历史里记着的状态，把下面的页面补进去；看得见的那一页保留自己的键，不会重做。
  - **网站**：一次只有一页的，状态用 `routes.Nav.site<P>()`，不用 `Nav.new`。点链接或 `nav.go` 就离开原来那一页，它从文档里拿掉，应用里没有上一页（`back` 为假），后退前进都归浏览器。新的一页从顶上开始；后退、前进、重新加载回到原来滚到的地方，因为页面的键是它的路径，不是第几次去。换页时新的在旧的上面淡入（`moves: .Still` 直接换，`Chrome.moves` 不问），`u.shared` 照样飞过去；焦点从新页开头算起，标题照念。离开的那一页里 `with_state` 的东西不留，要留就放进应用的状态。盖在上面的层、两栏（`split`）和标签照旧。要自己写明，不从“页面都平着”猜：列表点进去的那种应用也常常没有布局，却要留着列表。
  - 指向应用自己页面的链接不会重新加载。服务器要对没有文件的网址回 `index.html`，`scripts/web.py` 已经这样做。
- 前进：`back` 退掉的项留着，`forward` 放回来；去别处就清空。窗口栏的返回和前进按钮、鼠标另一个侧键、`Alt+→`、键盘前进键都是 `Step.Forward`；宿主从 `can_back`、`can_forward` 知道按钮该不该亮。手机上不显示。

## 怎么测

- `core/routes` 不碰界面，规则都用普通测试写死；Holt 的 `navigation.ts` 里的情形照搬过来。另有一条随机走的测试：各种走法乱序走 400 遍，每一步都查地址能不能回到这一页、前进能不能抵消返回、存下来再读是不是一样，出错时说出走过的每一步。
- `ui_nav` 用假平台：按标签、返回、开弹窗，检查节点和 `Step`；另有一个测试用“有页面容器的系统”跑。
- `ui_uikit/deck_tests.blood` 在模拟器里跑：入叠、系统返回、应用不同意返回、没有页头的页面、两栏和一栏来回换、标签。
- iPhone、iPad 上另看：推入、边缘滑动中途松手、面板拉下、转屏、标签各自的位置。

## 分工与步骤

| 步 | 内容 | 谁 |
|---|---|---|
| 1 | `core/routes`：派生、路由树、状态与规则、URL、存取、`shown` | A |
| 2 | `ui_host.Bar`；`ui/nav`：自己画的那一套（栈、标签、分栏、弹窗、页头） | A |
| 3 | 画廊的导航页改用它；iPhone 画廊的首页和返回改用它 | A |
| 4 | `ui_uikit`：导航容器、页头、标签栏、面板 | A |
| 5 | `ui_appkit`、`ui_gtk`：`WINDOW_BAR` 放在窗口上 | C |
| 6 | `ui_winui`：`TitleBar`（已完成）、`NavigationView`（以后） | B |
| 7 | `ui_material` 给一份 `Chrome`；安卓的换页（`ui_kit.PageMoves.android`）：横移 96 dp 加淡入淡出，跟手返回时整页缩小、变圆角 | D |

1 到 5 和 7 已完成。安卓写 `Look { chrome: ui_material.chrome(), edges: true }`。6 的窗口栏也已完成。没做的平台自动用我们画的，不会缺。

## 还没有定的

- 三栏（`split` 再加一栏）和右侧检查器。检查器更像页面的一部分，倾向于不做成路由。
- 设置窗口。Holt 有专门的一套"设置场景"；这里先当作 `way: .Window` 的一个布局，不够用再说。