# 022 `const X: [u8] = b"…"`：`view_escapes`

- 类别：拒绝对的代码
- 见过的版本：0.0.22
- 0.0.25：没再见到

## 现象

记录里只有这一句，原来被拒绝的写法没有找到。例子里把这样的常量传给函数、返回、复制，0.0.23 和 0.0.25 都通过。

## 最小的例子

`cases/022/c.blood`：

```blood
namespace c

const X: [u8] = b"abc"
fn size(a: [u8]) -> u64 { a.len() }
fn pick(n: u64) -> [u8] { if n == 0 { X } else { b"zz" } }
fn copy() -> Vec<u8> { X.to_vec() }

test "bytes" { let x = X; assert size(x) == 3 && pick(0) == b"abc" && copy().len() == 3 }
```

## 怎么跑

```sh
scripts/blood_issues.py --show 022
```

它跑的是 `blood test`。

## 应该怎样

应该通过。

## 我们怎么办

写成 `str` 常量，用时再转成字节，见 `signing/der.blood` 的 `oid`；或写成定长的 `[u8; n]`。可以试着改回，没有试。
