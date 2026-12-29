# 026 泛型代码里，`Mutex` 的闭包一调用函数就被拒绝

- 类别：拒绝对的代码
- 见过的版本：0.0.22
- 0.0.25：没再见到

## 现象

只在注释里写着：“In generic code the compiler (0.0.22) refuses nearly every closure that calls a function there”。没有记下报错。例子在 0.0.23 和 0.0.25 上都通过。

## 最小的例子

`cases/026/c.blood`：

```blood
namespace c
struct Shelf<T: std.Portable> { m: std.sync.Shared<std.sync.Mutex<Vec<T>>> }
fn twice<T: std.Clone>(x: T) -> T { x.clone() }
fn grown<T>(mut v: Vec<T>) -> u64 { v.len() }
fn Shelf.put<T: std.Portable + std.Storable + std.Clone>(s: Shelf<T>, x: T) -> u64 { std.sync.Shared.with_mutex(s.m) { mut v => v.push(twice(x)); grown(mut v) } }
fn Shelf.get<T: std.Portable + std.Storable + std.Clone>(s: Shelf<T>, i: u64) -> Option<T> { std.sync.Shared.with_mutex(s.m) { mut v => if i < v.len() { .Some(twice(v[i])) } else { .None } } }
fn Shelf.close<T: std.Portable + std.Storable>(move s: Shelf<T>) { let Shelf { m } = move s; std.sync.Shared.release_mutex(move m) }
test "shelf" { let s = Shelf { m: std.sync.Shared.new_mutex<Vec<str>>([]) }; assert s.put("a") == 1; assert s.get(0) == .Some("a"); s.close() }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 026
```

它跑的是 `blood test`。

## 应该怎样

应该通过。

## 我们怎么办

泛型的包用 `fx/lock`。可以试着换回 `std.sync.Mutex`，没有在真的代码里试。它们在任务被取消时的做法不同，换之前要看清楚。
