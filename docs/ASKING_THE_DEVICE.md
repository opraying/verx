# 向设备要东西：没有成时怎么说，怎么取消

麦克风、文件、位置、密钥、通知、手柄、附近的设备……要不到时都答同一种东西：`core/trouble` 的 `Trouble { kind, why }`。
应用按 `kind` 决定做什么，把 `why` 给人看。`why` 每个系统写得不一样，**不要去解析它**。

## 应用里写的

```blood
match sounds.Microphone.now() {
    .Recording(at, level) => …
    .Not(t) => if t.worth_saying() { u.text(t.why, "text-red-600") }
    _ => {}
}
```

`worth_saying()` 只对 `Cancelled` 答否：人自己关掉的，不用再告诉他一遍。大多数应用写这一行就够。
马上就知道不行的操作直接失败，用 `?` 或 `catch` 接：

```blood
let panel = file_panel.FilePanels.choose(file_panel.Wanted {}) catch { t => return .Some(.Trouble(t)) }
```

## 五种，对用户是什么意思

| `kind` | 发生了什么 | 应用该做什么 |
|---|---|---|
| `Refused` | 用户、系统或管理设备的人不许 | 再问没有用。说明为什么需要，给一个去系统设置的按钮（`Permissions.open_settings`） |
| `Missing` | 这台设备或这个系统没有：没有麦克风、没有这种语言的声音、文件不在了 | 换一条路，或者不显示这个功能 |
| `Cancelled` | 用户没有回答就离开了 | 什么都不说，回到原来的样子 |
| `NotNow` | 现在不行：锁着、别人在用、没有窗口可以问、试错太多次 | 什么都没有丢，过一会儿再试。**不要当成“没有”**：读不到密钥不等于没登录 |
| `Failed` | 试了，出错了；或者要的东西本身不对 | 显示 `why`，让人再试一次 |

`permissions.Standing` 不是答复而是现状，所以另有几种；`standing.trouble()` 把它变成上面的一种，许可了或还没问过时是 `None`。
`Barred` 是设备被管理、或应用打包时没有写要问；`Missing` 是这个系统没有这一项。

## 停下：`end` 和 `stop`

- **`end`**：都不要了。任何时候都能调，调两次也行，之后不会再有答复。录了一半的文件会删掉，听写没说完的也不再送来。
- **`stop`**：到此为止，把已有的给我。只有录音（`Microphone.stop`，答录了几秒）和听写（`Ear.stop`，最后的话之后来一个 `Over(None)`）有。

离开页面时调 `end`。别的只有 `end`：面板、问主人是谁、位置、朗读、手柄。

## 哪里会答它

| 包 | 在哪里 |
|---|---|
| `file_panel` | `choose`、`save`、`place` 失败；`Answer.Not`；读文件是 `Unreadable { file, trouble }` |
| `sounds` | `State.Not`、`Take.Not` |
| `spoken` | `Aloud.Not`、`Heard.Over(Some(…))` |
| `location` | `Found.Not` |
| `identity` | `Answer.Not` |
| `notices` | `News.Not(编号, …)` |
| `around` | `look`、`stand`、`now` 失败；`Standing.Not` |
| `pads` | `shake` 失败 |
| `safe` | 每个操作都失败；锁着是 `NotNow` |
| `outward` | `share` 失败（没有东西、文件不在了、没有窗口、系统没有分享菜单）；`Handed.Not`，用户关掉菜单是 `Cancelled` |

`outward` 的其余操作、`clipboard`、`device`、`playing`、`emblem`、`formats`、`images`、`lasting` 和 `http` 没有改：它们只有成和不成，或者有自己的错误。
只有 Mac 有的 `sight`、`sound`、`preview`、`pictures`、`computer` 也还是自己的。

## 测试里造出每一种

每个包有一个 `Without(trouble)` 层，问了就这样答；`Identity.Always(方式, .Not(…))`、`Locator.Fixed(.Not(…))`、
`FilePanels.Scripted([.HasNone(…), .Meets(…)])`（开不了，和开了以后）也一样。`trouble.KINDS` 是全部五种：

```blood
for kind in trouble.KINDS {
    let t = kind.with("so it is")
    provide { sounds.Microphone.Without(t), location.Locator.Fixed(.Not(t)), … } { … }
}
```

例子是 `apps/gallery/abilities/trouble_tests.blood`：整页走一遍五种，`Cancelled` 时页面上一个字也没有。

## 写一层时

- 系统给的错误码在层里分成五种，分不清的是 `Failed`。Windows 用 `ui_winui.trouble_of`，文件用 `file_panel.trouble_of`。
- 用户关掉系统的窗口是 `trouble.cancelled()`，不要写成别的。
- 没有窗口可以问是 `NotNow`，不是 `Failed`。
