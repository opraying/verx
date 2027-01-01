# guest 的在线更新

应用编成 Wasm（`guest/`）时，不重装应用就能换上新版本。设备这头在 `guest/updates`，发布说明的写法和签名在 `guest/release`（纯值），做更新用 `verx key` 和 `verx release`。签名和核对文件用 `core/updates` 和 `std.crypto`（Ed25519、SHA-256）。整个应用换掉自己的办法在后半篇：“整个应用的在线更新”。
哪个渠道许可这样做，见文末；没定之前，发往 App Store 的应用不要接它。

## 应用要写的

```blood
const APP: str = "org.example.notes"
const KEY: str = "ea4a6c63e29c520abef5507b132ec5f9954776aebebe7b92421eea691446d22c"
const NEWEST: str = "https://example.com/notes/notes.release"

fn run_app(folder: str, move own: Vec<u8>, has: [crossing.Op]) needs { guest_vm.Kernel, http.Client, std.sys.Clock, std.sys.Fs, std.sys.Stdio, std.tasks.Tasks } fails { guest_host.Refused } {
    let limits = guest_host.Limits {}
    let place = guest_updates.Place.new(folder, guest_updates.App { id: APP, version: "1.4.0", key: KEY, number: 7 })
    let (guest, trial) = guest_updates.open(place, move own, .None, has, limits)?
    for s in trial.skipped() { std.sys.Stdio.eprintln("the update ${s.number} does not fit this app: ${s.why}") }
    scope {
        let looks = fork { trial.serve(place, guest_updates.ALIVE_MS) }
        let news = fork { guest_updates.follow(place, guest_updates.Source { url: NEWEST }, has, limits, { _ => () }) }
        window(mut guest, trial)
        trial.leaves(place)
        std.tasks.Task.cancel(move looks)
        std.tasks.Task.cancel(move news)
    }
}

/// Stands for the loop of the window: each turn ends with a page, or the guest has ended.
fn window(mut guest: guest_host.Runner, trial: guest_updates.Trial) needs { guest_vm.Kernel } {
    let page: Result<u64, guest_host.End> = try guest.tell_here(0u64, 1000) { _, mut _ask, _ => [] }
    if page is .Ok(_) { trial.shown() } else { trial.ended() }
}
```

这一段就是 `guest/updates/example_tests.blood`，编译、运行、逐字比对都在测试里。应用给 `http.Client`（`http.Client.Live` 就行，它本来就只许 https）和 `guest_vm.Kernel`。

- `KEY` 是 `updates.keys` 的最后一行的第一个词。`number` 是自带 guest 的号码，每次发布应用都要不小于线上已发的最大号码。
- `trial.skipped()`：这次启动跳过了哪几版、各为什么。多半是应用更新后，客体和宿主之间的接口变了，以前下载的 guest 打不开，于是用回自带的那个。用户看不出来，所以要打印或写进日志。该做的：为新版应用重新编译并发布 guest；发布时用 `--least` 写上能用它的最低应用版本，旧应用就不会去拿。
- `trial.shown()`：出了一页。`trial.ended()`：guest 自己结束了。漏了前一个，版本永远不会记为好，两次之后就被换掉。
- `trial.leaves(place)`：用户关掉应用，**或应用退到后台**时叫一次。出过页面的，这次启动就不算失败。漏了它，用户两次很快关掉应用，好的版本也会被换掉。
- guest 结束而 `trial.is_on()` 时，可以当场再调一次 `open`：先是第二次机会，再下一次就是前一个。不当场做，下次启动也会这样。
- `Source` 里还有：`every_ms`（多久问一次，默认 6 小时，跨启动也算，失败的也算）、`most_bytes`（guest 最大多少，默认 16 MiB）、`most_ms`（一次总共多久，默认 5 分钟）。只想问一次的用 `fetch`，不用 `follow`。

## 有窗口的应用

不必自己调 `shown`、`ended`、`leaves`：`guest/ui_updates` 的 `Updates` 都做了，写法在 `updates.blood` 开头。

