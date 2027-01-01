# Blood 的限制、习惯和花费

**编译器自己的毛病在 [`blood_issues/`](blood_issues/README.md)**，每个一页，附能跑的例子。这里只留语言有意的限制、写的时候要记住的事、缓存和花费。

只记我们碰到过、绕开了的，没写版本的是在 0.0.19 上看到的。现在用 0.0.25。写法上的建议在 `BLOOD_IDIOMS.md`。
碰到新的：编译器错了就到 `blood_issues` 加一页，是规定就写在这里最新的一节。

| 现象 | 绕法 | 谁碰到的 |
|---|---|---|
| C 会调用的闭包不能 `fails` | 返回 `Result`，`try f(…)` 正好得到它 | Linux 绑定 |
| 留给 C 以后调用的闭包如果带了外面的变量，编译能过，运行时以 `callback_off_thread` 停下 | 只用常量，要记的东西存在对象上 | Linux 绑定 |
| `provide { A, B }` 里两个 bundle 有相同的服务时报 `ambiguous_provider` | 先写成一个有名字的 `bundle` | Apple 绑定 |
| 没有不对齐的结构（C 的 `#pragma pack`） | 生成器把放不下的字段拆成 `[u8; n]` 等小块 | Windows 绑定，0.0.21 |
| 含联合体的结构不能写成 `const`，报 `answers only a native run` | 用函数 `X.zero()` | Windows 绑定，0.0.21 |

## 0.0.25 起

2026-12-28 在 M 系列、10 核、32 GB 的 Mac 上量的。

- **凡是通到 C 的包，每一处 `Dep` 都写 `allow_ffi: true`。** 漏写时坏的是别的包，见 [010](blood_issues/010-missing-allow-ffi.md)。
- **`f(g()?) catch { _ => … }` 连 `g` 的错误也接住**，`?` 不会把它带出函数。要分开时先 `let a = g()?`。
- **检查时不带包名**：`blood check ui/kit` 和 `blood check` 一样贵，却不存，下次再付（刚改过包的 `deps` 时例外，见下一条），见 [033](blood_issues/033-named-check-keeps-nothing.md)。
- **加、删一个包，或改一个包的 `deps` 和权限，全仓从头检查**：Blood 把所有包的元数据算成一个指纹（`compiler/query/cache/verdict.blood` 的 `seal_coverage`），
  变了就不用旧结果。0.0.23 和 0.0.25 都这样，绕不开。从头检查现在 67 秒、379 CPU 秒、13 GB（原来 112 秒、754 CPU 秒）；只查自己那个包，从头也只要 5 到 25 秒。
  所以改了包以后先查自己的包，全仓留到合并前。改代码、加文件、改版本号都不会这样，全仓 1 到 7 秒。
- **服务的多少和大小都要钱。** 每调用一次 `needs { 大集合 }` 的函数，编译器把集合里的服务逐个过一遍；每个调用服务的函数，又把那个服务的操作逐个过一遍。
  5000 个操作配 5000 个包装函数和 500 次调用：分成 1 个服务要 4.4 秒，50 个 0.3 秒，1000 个 4.0 秒。每个服务 50 到 250 个操作最省。
  苹果绑定因此从每个类一个服务改成按类名首字母分（`writer.blood` 的 `sys_of`），2847 个变成 289 个。Windows、Linux、安卓的生成器还没有改。
- **测试一个大包要 18 GB 内存**（`ui_appkit`），`ui_kit` 12 GB，都占满所有核。所以重的命令前面都加 `scripts/turn.py`：它记得每条命令上次用了多少内存，放得下才开始。
  改代码时用 `-k` 只跑有关的几条：`ui_appkit` 从 69 秒、21 GB 降到 23 秒、8 GB。`BLOOD_TEST_CC=clang` 再省两成 CPU。`BLOOD_TEST_COHORT=0` 每条测试各链接一次，十分钟都跑不完，不要用。
- **`for x in [p.a, p.b]`**，`p` 是外层循环借来的：元素要 `.clone()`，不然报 `view_escapes`。
- **有默认值的参数后面只能再跟一个闭包**：两个闭包的函数（`hover_card_with`）加不了默认参数，只好另开一个名字。
- **`copy`、`clone` 不能做方法名；`type 名字 = 别的类型` 不是别名**，后面要有 `where`。`Map` 不能直接 `for`，用 `.keys()`。
- **编成 `staticlib` 时，`app_main` 里的 trap 不结束程序**：它跳回入口，入口返回 0，iPhone 的应用看上去是正常退出，系统也没有报告。在 `@c_fn` 里（点击、回调）才是 `_exit(101)`，也没有信号。
  任务里的 trap 也不结束，还取消所有后台工作：[039](blood_issues/039-break-in-a-library.md)，`core/ending` 让应用存完再结束。
  `hosts/apple/crashes` 换掉应用自己的 `dprintf`、`_exit`、`_longjmp` 来补，见 `CRASHES.md`；换版本后跑 `scripts/crashes.sh`。
