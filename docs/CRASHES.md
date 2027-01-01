# 发布版崩了以后

应用自己留一份小报告，下次启动时能读、能给人看、能寄出去，然后就没了。`verx symbolize` 把里面的地址变成源码的行。接口在 `core/crashes`，苹果三个系统（Mac、iPhone、iPad）的写法在 `hosts/apple/crashes`；别的系统还没有，用 `crashes.Crashes.Nobody`。
系统自己的报告照样有，但 iPhone 上的应用看不到它，所以要有自己的。

## 应用要写的

```blood
// main 里越早越好。folder 在应用自己的文件夹里，选系统不会清的（Application Support）。
for r in crashes.left(folder) { if send(r.text) { r.forget() } }
let _ = crashes_apple.watch(folder)
provide { crashes_apple.Real(folder) } { run() }
```

- `left` 给出上次以来留下的，最旧的在前，最多 5 份，再旧的删掉。`forget` 之前一直在，所以没寄成的下次还能寄。还在跑的那一个进程的文件它不碰（文件锁）。
- 寄不寄、问不问用户，由应用定；这里不碰网络。
- `crashes.Crashes.step("opened settings")` 记下刚做的事，最后 20 条进报告，每条最多 79 字节。写应用自己的话，不要写用户的内容和名字。
- 应用活着、别的东西死了，用 `crashes.Crashes.tell("guest", why)`，立刻多一份报告。

## 报告里有什么

应用的标识、版本、构建号，系统版本和机型，时间和启动后过了几秒，怎么死的（`trap`、`signal SIGSEGV`、`exception 名字`），那句话，最后几步，出事那个线程的地址（最上面 96 层，最下面 32 层），地址所在的程序和库的 UUID。都是文字，`Report.text` 是全文。

没有别的线程，没有内存和寄存器的内容，没有设备的编号。别人写的话（trap 的一句、异常的理由、步骤）写进去之前，引号里的都换成 `"..."`，路径换成 `/...`，库只留文件名。**没有引号的内容认不出来**：自己写 `assert` 的说明或抛异常时，不要把用户的内容直接拼进去。

## 变成源码的行

```sh
verx symbolize report.txt -C apps/notes          # 按报告里的 UUID 自己找
verx symbolize report.txt -b Notes.dSYM          # 或者说明用哪一个
```

在 Mac 上，`verx build`、`verx pack`、`verx run` 带 `--release` 做苹果系统的程序时，把名字放在应用的 `.verx/symbols/UUID.dSYM`，再从程序里去掉。代码变了 UUID 就变，所以旧的不会被盖掉，也不会自己清理。**`.verx` 不进 git**：真的发出去的那一版，把它的 dSYM 另存一份，丢了就还原不了。系统写的 `.ips`、`.crash` 用同一条命令。
在 Linux 上构建苹果的应用时不留名字：那里没有 `dsymutil` 和 `strip`。guest 的名字也放在 `.verx/symbols`，`verx pack --release` 和 `verx release` 时留，按 guest 文件里的编号（`blood.id` 那一段，16 个十六进制数字）各留一份；报告里写着 `guest 编号: …` 时自己找得到。平常构建的只有最近一次，在 `.verx/guest/work/NAME.symbols.wasm`，用 `-b`。

guest 崩溃时，报告里有当时在跑的函数，最里面的在前，最多 16 个：`guest 0123456789abcdef: Unreachable in function 12, from function 7`，前面是这份 guest 的编号，`verx` 打包时写进去的。`verx symbolize` 把函数的编号换成名字，还没有源码的行。只有 C 写的那个循环会说；没有它的系统上只有原因。

C 和 Objective-C 的代码只有函数名，没有行：Blood 编译它们时不带行号。

## 哪些死法写得下来

| 死法 | 报告 |
|---|---|
| Blood 的 trap（`assert`、越界、溢出……），任何线程 | 有 |
| Blood 或 C 里的信号：SEGV、BUS、ILL、FPE、TRAP、ABRT、SYS | 有 |
| 没人接的 Objective-C 异常 | 有，地址是抛出的地方 |
| 栈满了，在主线程或 Blood 的线程上 | 有，写着 `the stack is full` |
| 栈满了，在别人开的线程上（没有给信号另备的栈） | **没有**，只有系统知道 |
| 写报告时又崩了 | 半份，末尾是 `Broke off`，`Report.is_whole` 是假 |
| 系统直接结束：内存不够、启动太慢、卡住太久、用户强制退出（SIGKILL） | **没有**，进程什么也做不了 |
| `watch` 之前 | **没有** |
| 被 AppKit 或 UIKit 自己接住的异常 | **没有**，应用也没死 |

以后换掉这些信号处理的库（另一个收集崩溃的 SDK）会让我们收不到；两个不要一起用。

## 应用出错时，正在做的保存

Blood 把 iPhone 和安卓的应用编成库，一处 trap 不结束它，而是取消所有后台工作，应用半死不活地开着：[039](blood_issues/039-break-in-a-library.md)。`core/ending` 改成这样：

1. 出错的线程停在原地，什么也没有被取消。
2. 有 `crashes_apple.watch` 的，先把报告写完，再等。
3. 不再开始新的任务（`Desk.want`）；用 `Desk.once` 交代的保存照做，包括这时才交代的。
4. 保存都做完就结束，最多等 2 秒：出错的线程可能拿着保存要的锁。出错的本身是保存时不等它。
5. 原因写进系统的日志和标准错误，再用 `abort` 结束，系统也有报告。