- 窗口线程用 `updates.perform`、后台工作用 `updates.work`，代替 `guest_ui_host.Stand` 的同名函数。出页面、崩溃（页面里或后台工作里）、退到看不见的地方，都从这里记下。
- `updates.skipped()`：启动以来跳过了哪几版、各为什么，同 `trial.skipped()`。`open` 以后打印一次。
- `updates.serve` 放在能等的线程上。试用中的版本一崩，就**当场**换：先第二次机会，再是前一个。窗口不关，用户填的东西按 `guest_ui.serve_kept` 留下来。
- 关窗口以后叫一次 `updates.leaves()`，最后 `updates.release()`。
- 还是要自己开 `guest_updates.follow`：它下载的，下次启动才用。
- 自带的 guest 一直留在内存里（一两 MB），好随时退回去。
- 崩溃会写进报告：`crashes.Crashes.tell("guest", …)`，见 `CRASHES.md`。

## 发一个新版本

`verx.jsonc` 里写好 `"guest": { "updates": { "key": "…", "url": "https://example.com/notes/notes.release" } }`，然后：

```sh
verx key ~/keys/notes.key                                  # 只做一次：公钥打在标准输出上，也写进 updates.keys，提交它
verx release --number 8 --key-file ~/keys/notes.key        # 编译 guest、签名，写到 dist/updates
```

- 得到三个文件：`notes-8.wasm`、压缩过的 `notes-8.wasm.zst` 和 `notes.release`。**说明最后传**，都放在 `url` 所在的文件夹里，任何静态服务器都行。
- 钥匙也可以在环境变量里：`--key-env 变量名`（64 个十六进制数字）。`--least 1.3.0` 是能用它的最低应用版本，`--notes` 是给用户看的话，`-o` 换地方。
- 签名以后会照应用的读法再读一遍，应用不会收的就不写。输出文件夹里还有上一份说明时，号码不比它大就拒绝；文件夹是空的就查不出来，所以把它留着，或先从服务器取回来。

## 一个新版本怎样上来

1. `fetch` 先看是不是该问了，并且在问**之前**就记下时间；记不下来就不问。只认 https。
2. 取说明（最多 256 KiB），核对签名、应用 id、需要的应用版本和号码。没有更新的就到此为止。
3. 取 wasm：先取压缩的那份（`zstd`，说明里写着地址和大小），取不到或不对就取原样的。解出来的不会超过说明里写的原长，再核对指纹。0.16.0 以前做的应用不认识压缩的那份，所以原样的一定要在。多一个字节、超过时间、断在半路都算没取到。全部在内存里，没取全的不会到盘上。
4. `install` 核对大小和指纹，把 guest 完整检查一遍，确认这个应用能跑，然后写盘。正在用的那个不动，**下次启动**才换。
5. 启动时 `open` 选一个：试用中的、好的、好的之前那个、应用自带的，依次往下。每次启动都重新核对签名和指纹。
6. 第一页出来，又活过 20 秒（`ALIVE_MS`），`Trial.serve` 才记它为好。**连着两次没做到，就换前一个**，试用的和已经记为好的都一样；不用联网，也不用人管。这个应用打不开的，一次就放弃。

“好的之前那个”只留到下一个新版本写盘为止，因为只有两个位置。那以后好的再坏，就回到应用自带的。

## 盘上有什么

一个只归它用的文件夹（不要放在系统会清理的缓存里）：

| 文件 | 内容 |
|---|---|
| `a.wasm` `a.release`、`b.wasm` `b.release` | 两个位置，轮流用。新版总写到不是“好的”那一个 |
| `state` | 一行 JSON：见过的最高号码、最后签名的公钥、哪个是好的、它之前是哪个、哪个在试、各自连着几次没活下来 |
| `asked` | 上一次问服务器的时间 |
| `.state.lock` | 同一个应用开两个窗口进程时，不会互相覆盖 |

