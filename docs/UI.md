# UI 的写法

例子见 `probes/apple/ui_demo` 和 `ui/core/*_tests.blood`。要点：

- `Component.view(m, mut u) -> Option<Msg>`，应用直接实现它，不再套一层函数。实现里不用写 `from {}`。
- 组件的状态只有一个入口：`u.with_state(起始值) { mut u, mut s => … }`。原型里的 `local` / `keep` 没有保留。
- 状态按上次的位置找，顺序变了会重新排好。会换到**别的容器**里的用 `u.moving_item("全窗口唯一的键")`：状态、焦点和滚动位置跟着走。平台的控件是新建的，文字里光标的位置、网页和视频的进度不跟。
- 一块内容可能失败时用 `u.whole`：里面一失败，它声明过的全部退掉（快捷键也是），别处照旧，应用用 `catch` 换上自己的话；不再失败就自己回来。容器、`item`、`with_state` 会把失败往外传；对话框、窗口、页面、长列表不传，要在它们里面再写一个 `whole`。只管声明了的失败（`fails`），下标越界、溢出仍会结束程序。
  ```blood
  try { u.whole() { mut u => chart(m.table, mut u)? }? } catch { BadTable { line } => u.text("Line $line cannot be read", NOTE) }
  ```
- 各处都要读、谁也不改的值不用一层层传：外面 `u.give(Shop { currency: "EUR" }) { mut u => … }`，里面哪一层都能 `u.given<Shop>()`。按类型找，最里面的一个算；`unless_same` 会把它算进去。值要小，每问一次就读一次。只有一个组件要的还是写成参数。
- 整块停用用 `u.disabled_within(m.sending) { mut u => … }`，相当于浏览器的 `fieldset disabled`：里面的按钮、输入框、菜单、滑块都停用，自己说 `disabled(false)` 也没用。画法不同的控件用 `u.is_disabled_here()` 问。
- 不能改、但要能选中和复制的字段，写在输入框后面：`u.read_only(true)`。它不变淡，Tab 仍会停。不认它的平台上改为停用，开发时会说一次（`Scene.problems`；`Platform.reads_only`）。
- 一页要等几样东西时，各部分自己说没到：`fail ui_kit.NotYet {}`，外面 `u.whole` 接住，换成 `ui_kit.waits(mut u) { … 占位 … }`；占位过一会儿才出现。只等一样东西时 `ui_kit.loading` 更短。
- 一个应用能做的事写成一份 `Vec<ui_kit.Command>`：`command_keys` 让里面的快捷键生效，`command_menu` 按 id 挑出菜单的行，`command_palette` 搜它（几百条以内；几千条、或由应用自己去找的，用 `command_search`：输入交给应用，只画看得见的行），`shortcut_sheet` 列出所有快捷键。停用、改名、改键都只改一处。
- 随应用带的图片放在应用的 `assets/` 里，写 `u.asset(reader_assets.logo, "w-24")`。名字由 `verx` 生成，写错编译不过。影片（MP4）和声音（M4A、MP3、WAV）放在同一处，写 `u.film(reader_assets.intro.source(), …)`、`Sounds.open(reader_assets.ding.source(), .Signal)`，目前苹果和网页能用；别的系统上影片是空的，`Scene.problems` 会说一次。
- `u.image(路径, "w-24")` 也收 SVG，按显示的大小画，放大不发虚。虚线、`clipPath`、`mask`、滤镜和文字画不出来，苹果系统上运行时会在终端说缺了什么。`<style>` 里只认标签、类名和 id（`path`、`.a`、`#b`、`path.a`，可以用逗号并列），别的选择器和 `@media` 会跳过，靠它们上色的会变黑。`assets/` 还不收 SVG。
- 网上的图片也写 `u.image("https://…", "w-24 h-24 bg-muted")`，目前在 Mac、iPhone、iPad 和浏览器里能用。Mac、iPhone 和 iPad 上要在 `main` 的事件循环旁边开一个任务去取，照 `apps/gallery/cmd/macos/main.blood` 写；没开的话几秒后终端会提醒：

  ```blood
  let pictures = fork { provide { http_apple.Forgetting } { ui_web_pictures.serve() } }
  // …事件循环结束后
  std.tasks.Task.cancel(move pictures)
  ```

  - 图到之前不知道大小，最好写明宽高，免得到了以后把旁边的内容挤开。到没到用 `u.arrived()` 问；到了多少用 `u.arriving()` 问（`a.part()` 是 0 到 1，服务器没说总长时是 `.None`），浏览器里问不到。
  - 要占位和淡入就用 `ui_kit.image(mut u, ui_kit.Image { picture, label, class: "w-full h-40 rounded-lg" })`：等久了才出现占位，取不到时画一个图片图标。本地文件也能用；`class` 里要有宽高，或者写 `natural: true`：按图自己的大小，最宽到可用宽度。
  - 服务器允许时会存在磁盘上，断网也能看到存过的；`ui_web_pictures.clear()` 全部删掉。一张最大 32 MB。
  - guest 默认不能显示网上的图片，应用用 `guest_hosts.Only([…])` 写明哪些主机可以，它的请求也按这一份；不用 `guest_shell.show` 的要自己填 `Rights.picture_hosts`。浏览器里不查这一项。
  - 图的地址来自别人写的内容时，写明只能从哪些主机取：`u.image(地址, 类名, .Some(["images.example.com"]))`；服务器转向别的主机也不取，得到 `.Failed`。浏览器里只查第一个地址，转向要靠网页的 `img-src`。`ui_editor.markdown_page` 的 `pictures` 也是这样，不写就不显示图；图被按下时回答 `.Look`，整篇的图用 `markdown_pictures` 拿，交给 `ui_kit.picture_viewer` 看大图。
  - 大小按点数声明，文件没读到之前就占好位置；用哪个倍数的文件由屏幕决定，换屏幕会跟着换。
  - 应用在窗口上说文件在哪里：`app.scene.assets = ui_host.Assets.read(文件夹, assets.json 的内容)?`。没有的名字不显示，`u.arrived()` 得到 `.Failed`，`Scene.problems` 记一句。
  - guest 只有名字，看不到路径；`Rights.none()` 的 guest 也能用。
  - `object-cover` 切掉哪边由 `object-top`、`object-[25%_75%]` 这些类决定，各平台都一样；人像多用 `object-top`。苹果上的视频仍然居中。
  - 像素画、二维码放大时不要糊：`[image-rendering:pixelated]`，写在图片自己的类里（不像浏览器那样会传给里面的图）。
  - `object-none` 和 `object-scale-down` 还按文件的像素算，用了 `@2x` 的文件会偏大，先别用在这里。