- **`staticlib` 不收写了 `frameworks` 的包**（`static archive cannot embed a package's … -framework`）。在 `.m` 里写 `__asm__(".linker_option \"-framework\", \"Foundation\"");`，两种都能链接。
- **layer 里的 `let`** 要写类型、以 `;` 结尾，而且只能放一个有名字的结构；在那里算一个 `str` 报 `layer_step`。放进函数里算，见 `guest_store`。
- **带 `Atomic` 的 layer 参数**不能直接给本地变量（`layer_captures_borrow`）：把 `provide` 放进一个以它为参数的函数，见 `guest_ui_updates` 的 `reported`。
- **`shareable service` 的 layer 不能要 `std.Unsafe`，也不能要 `std.sys.Env`**（`layer_service_mismatch`，一次只报一个）；`std.Unsafe` 在里面也 `provide` 不了。直接调用 `extern service`，读内存用自己的一个 `memcpy` 服务，环境变量问系统，见 `hosts/windows/app_updates`。
- **线性的值要在每条出口上用掉**，`catch { return }` 也算：先建会失败的，再建线性的。
- **闭包参数不能经过一次 `fork` 再交给又要 `fork` 它的函数**（`worker_violation`）：改成 `shareable service`，见 `ui_server.Works`。
- **应用开头那几行（`ui_work.Line`、`scope`、`fork serve`、`desk`、`leave`）不能收进 `ui_appkit`、`ui_uikit` 的一个函数里**，只能留在每个 `main`。试过的，每一种都被拒绝：
  - `run_working(app, work, perform)`：它要开线程，就得 `needs { std.tasks.Tasks }`，于是收到的闭包都算在别的线程上跑，`perform` 不能碰 `Views`、`Kit`，也不能改外面的变量（`service_wiring`）；`work` 又正好是上一条的情形。
    报错里建议的 `@inline` 写在这个函数上没有用。
  - `work` 写成 `fn(Cmd) -> Option<Msg>`：这种值不带服务，碰不到数据库（`service_wiring`）。
  - `work` 写成 `shareable service Works<Cmd, Msg>`：服务没有类型参数（`syntax_error`）。不带类型参数的能过，可那样每个应用都要自己写一份，`perform` 也仍然不能碰 `Views`。
  - 函数不写 `Tasks`，在里面 `provide { std.tasks.PoolTasks }`：只有 `main` 和 `test` 可以这样（`service_wiring`）。
- **`std.Json` 不能派生含元组的类型**：换成有名字的结构。
- **直接依赖一个原来只是间接用到的官方包时，要删掉它在 `workspace.blood` 里的授权**：加了 `Dep { name: "tls", … }` 以后，`via: ["http", "tls"]` 那条 `Grant` 被拒绝
  （`a direct dependency's authority stays on its Dep edge`），全仓都不能检查。删掉就好，用 `http` 的包照常通过。
- **从外面取来的包（`.Git`）只能用和包名相同的命名空间**，或它下面的：`bloodobjc` 用的是 `objc`，报 `cannot declare anything in namespace`。所以苹果的绑定不能当 Git 依赖用，只能是 workspace 的成员。
- **workspace 的成员必须是工程里真实的文件夹**：符号链接和 `../` 都被拒绝。把包拷进别的工程时，`package.blood` 里 `include` 的路径从 workspace 的根算起，要跟着改前缀，不然报 `names files outside its package`。
- **目标 `x86_64-unknown-linux-musl` 只认一个装着 musl 的文件夹**（`BLOOD_MUSL_SYSROOT`），不认 zig 自带的，在链接前就拒绝。绕法：目标仍写 `linux-x64`，`BLOOD_CC` 指向一个调用 `zig cc -target x86_64-linux-musl` 的脚本，
  出来的程序是静态的；标准库在运行时才看是不是 glibc。`verx` 编服务器就这样，见 `verx_toolchain/plan.blood`。还没有在 Linux 上跑过。
- **`bundle` 里不能写带参数的 layer**，报 `syntax_error`：把参数做成 `pub const`，用的地方各写一遍 `provide`，见 `apps/errands/cmd/ask`。
- **函数写 `needs { std.sys.Host }`** 就要包里有 `.Tty`，在 `main` 里 `provide` 它却不用：逐个写出用到的服务。
- **类型参数有两个约束时，不能写 `A.f(x)`**：写 trait 的名字，`Schema.f<A>(x)`。0.0.25 的报错就这样说。`fx/schema/types_net.blood` 为此写的几个小函数可以不要。
- **派生器能写在函数上，`sig.needs` 给出服务的名字，但只有名字**：它们的 `shape` 是 `Other`，看不到操作，`bundle` 也不展开；调用 `S.ops()` 这种别处派生出来的函数报
  `unsupported construct: def_kind`。服务里挂服务（`db: Database`）的写法语法已经不收，`std.meta.Mount` 还在。所以“几个服务的合成一份”不能用 `@derive` 做。
