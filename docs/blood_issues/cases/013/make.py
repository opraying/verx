"""4000 functions with a type that is not there: 500 take about a second, 2000 seventeen."""
import sys

with open(sys.argv[1] + "/c.blood", "w") as f:
    f.write("namespace c\n" + "".join("pub fn f%d(a: Nowhere) -> i64 { %d }\n" % (i, i) for i in range(4000)))
