# 分层：什么放在哪，能依赖什么

`scripts/places.py check` 查这些规矩。怎么分包见 [PACKAGES.md](PACKAGES.md)。

## 目录

仓库的根就是工作区的根：

| 目录 | 放什么 | 可以依赖 |
|---|---|---|
| `core/` | 谁都能用的底子：`crossing` `trouble` `platform` `routes` `crashes` `traces` `updates`（更新的说明和签名） `answers` `origins`（网址通向哪个主机，在不在名单上） `waits`（常驻的任务等下一件事，等的时候不醒） `ending`（手机应用出错时，等保存做完再结束） | `std` 和彼此 |
| `graphics/` | 像素和画图：`pixels` `icc` `decoding` `encoding` `av1enc` `webgpu` `wgsl` `webgpu_bgpu` | `core/`、`vendor/` |
| `data/` | 存东西，各系统同一份：`database` `database_sqlite` `database_backup`（用着的时候备份） `cached` `blobs` `traces_data` | `core/` |
| `fx/` | 照 Effect 移植的常用标准库，见 `FX.md`。它自己就是一个包，不要任何权限，任何包都能用 | `core/` |
| `fx_sys/` | `fx` 里要时钟和文件权限的部分：时区、cron、按日程的流、存进数据库。单独一个包，因为用它的都得给这两种权限 | `core/`、`data/`、`fx/` |
| `caps/` | 系统能力的接口，每个带一个测试用的层，见 `SYSTEM_SERVICES.md`；还有不碰某个系统的 `shell` `papers` `app_updates`（应用换掉自己，见 `UPDATES.md`） | `core/`、`graphics/`、`data/` |
| `ui/engine/` | 界面引擎：`reactive` `reconciler` `taffy` `tailwind` `fabric` `colors` `measures`，`base`（包 `ui_core`）、`motion`、`work`，和 `host`（包 `ui_host`：各系统要实现的 `Platform`，测试用的是 `Platform.Fake`） | `core/`、`graphics/` |
| `ui/` | 写应用直接用的，各平台通用：`core`（包 `ui`，不是 `ui_core`） `kit` `nav` `pictures` `web_pictures`（从网上取图片，放在磁盘上） `webgpu` `pdf`，写出网页的 `html`，开发时包在应用外面的 `rewind`。改 `ui/html` 要同时改 `hosts/web/ui/src` 的 `element.ts` `ground.ts` `assets.ts` `fonts.ts`：两边写出的必须一样 | `ui/engine/` 和它能用的 |
| `ui/looks/` | 各系统控件的词汇，不碰系统：`macos` `ios` `windows` `gnome` `material` | `ui/` 和它能用的 |
| `ui/parts/` | 大块的组件和它们用的：`agent` `charts` `editor` `dials_view`（包 `ui_dials`） `inspect`（开着的界面里每个框是什么、在哪） `o11y` `terminal` `traces`，`dials` `dials_link` `markdown` `highlight` `formula` | 同上 |
| `ui/testing/` | 测试用的：`wander` `watch` `steps` `sim` `canvas_trial`。别处只能写在 `test_deps` 里 | 同上 |
| `server/` | 服务器：`serving` `serving_data` `sessions` `sign_in`，页面由服务器写的 `ui`，编成 Wasm 的 `guest`，和构建时写页面、不开端口的 `site` | `core/` `graphics/` `data/` `ui/engine/` `ui/` `guest/` |
| `hosts/<系统>/` | 一个系统的全部：`ui` 是界面后端，实现 `ui_host.Platform`；其余每个是一种能力的真的层，如 `clipboard`，和只有它们用的包。目录名不带系统，包名带（`clipboard_android`）。苹果的 `_appkit` 只给 Mac，`_uikit` 只给 iPhone 和 iPad，不带的两边都用 | 自己系统的 `hosts/` 和绑定，通用的各层（`ui/testing/`、`server/` 除外） |
| `data/cached/` | 读得多、可以旧、随时会没的：`Cached`，有内存版（测试用）和放在 `database` 一张表里的；`suite()` 是每种实现都要过的测试 | `crossing` `database`，Blood 自带的 `sql` |
| `data/blobs/` | 图片、文件这类一整块的内容，按名字存取：`Blobs`，有内存版（测试用）和放在一个文件夹里的；`suite()` 是每种实现都要过的测试。`probes/blobs_open` 量打开一个文件夹要多久，加 `-- kill 40` 是写到一半真的杀掉进程，再看剩下什么 | `crossing` |
| `server/serving/` | 应用的服务器都用得上的：慢的请求另用线程、访问日志、健康检查，见 `SERVERS.md`。`e2e/serving` 真的开一个进程，在它回答时发 SIGTERM | `std` 和 Blood 自带的 `http` |
| `core/traces/` | 追踪：一个请求从应用到服务器，记在内存里给做开发的人看，默认关闭，不往外发，不记地址、请求头和正文 | Blood 自带的 `http` `otel` |
| `data/traces_data/` | 追踪里的数据库那一段：每条语句一行，不带参数的值 | `traces` `database`，Blood 自带的 `otel` `sql` |
| `ui/parts/traces/` | 把追踪变成 `ui_o11y` 能画的样子 | `traces` `ui_o11y` |
| `server/serving_data/` | 带数据库的服务器都一样的几步：先升级表再听端口、`/readyz` 问数据库。不知道是哪种数据库 | `serving` `database`，Blood 自带的 `http` `sql` |
| `server/sessions/` | 谁登录着：令牌、期限、退出，进门时查来源，处理函数问 `Me`。不知道怎么登录。对着真 SQLite 的测试和两个人互相试都在 `e2e/sessions`，改了要跑 `sessions_trial`；`ui_server` 写的页认人的在 `e2e/own_pages`，跑 `own_pages_trial` | `database`，Blood 自带的 `http` `sql` |
| `server/sign_in/` | 用邮件里的 6 位数字证明邮箱是自己的：发码、查码、限次。发信只有接口和测试、本机两份。对着真 SQLite 的和走真的网络的测试都在 `e2e/sign_in`，改了要跑 `sign_in_trial` | `sessions` `database`，Blood 自带的 `http` `sql` |
| `guest/` | 编成 Wasm 的应用：`guest_vm`（解释器）、`guest_host` 和 `guest_side`（两头）、`guest_hosts`（来宾可以到达哪些主机，由应用写一份）、`guest_acts`（来宾哪些事要等用户动手才准做） `guest_http` `guest_random` `guest_clock` `guest_env` `guest_ui` `guest_ui_host`（网络、随机数、时间、设置和界面过线）、`guest_shell`（窗口后面是 guest 的应用，从打开到收尾，各系统同一份）、`guest_store`（每个 guest 自己的存储）、`guest_server`（服务器编成 Wasm，它的 `hosts/` 是给 Cloudflare、Node、Bun 的 JS，见 `GUEST_SERVERS.md`）、`guest_updates` `guest_release` `guest_ui_updates`（在线更新、它的发布说明、开着窗口时换版本，见 `UPDATES.md`）、`guest_check` `guest_trial`。`crossing` 留在 `core/`，因为服务自己要用它 | `core/`，`guest_ui` 另用通用的 `ui/` |
| `hosts/web/` | 浏览器这一头：`ui_web`（TypeScript，不是 Blood 的包，由 bun 打包）和 `web_kit`（编成 Wasm）。`ui_html` 不碰浏览器，所以在 `ui/` | `web_kit`：`core/`、`ui_html`、`guest_side`、`guest_ui` |
| `hosts/apple/` | 苹果的系统能力。名字末尾：`_apple` 是 Mac、iPhone、iPad 都用，`_appkit` 只给 Mac，`_uikit` 只给 iPhone 和 iPad；`bell` `computer` `intl` `pictures` `preview` `sight` `sound` 是没有公共接口的，不带末尾 | `core/` 和 `bindings/apple` |
| `hosts/linux/` | `clipboard_gtk` `file_panel_gtk` `notices_fdo` `outward_gtk` `playing_mpris` `emblem_dock` `device_upower` `sounds_gst` `spoken_spd` `location_geoclue` `identity_polkit` `formats_icu` `images_pixbuf` `pads_evdev` `around_avahi` | `core/`、`ui_gtk` 和 `bindings/linux`；和 `ui_gtk` 一样只在 Linux 上编译，用 `scripts/linux_ui.py` |
| `hosts/android/` | `clipboard_android` `file_panel_android` `notices_android` `outward_android` `playing_android` `device_android` `http_android` `sounds_android` `spoken_android` `location_android` `identity_android` `formats_android` `images_android` `pads_android` `around_android` `lasting_android` `permissions_android` `guest_android` | `core/`、`ui_android` 和 `bindings/android`；只为安卓编译，用 `scripts/android.py` |
| `apps/` `e2e/` `probes/` | 应用、能自动跑并且有对错的程序、拿来看和拿来量的程序；每个应用怎么摆、谁能依赖谁，见 `apps/README.md`，用 `scripts/places.py check` 查。`apps/gallery/app` 只许依赖 `core/`、纯界面的 `ui/` 和 `updates` | 全部 |
| `apps/errands/` | 带服务器的应用的例子，没有界面：`api`（`errands`，接口）、`cmd/server`（`errands_server`）、`cmd/ask`（`errands_ask`，调用它的一方），见 `SERVERS.md`。应用的任何入口都不许依赖 `errands_server`，`verx check` 会查。`apps/errands/cmd/guest` 是同一个客户端在网页里，另用 `guest/` 和 `ui/` | `std`、Blood 自带的 `http`、`crossing`（接口）、`serving`（服务器）和彼此 |
| `apps/reader/` 的服务器 | `api`（`reader_api`：类型、接口 `News`、直接问 Hacker News 的 `Direct`、问自己服务器的 `FromServer`）、`server`（`reader_cache`：只取一次、留一阵、取不到给旧的）、`cmd/server`（`reader_server`）、`cmd/web`（`reader_web`，网页那一份，见 `SERVERS.md`）、`cmd/worker`（`reader_worker`，同一个服务器编成 Wasm，见 `GUEST_SERVERS.md`）。应用的入口只许用 `api` | Blood 自带的 `http` `sql` `config`，`routes` `cached` `serving` `serving_data` `database_sqlite`；`cmd/worker` 另用 `guest/` |
| `e2e/reader_hosts/` | Reader 的服务器作为程序和作为 Wasm，在各个宿主里答的是不是一样；是试验，别的包不依赖它 | `apps/reader` 的服务器、`core/`、`data/database_sqlite`、Blood 自带的 `http` `sql` |
| `e2e/hosts/app*` | 同一个业务实现编成原生程序（`hosts_trial_server`）和一份 Wasm（`hosts_trial_guest`，用 `guest_server`），在 Cloudflare 的 workerd、Node、Bun 里问同样的问题；是试验，别的包不依赖它 | `core/`、`guest/`、`data/database_sqlite`、Blood 自带的 `http` `sql` |
| `bindings/<平台>/` | 系统接口的绑定。现在有 `apple`、`linux`、`windows` 和 `android`（后三个不在 `workspace.blood` 里，见 `LINUX_API.md`、`WINDOWS_API.md`、`ANDROID_API.md`）；`android` 是生成的，`jni` 是手写的运行时；`gen/` 按同样的平台分目录 | `std` 和同平台的包 |