- 按键如果带来了消息或改了状态，就算用掉了，不再往外传；其他情况要自己调用 `u.take()`。
- 快捷键写 `"cmd+shift+s"`，修饰键顺序随意。声明了两个一样的，后声明的收到，所以对话框会盖住页面。不带 cmd、ctrl、alt 的键只有在没有焦点时才当快捷键。
- 定时器错过的次数不补。
- 长列表用 `u.list(ui.ListOptions {}, 行数, 类名, { i => key }) { mut u, i => … }`，只声明看得见的行和前后各一屏。
- 列表上面有图、下面还有别的，要一起滚：外面写 `u.scroll`，列表写 `ListOptions { in_page: true }`。一页里可以有几个；组头吸在页面顶端，`reveal` 滚的是页面，`near_end` 说的是这个列表快完了。这时 `follow_end` 和 `inverted` 不起作用。
- 横着滚的一排（封面、照片）：`ListOptions { horizontal: true, estimated: 宽 }`，行并排放，类名里要给高度；界面从右到左时从右边开始。组头、`reveal`、`near_end` 都照样。
- 表格里选一块单元格：`ui_kit.Table { cells: true }`，鼠标拖、Shift 加方向键或点按，Cmd+A 全选。Cmd+C 回答 `.CopyCells { text, html }`，应用用 `caps/clipboard` 的 `Clip { text, html }` 放进剪贴板，表格软件和邮件都认。格子里的字原样复制，`=`、`+`、`-`、`@` 开头的在表格软件里会当公式，别人写的内容要自己先处理。几列上面共用一个名字：`Column.over`。
- 行往旁边一拖露出按钮：`ui_kit.swipe_row`，整个列表共用一个 `ui_kit.Swiped`，开一行就关上另一行；`full: true` 时拖过六成直接做最外面那个。同样的动作也在右键菜单里，VoiceOver 和 TalkBack 在行上直接列出来。
- `u.haul` 的东西要由应用移动：写 `u.hauled_to(x, y)`，值变了才移，用户拿着时不动。
- 不要滚动条：滚动区或列表写 `scrollbar-none`，照样能滚。不会藏的平台上没有效果，会说一次（`Scene.problems`）。
- 写错的类名没有效果，会说一次，像是打错一个字母的带上猜的那个：`there is no class "truncte", in "flex truncte". Is it "truncate"?`。最多说 50 个；设计里没有的部件（`@…`）不说。
- 看每次更新花了多久：`ui_inspect.times(mut u, "bottom-3 end-3")`，只在有人看的时候声明。最近 120 次，按看视图、算样式、排版、摆放、交给平台分开，还有最近三条 `Scene.problems`。这是我们自己占处理器的时间，不含系统把它显示出来的部分，不能当帧率看。不声明就什么也不量。自己画面板时用 `u.rounds()`。
- 长列表旁边还有很多别的东西时，把列表那一段写进 `Component.part`，视图里写 `u.part(m, "staff")`。滚动补行时只跑这一段，不跑整个 `view`。
  - 自己会动的卡片（走着的钟、不停来的读数、进度）也放进 part：里面的定时器到点，只重跑这一块，页面别处不用跟着重来；guest 里也一样。定时器要发消息时仍是整页。
  - 它只拿得到模型和 `u`。外层 `with_state` 里的状态要搬进 part，或放进模型；外面也要看的，用 `give` 传下去。
  - 名字在一个视图里只能有一处，可以带编号：`"staff 12"`。
  - 一个组件把另一个组件的 `view` 包在里面时，也要转交它的 `part`。漏了不会丢画面，但每次都会退回整页，并报一次“the component given to `ui.window` does not hand on the part …”，里面写着要加的那一行。
  - 传给 `u.part` 的要是窗口自己的模型，或它里面的一块：单独跑时是从窗口的模型开始走的。单独跑出来的和整页的不一样时，`ui_wander` 会查出来；`verx dev` 打开的窗口也查，单独跑 4 次就核对一次。别的窗口默认不查，要查就设 `app.app.compares = 4`，发布的程序不要设。
  - part 里有对话框、浮层、快捷键、铃这些管整个窗口的东西时，总是整页跑。
- `update` 的第三个参数是 `mut todo: ui_host.Todo<Cmd, Work>`。`todo.cmds` 在主线程执行，要很快；`todo.work` 在后台执行一次，不会取消，例如保存。
- 需要持续的后台工作由 `Component.wants` 声明，不再声明就停。没有后台工作的应用不用写 `wants`，也不用写 `Work`。例子见 `ui/core/work_tests.blood`，`main` 的写法见 `probes/apple/ui_demo`。
- 后台工作做完之前就想说话（连接上来了一条、AI 的回答多了几个字）时，用 `line.serve_saying(4, 4, { w, say => … }, wake)`：`say(消息)` 等应用处理完才返回（自己写事件循环、不用 `Window.hand_over` 的，处理完要调 `desk.heard()`，不然它一直等），应用慢，工作就慢下来，不会越堆越多。返回 `false` 是没人再要这件工作了，关掉连接就返回。一直开着的在 `Job` 上写 `lasts: true`：它们有自己的位置（第二个数），不会占满普通工作的。编成 Wasm 的应用用 `guest_ui.serve_saying`，写法一样，例子是 `e2e/telling`。
  - 从哪里接着来，由模型记：编号和内容在同一次 `update` 里存进去，`wants` 每次都从模型里取它。断线、切到后台、换新版本之后，都从那里接着来。`update` 里不比已有编号大的要丢掉：换版本的那一刻，同一条可能来两次。这样才不重复也不漏。
  - `lasts` 的工作随时可能从模型重新开始：换新版本时；没有 JSPI 的浏览器里，每听一千个回答也会一次。不能重来的（`POST` 问 AI，重来就是再问一遍、再付一次钱）在 `broke` 里写上断了改做什么，它的回答就是“断了”那条消息，由用户决定要不要再问。原生的应用不会断。没有 JSPI 时，这样的一件最多听一万个回答（大约五千个词）或 4 MB，到了就算断了：越长，每个词越慢。
  - AI 的回答最好让服务器配合：`POST` 只拿回一个编号，再用 `GET` 从某个位置接着读。这样断线、换版本、回到页面都接得上，只有很短的 `POST` 不能重来。`broke` 只写在它上面：

    ```blood
    fn wants(m: Chat) -> Vec<ui_work.Job<Work>> {
        if m.question.is_empty() || m.done { return [] }
        // The server keeps the answer under this number.
        if m.answer.is_empty() { return [ui_work.Job { key: "ask", cmd: Work.Ask(m.question.clone()), broke: .Some(Work.Broke) }] }
        [ui_work.Job { key: "answer ${m.answer}", cmd: Work.Read { answer: m.answer.clone(), from: m.last }, lasts: true }]
    }
    ```

    `Ask` 用 `POST` 问，回来的编号存进 `m.answer`。`Read` 用 `lasting.follow(http.ClientRequest.get("…/answers/$answer"), lasting.Patience {}, "$from")` 读，每条的编号存进 `m.last`。`Broke` 什么也不做，只回答“断了”；`update` 收到后清掉 `m.question`，把话说给用户。
  - 一直断的线，`lasting.follow` 会越等越久；每次在同一处断的也算，哪怕断之前来过几条。`.Lost` 里有原因 `why`、连着第几次 `times` 和多久后再试 `again_ms`，可以显示给用户。
  - 回到前台时，线可能早断了，或者正等着很久以后才再试。把“从 `.Away` 回来过几次”（`u.presence()`）写进 key，它就马上重新连。
  - 窗口最小化、页面没人看时照样往下走：叫醒应用的是消息，不是画面。

**运行时检查。** 下面几种错误各报一次，写进 `scene.problems`，并尽量说明在哪个 `item` 里。`ui_appkit.run` 会把它们打到标准错误，所以应用的 `package.blood` 要声明 `Stdio`。

| 错误 | 什么时候发现 |
|---|---|
| 控件回答了按下、输入或切换，但没有消息，状态也没变 | 用到那个控件时。确实不需要处理就调用 `u.take()` |
| 控件包自己发现的错（`u.mistake`），例如没有这个名字的图标 | 显示时 |
| 显示时状态变了 | 第一次显示 |
| 显示时发了消息（消息会被丢掉） | 第一次显示 |
| 快捷键读不懂 | 第一次显示 |
| `command_keys` 的两个命令快捷键相同 | 第一次显示 |
| 相邻两项的 key 相同 | 显示时 |
| 两件后台工作的 key 相同（只做第一件） | 模型变化后 |

按键、悬停和焦点没人处理是正常的，不报。漏接的 `u.button(…)` 如果是函数体的最后一行，编译器会直接拒绝。

## 让不认识应用的人乱点一通

