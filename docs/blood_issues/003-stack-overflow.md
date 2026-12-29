# 003 一个函数里 `provide` 很多层、下面的集合又大时，编译器栈溢出

- 类别：结果错或崩溃
- 见过的版本：0.0.25（只用旧的代码）
- 0.0.25：还在

## 现象

`blood check` 自己崩溃，退出码 246，用了 5.2 到 5.4 GB 内存：

```
blood crash: SIGBUS (signal 10) addr=… (possible stack overflow)
```

工作线程的栈固定 8 MB，`ulimit -s` 管不到。

## 最小的例子

**没有做小。** 试过 2900 个服务配 40 层，也试过 80 个套在一起的 `provide`，都通过。看得到它的是本仓库的旧代码：提交 `1a9b5275` 的前一个，那时苹果绑定还是每个类一个服务。

```sh
git worktree add .scratch/old 1a9b5275^
# 两个 workspace.blood 里的 toolchain 改成 "0.0.25"，package.lock 换成现在的
cd .scratch/old && python3 ../../scripts/turn.py blood check apps/gallery/cmd/macos
```

在 0.0.25 上这样跑过，约 14 秒后崩溃。把 `main` 的内容换成简单的就通过。

## 应该怎样

应该通过，或者说出哪里太深。`ui/engine/fabric` 等同样大的包都没事。

## 我们怎么办

苹果绑定的服务改成按类名首字母分（`gen/apple/bindgen/writer.blood` 的 `sys_of`）以后，`apps/gallery/cmd/macos` 能检查了。这样改本来是为了省时间。Windows、Linux、安卓的服务还是一个类一个。