**规矩：**

- 要碰某个系统的绑定才能编译的包，放在 `hosts/<系统>/` 里；别的放在外面。
- 下层不依赖上层。每层能用哪些写在 `scripts/places.py` 的 `LAYERS`，`scripts/places.py check` 会查。
- 系统只从 `service` 进来。`hosts/` 以外的包连测试也不许依赖某个系统：用同一个包里那个测试用的层（`Platform.Fake`、`Clipboard.Memory` 等）。真的层在 `hosts/<系统>/` 里自己测一次，入口只管组装。
- 一个接口有几种实现时，都要做到的写成一份 `suite()`，每种各跑一遍（`data/blobs`、`data/cached` 是例子）。
- 目录名不重复上层说过的（`guest/vm`、`hosts/android/clipboard`），包名照旧完整（`guest_vm`、`clipboard_android`）：它在整个工作区里只能有一个，代码里也用它。

 `workspace.blood` 用通配（`"caps/*"`、`"hosts/apple/*"` 等；Blood 不支持 `bindings/*/*`，也不把没有 `package.blood` 的目录当错），新建包不用再登记；`apps/`、`e2e/`、`probes/` 里的要逐个写上（应用的各系统入口在自己的 `cmd/` 里）。

包之间按名字引用，不按路径；所以搬目录不用改包。`package.blood` 里不写 `batches`，它的路径从工作区的根写起。