测试照用户的步骤走，用 `ui_steps`（只给测试用）：一行一步，按“角色 + 读屏念的名字 + 在谁里面”找，点击走真的命中。重名、禁用、被挡住、滚出去了都报错。每步之后等应用停稳，最多 5 秒。拖动写两头：`drag row "Bread" above row "Milk"`，还有 `below` 和放到正中的 `to`；没有东西跟着指针走时报错。写法在 `ui/testing/steps/step.blood` 开头。

```blood
assert ui_steps.run(mut w, "steps 1\npress button \"Delete\" in row \"Milk\"\ngone row \"Milk\"") == ""
```

只想直接给某个控件发一个事件，不管点不点得到，用 `ui_wander` 的 `hand.blood`：`named` 按读屏的名字找，`press`、`key`、`focus`、`follow`、`stops`、`wait` 做一件事并重新画，`trouble` 说场景和假平台报了什么错。

`ui_wander`（只给测试用）在假平台上随机点按、打字、拖、滚、按键、换窗口宽度，每一步之后看有没有出错，并把找到的错缩成最短的走法：

```blood
test "nothing breaks, whatever one does" (seed: u64) {
    assert ui_wander.wander(ui_wander.Trip { walks: 1, seed }) { width => ui.window(Model {}, width, 800.0, 2.0) } == ""
}
// two items next to each other have the key "row"
//     in a window 390 wide, press "More", press "More"
```

- **算错的**：场景自己报告的（重复的 key 等）、真平台会崩的操作、什么都没发生而界面却变了、停不下来、大小不是数、伸出窗口右边又滚不到、焦点在看不见的东西上、控件没有名字或只有“✕”这样的符号。
- 每一步之后还停下来看一会儿（刚打开看 1 秒，之后每步四分之一秒）：没人动、也没有动画在放，却自己挪了位置或变了大小的；动画中途跳一下、往回走、停的地方不对的。应用自己的定时器到点时内容变了不算，除非来回摆。确实该动的写进 `known`，带上原因。单独用见 `ui_watch`。
- 点了没反应的默认不说（把选中的再点一次就是这样），要查就写 `idle: true`。窄于 `touch` 的窗口用手指，其余用鼠标。
- 应用向系统要的（剪贴板、文件、网络）**不执行也不回答**。
- 直接崩掉的（下标越界、从字符中间切开）没法缩短：看调用栈，再用 `loud: true` 跑一遍，会先打印每一步。
- 平时每页走几步；想深挖就 `blood test apps/gallery/app -k 'one page after the other' --seeds 0:1000`。
- 它看不见画出来好不好看，也不代替在真机上试。

## 从别处读来的东西

服务器、磁盘、数据库里的东西，放在模型里的一本 `answers.Book<K, V, C>`（`core/answers`）。它是一个普通的值，不碰时间、线程和网络：说得出现在该读什么，收下回来的，告诉界面该显示什么。完整的例子是 `apps/inbox/app`（一个文件夹里的文本，iPhone 上是 `apps/inbox/cmd/ios_files`，Mac 上是 `apps/inbox/cmd/macos`）。

```blood
struct Model { files: answers.Book<str, answers.Pages<Entry, str>, Edit>, texts: answers.Book<str, str, answers.Never<str, str>> }

// update 的最后：现在屏幕上是哪些
m.files.show([""])
m.texts.show([open])
// wants：该读的每一样是一件后台工作。编号写进 key
for a in m.texts.asks() { jobs.push(ui_work.Job { key: "text:${a.key}@${a.at}", cmd: Work.Read(a.clone()) }) }
// 回来了：读成了给 value，没读成给 wrong
.Text(name, t) => m.texts.tell(name, move t)          // answers.Told { value: .Some(text), at: .Some(ask.at) }
// view
m.texts.value(name), m.texts.wrong(name), m.texts.reads(name)
```

规则都在 `Book` 里：旧的先留着，新的来了再换；读不到只记下原因，不拿走已有的；迟到的回答不盖住新的；不在屏幕上的记住最近 50 个，再打开时先显示，同时重读。它没有时钟，所以“5 秒内读过就不重读”由后台工作里的 `fx.loader` 决定。

| 要什么 | 怎么写 |
|---|---|
| 用户回到应用时重读 | `if u.presence() == .Some(.Front) { msg = .Some(.Came) }`，收到后 `m.files.look_again()`。正在读的不会再读一次 |
| 断网重连后重读，每隔一阵重读 | `if u.look_again(m.online, 60_000) { msg = .Some(.Came) }`，回到前台也包括在内，见下面“向服务器要” |
| 预取：多半要按了就先读 | `if u.likely() { msg = .Some(.Ahead(name)) }`，收到后 `m.texts.ahead(name)` |
| 先显示改动，再去做 | `m.files.change(id, .Gone(name))` 和 `todo.work.push(.Delete(id, name))`；做完 `m.files.done(id, 成没成)` |
| 分页 | `if ui_kit.list_end(mut u, m.files.beyond(""), 行数) { msg = .Some(.More) }`，收到后 `m.files.more("")` |
| 下拉刷新，回到第一页 | `m.files.from_start("")` |

- **预取。** `u.likely()` 在鼠标停留或焦点停留 80 毫秒后说一次，手指按下时立刻说；从列表上一路划过不算。最多同时预取 3 个，新的挤掉旧的。还没读完就打开，接着用那一次；已经读完的，打开时马上显示，要不要再读看 `fx.loader`，所以预取一定要配它。
- **先显示改动。** 改动是一个值，写清它碰哪些 key、把内容改成什么（`impl answers.Change<K, V> for Edit`）。做的时候这一项暂停读取，因为分不清读到的是改之前还是改之后；做完再重读。没做成就撤掉，别的改动按原来的顺序留着。一个类型只能给一本 `Book` 用（编译器的限制），同时影响两本就写两个类型，用同一个 id。
- **分页。** 后台用 `answers.read_pages(ask.pages, 名字, 读一页)` 读前几页，用 `tell_more` 收下一页。重读会把已有的几页都读一遍，一起换上，所以 30 页就是 30 次请求；页与页之间挪动过的行按名字去重。下一页没读到，前面的留着，底下有“再试一次”。
- `list_end` 用在普通的 `scroll` 里，所有行都会声明；上千行的列表用 `u.list` 加 `near_end()`，或者 `long_list` 的 `more`。
- 自己做别的“快到了”用 `u.comes_near(stamp)`：节点离可见范围不到半屏时说一次，`stamp` 换了再说。

测试在 `answers_tests.blood`（含随机顺序：回答乱序、迟到、失败，最后必须和服务器一致）和 `shelf_tests.blood`。后者用真线程，假文件夹有一道“闸门”，关着时谁也读不到，所以不靠时间。`Tasks.Deterministic` 在这里用不了：它的协程只在虚拟机里有，而用到 `ui_kit` 的测试只能原生执行，会一直等到超时。

iPhone 上有后台线程的应用要用 `ui_uikit.start_opens`，不能用 `Page`，原因和写法在 `hosts/apple/ui_uikit/app.blood`。

## 向服务器要

接口是 Blood 自带的 `http` 包，我们不另做一套，只给它的 `http.Client` 换上系统的网络。完整的例子是 `apps/stars/app`（iPhone 上是 `apps/stars/cmd/ios`，Windows 上是 `apps/stars/cmd/windows`，安卓上是 `apps/stars/cmd/android`）。

```blood
// 后台的一件工作
let repo = http.Client.get("https://api.github.com/repos/$name")?.filter_status_ok()?.json<Repo>()?
let r = http.Client.execute(http.ClientRequest.patch(url).with_bearer(key).with_json_body(text).with_timeout(http.ClientTimeout { total_ms: 5000 }))?
// 主程序
provide { http_apple.Keeping, device_uikit.System, ui_uikit.UIKit } {
    provide { http.Client.Redirects(http.RedirectConfig {}), http.Client.Retry(http.RetryConfig.backoff(http.BackoffOptions {})) } { … }
}
// 界面：有没有网放在模型里，由命令去问
if u.after(0) || u.rang(device.CHANGED) { msg = .Some(.Look) }     // .Look => .Some(.Net(device.Device.network() is .Some(n) && n.works))
if u.look_again(m.online, 60_000) { msg = .Some(.Came) }           // m.projects.look_again()
```

