# 008 `mut_place_empty` 指在一行没有错的代码上

- 类别：报错不对或误导
- 见过的版本：0.0.22、0.0.23、0.0.25
- 0.0.25：还在

## 现象

```
[access] rejected mut_place_empty: a `mut` argument names an empty or missing place: pass a place that holds a value (a local, a field, `v[i]`), and fill it first (c:c.f) at c.blood:7:5
```

错的其实是：循环里把只读参数的一个元素（或它的一部分）移走了。报错却说 `mut` 参数，指的是 `for` 那一行，或者循环后面第一行用到 `mut` 的代码；函数里一个 `mut` 也没有时照样这么说。

要紧的只有循环。移进列表、元组还是结构都一样，在不在闭包里也一样；去掉循环，它就说得对：`moved_read_param`，位置也对。以前这一页说是元组引起的，不对。

真的代码里离得很远：`let (a, on) = (all[i], i == at)` 写在两层闭包的循环里，报错指在循环前面最外面那个 `u.scroll` 上。

## 最小的例子

`cases/008/loop/c.blood`：

```blood
struct Row { id: str }

/// It moves a row out of what is only read. Nothing here is `mut`.
fn f(all: [Row]) {
    for i in 0..all.len { let t = [all[i]] }
}
```

`cases/008/once` 只差一个循环，报错是对的。

## 怎么跑

```sh
scripts/blood_issues.py --show 008
```

它在两个文件夹里各跑一次 `blood check`。

## 应该怎样

拒绝是对的（第 1 条：不能从只读的参数里移走），但应该在移走的那一行说 `moved_read_param`。

## 我们怎么办

看到这句话，不看它指的那一行，往前后的循环里找从只读的东西里取出来、又没有 `.clone()` 的元素。只是要读的话，写 `let a = all[i]`，不要和别的值一起放进元组，见 `apps/verx-website/app/examples.blood` 的 `icons`。