## 放进别人的仓库

框架整个放在使用者仓库的 `framework/` 里，它的包写成 `"framework/ui/*"` 这样的成员。要写哪些、要给什么权限、最少要哪一版 `verx`，都在根目录的 `framework.json`；加了新的一层目录，那里也要加。
`scripts/newcomer.py` 照一个新用户的样子走一遍：新仓库、新应用、检查、测试、构建。`apps/` 里的应用证明不了这件事，它们是我们自己工作区的成员。

**只要一个纯 Blood 的包时，**纯 Blood 的包打一个 Git tag 即可，别人用 `github:owner/repo@tag` 加 `--path` 指向子目录。前提是每个包只依赖上表允许的包。

**绑定不能这样引用。** 2026-12-23 实测，Blood 0.0.19 不允许外部包使用 `std.Unsafe`，写授权也不行，我们的绑定因此编译不过。能用的办法是把绑定放进使用者自己的工作区（复制或 Git submodule），并在 `workspace.blood` 里登记：`members: ["app", "vendor/apple/*"]`。这样只需写 `allow_ffi: true`，已编译并运行通过。依赖绑定的包（如 `ui_appkit`）也一样。

**包名会冲突。** Blood 自带 `ui` 和 `motion` 两个包。实测：一个工作区里有我们的 `ui` 时，再依赖 Blood 的 `ui`，`blood pkg lock` 会以 `package "ui" is claimed by both` 拒绝。我们自己不依赖它们，所以现在没有影响；但以后别人不能同时用我们的 `ui` 和 Blood 的 `ui`。动画包因此叫 `ui_motion`。`ui` 不改名，接受这个限制。
