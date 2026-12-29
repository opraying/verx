"""A bundle of 1600 services, all of them called. The program that was refused had about 1445."""
import sys

N = 1600
out = ["namespace c"]
out += ['extern service S%d { fn size(a: i32) -> i32 = "abs" }' % i for i in range(N)]
out += ["bundle All = { %s }" % ", ".join("S%d" % i for i in range(N))]
out += ["fn w%d(a: i32) -> i32 needs { All } { S%d.size(a) }" % (i, i) for i in range(N)]
for i in range(0, N, 20):
    out += ["fn g%d() -> i32 needs { All } {" % i, "    let n = 0i32"] + ["    n += w%d(-1)" % k for k in range(i, i + 20)] + ["    n", "}"]
out += ["fn go() -> i32 needs { All } {", "    let n = 0i32"] + ["    n += g%d()" % i for i in range(0, N, 20)] + ["    n", "}"]
out += ['test "all" { provide { All } { assert go() == %d } }' % N]
with open(sys.argv[1] + "/c.blood", "w") as f:
    f.write("\n".join(out) + "\n")
