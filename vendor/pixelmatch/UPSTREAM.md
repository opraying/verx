# pixelmatch，取自别处

`https://github.com/mizchi/blood_libs`，提交 `f2451baa645f1622834b5a1f08140c262d58a78f`，`pkgs/pixelmatch`，MIT，见 `LICENSE`。
算法来自 `mapbox/pixelmatch`：按人眼的感觉比颜色，也认得抗锯齿的边。

`.blood` 文件一个字没改。没有取 `README.md` 和命令行（它只读裸的 RGBA）。`package.blood` 是我们写的，分成正文和测试两批。

放在这里而不是下载：只有五个文件，编译器换版本时要能马上改。

只有 `toolchain/picture_diff` 用它。