- **方法、请求头、正文、分阶段超时、逐块读、重试、重定向、Cookie、令牌** 都是 `http` 包的，见它的文档。工作被停掉时请求也跟着停。测试用 `http.Client.Stub`。
- **苹果上用 `http_apple`**（`NSURLSession`，全部用绑定写）：`Keeping` 照服务器说的把回答存在磁盘上，`Forgetting` 什么都不留。系统的证书、代理、VPN、IPv6、HTTP/2 和 HTTP/3 都有。自带的 `http.Client.Host` 不要用在应用里：它的文档说 TLS 还没有审过、不要用于生产，也只连 IPv4。
- **大小和速度**（Mac，发布版，2026-12-26，机器有负载，七次取中间）：程序多 0.40 MB，自带的多 1.66 MB；本机上一次小请求 0.43 毫秒，自带的 0.10；读 64 MB 用 11 毫秒，自带的 26。
- 服务器没写 `Content-Type` 时，苹果的系统会攒够半 KB 或等到读完才交出回答；一点一点写的服务器要写上它。
- 打包好的应用默认只能用 `http://` 连 `localhost`，别处报 `RequestError.Insecure`。
- `look_again` 只在应用看得见、有网时计时；刚打开时不算，`Book` 自己会读。
- **Windows 上用 `http_win`**（`Windows.Web.Http`，全部用绑定写，层的名字和写法相同）：系统的证书、代理、VPN 和 HTTP/2。没写 `User-Agent` 时它补一个，因为系统不加，而 GitHub 这样的服务器会答 403。回答是 HTTP/1.1 分块传的，中途断开时系统当成正常结束，这里也看不出来；服务器写了 `Content-Length` 的会报 `BodyRead`。
- **安卓上用 `http_android`**（`HttpURLConnection`，全部用绑定写），同样有 `Keeping` 和 `Forgetting`，证书、代理、VPN 是系统的。和苹果不同的几处：
  - 只有 HTTP/1.1。`GET`、`HEAD` 不能带正文。
  - 要在后台的工作里用。安卓不许界面线程等网络，会报错；`fork` 之后马上 `join`，等的线程可能自己去做这份工作，也算。
  - `http://` 的地址要清单里允许（`android:usesCleartextTraffic`），否则是 `Insecure`。
  - 正在查主机名时停不下来，要等它自己结束。同时等的请求多过处理器核数时，超时可能晚一两秒。
  - 过期的证书可能只说是 `BadCert`。
- 还没有：Linux 的 `http.Client`，WebSocket。

## 文字里的链接

`u.linked_text` 和 `u.rich_text` 一样写，每一段多一个去处，没有就写空的。它回答用户按了哪一个：

```blood
if u.linked_text([("继续即表示同意", "", ""), ("使用条款", "text-primary underline", "/terms")], "text-sm") is .Some(to) { msg = .Some(.Go(to)) }
```

- 一段的字号可以按外面的文字算：`text-[0.875em]`，或 `text-[90%]`。盒子里也行。
- 格子放不下很大的字时，给字号封顶：`text-[min(0.875rem,22px)]` 跟着用户选的字号变大，但不超过 22px。日历的日子就是这样写的。
- 高度写死的一行，用户把字号调大（1.2 倍起）时让它长高：`h-9 large-text:h-auto large-text:min-h-9`；截断的字用 `truncate large-text:whitespace-normal large-text:line-clamp-none` 换行。网页上也起作用：跟着浏览器设置里的默认字号，Safari 只放大文字时也算；整页放大不算，那时页面只是变窄。组件库的字段已经这样写了。
- 网页上跟着用户字号走的字和行高写成 `rem`，写死的像素不动。应用从根元素的字号知道放大了几倍（`u.text_scale()`，`hosts/web/ui/src/size.ts`）。预先写好的页面，控件第一眼就是对的；表格和树的行高是应用算的，要等它接手才长高。在 Chrome 和 WKWebView 里量过；Firefox、安卓的 Chrome 和 iPhone 的 Safari 没有试过。
- 去处是应用自己的字符串，框架不打开它；网址用 `Outward.open` 交给系统。`ui_editor.markdown_view` 也这样回答，只会是 `https`、`http`、`mailto`。
- 链接断成几行时每行都能按；鼠标在上面是手形；手指可以偏出 12 点。能选中的文字拖过链接是选中，不是按。按在链接旁边算按在外面那一层。
- Tab 走到每个链接，回车跟着去；读屏在文字之后把它们一个个读成链接。文字外面因此多一个盒子，`class` 在盒子上；每个链接是盒子里一个指针穿过去的节点，盖在它的第一行上。放不下、被截掉的链接不会得到焦点。浏览器里就是 `<a>`。

## 一行放不下的文字

- `truncate` 去掉末尾，`truncate-middle` 去掉中间，`truncate-start` 去掉开头，省略号放在去掉的地方。路径适合去掉中间，文件名和扩展名都还看得见。
- 去掉中间和开头只对一行有效。几行的文字（`line-clamp-…`）写了也从末尾截，每个平台都一样。
- 去掉中间或开头时，文字往哪边读看它自己的字母，不看窗口：阿拉伯语窗口里的路径去掉的仍是前面的文件夹。靠哪边对齐不变。
- 读屏、选中和复制得到的都是全文。
- 有：Mac、iPhone、iPad、Linux、安卓、网页。安卓上能选中的文字（`select-text`）仍从末尾截，那是系统自己的视图，不支持别处。Windows 都从末尾截，开发时会说一次（`Scene.problems`；`Platform.cuts_text`）。

## 文字里的图标、标签和按钮

`u.flowing` 是一段由字和盒子组成的文字，折行时一起折，盒子放不下就到下一行，后面的字接在它后面：

```blood
u.flowing("text-sm") { mut u =>
    u.words("交给 ")
    u.inline("align-middle") { mut u => ui_kit.badge(mut u, "Ana", .Info) }
    u.words("，从星期一起", "text-muted-foreground")
}
```

