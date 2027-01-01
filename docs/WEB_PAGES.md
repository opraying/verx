# 网页和应用互发消息

Mac、iPhone、iPad 上有（`ui_web_wk`）。没有的系统上用到 `u.talks` 会报告“web pages cannot talk with the app on this system yet”。装在别的应用里的应用（客体）不能和网页说话，在浏览器里也一样：网页照常显示，用到 `u.talks` 会报告一次，浏览器里写在控制台。

```blood
pub const TALK: ui_host.Talk<ToPage, FromPage> = ui_host.Talk.named("dev.example.map")

u.web_page(.Address("https://maps.example.com/embed"), "w-full h-80")
u.id("map")
u.talks(TALK, ["https://maps.example.com"])
if u.talked(TALK) is .Some(t) { msg = .Some(.Map(move t)) }

todo.tell("map", visit, TALK, .Show(place))    // visit 来自 Talked.Opened 或 Talked.Said
```

- 两个类型都写 `@derive(crossing.Wire)`。来源要完全相等：`https`，本机另许 `http://localhost` 和 `http://127.0.0.1`；应用自带的 `.Html` 写 `ui_host.OWN_PAGE`。写错一个，谁也不听。
- 框架里的不收，也不告诉应用。
- 每份网页是一个 `Visit`。换了页，包括重新载入同一页，旧的就作废：拿旧 `Visit` 发的不会到新页。要回答的，自己在消息里带编号。
- 一条最多 1 MiB；每页每秒 200 条、8 MiB，按平均算：前几秒没说的可以攒着，最多 10 秒的量，应用忙几秒也就不会关掉正常的网页。超了，或者 `open` 里的名字、编号和应用的对不上，这一页不再听，应用收到 `.Closed(原因)`；换一页再重新听。
- `u.talks` 要和网页一起写上。网页开着时才加上、换了 `TALK` 或拿掉它的来源，网页自己不知道，要重新载入才能再说话。
- 网页被别的页面盖住时计时器会变慢到约每秒一次，仍能和应用说话。没写 `u.talks` 的网页，在 iPhone 和 iPad 上被盖住后可能整个停下，回来时从原处接着走。
- 网页可能被攻破：它说的都当外人的话查，不要做“执行任意命令”这种消息。

## 应用自带的网页

写了 `ui_host.OWN_PAGE` 的 `.Html` 有自己的地址 `blood-page://app/`，没写的没有地址。

- 重新载入、前进、后退都和别的网页一样，每次载入是新的 `Visit`。应用只留最后一份：给过新的以后，后退到旧的那次，看到的是新的那份。
- 这个地址下没有别的东西：图片、样式、脚本要写在同一份里。页内的 `#…` 可以用，`?…` 不行。页里若放了别人的框架，它也能改 `#` 后面的字（WebKit 不等我们答应），所以那些字当外人的话查。
- 别的网页去不了那里，放不进框架，也不能靠转址；试了的由 `u.denied()` 告诉应用。它正往别处去、还没到时，自己用脚本后退到那里也会被拦；应用的后退不受影响。
- `localStorage` 是这个地址的，同一个应用里所有自带的网页共用。

## 网页那头

现在只有苹果的系统上有。用 `hosts/web/page/talk.ts`（没有发到 npm；打包后 3.6 KB，压缩后 1.5 KB）：

```ts
import { connect } from 'blood_page/talk.ts'     // 路径写在网页自己的 tsconfig.json 里，例子是 e2e/talk
import { KIND } from './kinds.gen.ts'

const app = connect(KIND, said => { … }, () => app.say({ is: 'Ready' }))
if (!app.here) { … }                             // 在普通浏览器里，或在框架里
app.say({ is: 'Picked', name: 'Soup', times: 1n })
```

- 第三个参数在应用每次把这一页当新的一页时叫：开头一次，用户用前进、后退回到这一页时再一次。应用那时不知道网页是什么样，在这里把现在的样子说一遍。
- `say` 回答 `'sent'`、`'no app'` 或 `'too long'`（写出的字节超过 1 MiB），这些都不抛错。`'sent'` 只是交出去了：应用没写这个来源、编号对不上、嫌说得太多不再听，网页都不会知道。要确定，就让应用回一句。
- 说得多快它不管，上限见上面。
- 应用说的按次序来，读不懂的写进控制台、丢掉。
- 一份网页只能 `connect` 一次。

### 类型

名字和类型的编号、两个类型的读写，照 `WEB_CONTROLS.md` 写一个 `types.blood`，由 `scripts/web.py types` 生成。`look` 放应用发来的类型，`said` 放网页发出的：

```blood
@derive(web_types.Told)
service Map { fn look(v: maps.ToPage); fn said(v: maps.FromPage) }
pub fn main() -> u8 needs { std.sys.Stdio } { web_types.print_talk(maps.TALK.name, maps.TALK.shape(), Map.lines()) }
```

### 路上的样子

自己写网页那头时才要看。路上只有文字：

1. 网页先编一个 `KEY`：16 到 64 个小写十六进制字符，每份网页都要新的随机数（`crypto.getRandomValues`）。
2. 先放好 `globalThis.bloodApp = { key: KEY, heard(text) {…} }`，再发 `open KIND KEY`。`KIND` 是 `名字#编号`，编号写成十进制。应用收到 `.Opened`。
3. 说话：`say KEY BASE64`。`BASE64` 是标准写法，带 `=`，内容是 `said` 写出的字节。
4. 应用说的到 `bloodApp.heard(text)`，`text` 是 base64，用 `look` 读。要很快返回。
5. 从前进、后退的缓存里回来时（`pageshow` 的 `persisted`），换一个新 `KEY`，从第 2 步重来，放在 `setTimeout(…, 0)` 里：`pageshow` 可能比“换页了”先到应用，马上发的 `open` 会跟着旧的一起作废。

苹果上发送是 `webkit.messageHandlers.blood.postMessage(文字)`。没有这个对象，就是不在应用里。
