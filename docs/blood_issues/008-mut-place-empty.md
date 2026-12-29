# 008 `mut_place_empty` 指在一行没有错的代码上

- 类别：报错不对或误导
- 见过的版本：0.0.22、0.0.23、0.0.25
- 0.0.25：还在

## 现象

```
[access] rejected mut_place_empty: a `mut` argument names an empty or missing place: pass a place that holds a value (a local, a field, `v[i]`), and fill it first (c:c.f) at c.blood:6:5
```

指的是 `out.push("end")`。错的其实是上一行：它把只读参数里元组的一个字段移进了列表。没有元组（`items[i]`）时说得对：`moved_read_param`，位置也对。

## 最小的例子

`cases/008/c.blood`：

```blood
namespace c

fn f(mut out: Vec<str>, items: Vec<(i64, str)>) {
    // Wrong is this line: it moves a text out of what is only read.
    for i in 0u64..2 { let l: Vec<str> = [items[i].1] }
    out.push("end")
}
```

## 怎么跑

```sh
scripts/blood_issues.py --show 008
```

它跑的是 `blood check`。

## 应该怎样

拒绝是对的（第 1 条：不能从只读的参数里移走），但应该在第 5 行说 `moved_read_param`。

## 我们怎么办

给那个字段写 `.clone()`，或用 `push_bytes` 接上去，见 `verx_guest` 的测试。看到这句话，就往前找从参数里取出来的字段。