- 里面只放 `u.words` 和 `u.inline`。盒子里放什么都行，按、焦点、动画和别处一样；它多大只看自己，不看文字。
- 盒子里第一行字默认和外面的字站在同一条线上，和浏览器一样；没有字的盒子底边站在线上。也可以写 `align-middle`、`align-text-top`、`align-text-bottom`。比一行高时那一行跟着变高，不会盖住字。
- `line-clamp-…` 截掉的盒子不显示，也按不到。
- **读屏**先读字，盒子的位置不念东西，然后逐个读盒子，各是什么就读什么；有意思的图标请写 `u.label`。
- **哪里真的跟着字折行：** 每个平台：Mac、iPhone、iPad、Linux、安卓、Windows、网页，开在它们上面的 Wasm 客人也一样。以后要是有平台留不出地方（`holds_boxes` 说不），就走退路：每段字是一个整块，和盒子排成一行，放不下就换行，竖直居中。
- **跨段选中**（Mac、iPhone、iPad、Linux、Windows、安卓、网页，引擎在 `ui/engine/host/across.blood`）：`select-text` 写在容器上，里面的文字就能从一段拖到另一段，双击选词、三击选段、按住 Shift 点或按方向键接着选（上下键按行走，选到屏幕外时跟着滚）、⌘A 全选、拖到滚动区边上自动滚；右键有“查询”“拷贝”和系统的服务。按钮里的字和 `select-none` 不参与，弹层和别的窗口各管各的。复制时换段换一行，隔得开的空一行，并排的用空格，表格的格子（`role` 是 `cell`）用制表符。iPhone 和 iPad 上用系统自己的长按、双击、手柄和菜单（`hosts/apple/ui_uikit/across.blood`）：手柄能拖进另一段，拖到滚动区边上自动滚；有选中时，接键盘可用 Shift+方向键、⌘C、Escape；里面的按钮、链接和可按的行照常能按，每段文字仍各是一个无障碍元素。Linux 上（`hosts/linux/ui/across.blood`）是 Ctrl+A、Ctrl+C，Ctrl+Shift+左右键按词走，右键有“复制”，松手后能用中键粘贴；手指按住选词，接着拖选到别处。Windows 上（`hosts/windows/ui/across.blood`）除了中键都一样，选中的字用系统的选中色。网页由浏览器选，复制时由 `hosts/web/ui/src/chosen.ts` 按同样的规则写纯文字和 HTML，只管选区全在 `select-text` 容器里的；拖出去的和复制的是同一份，以开始拖的那一刻为准，只能复制，所以拖进自己的输入框不删原文；列表答不出拆掉的行时不让拖，不会悄悄少几行；列表里选区两头的行留着，中间的在复制时问应用要。安卓上（`hosts/android/ui/across.blood`、`grips.blood`）长按或点两下选词，长按后不松手可以接着拖选；手柄、放大镜、横条都是系统的，手柄拖到滚动区边上自动滚；鼠标拖选时不显示手柄；接键盘可用 Ctrl+A、Ctrl+C、Shift+方向键。返回键先关开着的弹层，再取消选中，再返回；选中的字在弹层里时先取消选中。**代价**：这种文字由我们自己画，不再是 `TextView`，横条里没有系统和别的应用加的项，如“分享”“翻译”“网页搜索”；要保留它们，就把 `select-text` 写在那一段文字自己身上。开着 TalkBack 时，段落一段一停；列表里一行是一停，连着读出行里的各段（写成 `TextView` 时每段各是一停）。按两下不放，选中那一停正中的词，并读出选中的字（多于 200 字只读开头）；横条上的项能读能按，手柄不能用读屏来移。在安卓 15 的模拟器上试过，安卓 9 没试过。写在一段文字自己身上的 `select-text`，仍由系统一段一段地选。平台要做的是 `Platform.chooses_text` 起头的五个函数；由系统来领着选的平台另答 `leads_choice` 和 `shares`，再用 `Window.choose_range` 说选到哪。列表里滚出去、已经拆掉的行也在复制的文字里：选区两头的行留着，中间的在松手后问应用要（`CHOSEN_ROWS`、`CHOSEN_WORDS`，不改和应用之间的通信格式），一次最多 500 行，中间照常画；答完之前按拷贝，等字到齐再写剪贴板，这中间剪贴板变了就不写；系统服务这时拿不到字。这些行没有排过版，行里的空行按类名定，可能比屏幕上少；套在行里的另一个列表只有它自己那时有的行。以前做的应用答不了，会缺，`Scene.problems` 里说一声。还没有的：按住 Shift 按上下键。
- **应用要知道选中了什么**：在写了 `select-text` 的容器后面写 `if u.text_selected() is .Some(s) { … }`（引擎在 `ui/engine/host/across_told.blood`，网页在 `chosen.ts`）。松开以后、滚出去的行的字也齐了才说一次，拖的时候不说，滚动时不重说；取消了，或者那段字没了，再说一次，`text` 是空的。容器整个不在了就听不到，等它再出现时补说。`x`、`y`、`width`、`height` 是选中的那几行在容器内容里的位置：工具条放在容器里面，写 `absolute` 和 `select-none`，滚动时就跟着走。容器里是 `u.list` 时，只能声明行，工具条就放进 `from_row` 或 `to_row` 那一行：选中期间这两行不会拆掉。`from_row` 总是列表里靠前的那行，倒着选也是。按工具条上的按钮时选中会取消，不过松手之后才说，所以按钮按得到，要用的字请先存在模型里。iPhone、iPad 和安卓上系统自己会在选中处弹出“拷贝”菜单，工具条要避开它，比如固定放在屏幕下边。写在一段文字自己身上的 `select-text` 归系统，不说；输入框用 `u.selected()`。没写的应用不发事件（`HANDLES_TEXT_SELECTED`）。
- **往选中菜单里加自己的项**：在同一个容器后面写 `if u.selection_menu([.Item("quote", "引用")]) is .Some((id, s)) { … }`（引擎在 `ui/engine/host/across_acts.blood`，平台由 `Platform.offers` 得知有哪些项，选了哪项用 `SELECTION_ACT` 说）。`s` 和 `text_selected` 说的一样，字和复制的完全一样，不必另写 `text_selected`；选过之后仍然选中，不会先说一次“选区空了”。滚出去的行的字还没到齐时等一等，最多三秒，到时带着已有的字来，`Scene.problems` 里说一声；这中间选中的字没了，或者用户另选了别的，这一项就不来了。
  - **哪个菜单开**：写了 `selection_menu` 时，右键点在选中的字上开选中菜单，点在别处开应用的 `context_menu`，各平台一样；键盘的菜单键（Mac 是 Control+Return）在没有焦点、有选中时也开它。没写的应用一切照旧。
  - **各平台怎么显示**：子菜单、分隔线、不可用、勾选，Mac、Linux、Windows、网页都照系统菜单的样子。快捷键文字（`Keys`）这四处显示，iPhone、iPad 和安卓不显示。危险操作（`Destroys`）只在 iPhone、iPad 和网页上是红的，别处和普通项一样。应用的项都排在“拷贝”后面，iPhone 和 iPad 上排在“拷贝、全选”和“查询”“翻译”之间。iPhone 和 iPad 上菜单先是一条横条，放不下的要点箭头展开，勾选也要展开才看得到。安卓上也是横条，应用的项排在“复制、全选”后面；全是普通项时直接放在横条里，一行放不下由系统自己收；只要有子菜单、分隔线、勾选或不可用的，就全部收进“更多…”，点开是一个菜单，这几个字用系统的译文。
  - **网页的代价**：浏览器不让网页往它的菜单里加东西，所以这时整个换成我们的菜单，只有“拷贝”和应用的项，浏览器的“搜索”“翻译”“检查”等就没有了。Firefox 里按住 Shift 点右键总是开浏览器自己的菜单。手机上的浏览器用手指长按时仍是浏览器的菜单，应用的项不在里面，请另给一个入口（比如用 `text_selected` 放一条工具条）。
