# 把应用放进别人的网页

```html
<script type="module" src="https://app.example/blood_app.js"></script>
<blood-app at="/story/3" style="height: 600px"></blood-app>
```

一页可以放好几个，各走各的；同一个应用只下载一次。`blood_app.js` 由 `scripts/web.py build` 写在应用旁边。

| 属性 | 是什么 |
|---|---|
| `at` | 打开应用里的哪个地址，默认 `/`；改了它就走到那里 |
| `src` | 应用所在的文件夹，默认是脚本所在的那个 |
| `app` | Wasm 文件的名字，默认 `app.wasm` |
| `data` | 给应用的数据，写成 JSON，见下面「互传数据」 |

大小由网页的 CSS 定，没写高度时是 480 点。应用走到别处时，元素发出 `here` 事件，`detail` 是 `{ url, title }`。

## 应用下载完之前就看得到

应用有出网页的服务器（`cmd/server`，用 `ui_server`）时，元素自己去向它要写好的那一块，应用还在下载就先显示出来。什么都不用配。

网页也有服务器的话，可以更早：把那一块直接写进网页，不等任何脚本就看得到。

```js
const part = await fetch('https://app.example/story/3', { headers: { accept: 'application/vnd.blood.part; width=500; height=600' } })
html += `<blood-app at="/story/3" style="height: 600px">${part.ok ? await part.text() : ''}</blood-app>`
```

- `width`、`height` 是元素的大小，不写按 600 × 480 算。
- `at` 要和取的地址一样。
- 那一块最多等 0.3 秒的数据（`Options.hold_part`），没到的先是占位，由应用接着取。已经写进去的数据，应用不再取一次。
- 应用到之前按的、打的都记着，到了再补上。
- 要在浏览器读网页时就在里面。以后用 `innerHTML` 放进去的，浏览器不认，元素会自己再去要一次。
- 网页的内容安全策略（CSP）不许行内样式时，直接写进去的那一块没有样式，请让元素自己去要；不许行内脚本时，应用到之前按的不记，深色也要等脚本到了才对。

## 互传数据

```js
const app = document.querySelector('blood-app')
app.data = { reader: 'Ann' }                                  // 给应用，什么时候给都行
app.addEventListener('said', e => console.log(e.detail))      // 应用说的：{ story: 3, liked: 1 }
```

```blood
if u.from_page() is .Some(json) { msg = .Some(.Given(json)) }     // view 的最外层
match (try std.json.decode<Guest>(json)) { … }                // update：读不出来就当没给
todo.to_page(std.json.encode(Liked { story: 3, liked: 1 }))      // update
```

- 两边都是 JSON，各自最多约一百万个字符；太长的不送：`data` 报错，应用说的写在控制台。
- `data` 是当前的值，不是一串消息：同一刻给几次，应用只听到最后一次；和上次一样的不再告诉它。
- 每给一次，应用的整个界面重算一遍。不要跟着鼠标或滚动给。
- 网页给的什么都可能是，应用要当作不可信。服务器写那一块时不知道 `data`，应用到了才用上。
- 应用不在别人网页里（自己的网页、原生窗口）时，`todo.to_page` 什么也不做，`u.from_page()` 永远是空的。

## 互相不影响

- **样式**：应用在 shadow root 里。网页的规则进不来，继承来的颜色、字体、字距也在这里停住；应用的规则出不去。`vw`、`vh` 按元素的大小算，不是窗口的。`rem` 换成像素，不跟网页的根字号走，所以也不跟浏览器设置里的默认字号走。
  只有 `@property --tw-…` 要登记在网页上，浏览器不认 shadow root 里的；它们只说这些名字能装什么。
- **地址和标题**：网页的地址、标题、前进后退都不动。应用自己记着走过的路。
- **键盘**：按过应用以后，键才归它。点应用外面，它的弹出层就关。
- **拿走**：元素从网页上去掉，线程和监听都停；只是挪个位置，照常继续。

## 不在同一个网站时

应用的文件和接口都要回 `Access-Control-Allow-Origin`，不然浏览器不给。用 `ui_server` 的话，把那个网站写进 `Options.others`；文件放在别处时由那边加。应用请求 `/` 开头的地址时，去的是应用自己的网站，不是网页的。应用自带的图片也从应用的网站取；网页的服务器用内部名字向 `ui_server` 要这一块时，要写 `Options.address`（见 `docs/WEB_SERVER.md`）。
存下的东西归网页那个网站：同一个应用放在两个网站上，各存各的。

## 还没有的

- 按着 Command 点应用里的链接，新标签页打开的是网页那个网站的地址，不是应用的。
- 对话框只盖住应用自己那一块。
