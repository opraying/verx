# Blood 编译器的问题

只记编译器和工具链自己的毛病，每个一页，附能跑的例子。语言有意的限制、写法上的习惯、缓存和花费在 `../BLOOD_DEFECTS.md`。

**现在不向上游报告**，但每一页都写到随时可以报告的程度。`blood-src` 停在 0.0.25，后面没有新的提交，所以不知道哪些已经有人在修。

## 怎么跑

```sh
scripts/blood_issues.py                  # 全部，用 workspace.blood 里的版本
scripts/blood_issues.py --show 005       # 一个，连同 Blood 说的话
scripts/blood_issues.py --blood 0.0.23   # 换一个装好的版本
```

每个说 `still so`（还在）、`mended`（好了）、`passes`（通过，但这个例子从来没有失败过）或 `other`（两样都不是，要看一看）。和记录不同的后面有 `<-`。
它把例子复制到 `.scratch/blood_issues` 里跑，时间和内存都有限制。`cases/` 不在仓库的 `workspace.blood` 里，`blood check` 看不到它。

**升级 Blood 时先跑它**，再改这张表、那一页和 `case.json` 的 `now`。

## 表

- **还在**：在 0.0.25 上亲眼看到。
- **好了**：同一个例子在旧版本上失败，在 0.0.25 上通过。
- **没再见到**：在 0.0.25 上通过，但我们也没有能让旧版本失败的例子。原来的大代码里可能还有。
- **没有再试**：要别的系统。

