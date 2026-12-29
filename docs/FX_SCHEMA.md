# `fx.schema`：数据的描述、读取、检查和写出

包 `fx` 是照 Effect 移植的常用标准库，总说明见 `FX.md`。`schema` 是第一个模块，在 `fx/schema/`。对照的是 Effect 4 的 `packages/effect/src/Schema.ts`。

## 用法

```blood
@derive(fx.schema.Schema, fx.schema.Model)
@fx.schema.Schema(rename_all: "camelCase")
pub struct User {
    @fx.schema.Schema(generated: true) id: i64,
    @fx.schema.Schema(min_length: 2, title: "姓名") full_name: str,
    mail: Option<str>,
    role: str = "guest",
}

let u = fx.schema.from_json<User>(text)?          // 读，失败时 SchemaError 说明哪里不对
let s = fx.schema.to_json(u)?                     // 写，按同样的规则检查
let j = fx.schema.json_schema<User>()?            // JSON Schema，给 AI 工具用 openai_schema<User>()
let n = fx.schema.from_json<User.Insert>(text)?   // Model 生成的插入形式，没有 id
```

## 两层

- **类型**：`trait Schema`，由 `@derive` 写出代码，不经过解释。平时用这一层。
- **数据**：`Doc`，描述本身就是值，可以在运行时拼出来（`Doc.struct([.key("a", .string())])`）、改（`pick`、`partial`、`extend`、`flip`）、存成 JSON 再读回，也能直接拿来读写数据。`of<T>()` 从类型得到它。

两层用同一套规则和错误文字。规则的 id、参数和文字与 Effect 相同。

## 自己的规则和转换

| 要做的 | 写法 |
|---|---|
| 固定的限制 | 属性 `min`、`max`、`above`、`below`、`min_length`、`max_length` |
| 库里的其他规则 | `rules: f`，`fn f(mut r: fx.schema.Rules) { r.trimmed(); r.pattern(SKU) }`。会出现在 JSON Schema 里 |
| 日期、大整数、十进制小数的上下限 | `rules: f`，里面写 `r.use(Check.within(FIRST_DAY, LAST_DAY))`，还有 `above`、`at_least`、`below`、`at_most`。能存储，不会出现在 JSON Schema 里 |
| 用 Blood 写的判断 | `check: f`，`fn f(x: T, mut cx: fx.schema.Cx)`。任何有大小顺序的类型都能用 `cx.at_least(x, 下限)`。不能存储，也不会出现在 JSON Schema 里 |
| 换一种写出的形式 | `wire: f`，`fn f() -> fx.schema.Link from {}`，例如数字写成字符串 |
| 完全自己来 | 手写 `impl fx.schema.Schema for T` |

以上除手写外，字段和整个类型都能用。

规则可以有自己的说明：`Check.min_length(8).annotate(description: "够长才安全")`，在 `Rules` 里写 `r.annotate({ => Note { .. } })`。它写进 JSON Schema 里这条规则的旁边；和 schema 自己的说明重名时，放进 `allOf`。

## 键由 schema 决定的对象

```blood
hours: Map<Weekday, u64>                          // {"Mon": 8}，键是枚举的名字
sold: Map<i64, u64>                               // {"1": 8}，数字写成文字
Doc.record_by(.string([.starts_with("x-")]), .number())?          // 只要 x- 开头的键
Doc.struct([.key("id", .int())]).and_keys(.int(), .string())?     // 固定的键之外，再加一类
```

- **`Map<K, V>`** 写成 JSON 对象。`K` 可以是任何写成文字、数字或固定值的类型。`Entries<K, V>` 还是写成一对一对的列表，用于其他类型的键。
- **规则用来挑选键**：不符合的键当作不认识的键，默认忽略，`excess: .Error` 时报错。带转换的键先按数据里的写法挑选，再转换；转换后重复时，后面的有效。固定的键不会被覆盖。
- **一组固定的名字**（`literals`）在 `record_by` 里全部必填，与 Effect 相同；`Map` 可以缺少其中几个。
- **JSON Schema**：能用一个模式准确表示的键写成 `patternProperties`。不能的，`excess: .Error` 时写成 `propertyNames`，否则不写限制。

## 元组和模板

- `Doc.tuple_with_rest([.string()], .number(), [.boolean()])`：剩余部分之后还可以有元素。
- `.annotate_here(..)`：只说明这个位置，例如元组的一个元素，不改 schema 自己的说明。
- `Doc.template` 的各部分可以带任何规则。模式表示不了的规则在读写时照样检查，但 JSON Schema 里没有。

## 多个 schema、文字里的 JSON、自己的注解

