# 分包约定

2026-12-23。沿用 MBT 的做法：**功能写一次，每个平台一个后端包。** 哪一层能依赖哪一层见 `LAYERS.md`。

## MBT 是怎么分的

| 领域 | 中立部分 | 测试后端 | 苹果 | Web |
|---|---|---|---|---|
| 动画 | `MotionCore` `MotionCurve` `MotionLower` `MotionUi`（`Backend` 接口） | `SamplerBackend` | `MotionCa`（Core Animation） | `MotionWaapi`（Web Animations） |
| 动画接进 UI | `HostMotionCommon` | `HostMotionSampler` | `HostMotionAppKit` `HostMotionUIKit` | `HostMotionDom` |
| 视图 | `HostDriverCore` | `HostTesting` | `HostAppKit` `HostUIKit`，共用 `HostAppleCg` | `HostDom` |
| 系统能力 | `caps`：每种能力一个包 | 每个包自带内存版 | `CapsMacos` `CapsIos`，共用 `CapsApple` | `CapsWeb` |

颜色、Tailwind、布局、对账器没有平台部分。

## 规则

1. **中立包**：`caps: []`，没有 `ffi`，不依赖任何绑定。只产出数据，例如颜色、阴影、曲线，不出现 `CALayer` 或 CSS 属性名。生成 CSS 本身就是功能的包除外（`tailwind`、`ui_core` 的 `web_css`）。
2. **接口是 `service`**，和中立部分放在一起。必须和别的操作按顺序一起生效的，不另设接口，并进已有的那个。现成的例子是 `ui_host.Platform`。
3. **测试后端也放在中立包里**，例如 `Platform.Fake`。不开窗口就能测完全部逻辑。
4. **后端包是实现该接口的 `layer`**，每种系统技术一个包，命名为 `<中立包>_<技术>`。按技术命名，不按系统：Core Animation 在 macOS 和 iOS 上通用，所以是 `ui_motion_ca`，而且它不能引用 AppKit。只有某个系统才有的，才用系统名。
5. **两个后端有相同的代码时**，再抽一个共用包（如 `caps_apple`），不预先建。
6. **依赖只有一个方向**：后端 → 中立包。中立包和 DSL 都不知道有哪些后端；后端不依赖 DSL。只有应用入口用 `provide` 选定后端。例外：同一技术的后端可以互相依赖，例如 `ui_appkit` 直接用 `ui_motion_ca`，因为 AppKit 上没有第二种选择。
7. **接口传意图，不传做法。** 传“这条弹簧，从 A 到 B”，不传关键帧：Core Animation 能直接播弹簧，Web 要换成 `linear()`，测试后端要逐帧计算。先展开成关键帧，后端就没有选择了。
8. **后端做不到的要写下来。** 每个接口一张支持情况表，新增操作时同时更新。MBT 的例子是 `platform-gaps.md`。

## 现在和以后的包

斜体是还没有的。Web 一栏的后端多数是 TypeScript（`hosts/web/ui/src`），不是 Blood 的 `layer`：应用编成 Wasm，这些接口跨过边界由页面来答，见 `hosts/web/README.md`。

| 中立包 | 接口 | 测试后端 | 苹果 | Web |
|---|---|---|---|---|
| `ui_host` | `Platform` | `Platform.Fake` | `ui_appkit` | `dom.ts`、`element.ts`，类名由 `web_kit` 变成 CSS |
| `ui_host` 的 `macos` 等命名空间（系统控件的词汇） | `Platform` 的操作；写法在每个系统自己的包里：`ui_macos`、`ui_gnome`、`ui_ios`、`ui_windows`；安卓没有这样的系统控件，`ui_material` 是用 `ui` 画的，只有波纹来自系统 | `Platform.Fake` | `ui_appkit` | 没有：Web 用 `ui_kit` 和 `ui` 的基础输入 |
| `ui_motion` | 不单独设接口：*播放和退出是 `Platform` 的操作，和布局放在同一批* | `Sampler` 逐帧计算 | *`ui_motion_ca`* | `moves.ts`、`shares.ts`，其余是 CSS |
| `ui_host` 的 `embedded`（网页、影片） | `Platform` 的操作 | `Platform.Fake` | `ui_web_wk`、`ui_film_av`，由 `ui_appkit` 接进来 | `<iframe>`、`<video>` |
| `ui_host` 的 `Drawing`（画布） | `Platform` 的操作，读回像素用 `Platform.render` | `Platform.Fake` 记录下来比对；各后端用 `canvas_trial` 看像素 | `ui_paint_ca` | `drawing.ts` |
| `wgsl` | 没有接口：派生时生成 WGSL 并检查，只产出 `webgpu` 的数据 | 不需要 | 同一份 | 同一份 |
| `webgpu` | `Gpu`；画进界面用 `ui_webgpu.Painted`，它包在 `Platform` 外面 | `Gpu.Fake` | `webgpu_bgpu`（也用于其他系统） | `gpu.ts` |
| 系统能力，见 `SYSTEM_SERVICES.md` | 每种能力一个 | 内存版，在中立包里 | `caps/<中立包>_<技术>` | `answers.ts`、`given.ts`、`store.ts`、`notices.ts`；还没接的见 `hosts/web/README.md` |

样式有一处不同：Web 直接用 `tailwind` 输出的 CSS，不需要 `fabric` 算出的原生样式。苹果后端用 `fabric` 的结果。

## 新建一个包

1. 选目录：按 [LAYERS.md](LAYERS.md) 的“目录”放进它那一层；能运行的放 `apps/`、`e2e/` 或 `probes/`。
2. 写 `package.blood`：首行说明它做什么。**不写 `batches`**：里面的路径从工作区的根写起，框架放进别人的仓库就不对了；不写时 `*_tests.blood` 自己就是测试。中立包写明 `caps: []`。照抄 `ui/engine/colors/package.blood` 即可。
3. 工作区用通配登记，不用改 `workspace.blood`（`caps/` 有第一个包时加上 `"caps/*"`）。
4. 包名不能和 Blood 自带的重名，例如 `ui`、`motion`。
5. `blood check`、`blood test`、`blood lint` 通过后再提交，`git add` 写明路径。

## 中立包真的中立吗

2026-12-23 实测：用一个小程序依赖 `core/` 的九个包和 `ui_host`，编译到 `wasm32-unknown-unknown`，并在 Node 里运行。产物 782 KB，不需要宿主提供任何函数，结果正确。真正调用到的是类名解析、原生样式、弹簧、`AnimArena` 和 `Platform.Fake`；其余的包只验证了能一起编译和链接。

编译需要 `wasm-ld`，本机用的是 Rust 工具链自带的：

```sh
BLOOD_WASM_LD=<wasm-ld 的路径> blood build <包> --target wasm32-unknown-unknown --emit cdylib -o out.wasm
```