| 号 | 现象 | 类别 | 见过的版本 | 0.0.25 | 我们怎么绕，在哪里 |
|---|---|---|---|---|---|
| [001](001-fork-in-loop-closure.md) | 循环里 `fork` 以后，外面传进来的闭包参数不能再用 | 检查通过，编译或测试拒绝 | 0.0.22、0.0.23、0.0.25 | 还在 | `ui_server` 的 `open`、`field_host` 的 `crowd` 和 `with_server`、`fx/stream/tasks.blood` 的 `crew` |
| [002](002-shared-store.md) | 两个工作树共用一份缓存，测的是另一个的源码，还说通过 | 结果错或崩溃 | 0.0.22、0.0.23、0.0.25 | 还在 | 不共用；`scripts/stores.py seed` 复制一份 |
| [003](003-stack-overflow.md) | 一个函数里 `provide` 很多层、下面的集合又大时，编译器栈溢出 | 结果错或崩溃 | 0.0.25（只用旧的代码） | 还在 | 没有专门的绕法：服务少了以后，我们的代码里不再出现 |
| [004](004-std-folder.md) | 工作区里有 `std` 包时，标准库不见了 | 工具链和缓存 | 0.0.19、0.0.22、0.0.25 | 还在 | `scripts/verify.sh` 先删掉 `std` |
| [005](005-mut-taken-for-read.md) | 泛型函数的循环里，`mut` 参数被当成只读的 | 拒绝对的代码 | 0.0.25（0.0.23 没有） | 还在 | `answers/book.blood` 的 `show`、`put_on`、`take_off_all_but` |
| [006](006-function-holder-moved.md) | 闭包改过一个带函数的结构以后，这个结构就算已经移走 | 拒绝对的代码 | 0.0.22、0.0.23、0.0.25 | 还在 | 调用闭包的函数加 `@inline`，见 `fx/stream/sources.blood` 的 `open` |
| [007](007-sibling-field-in-closure.md) | 改一个字段的同时，闭包不能读旁边的字段 | 拒绝对的代码 | 0.0.23、0.0.25 | 还在 | `ui_host/scene.blood` 的 `lay_out` 先用 `std.mem.take` 取出 `nodes` |
| [008](008-mut-place-empty.md) | `mut_place_empty` 指在一行没有错的代码上 | 报错不对或误导 | 0.0.22、0.0.23、0.0.25 | 还在 | 往循环里找没写 `.clone()` 就取出来的元素；`verx-website` 的 `icons` |
| [009](009-layer-needs-message.md) | 函数里提供一个层，报错说错了要持有的服务 | 报错不对或误导 | 0.0.22、0.0.23、0.0.25 | 还在 | 照层的 `needs` 写，不照报错写 |
| [010](010-missing-allow-ffi.md) | 漏写 `allow_ffi` 的包通过，被它用的包却被拒绝 | 报错不对或误导 | 0.0.23、0.0.25 | 还在 | 凡是通到 C 的包，每一处 `Dep` 都写 `allow_ffi: true` |
| [011](011-source-named-package.md) | 名叫 `package.blood` 的源文件不声不响地被漏掉（子目录里的 `workspace.blood` 在 0.0.25 上照常读入） | 报错不对或误导 | 0.0.21、0.0.23、0.0.25 | 还在 | 生成器改名：`gen/windows/bindgen/writer.blood`，`package_kind.blood` |
| [012](012-call-function-field.md) | 直接调用字段里的函数：`construct: malformed` | 报错不对或误导 | 0.0.23、0.0.25 | 还在 | 先放进变量，见 `ui_kit/nav_pages.blood` 的 `PageMoves.at` |
| [013](013-unknown-names-square.md) | 找不到的名字很多时，时间按平方增长 | 不结束或吃内存 | 0.0.23、0.0.25 | 还在 | `check` 很久不结束时，先看有没有整批的名字找不到 |
| [014](014-request-invalid-methods.md) | 一个函数里登记的方法太多：`the request is invalid` | 检查通过，编译或测试拒绝 | 0.0.22、0.0.23 | 好了 | `ui_appkit/resize.blood` 的 `asks_loop`、`ui_uikit/edge.blood` 的 `gesture_class`、`ui_winui/voice.blood` 的 `speaker` |
| [015](015-request-invalid-services.md) | 一个程序里的服务太多：`the request is invalid` | 检查通过，编译或测试拒绝 | 0.0.19 | 没再见到 | `ui_web_wk`、`ui_film_av`、`sounds_apple` 自己的小 `bundle` |
| [018](018-block-keeps-view.md) | `objc` 的块带了一个 `view`，报错说的却是存起来的闭包 | 报错不对或误导 | 0.0.23、0.0.25 | 还在 | `file_panel_uikit` 的 `later`；写 `.to_owned()` 更简单 |
| [019](019-nested-closure-args.md) | 里层闭包用外层闭包的参数：`malformed` 或 `UseUninit` | 检查通过，编译或测试拒绝 | 0.0.19 | 没再见到 | `gio/models.blood`、`table.blood` 中间的普通函数 |
| [020](020-view-type-argument.md) | 类型参数推断成 `view T`：`invalid BIR (rule 15)` | 检查通过，编译或测试拒绝 | 0.0.21 | 没再见到 | 写明类型：`win32.keep<Button>(…)` |
| [021](021-test-never-ends.md) | `blood check` 会拒绝的代码，`blood test` 一直编译下去 | 不结束或吃内存 | 0.0.23、0.0.25 | 还在（小的例子通过） | 先 `blood check`，再 `blood test` |
| [022](022-const-bytes.md) | `const X: [u8] = b"…"`：`view_escapes` | 拒绝对的代码 | 0.0.22 | 没再见到 | `signing/der.blood` 的 `oid` |
| [026](026-mutex-generic.md) | 泛型代码里，`Mutex` 的闭包一调用函数就被拒绝 | 拒绝对的代码 | 0.0.22 | 没再见到 | `fx/lock` |
| [028](028-url-simulated-threads.md) | `std.url` 不能在模拟线程的测试里用 | 检查通过，编译或测试拒绝 | 0.0.22 | 没再见到 | `fx/persist`、`fx/jobs`，可以去掉 |
| [030](030-windows-accept.md) | Windows 上叫不停一个从没接到过连接的 `accept` | 不结束或吃内存 | 0.0.22 或 0.0.23 | 没有再试 | `field_host` 的 `with_server` 给每个任务连一次 |
| [031](031-two-versions-at-once.md) | 两个版本的编译器同时用一个工作区，一直占着 CPU 不结束 | 不结束或吃内存 | 0.0.19 和 0.0.22 | 没再见到 | 试新版本时另放一份副本 |
| [032](032-unsafe-package-tree.md) | `cannot read safe package tree`，清理时把取来的包一起删掉 | 工具链和缓存 | 0.0.23 | 没再见到 | `blood pkg fetch` |
| [033](033-named-check-keeps-nothing.md) | 带包名的 `blood check` 把整个工作区读一遍，却不存，下次再读 | 工具链和缓存 | 0.0.25 | 还在 | 检查时不带包名 |
| [034](034-two-payloads-atomic.md) | 枚举值里有两样东西、其中一样带 `Atomic` 时，不能同时取出 | 拒绝对的代码 | 0.0.23、0.0.25 | 还在 | `app_updates` 的 `Began` 是结构，不是枚举 |
| [035](035-assert-without-values.md) | `assert` 比较列表、`Option` 或结构时，失败了不说两边是什么 | 报错不对或误导 | 0.0.23、0.0.25 | 还在 | 比较文字：`assert "$v" == "[]"` |
| [036](036-objc-block-holds-text.md) | 交给 Objective-C 的块里用了外面的 `str`：`invalid BIR: rule 4` | 检查通过，编译或测试拒绝 | 0.0.25 | 还在 | 块里只用数、`bool` 和 `objc.Ref`，见 `ui_uikit/field_tests.blood` 的 `change` |
| [037](037-calls-itself-in-closure.md) | 函数在自己交出去的闭包里调用自己：`bad_callback` | 检查通过，编译或测试拒绝 | 0.0.25 | 还在 | `ui/kit/menu.blood` 的 `deeper`：中间隔一个函数 |
| [038](038-waits-in-a-library.md) | 编成库的程序（iPhone 和安卓的应用）里，任务等频道或标志时每 20 ms 醒一次 | 工具链和缓存 | 0.0.25 | 还在 | `core/waits` 的 `Bell`，`ui_work` 的 `serve`；只等取消的用 `CancelToken.wait` |
| [039](039-break-in-a-library.md) | 编成库的程序（iPhone 和安卓的应用）里，一个任务出错，外面各层作用域里的任务都被取消，应用照常开着 | 工具链和缓存 | 0.0.25 | 还在 | `core/ending` 让出错的线程停住，等保存做完再结束；换版本还要跑 `scripts/crashes.sh` |

## 可以去掉的绕法

都还在代码里，一处也没有动。

- 小的例子好了，真的代码里还要试：[014](014-request-invalid-methods.md) 三处拆开的类，[026](026-mutex-generic.md) `fx/lock`，[022](022-const-bytes.md) `signing` 的 `oid`。
- 通过了，但留着更好：[015](015-request-invalid-services.md) 小的 `bundle`，[028](028-url-simulated-threads.md) `persist` 和 `jobs` 的名字。

## 加一个

1. 下一个号，`cases/NNN/` 里放 `workspace.blood`、`package.blood`、源文件和 `case.json`（写法在 `scripts/blood_issues.py` 开头）。
2. 例子越小越好，旁边放一个只差一点而通过的。
3. **没有亲眼看到失败，就不写“还在”。** 做不小的，写明在我们代码的哪里看得到。