- **把选中的字拖出去**（Mac、iPhone、iPad、网页，`select-text` 写在容器上时；引擎在 `ui/engine/host/across_carried.blood`，Mac 在 `hosts/apple/ui_appkit/carrying.blood`，iPhone 和 iPad 在 `hosts/apple/ui_uikit/carrying.blood`）：按在选中的字上先不变，移开就拖走，没动就松手是取消选中。拖出的是复制的那一份（纯文字和 HTML），以开始拖的那一刻为准，只能复制，所以拖进自己的输入框不删原文；拖完仍选中着。列表里拆掉的行还没答齐时先不走，答齐了接着走；答不出来就不让拖，不会悄悄少几行。按在选中的字上、外面又有 `u.drag` 时归 `u.drag`，不拖走文字；没选中时还是选字（Linux、Windows 上也是这样）。iPhone 和 iPad 上是长按选中的字再拖，按得离手柄近时仍是移手柄；iPhone 上只能拖到自己的应用里；写在一段文字自己身上的 `select-text` 也能拖。平台要做的是 `Platform.carries_choice` 和 `carry_choice`；由系统领着选的平台改做 `may_carry`，事先听到能拖走什么。没做的，按下去是重新开始选。
- **选中和复制**（Mac、iPhone、iPad、Linux、Windows、安卓，`select-text`）只有文字，盒子不在里面；哪些字能选由应用用 `select-text`、`select-none` 说，往里继承，按钮里的字不算；没说的，网页照浏览器的习惯能选，其他平台不能。`select-text` 写在外层容器上时，各平台复制的 HTML 里格子是 `<table>`，列表是 `<ul>`、`<ol>`：一行开头单独一段文字是 `•`、`◦`、`▪`、`‣`、`☐`、`☑` 或 `3.`，旁边是内容，就算一项，往里缩的是下一层；Windows、Linux、安卓和 Mac 用同一份代码（`ui/engine/host/copied.blood`）。复制出来的是纯文字；Mac、iPhone、iPad 上另带一份 HTML，有粗体、斜体、下划线、删除线、等宽字和通向外面的链接（`https`、`http`、`mailto`、`tel`），不带颜色、字号和字体。Linux 上 `select-text` 写在外层容器上时也带 HTML，盒子不留痕迹；写在文字自己身上时，从右键菜单复制、拖出去、用中键粘贴的，盒子的位置会带一个看不见的字符，标了从右到左、却以拉丁字母开头的（或反过来），带盒子时不能选中。安卓上 `select-text` 写在外层容器上时也带 HTML；写在文字自己身上时，“复制”和 Ctrl+C 只有文字，“分享”和拖出去的带那个字符。
- 盒子里可以再放一段 `u.flowing`。

## 上面加了东西，眼前的不动

不用写什么，和浏览器一样：滚动区里看得见的第一样东西，在它上面有东西来了、走了、变高了的时候留在原处。停在顶端时不管，所以新来的会露出来；换了排序、正在拖动时也不管。`u.list` 本来就这样。

## 滚到哪了，什么时候停下

```blood
u.scroll("…") { … }
if u.scrolled() is .Some(s) { far = s.y > 400.0 }                                       // 位置每变一次
if u.scrolling() is .Some(s) { if s.going { … } else { msg = .Some(.KeepPlace(s.y)) } }   // 开始一次，停下一次
```

只想在按键、按下那一刻知道滚到了哪，用 `u.scroll_offset()`，别把 `u.scrolled()` 的位置记进状态：那样每滚一帧整块都要重新声明。它只读，位置变了不重跑；单位和方向跟 `u.scrolled()` 的 `y` 一样，从右到左时也一样。要和 `u.size()` 一样每次都写，不能只在出了事的分支里问。要跟着滚动变的，用 `u.scrolled()`。

```blood
let far = u.scroll_offset()
if u.key() is .Some("m") { msg = .Some(.Mark(far)) }
```

`u.scrolling()` 说的是整个一段：从动之前的位置开始，到停下为止，手指、滚轮、按键、`scroll-smooth` 都算。手指按住不动、松手后的惯性、滑去吸附点、半路又被手指接住，都还是同一段；0.15 秒没有动静才算停。应用直接跳过去的（没有 `scroll-smooth` 的 `scroll_to`）没有开始和停下，只有 `u.scrolled()` 会说。整个滚动区没了，就不会再说停下。

**直接放在 `u.scroll` 里的东西不会被压扁**，该多高就多高，不用写 `shrink-0`；放不下就滚动。窗口里和网页里一样。

**滚动时视图不一定重跑。** 只有视图问过的东西变了才重跑：列表要露新行，`u.at_end()`、`u.near_end()`、`u.near_start()`、`u.top_header()`（带组头的列表停在哪一组）、`u.visible_rows()`（看得见第几行到第几行，每滚过一行就变，所以和列表一起放进 `u.part`）变了，或者 `u.scrolled()` 听到之后真的做了什么：发了消息、改了状态、`u.feel()`、`u.take()`。听到了却什么都没变，只问一遍，不重新声明。所以别指望靠滚动顺带更新视图里直接读的时钟、随机数；要按时更新的，写 `u.every()`。

## 放大、缩小

```blood
const HOW: ui_kit.Zoom = ui_kit.Zoom { least: 1.0, most: 8.0, class: "w-full h-80" }

u.with_state(ui_kit.Zoomed {}) { mut u, mut s =>
    ui_kit.zoom_view(mut u, mut s, HOW) { mut u => u.image(path, "w-full h-full object-contain") }
    if u.button("+", "") { s.zoom_to(HOW, s.by * 1.5) }                 // 中间不动；给第三个参数就是那一点不动，0 到 1
    if u.button("去码头", "") { s.zoom_onto(HOW, 4.0, (0.7, 0.2)) }     // 内容上的这一点放到中间
}
```

- 两指捏合、按住 Command（别处是 Control）转滚轮，以手指或指针那一点为中心；双击放到 `double` 倍（默认 2.5，写 0 就没有），再双击回去；放大以后一根手指拖着看，甩一下会多走一段。
- 手指过了 `least`、`most` 或拖过边缘，跟得越来越少，松手滑回来。滚轮和按钮到头就停。
- 没放大时手指归外面，页面照常滚。放大后拖到边上，剩下的交给外面：页面或列表接着滚（松手有惯性，有 `snap-*` 就停在吸附点），`carousel` 这类能拖的接着翻。往回拖时外面先退回去。外面没有能动的，才像橡皮筋那样让一让。
- 触控板两指也这样移动放大的内容。那边已经到头时，这一下整个归外面：页面滚动或翻页。
- **从一处拖到另一处**（原生各端一份，在 `ui/engine/host/drag_item.blood`；网页照它写，在 `hosts/web/ui/src/carries.ts`）：`u.drag_item(DragItem { kind, id })` 拿起，`u.dragged_item()` 问手里是什么，`u.drop_target(能不能放)` 接住，`u.drag_image` 是跟手的影子，跟手时视图不重跑。目标套目标时归最里面能放的那个；指针下能滚的在边上自己滚。开始和结束时整个视图重跑，所以 `part` 里问也行。Esc 或拿起的没了，目标听到 `.Left`。写在 `pressable` 里的能用键盘（`drag_key.blood`）：空格拿起，Tab 在能放的目标之间走，空格或回车放下，Esc 放回；这时只有回车算按下。读屏给“拿起”这个动作，拿起后每个目标一个，节点自己有 `reader_acts` 时不加（网页没有这种动作）。焦点留在原处，放下后给新位置上的那个。列表还没造出来的行不算目标。从弹层里拿起的能拖到它下面的窗口，也能拖回弹层；弹层不因此关。开着要先答的对话框时，它下面的都不算目标。影子在弹层上面，只要 `u.drag_image` 写在窗口里而不是弹层里：这时它自己就是一个不接指针的弹层。手下是哪一层，各端在每次移动前用 `carried_over` 说，因为鼠标按下后的事件都归按下时的那一层。应用的另一个窗口还不算目标。
- 自己写的拖动也能这样：`u.drag_room(ui_host.DragRoom { left, right, up, down })` 说这次每边还能走多远，`u.drag` 只听到自己那一份，超出的归外面。不写就全归自己。
- 有焦点时 `+`、`-`、`0` 和方向键也行；方向键到边上就归外面。`s.by` 是现在几倍，到头时把按钮变灰。
- 只要手势、自己画的（图表、画布）仍用 `u.zoom()`；`u.zoom(turns: true)` 还给出两指转了多少度（`turn`，顺时针），和缩放、移动是同一个手势。`zoom_view` 里写 `turns: true`，松手后回正。`u.press_spot()` 说按在节点的哪里，和 `u.pressed()`、`u.double_pressed()` 一起用。

## 整个应用放大、缩小