- 每个文件都先写临时文件、刷到盘上、再改名（`Fs.write_durable`）。`state` 最后写，所以停电时要么还是旧的，要么已经是新的。
- 试用的次数在启动**之前**记下；记不下来（盘满、只读）就不试，否则会没完没了地崩。
- 好的版本也在启动之前记一次，但记不下来照样启动它。这一次写盘不等磁盘，停电会少算一次，不会多算。
- 最高号码只增，失败过的也算：同一个号码不会装第二次，旧版本装不回去。要撤回一版，就用**更大的号码**发旧的内容。
- `state` 坏了：用应用自带的，号码从两个位置里的说明算回来。
- 应用本身升级后，不比自带 guest 新的更新一律不用。

## 签名的钥匙

- **怎么生成**：`verx key 文件`。私钥 32 字节，只写进这个文件（只有自己能读，已经有的不覆盖），从不显示；公钥写进 `updates.keys`，和 `verx.jsonc` 放在一起，要提交。每个应用一把，不共用。
- **放在哪里**：`verx` 不收仓库里的、别人也能读的钥匙文件。私钥不进仓库、不进应用、不写进日志。平时放在发布用的 CI 的密钥库里，只有签名那一个任务能读，它不编译、也不跑别的代码。另存一份离线的（两处，纸或加密的盘）。丢了又没有备份，线上的应用就再也收不到更新，只能重新上架。
- **怎么换**：新钥匙由前一把宣布：`verx key 新文件 --key-file 旧文件`，在 `updates.keys` 后面接一行。以后用新的那把签，旧的 `verx release` 不再收。每份说明都带**从第一把起的整条链**，用最后一把签。跳过好几版的旧应用也能顺着链走到现在这把。
- **旧的什么时候失效**：设备装过一份新钥匙签的更新，就只认链里包含那把钥匙的说明，旧钥匙单独签的一律拒绝。已经装好的旧版本照样能启动。
- **顺序**：先用上面的命令换，备好新钥匙；用新钥匙签下一版；下次发布应用时把新公钥写进 `App.key` 和 `guest.updates.key`，`updates.keys` 从头留着；最后销毁旧私钥。
- **私钥泄露了**：立刻照上面换，并尽快发一版。还没装到这一版的设备，拿到旧私钥的人仍然骗得过，他也能宣布自己的钥匙。只有重新上架、把新公钥编进应用，才能彻底断掉。

## 对应用的要求

**数据库**：退回以后，旧版本会读到新版本写过的数据。一次更新里改表，必须让上一版还能读。这一点没有办法替应用检查。

## 还没有做

- 签名用的 Ed25519 是 Blood 自带的，没有审计过，见后半篇的“限制”。
- 仓库里还没有应用真的开着它：接法在 `guest_ui_updates`（下一节），有测试；Reader 没有接，因为钥匙和下载地址要由人定。
- 一个应用只能有一个 guest 能这样更新；`verx release` 也不上传。
- 取到一半断了，下次从头取，不续传。
- 页面出来以后卡住不动、也不结束的版本，算活着。
- 能写应用文件夹的人，可以把 `state` 和两个位置一起换成以前某天的样子（也包括从备份恢复）。签名仍然要对，所以只能换回真的旧版本。要防这个，得把最高号码放进系统的安全存储。
- 没有分批发布，说明也不会过期：挡在中间的人可以一直不让设备知道有新版。
- 断电是在内存里的文件系统上，对每一步注入故障测的，没有在真机上拔过电。
- 渠道的规定（iOS 的 App Store、Mac App Store 等）还没有写成检查。Mac App Store 不许自己更新；iOS 上只当作修错用，而且要先由人决定。

# 整个应用的在线更新

原生应用自己换上新版本：找到、下载、核对、换掉、重开；新版本活不下来就退回去。Mac 和 Windows 有（从商店装的不算，商店自己会更新）；Windows 上的在 Windows 11 真机上走过一遍（2026-12-29，`scripts/windows.py updates`，没有窗口的应用）：换上新的、崩的退回旧的、拒绝旧的和损坏的、文件夹被占着时等下次、停在两次改名之间后接着换完。没试过：真的拔电、真的由 RunOnce 在登录时启动（是脚本照那一行启动的）、杀毒软件、带签名的程序、有窗口的应用和 arm64。说明的写法、签名和钥匙与 guest 的**是同一套**（`core/updates`），只是签名时加的前缀不同，所以给 guest 的说明不能冒充给应用的，反过来也不行。

