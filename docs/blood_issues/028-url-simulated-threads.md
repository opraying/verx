# 028 `std.url` 不能在模拟线程的测试里用

- 类别：检查通过，编译或测试拒绝
- 见过的版本：0.0.22
- 0.0.25：没再见到

## 现象

只在注释里写着：“`std.url`, which can't run in a test on simulated threads (0.0.22)”。没有记下报错。0.0.23 和 0.0.25 都通过，`--engine vm` 也通过。

## 最小的例子

`cases/028/c.blood`：

```blood
namespace c
fn name(s: str) -> str { let out = ""; std.url.encode_component(mut out, s); out }
fn go() -> str needs { std.tasks.Tasks } { scope { let a = fork { let _ = try std.tasks.sleep(std.time.millis(5)); name("a/b") }; std.tasks.Task.join_ok(move a) } }
test "simulated" { provide { std.tasks.SimClock, std.tasks.Tasks = std.tasks.Tasks.Deterministic } { assert go() == "a%2Fb" } }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 028
```

它跑的是 `blood test`、`blood test --engine vm`。

## 应该怎样

应该通过，它只算字符串。

## 我们怎么办

`fx/persist/persist.blood` 和 `fx/jobs/jobs.blood` 自己换掉 `%` 和 `/`。在 0.0.25 上把 `jobs` 改用 `std.url.encode_component`，`blood test fx -k jobs` 16 条通过；`persist` 没有试。**改了名字就变了**：已经存下的文件会找不到，所以不值得改。