```blood
let all = fx.schema.Docs {}
let ask = all.add<Ask>()                          // 编号，类型用 add，拼出来的 Doc 用 put
let answer = all.add<Answer>()
let made = all.to_json_schemas(fx.schema.JsonSchemaOptions { dialect: .OpenApi31, extra: ["x-*"] })?
made.schemas[ask]                                 // {"$ref": "#/components/schemas/Ask"}
made.definitions                                  // 每个有名字的类型只写一次
```

- **`Docs`** 是共用定义的一组 schema，用于一套接口或一种协议。`from_json_schemas` 读进来，`to_json`/`from_json` 存取，`at(i)` 取出其中一个。没有被引用的定义不会读。
- **哪些 schema 成为共用的定义**由 `JsonSchemaOptions.reference` 决定。函数收到名字、种类和使用次数，返回定义的名字，或 `.None` 表示写在原处。包含自己的 schema 总是成为定义。
- **文字里的 JSON**（`Step.from_json_string()`）导出为 `contentMediaType: "application/json"` 加 `contentSchema`。里面的类型叫 `User` 时，这段文字叫 `UserEncoded`。draft-07 也写出这两项，OpenAPI 3.0 没有它们，所以不写。
- **`Note.extra`** 放其他注解。`readOnly`、`writeOnly`、`contentEncoding`、`contentMediaType`、`contentSchema` 总是读写；其他的只在 `extra` 选项点名时读写，写全名或 `x-*` 这样的开头。JSON Schema 自己的关键字不能这样写出去。
- **`ImportOptions.on_enter`** 在读每个 schema 之前改它或拒绝它，每个只问一次，先外后里。例如给没说明的对象补上 `additionalProperties: false`。

## 和 Effect 的差别

- **读写都不等待。** Blood 的 trait 不能带 `needs`。要查数据库的判断，在读完之后做。
- **一个函数代替一组。** Effect 的 `decodeSync`、`decodeOption`、`decodePromise` 等只有返回方式不同，这里就是 `decode` 加 `fails`。
- **没有的问题：** `undefined`、symbol、可变与只读的键、原型。
- **整数** 是 `i64`/`u64` 的范围，不是 JavaScript 的安全整数；`5.0` 和 `1e3` 也算整数。
- **`f64`** 写出 NaN 或无穷大时报错。需要它们时用 `AnyF64`，像 Effect 一样写成文字。
- **`Option`** 是值或 null。`Option` 里还有 `Option` 时用 `TaggedOption`，写成 `{"_tag":"Some","value":..}`。
- **null** 上不执行规则。
- **字符串长度** 按 UTF-16 计数，JSON Schema 按字符计数，所以 `min_length: 2` 导出成 `minLength: 1`，免得误拒合法的文字。Effect 也是这样。

## 密文

`Redacted<T>` 的值不会出现在错误信息里，也不会作为示例或默认值进入 JSON Schema 和存储。`Redacted.make(x, label: "password")` 的标签只用于显示（`<redacted:password>`），不会写出。例外：补丁（`diff`）必须带上改动后的新值；列表中间增删时，挪了位置的密文也可能写进补丁。

## 和原版对照

2026-12-24，按 Effect 自己的 schema 测试逐条归类。

| | 个数 |
|---|---|
| 已移植 | 925 |
| 已被这里别的测试覆盖 | 672 |
| 适用但还没有 | 15 |
| 不适用（编译器、JIT、`undefined`、异步等） | 766 |

适用的 1612 条里，有 1597 条做到，约 99%。归类先按标题自动匹配，再人工调整，没有逐条读完测试内容，所以“已覆盖”里可能还有少数归错。编译器、JIT、AOT、HMR 和代码生成的测试文件没有计入。

还没有的 15 条都是 Graph 的读写：标准库和 `fx` 都没有图这种类型，要先有它。

现成类型的范围：

- **命名时区**：只检查写法和地区，不认识具体城市，也不知道偏移量。
- **密钥**：有 AES-GCM、ChaCha20-Poly1305、HMAC、Ed25519、X25519，读写原始 base64、JWK、PEM。没有 AES-CBC/CTR、KeyWrap、RSA 和 P 系列曲线，因为 `std.crypto` 没有。密钥不会出现在错误信息里，但内存用完不清零。
- **DNS**：12 种记录放在一个带标签的枚举里。

## Blood 的限制

- 递归的**泛型**类型（`Tree<T>` 里有 `Vec<Tree<T>>`）链接不过，`std.Json` 也一样。普通的递归类型没有问题。
- `Model` 和 `Partial` 不能用于整个结构带 `check` 的类型。
- 泛型类型的描述没有名字，每次用到都写在原处。

## 依赖

Blood 自带的 `regex`、`decimal`、`rational`、`semver`。它们记在 `package.lock`，第一次构建要联网取一次。