| 包 | 做什么 |
|---|---|
| `core/updates` | 纯值：说明、钥匙、版本先后、核对大小和指纹 |
| `caps/app_updates` | 各系统共用：下载、解包、交换、试用、退回。系统要回答的在服务 `System` 里 |
| `hosts/apple/app_updates_appkit` | `System` 在 Mac 上的回答：应用包里写了什么、签名对不对、是谁签的、怎么打开 |
| `hosts/windows/app_updates` | `System` 在 Windows 上的回答：应用是一个文件夹，旁边的 `updates.json` 说它是谁 |
| `e2e/updates` | 一个真的会更新自己的小应用，从打包到退回走一遍：Mac 上 `scripts/updates.sh`，Windows 上 `scripts/windows.py updates` |

## 应用要写的

```blood
fn run_app(folder: str) -> u8 needs { app_updates.System, http.Client, std.sys.Clock, std.sys.Env, std.sys.Fs, std.tasks.Tasks } {
    // The first of all: this program may have been started only to look after a new version.
    let now = app_updates.begin(folder)
    if now.leave is .Some(code) { return code }
    let restart = scope {
        let looks = fork { now.trial.serve(now.place, app_updates.ALIVE_MS) }
        let news = fork { now.place.follow(app_updates.Source {}, { _ => () }) }
        let restart = window(now)
        now.trial.leaves(now.place)
        std.tasks.Task.cancel(move looks)
        std.tasks.Task.cancel(move news)
        restart
    }
    // The last of all: everything is saved, and no window is open.
    if now.place.ready() is .Some(_) { let _ = try now.place.renew(restart) }
    0
}

/// Stands for the loop of the window. Whether the user wants the app to come back at once.
fn window(now: app_updates.Began) -> bool needs { app_updates.System, std.sys.Fs } {
    now.trial.shown()
    if now.place.failed() is .Some(version) { say("Version $version did not run here, so the one before it is back.") }
    if (try now.place.can()) is .Err(why) { say(why.words()) }
    now.place.ready() is .Some(_)
}
```

这一段就是 `caps/app_updates/example_tests.blood`，编译、运行、逐字比对都在测试里。入口里要给的层见 `e2e/updates/cmd`；真的应用给 `http.Client.Live` 或 `http_apple`。

- `folder` 是只归它用的文件夹，**从根写起**，不要放在系统会清理的缓存里，比如 `~/Library/Application Support/<id>/updates`，Windows 上 `%LOCALAPPDATA%\<id>\updates`（路径用 `/` 写，越短越好，原因见“Windows 上不一样的地方”）。
- `begin` 必须在显示任何东西**之前**。旧版本会从备份的位置被不带窗口地启动，来照看新版本；那时 `leave` 有值，程序照它退出就行。
- `trial.shown()`：窗口出来了。漏了它，每个新版本都会被退回去。`trial.leaves(place)`：用户关掉应用；关机和注销时也要叫，否则两次很快关机也会退回去。
- `renew` 由应用决定什么时候叫，**什么时候都可以不叫**：有没保存的文稿、还在录音，就先不叫，版本会一直等着。它必须是最后一件事，因为换完以后这个程序再从包里读到的就是新版本的文件。`renew(true)` 会重新打开，`renew(false)` 等用户下次自己开。失败时什么都没变，应用可以接着用。
- `place.can()` 说这个应用在这里能不能更新；不能时 `words()` 是给用户看的英文：在磁盘映像里、下载后还没移动过（AppTranslocation）、没有权限写那个文件夹。这时什么都不做，也**不要管理员密码**。
- “现在检查”按钮用 `fetch(Source { every_ms: 0 }, { part => … })`，`part` 是 0 到 1 的进度。`Source` 里还有：下载最大多少（默认 1 GiB）、解开以后最大多少（4 GiB）、一次总共多久（1 小时）。
- 钥匙和地址不写在代码里：`verx` 从 `verx.jsonc` 写进 Info.plist（`BloodUpdatesKey`、`BloodUpdatesUrl`），Windows 上写进程序旁边的 `updates.json`。

