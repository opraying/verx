# 035 `assert` 比较列表、`Option` 或结构时，失败了不说两边是什么

- 类别：报错不对或误导
- 见过的版本：0.0.23、0.0.25
- 0.0.25：还在

## 现象

```
c.a list (depth 0, Direct) native
  fail cases=1: blood failure: assert failed in c:c.a list (c.blood:9)
```

数、`bool` 和 `str` 下面会有一行 `2 != 3`。`Vec`、切片、数组、元组、`Option` 和结构没有这一行，哪怕结构写了 `@derive(std.Show)`。`--engine vm` 也一样（试过 `Vec`）。

## 最小的例子

`cases/035/c.blood`，五条测试都是有意失败的：

```blood
namespace c

@derive(std.Eq, std.Show)
struct P { a: u64 }

/// Shows `2 != 3`.
test "a number" { let n = 2u64; assert n == 3 }
/// These say only that they failed.
test "a list" { let v: Vec<u64> = [1, 2]; assert v == [1, 3] }
test "an option" { let o: Option<u64> = .Some(6); assert o == .Some(7) }
test "a struct that can be shown" { let p = P { a: 8 }; assert p == P { a: 9 } }
/// What helps: shows `"[4]" != "[5]"`.
test "a list as text" { let v: Vec<u64> = [4]; assert "$v" == "[5]" }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 035
```

它跑的是 `blood test`。

## 应该怎样

`skills/blood/references/language.md` 说失败时会写出两边的值，写不出来的写 `<value not shown>`。这里两样都没有，而 `"$v"` 能写出来。

## 我们怎么办

比较文字：`assert "$v" == "[]"`，见 `caps/app_updates/app_updates_tests.blood`。