- **根目录不放 `std`，源文件不叫 `package.blood` 或 `workspace.blood`**，见 [004](blood_issues/004-std-folder.md)、[011](blood_issues/011-source-named-package.md)。

## 0.0.23 起

版本写在 `workspace.blood` 和 `gen/workspace.blood` 的 `toolchain` 里，`blood` 自己换到那一个，不用改电脑上的默认版本。
升级时改这两处、`scripts/windows.py` 和 `scripts/linux/Dockerfile`，再跑 `blood pkg update` 和 `scripts/blood_issues.py`：它说哪些毛病好了，哪些绕法可以去掉。这里的各条也再看一遍。

- **缓存搬到了 `~/.cache/blood/v1/ws/`**，每个工作树一份，不会自己变小，删掉工作树也还在。用 `scripts/stores.py` 看和清；新工作树用
  `scripts/stores.py seed DIR` 从现成的一份开始。以前的 `.blood` 可以删。
- **不要用 `BLOOD_DB` 让两个工作树共用一份**：第二个会去测第一个的源码，还说通过，见 [002](blood_issues/002-shared-store.md)。
- **报 `cannot read safe package tree`，或说某个包 `is not cached`** 时跑一次 `blood pkg fetch`，见 [032](blood_issues/032-unsafe-package-tree.md)。
- **闭包的答案写 `from { f }` 时**，把答案存进别处可能报 `view_escapes`。答案不借用什么就写 `from {}`，例如各平台 `run` 的 `perform`。
- **`fork` 里用了 `scope_token()` 的值**，这个任务就不能放进列表，也不能交给 `Task.cancel`（`view_escapes`）：先取消 `token`，再 `join`，见 `guest_host` 的 `watched`。
- **`fork` 有时就在自己的线程上跑**（`Tasks.Deterministic`，或线程池开不出线程），里面若要等外面做完的事就卡死。用 `std.perf.thread_id()` 认出来，见 `guest_host` 的 `watch`。
- **派生器造元组形的枚举值**要用 `std.meta.positional_variant`。函数体里没有会失败的东西时不能写 `try`。
- **`provide` 一个 `needs { std.sys.Fs }` 的层**，函数自己也得写 `needs { std.sys.Fs }`，哪怕外面套的是 `MemFs`。报错说的是另一个服务，不要信，见 [009](blood_issues/009-layer-needs-message.md)。
- **派生器只有 64 MB 内存**，超了报 `VM byte cap spent`，`@budget` 只管步数。`out = "$out…"` 每次都算一份新的整串，类型一多就满：边走边算和，或先收集再一次拼好，见 `crossing/derive.blood` 的 `says`。
- **layer 的 `defer` 只能是一个调用**，写成块报 `layer_step`。
- **带 `needs { std.tasks.Tasks }` 的函数收到的闭包**算作会在别的线程上跑，里面不能用不是 `shareable` 的服务，哪怕函数里只是等一下。等待换别的办法，见 `reader_macos` 的 `play`。
- **`o.field ?? ""` 借着 `o`**：`field` 是 `Option<str>` 时，结果存进新的结构就报 `view_escapes`。写一个 `match` 后 `.clone()` 的小函数，见 `ui_reader` 的 `or`。
- **先 `blood check`，再 `blood test`**：`check` 快得多，说得也清楚；`test` 为每条够得着错误的测试重算一遍，八十条时半小时处理器时间也没完，见 [021](blood_issues/021-test-never-ends.md)。
- **`catch` 的分支不能写 `.OutputTooLarge`** 这样省去类型的枚举值，报 `unsupported_pattern`：写全 `std.compress.gzip.Error.OutputTooLarge`。
- **既 `fails` 又返回 `Option` 的函数**，两样都要往上传时写 `(f(…)?)?`，见 `bundles/undmg.blood`。
- 测试才用的包写在 `test_deps` 时，测试文件要在标了 `.Test` 的那一批里。

## 0.0.22 起

- 别的包的 `priv` 字段不能读了（`sealed_field_read`）。生成的绑定里，每个类只读自己的那一个字段，其余问上一级：
  `o.parent.handle()`、`o.parent.as_ns_object()`。

## 对绑定的影响

- **服务数要留意。** 苹果的按首字母分以后，最多的是 Foundation 25 个，见上面 0.0.25；Linux 十二个包一共 776。
  上层的 bundle 含下层的。以前几个大框架一起用会被拒绝，现在没再见到，见 [015](blood_issues/015-request-invalid-services.md)；只列用到的服务仍然编译得快些。
- 以后给大框架做 bundle 时考虑再分小一点，例如 AVFoundation 分成播放、采集和编辑。现有的名字不动，只多给几个小的。