## 发一个新版本

`verx.jsonc` 里写好 `"app": { "updates": { "key": "…", "url": "https://example.com/notes/notes.release" } }`，钥匙照上面用 `verx key` 做，然后改 `app.version`，再：

```sh
verx release --app -t macos-arm64,macos-x64 --number 8 --key-file ~/keys/notes.key
```

- 按 `--release` 打包、签名，写到 `dist/updates`：每个系统一个 `notes-8-macos-arm64.tar.gz`，最后是 `notes.release`。**照打印的顺序上传**，说明放最后。
- Windows 的写法一样：`-t windows-x64`，也可以和 Mac 的写在一起，只要这台机器两边都能编译。包的格式也是同一种 `.tar.gz`；zip 只给第一次安装的人。
- `--number` 会写成 `CFBundleVersion`，Windows 上是 `updates.json` 里的 `number`。号码**和** `app.version` 都要比上一次的大，否则拒绝；所以输出文件夹要留着，或先从服务器取回上一份说明。要撤回一版，就用更大的号码和版本发旧的内容。
- 一份说明里要有所有处理器：只发 `macos-arm64`，Intel 的 Mac 就会说新版本不能用。
- 从磁盘映像第一次装的应用，用 `verx pack` 做。它的号码是 `app.build_number`。

## 一个新版本怎样上来