```blood
if u.ui_scale_steps(m.scale) is .Some(now) { msg = .Some(.Scale(now)) }   // 用户按键、选菜单时给出新的比例，自己存进设置
u.ui_scale(m.scale)                                                       // 不要快捷键就只写这一句
```

- 不写就没有。1.25 是 125%，从 0.5 到 3，间距、图标、圆角和文字一起变，每个窗口都一样；再乘上系统里“更大的字”。文字按实际大小排，不发虚。
- 应用读到、写出的长度都不变：放大后窗口在应用眼里变窄，`md:` 按变窄的算，和浏览器一样。
- Mac 是 Cmd 加 +、−、0，“显示”菜单里也有；Linux 和 Windows 是 Ctrl。同样的快捷键，应用写在它后面的先得到。换了以后读屏说一声“125%”。
- 手机没有快捷键：在设置里用 `ui.UI_SCALES` 列出来。网页上两句都不起作用，浏览器自己会放大。
- iPhone 和 iPad 上系统的控件一起变大；Mac 取最接近的一档；Linux、Windows、安卓上系统画的控件保持原来的大小。系统的菜单、文件面板和标题栏按钮都不变。

## 跟着末尾，去任意一行

```blood
u.scroll("flex-1 scroll-smooth") { … }                    // 聊天、日志；`u.list` 写 `ListOptions { follow_end: true }`
u.id("thread")
u.follow_end()
if !u.at_end() { … }                                      // 旁边放一个“回到最新”，按了发消息

todo.scroll_to_end("thread")                              // 普通滚动区和列表都行
todo.scroll_to_row("log", 499, .Some(0.5))                // 列表的第 500 行放到中间；0 是顶端，1 是底部，不写就走最短的路
todo.scroll_to("chapter", 0.0, 0.5)                       // 普通滚动区里有 `u.id` 的东西
```

- 打开时就在末尾。末尾来了新的、最后一条变长、地方变矮（键盘出来）都留在末尾；有 `scroll-smooth` 就滑过去，没有就直接到。
- 用户往回翻超过 10 点就不再跟，回到末尾又接着跟。手指还按着或惯性没停时不动画面，停下后再看。
- `u.at_end()` 说末尾看不看得见，正滑过去也算；变了会重画。
- `scroll_to_row` 可以去还没造出来的行，行高和估的不一样也停得准；同一行可以再去一次。`ListOptions.reveal` 只在换了行时才动，用 `reveal_at` 说停在哪，换一个 `reveal_turn` 就再去一次。
- **第一条在最下面**：`ListOptions { inverted: true }`。第 0 条是最新的，插在前面；它自己跟着末尾，行少时贴着底，`u.near_end()` 说的是快到顶了，该读更旧的。行号都还是应用自己的编号；停在哪仍是 0 顶端、1 底部。组头写在它那一组的后面（编号更大），画出来在上面，照样吸顶。每条要有不变的键。
- **`long_list`、表格、树**：`s.chosen.go_to(id, .Some(0.5))` 选中那一行并放到中间，不写第二个就走最短的路；翻走了再按还会回来。之后方向键照旧走最短的路。自己写的列表用 `chosen.goes()` 拿到 `reveal_at` 和 `reveal_turn`，不在列表里的行用 `u.reveal_to(on, at, turn)`。
- 最后一个参数是再往下让开多少，比如让开吸顶的表头。

## 用键盘滚动

不用写什么。方向键走 40 点，Page Up、Page Down 和空格（Shift 加空格往回）走看得见的八分之七，Home、End 到两头；都是滑过去，减动效时直接到位，按住不放会接着走。滚的是焦点所在（没有焦点时是上次按下的地方）往外第一个还能往那边滚的，都没有就是页面上最主要的那一个。

应用自己要的键先给应用：`u.key`、`u.shortcut` 用掉的不会再滚。输入框、滑块的键归它们自己，按钮只留空格和回车。

## 笔，和按着的键

```blood
if u.drag(ui_host.Grip { threshold: 0.0 }) is .Some(d) {
    let wide = match u.held().pen { .Some(p) => 6.0 * p.pressure, .None => 3.0 }   // 压力 0 到 1；tilt_x、tilt_y 是度数；eraser 是橡皮头
    msg = .Some(.Ink(d.gesture.dx, d.gesture.dy, wide))
}
if u.button(if u.holding().alt { "立刻删除" } else { "删除…" }, "…") { … }
```

- `u.held()` 是这次按下或拖动时的样子，`u.holding()` 是现在按着的键：Shift、Alt、Ctrl、Command 按下或松开时，问过它的视图会重画。
- 不是每个系统都有。没有的系统上笔是 `.None`，键当作没按着，不报错。

## 有几块屏幕

```blood
for s in u.screens() { u.text("${s.name} ${s.width} × ${s.height}${if s.is_here { "，窗口在这块" } else { "" }}", NOTE) }
if u.screens_changed() is .Some(now) { msg = .Some(.Screens(now)) }   // `update` 里：if !now.any({ s => s.id == m.talk_on }) { m.talk_on = "" }
```

- 主屏在最前。每块有大小和去掉任务栏的地方（`room`），都是点；还有缩放、刷新率、名字、`id`、是不是主屏、窗口在不在上面。`x`、`y` 照系统的算法，只用来看谁在谁的左边。
- 插拔、改分辨率或缩放、任务栏变高、窗口挪到另一块，问过的视图都会重画。`u.screens_changed()` 是给模型的消息，应用打开时就有的不算变化。
- 不是每个系统都有。没有的系统上列表是空的，不报错。

## 分页和吸附

```blood
u.scroll("w-full h-[200px] overflow-x-auto snap-x snap-mandatory") { mut u =>
    u.row("") { mut u => for p in m.pages { u.item(p.id) { mut u => u.col("w-full shrink-0 snap-start snap-always") { mut u => page(p, mut u) } } } }
}
```

类名和意思都照 Tailwind：滚动区写 `snap-x`、`snap-y`、`snap-both`，加 `snap-mandatory`（一定停在某一处）或 `snap-proximity`（不写就是它，离得近才停过去）；里面的写 `snap-start`、`snap-center`、`snap-end`。`snap-always` 不许甩过它，一次一页就靠它。`scroll-p-*` 是滚动区里要让开的边（如压在上面的标题栏），`scroll-m-*` 是那一样东西自己要留的边。

- 松手以后按手的速度滑到该停的地方；滚轮停下来以后往前走到下一处；方向键、Page Down 也落在那里。
- 比滚动区还大的一样东西，里面哪里都能停。
- 停好以后，排版变了、前面来了新的，仍停在原来那一样上；那一样没了就到最近的。
- `u.list` 里还没造出来的行没有停的地方；应用自己 `scroll_to` 去的地方不会再被挪。

## 回看消息

```blood
let app = ui.window(ui_rewind.watch(Model.start()), 390.0, 800.0, 3.0)
```

窗口角上多一个按钮，写着收到了多少条消息。点开是消息列表，新的在上；选一条，看它说了什么、改了模型里哪些值（旧值划掉）、发了几个命令、起停了哪些后台任务，应用同时变回那一刻的样子，四周有一圈橙边。滑块和两个箭头在消息之间走，“Back to now”回到现在。

- **只差这一行：** 消息还是应用自己的 `Msg`，`main`、命令和后台任务都不用改。不写这一行就什么都没有，发布的应用里不要写：每条消息都复制一次模型，里面的内容谁都看得到。
- **要求：** `Msg`、`Model` 和里面的类型都有 `@derive(Show)`。没有的、太长的字段写 `@std.Show(show: f)`。
- **回看时：** 应用照常运行，后台来的消息照收，只是看不见；在旧界面上点什么都不算数。界面里的计时（`u.after`、`u.every`）跟着显示出来的那个界面走，不跟着应用。
- **留多少条：** `watch(model, 200)`，更早的忘掉。`app.app.model.written()` 给出全部消息的文字，可以放进错误报告。
- **看不准的地方：** `Show` 写文字不带引号，所以文字里自己有括号或逗号时，拆出来的位置会错；主题（`themes`）不跟着回看。系统自己的弹层会盖在面板上面。