各系统的 `run_with` 都已经接上，**没有用 `crashes_apple.watch` 的应用也一样**，不用写什么。自己写事件循环的：在那条线程上先 `ending.holds(wake)`，每一轮 `if ending.breaks(desk.owes()) is .Some(job) { desk.breaks(job) }`。

- 事件循环那条线程自己出错时，没有人能说保存何时做完：还欠着就等满 2 秒，不欠就立刻结束。
- 读图片的线程（`ui_pictures`）出错只坏一张图，应用不结束。有 `watch` 时照旧结束。
- 信号和 Objective-C 异常不等：那时内存已经不可信。
- Mac、Linux、Windows 的程序也一样，由 `ui_appkit`、`ui_gtk`、`ui_winui` 的 `run_with` 接上。Blood 在那里先写说明，再用 `_exit(101)` 结束整个程序；`core/ending` 的 `_exit` 在那之前等。结束的方式不变：没有 `watch` 时还是 101。读图片的线程出错也结束程序，同样先等。
- 菜单开着、正在拖窗口时，事件循环可能不转，那就等满 2 秒。安卓上还在画第一屏时也是：保存照样做完，只是结束得晚。
- `scripts/ending.py` 在 Mac、Linux、Windows 上试这些（`e2e/ending`），不要窗口；带报告的和编成库的在 `e2e/crashes`。

## 怎么做到的

- 信号处理里只用备好的内存和早就打开的文件，只调 `write` 之类许可的函数。写完放回原来的处理，让它重新发生一次，所以 Blood 自己的打印和系统的报告都还在。
- Blood 的 trap 不发信号：程序里是 `_exit(101)`，系统因此什么也不写。编成库时（iPhone 的应用都是）`app_main` 里的 trap 跳回入口，`main` 返回 0，看上去像正常退出。`watch.m` 给应用自己的代码换了 `dprintf`、`_exit`、`_longjmp` 三个函数，只在 trap 时写报告，再用 `abort` 结束，于是系统也有报告。**这靠的是 Blood 0.0.25 结束的方式**，换版本时跑一遍 `scripts/crashes.sh` 就知道还对不对。
- `scripts/crashes.sh` 让一个子进程按每一种方式真的崩一次，对报告和源码的行：一遍是 `verx` 做的 Mac 程序，一遍是编成库的。iPhone 的只构建、查名字和那三个函数。
- `scripts/crashes.sh simulator` 把同一套放到正开着的 iPhone 模拟器里跑（2026-12-28，iOS 27.2，54 项都对）。**真的 iPhone、iPad 还没跑过。**

## 两个画廊

Mac 的 `apps/gallery/cmd/macos` 和 `apps/gallery/cmd/ios` 都接上了：启动时 `watch`，上次留下的每份一行，写在页面列表旁边，按 Forget 就删掉。什么都不寄。换页记一步（`page tree`）。只画图的（`-- PAGE light default FILE.png`）不看也不写。

手机的画廊可以让自己崩：名字后面跟 `crash trap`、`crash signal` 或 `crash exception`，都是在界面起来时崩的，和真的一样在 UIKit 里面。再启动一次就看得到；跟 `crash report` 把全文写到控制台。三种在模拟器里试过。

真的 iPad 上，装好画廊以后一条命令，`IPAD` 是 `xcrun devicectl list devices` 里的名字：

```sh
for w in trap signal exception report; do xcrun devicectl device process launch --console --terminate-existing --device IPAD dev.blood.gallery crash $w; done
```

最后一次不会自己结束，看到三份 `Blood crash report 1 … End` 就按 Ctrl-C。

## 回到原来的地方（没做，只是想法）

两样东西已经有了，缺的是把它们存到盘上、崩了以后拿出来：

- **在哪一页**：`routes.Nav.written()` 是一段文字，`Nav.read` 读回来，不认识的页面会丢掉。现在 `u.resumes(…)` 已经把它交给系统保管，但那是为系统结束应用准备的，崩了以后不保证还在。
- **填到一半的东西**：模型上写 `@derive(crossing.Keeps)`，`crossing.kept(model)` 得到一份份有名字的字节，`crossing.taken` 放回去；类型变了的字段重新开始，并说出是哪几个。`verx dev` 换 guest 时用的就是它，原生应用的模型一样能用。`routes.Nav` 自己也有 `Keeps`，放在模型里就跟着一起存。

做法：界面停下来一两秒后，把两样写进应用文件夹里的一个文件（先写临时文件再改名），带上应用的构建号。不能等崩了再写：那时内存已经不可信，信号处理里也不许做这些。启动时 `crashes.left` 不是空的，才去读这个文件；正常退出时删掉它。

要守住三件事。第一，**恢复本身可能就是崩的原因**：读之前先把文件改名，画出第一页并活过几秒再认它；又崩了就不再用，从首页开始。这和 `guest_updates` 试新版的办法一样。第二，表单里是用户的内容，只放在本机、不进报告；密码一类的字段标 `anew`，不存。第三，先问一句“上次没有正常结束，要接着写吗”，不要不声不响地填回去。guest 的应用由宿主存同样两样东西，guest 用 `guest_ui.serve_kept` 答。
