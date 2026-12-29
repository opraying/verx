# 按 Blood 的方式写

读 `blood-src` 里的编译器、标准库和 `pkg/ui` 后整理，只收我们用得上的。路径都相对 `blood-src/`。完整规则见 `docs/blood-style.md`、`docs/lexicon.md` 和 `blood guide <topic>`。

## 类型

**一种编号一个类型。** 编译器不传裸整数：`TyId`、`LocalId` 都是带私有字段的单字段结构（`compiler/ir/id.blood`、`compiler/ir/ty.blood`）。我们的节点号和 uid 现在是 `u32` 和 `u64`，应改成 `NodeId` 和 `Uid`。

```blood
@derive(Eq, Ord, std.Hash, Show, bind.Pack, Copy)
pub struct LocalId { priv raw: u32 }
```

**让错误状态写不出来。** 用 `enum Door { Open, Closed, Locked }`，不用两个 `bool`。阶段、模式、策略一律用枚举。

**数值范围写进类型。** `pub type Fps = u32 where self >= 1 && self <= 240`（`pkg/timeline/time.blood`）。字符串也能写规则，但编译器证明不了字面量是否满足，只能写 `Class(x)`，运行时检查。

**检查过的值换一个类型。** `Planned` 的字段是私有的，只能由做完全部检查的 `Planned.of` 得到（`compiler/cfg/cfg/validate.blood`）。拿到它的代码就不用再检查。

**必须收尾的东西用 `linear`。** `pkg/ui` 打开的容器是 `linear struct Group`，忘了 `end` 就编译不过（`pkg/ui/view.blood`）。日志的 `Span`、文件句柄、数据库事务也是。我们的定时器句柄、事件订阅、窗口句柄都适用。

**同一件事只写一次，其余派生。** `@derive(ui.Choice)` 给无字段的枚举生成个数、序号和标签（`pkg/ui/choice.blood`，90 行，用 `quote { … }` 拼代码）。分段控件、单选、下拉都可以直接收一个枚举。

## 模式匹配

```blood
if x is .Some(v) && v > 3 { … }                 // 一种情况用 is
let .Some(node) = find(uid) else { return }     // 不满足就离开
match (old, new) {                              // 两个值一起看，pkg/git/diff.blood
    (.None, .None) => {}
    (.Some(a), .None) => removed(a)
    (.None, .Some(b)) => added(b)
    (.Some(a), .Some(b)) => changed(a, b)
}
.Search { budget: .Seconds { secs } } => …      // 嵌套，compiler/drive/test_run/replay.blood
.Timing { delay, .. } | .Spring { delay, .. } => delay
```

- 自己的枚举逐个写全，不用 `_ =>`：以后加一种情况，编译器会指出每个要改的地方。
- 要拿走内容时写 `if move x is .Some(v)`，不要 `clone`。
- 没有区间和切片模式，用条件：`n if n <= 9 =>`。

## 所有权

- 参数默认借用；`mut` 可改，`move` 拿走。`.clone()` 总是写出来，读代码的人要看得见。
- 把字段整个取走用 `std.mem.take(mut p.locals)` 或 `std.mem.replace`，不复制再清空。
- 闭包只能直接写在调用里，不能存进变量或字段。能存的只有不带捕获的 `fn(A) -> B`。
- 没有 `dyn Trait`：用枚举或泛型。

## 效果

- 系统能力是 `service`，写进 `needs { … }`；失败写进 `fails { … }`。
- 实现叫 `服务.Live`、`服务.Memory`。`pkg/ui/desktop` 就是这个写法：一个 `Host` 服务，测试换成 `Host.Memory`，不碰系统。
- 纯计算不带 `needs`。时间作为参数传进来（`tick(now)`），测试就不需要等。

## 函数和名字

- DSL 的参数顺序：构建器、数据和选项、内容。
- **选项放进带默认值的结构，调用时直接写字段名：** `u.button("Save", kind: .Primary, disabled: true)`。已试过。
- `as_` 借看，`to_` 复制出新的，`into_` 拿走改造，`from_` 构造，`with_` 改一项后返回，`finish` 结束构建。`Options` 是单次调用的选择，`Config` 是长期设置。
- 不用缩写前缀，不建 `utils`；一个目录里三个以上 `x_*.blood` 就收进 `x/`。

## 编译时

`const` 可以运行普通函数，其中的 `assert` 失败就是编译错误。代码生成和查表都可以这样做。注意：试的时候 `blood check` 没有报这种错误，运行 `blood test` 才报。

## 测试

- 标题是一句话：`test "a new goal on the way goes on without a jump"`。
- 热路径用 `@budget(max_heap_allocs: 0)` 证明没有分配。
- 有状态的部分用 `pkg/verify` 的模型测试；数值部分用 `verify.property`。