## 读屏听到什么

- 这一块是什么用 `u.role("…")`，写 ARIA 的名字；叫什么用 `u.label("…")`。页面的几大块（`banner`、`navigation`、`main`、`complementary`、`contentinfo`、`search`、`form`、`region`）写上，读屏的人能在它们之间跳。
- **只是好看的**（底纹、再写一遍的大字、会动的背景）写 `u.decoration()`：它和里面的一切都不念。里面不要有能按的。网页、GTK、Windows、安卓、iOS 和 Mac 都认。
- **代表一个数的**用 `u.range(值, 低, 高, 步)`。数后面有单位，或者数说不清楚时，再写 `u.value_said("40 %")`：读屏念它，不念数。`ui_kit.slider` 写了 `unit`、`places` 或 `says` 就自己带上。Windows 的读屏先念数，再念它。
- **拖出来、藏在菜单里的动作**给读屏一份：`u.reader_acts([.Item("flag", "Flag"), .Destroys("delete", "Delete")])` 写在行上，返回选中的 id。Mac、iPhone、iPad 和安卓的读屏停在这一行里的任何一处，都能从“操作”里选。Linux、Windows 和网页没有这样的列表，所以同一份条目也要放进菜单；`ui_kit.swipe_row` 已经两样都做了。
- **不等人问就念的**（存好了、出错了、到了哪一页）写 `u.announces("Saved")`。网页上它在应用旁边一个看不见的地方，只念这一句；写它的那一块里别的东西变了不念。
- 自己起名字的属性（`u.prop`）网页不认识：`ui_site.write` 照样写出页面，`Written.skipped` 说是哪几个。

### 页面变了，读屏在哪里

| | Mac、Linux、Windows | iPhone、iPad | 安卓 | 网页 |
| --- | --- | --- | --- | --- |
| 对话框打开 | 里面的输入框；用键打开而没有输入框时是第一个按钮；否则是对话框本身 | 里面的第一样，或有键盘的输入框 | 同左 | 里面的输入框；用键打开而没有输入框时是第一个按钮；否则是对话框本身 |
| 弹出层打开 | 留在原处 | 进去；有人在外面的输入框里打字，或只是提示时不进 | 同左 | 留在按钮上，弹出层在页面里紧跟着它，往下读就是 |
| 关上 | 回到原来有键盘焦点的，或读屏按过的那个按钮 | 回到打开之前的地方 | 同左 | 回到原来有焦点的，或按过的那个按钮 |
| 应用给出焦点（`u.autofocus`） | 跟过去 | 跟过去 | 跟过去 | 跟过去 |

- **删掉一行**之后去哪里由列表说：给旁边那一行 `u.autofocus`，读屏就跟过去。`ui_kit` 的标签和智能体的几个列表已经这样做。没有说的，由系统自己找地方。
- 网页和桌面上对话框本身有焦点时，应用听不到，也没有焦点圈；手机的键盘不会弹出来，快捷键照常。
- 桌面上用鼠标打开的对话框，关上以后焦点不去按钮那里：单键的快捷键和空格还是归页面。

## 深色和浅色

- `Themes.window` 和 `window_as` 的 `dark` 写 `.None`，就跟着系统。应用写了 `.Some`，就由应用定，别的都不算。
- **给用户一个按钮**：`todo.tone(.Other)`，换成眼前没有的那一种；菜单里分三项就写 `.System`、`.Light`、`.Dark`。模型里不用记，两种画面不同的地方写 `dark:`（月亮写 `dark:hidden`，太阳写 `hidden dark:flex`）。
- **网页**由浏览器记住，同一个地址下所有的页都算，别的标签页也跟着换。重新打开时，画出第一笔以前就已经对了，预先写好的页也一样。嵌在别人网页里的（`<blood-app>`）只管到那一页关上。
- **图表**：颜色写 `ui_charts.Colors.here(u)`：是图所在那一处的设计（`u.theme` 里面就是那一个），深浅由系统或浏览器定时两种都画好，看见合适的那一种，和 `dark:` 一样；`ui_o11y` 的图也是。每套外观有 `chart-1` 到 `chart-8` 八个颜色，也能写成类 `bg-chart-2`；要自己的颜色照样写数字。自己在画布上画的，用 `u.design()` 问是哪一套、是不是深色。
- **自己的窗口里**只管到应用退出。要一直记着，就和别的设置一起存，启动时再说一次。

## 一起发送的几个字段

`ui_kit.Form` 只记用户做过什么（离开过哪个字段、发送过没有），**不记哪里错了**：错误每次都从值算出来，所以两个字段互相比较的规则不会慢一拍。

```blood
let f = a.form.begin()
f.field(mut u, ui_kit.FormField { name: "email", label: "Email", value: a.email.clone(), wrong: a.email_error() }) { mut u, wrong =>
    if ui_kit.input(mut u, a.email, ui_kit.Input { label: "Email", invalid: wrong }) is .Some(text) { a.email = text }
}
let sent = f.send(mut u, ui_kit.Button { label: "Create account" })
a.form = f.end()
if sent { … }                 // 全对了才到这里
```

- **什么时候说**：写了东西又离开这个字段，或者按了发送。只路过、还空着的不说。说了以后，改对的那一刻就消失。
- **发送时有错**：所有字段一起说，焦点和滚动都带到第一个错的字段；读屏只念这一个。
- **回车**：等于按发送。屏幕键盘上先去下一个字段，最后一个才发送。多行的字段写 `sends: false`。
- **发出去以后才知道的错**（名字已被占用）：`form.tell("email", a.email, "…")`，值一改就不再说。只记值的指纹，不记密码本身。
- 还在查的写 `waits: true`，查完之前不发送。重新开始用 `Form {}`。
- **Material 的输入框**也能放进去：名字由它自己写，所以 `FormField` 的 `label` 留空，出错时写 `ui_material.Field { label: "Email", invalid: wrong }`，它变红，话由表单说。

## 后台工作的取消：由模型声明

沿用 `Ui` 的规则：声明它，它就存在；不再声明，它就停。

```blood
/// 模型现在需要的后台工作。key 变了就是另一件工作。
fn wants(m: Model) -> Vec<Job<Cmd>> {
    if m.query.is_empty() { [] } else { [Job { key: "find:${m.query}", cmd: .Find(m.query.clone()) }] }
}
```

每次显示后比较一次：新的 key 开始执行，消失的 key 停止。继续输入，旧查询自动停；关掉面板，它的请求也停。防抖就是在执行前先等 300 毫秒，等待时被停掉就不会发出请求。

`update` 推入的命令保留，用于只做一次、不该取消的事，例如保存。

## 写后台工作时要知道

- 能停下的等待：`std.tasks.sleep`、`Poll.wait`、`spawn_io`、`http`。停不下的：`Clock.sleep`、`Process.run`、阻塞读、长时间的 C 调用。
- 任务不理会停止，结果会丢掉，但会一直占着一个执行者，退出也要等它。退出时最多等 2 秒，只做一次的（例如保存）最多等 30 秒，然后结束进程。
- `schedule.retry` 用的是 `Clock.sleep`，停不下来。要重试时自己写一个小循环，用 `std.tasks.sleep`。
- 任务里数组越界之类的错误会结束整个程序，`defer` 也不会执行。
- 几个值拼成 key 时要能分清，`"a,b" + "c"` 和 `"a" + "b,c"` 不能相同。
- key 相同而命令不同，旧的继续做，新的被忽略。