1. 问、取说明、核对签名，和 guest 一样。号码和版本都更大才算新；再看有没有这个处理器的、系统够不够新。
2. 下载一块写一块，不进内存；边写边算 SHA-256，多一个字节就停。
3. 解到应用旁边的隐藏文件夹 `.应用名.app.update`，所以一定在同一个卷上。绝对路径、`..`、Windows 上名字里的 `\` 和 `:`、指到外面或者没有目标的链接、硬链接、第二个顶层文件夹，一律拒绝。
4. 核对解出来的应用：id 相同，版本和号码与说明一致，系统和处理器合适，代码签名完整（连里面嵌的一起查）。正在用的应用有团队签名，新的必须是**同一个团队**签的。**临时签名（ad hoc）的应用没有团队可比，这时只有我们自己的 Ed25519 钥匙作保。** 不合适的号码记下来，不再下载。
5. 应用叫 `renew` 时再核对一遍，然后一步交换两个文件夹（`renamex_np` 的 `RENAME_SWAP`）。旧的到了隐藏文件夹里。
6. 旧程序不带窗口地启动，等应用退出，打开新的，看着它。窗口出来又活过 20 秒就算好，旧的删掉。**坏了两次就换回旧的**并打开它，那个号码不再试。

## 随时断电

盘上的 `state` 总在动手**之前**写好，重新开机后由两边应用自己的号码说明那一步做了没有。测试在每一步停一次（没做、做了一半、做完但没人知道），之后都有一个完整的应用，并且接着走得到头；另有一个测试丢掉没刷到盘上的内容。

**例外**：卷不支持交换时（APFS 支持，有些外接盘和网络盘不支持）用两次改名。第二次失败会改回来，但正好在两次之间断电，应用的位置上就是空的，旧的在隐藏文件夹的 `spare.app` 里。Mac 上要用手移回去；Windows 上每次都是两步，所以有人补上，见下一节。

## Windows 上不一样的地方

**谁来换。** 正在运行的 .exe 和它加载的 DLL 不能覆盖，装着它们的文件夹也改不了名；两个文件夹也没有一步交换的办法。所以应用自己换不了，要等它退出。旧程序也不能从隐藏文件夹里跑，那样它又占住了要换回去的那一份。于是 `renew` 先把整个应用抄一份到 `folder` 里（`watcher/app`，逐个文件刷到盘上），启动这一份，应用退出；由它来换、打开新的、看着、必要时换回去。它没有窗口，也没有控制台（`DETACHED_PROCESS`），当前目录在自己那里。下次启动、一切都好时，这一份被删掉。

**别人占着文件。** 杀毒软件会读刚运行过的程序。换不动就每 0.2 秒再试，试 10 秒；还不行就一切照旧，旧应用打开，新版本留着下次再换。换回旧版本也一样试 10 秒，不行就留着新的。

**断电。** 换是两次改名（应用 → `spare.app`，`other.app` → 应用），再把 `spare.app` 改名成 `other.app`：

| 停在 | 应用的位置上 | 之后 |
|---|---|---|
| 抄的时候 | 旧的 | 什么都没发生 |
| 第一次改名之前 | 旧的 | 用户再登录时换完；先打开了旧的，就算没换，新版本接着等 |
| **两次之间** | **空的** | 用户再登录时换完；在那以前应用打不开 |
| 第二次之后 | 新的 | 照常试用 |

“再登录时”靠 `HKCU\…\RunOnce`：动手前写进去并刷到盘上，换完就删，不要管理员。它启动 `folder` 里的那一份，只把两个文件夹换好，不打开应用。微软说那一行**不能超过 260 个字符**，所以 `folder` 要短；公司的策略也可以关掉 RunOnce。这两种情况下停在两次之间，就要用手把 `spare.app` 移回去。

没有采用的：目录联接（junction）指向当前版本——快捷方式指到哪里要看 Explorer，第一次安装也不再是解开就能用；事务文件系统（TxF）——微软劝人别用；一个不变的小启动器——多一个要签名、自己又更新不了的程序。

**哪里可以更新。** Windows 自己回答能不能在上一级文件夹里新建、能不能移动应用的文件夹。`Program Files` 里不行，**从不要管理员**。`words()` 还会说：在别的电脑上（网络盘），先复制过来；在 `%TEMP%` 里（Explorer 直接从 zip 里打开的），先全部解开。应用的路径和程序名都不变，所以快捷方式和固定的图标还能用；程序改了名（`app.slug`）的新版本会被拒绝。因此解开的文件夹叫 `notes-1.0.0-windows-x64` 的，更新后还叫这个名字。

**它是谁。** `verx pack` 在 `app.updates` 有值、`channel` 是 `direct` 时写 `updates.json`：id、版本、号码、平台、最低系统（`windows.min_os`）、程序名、钥匙、地址。没有放进 .exe：读它不用 Windows 的接口，而且整个包本来就由我们的钥匙签。

**谁签的。** 正在用的 .exe 有 Authenticode 签名时，新的必须签名有效（`WinVerifyTrustEx`），证书上的发布者还要同名；没有签名时，和 Mac 的 ad hoc 一样，只有我们的 Ed25519 作保。Windows 只查 .exe，旁边的文件都靠 Ed25519。证书有没有被吊销不查，否则断网时换不了。**`verx` 现在不会给 Windows 的程序签名。**

**下载来的标记**（Mark of the Web）：我们自己写的文件没有，这里不加也不删。用户从浏览器下载的第一份带着它，SmartScreen 会问。

## 限制

- **签名用的是 Blood 自带的 Ed25519，它自己写着“很早期、没有审计过”**，guest 的更新也一样。签和验都只在 `core/updates/signature.blood` 一处，换一个库不用改格式、钥匙和调用的地方。代码签名由系统的 Security 检查，与它无关。
- macOS 的“App 管理”可能不许没有团队签名的程序改 `/Applications` 里的应用，哪怕是它自己。这一点没有试过。
- 窗口出来以后卡住不动的版本，算活着。
- 旧版本会读到新版本写过的数据，见上面“对应用的要求”。
- 不续传，没有增量，也没有分批发布。
- Linux 和安卓还没有：要写的只是 `System` 那一层，再让 `verx release --app` 会打那个系统的包。
