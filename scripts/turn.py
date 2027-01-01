#!/usr/bin/env python3
"""Runs a heavy command once there is memory for it, among all checkouts of this repository on this machine.

    scripts/turn.py blood test ui/kit --all-reaching --timeout=180
    scripts/turn.py --who      what runs now, and what each may take

Memory is what runs out: a test of ours takes 3 to 18 GB, though few of the processors. When it does the machine swaps, everything
takes many times as long, and tests fail for want of time. So the peak of each command is remembered, and one begins only when it
fits beside those that run already; one of its kind that never ran counts as {UNKNOWN} GB,
or {FEW} with -k. Alone, any may run. What is small goes past what is large for some minutes, and a check past all builds and tests that have
not waited for a quarter of an hour.
A command that runs within a turn does not wait. A turn ends with its command, also when that is killed.
"""
import contextlib, fcntl, json, os, resource, signal, subprocess, sys, time

HELD = "BLOOD_OBJC_TURN"
# Set to land in main, or by who runs the tests for all: goes before all that wait, as all of them wait for it.
FIRST = "BLOOD_OBJC_LANDS"
# The checkout where the tests of main are run for all.
ROUND = "round"
UNKNOWN = 7.0
FEW = 5.0
# Seconds after which nobody goes past one that waits.
PATIENCE = 180.0
# And after which it is no longer behind the checks and the tests that are run for all: those come without end.
ENOUGH = 900.0
# What the system and the apps of the user need stays free.
LEFT = 7.0


def spare():
    """In the child, before it begins: it can start no more processes once the user has three quarters of those allowed. A test that started itself again and again once took them all,
    and then nobody could start anything, not even what ends it."""
    most = resource.getrlimit(resource.RLIMIT_NPROC)
    top = most[1] if most[1] != resource.RLIM_INFINITY else most[0]
    if top != resource.RLIM_INFINITY:
        few = top * 3 // 4
        resource.setrlimit(resource.RLIMIT_NPROC, (few, few))


def folder() -> str:
    here = os.path.dirname(os.path.abspath(__file__))
    common = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], cwd=here, capture_output=True, text=True, check=True).stdout.strip()
    os.makedirs(os.path.join(common, "turns"), exist_ok=True)
    return os.path.join(common, "turns")


@contextlib.contextmanager
def book(at: str):
    """What runs and waits, and what each kind took, for one process at a time."""
    with open(os.path.join(at, "book.json"), "a+") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        f.seek(0)
        try:
            b = json.loads(f.read() or "{}")
        except ValueError:
            b = {}
        b.setdefault("runs", [])
        b.setdefault("waits", [])
        b.setdefault("took", {})
        for k in ("runs", "waits"):
            b[k] = [r for r in b[k] if alive(r)]
        yield b
        f.seek(0)
        f.truncate(0)
        f.write(json.dumps(b, ensure_ascii=False, indent=1))


def started(pid: int) -> str:
    return subprocess.run(["ps", "-o", "lstart=", "-p", str(pid)], capture_output=True, text=True).stdout.strip()


def alive(r: dict) -> bool:
    # The number of a process that is gone may be given to another one.
    return started(r["pid"]) == r["since"]


def room() -> float:
    if sys.platform == "darwin":
        whole = int(subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True).stdout)
    else:
        whole = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    return whole / 2**30 - LEFT


def line(r: dict) -> str:
    return f"{r['gb']:.0f} GB  {r['what']}  ({r['where']}, {r['at']})"


def kind(args: list) -> str:
    """What is alike in what it takes: of a test the package, and whether only some of it runs, but not which."""
    out, skip = [], False
    for a in [os.path.basename(args[0])] + args[1:]:
        if skip:
            skip = False
        elif a in ("-k", "--seeds", "--slowest", "--tag", "-o"):
            skip = True
        elif not a.startswith(("--timeout", "--show-output", "--no-color", "--loud")):
            out.append(a)
    return " ".join(out + (["-k"] if "-k" in args else []))[:200]


def guess(took: dict, what: str, few: bool) -> float:
    """What it took before, or else the most that one took that begins as this does: the same command for the same package."""
    if what in took:
        return took[what]
    alike = [gb for k, gb in took.items() if k.split(" ")[:3] == what.split(" ")[:3] and k.endswith(" -k") == few]
    return max(alike) if alike else FEW if few else UNKNOWN


def checks(args: list) -> bool:
    return any(os.path.basename(a) in ("blood", "near.py") and "check" in args[i + 1:i + 4] for i, a in enumerate(args))


def rank(args: list) -> int:
    """Whose turn comes first: what lands in main, then checks, which everybody waits for all day, then the tests that are run for all, then the rest."""
    if os.environ.get(FIRST):
        return 0
    return 1 if checks(args) else 1.5 if os.path.basename(os.getcwd()) == ROUND else 2


def before(w: dict) -> tuple:
    """In which order they wait."""
    came = w.get("from", 0)
    return (min(w.get("rank", 2), 0.5) if time.time() - came > ENOUGH else w.get("rank", 2), came)


def main() -> int:
    args = sys.argv[1:]
    if not args or args[0] in ("-h", "--help"):
        print(__doc__.strip().replace("{UNKNOWN}", f"{UNKNOWN:.0f}").replace("{FEW}", f"{FEW:.0f}"))
        return 0 if args else 2
    if os.environ.get(HELD) and args[0] != "--who":
        return subprocess.call(args)
    at = folder()
    if args[0] == "--who":
        with book(at) as b:
            print("\n".join([f"runs   {line(r)}" for r in b["runs"]] + [f"waits  {line(r)}" for r in b["waits"]]) or "nothing runs")
        return 0
    me = {"pid": os.getpid(), "since": started(os.getpid()), "what": kind(args), "where": os.path.basename(os.getcwd()), "at": time.strftime("%H:%M:%S"), "from": time.time(), "rank": rank(args)}
    began, told = time.monotonic(), False
    while True:
        with book(at) as b:
            me["gb"] = guess(b["took"], me["what"], "-k" in args)
            if not any(w["pid"] == me["pid"] for w in b["waits"]):
                b["waits"].append(me)
            b["waits"].sort(key=before)
            # What is small may go past what is large, but not for ever.
            i = next(i for i, w in enumerate(b["waits"]) if w["pid"] == me["pid"])
            first = i == 0 or not b["runs"] or all(time.time() - w.get("from", 0) < PATIENCE for w in b["waits"][:i])
            if first and (not b["runs"] or sum(r["gb"] for r in b["runs"]) + me["gb"] <= room()):
                b["waits"].pop(i)
                b["runs"].append(me)
                break
            beside = [line(r) for r in b["runs"]] or ["one that came before"]
        if not told:
            print("turn: waiting for " + "; ".join(beside), file=sys.stderr, flush=True)
            told = True
        time.sleep(1)
    if told:
        print(f"turn: waited {time.monotonic() - began:.0f} s", file=sys.stderr, flush=True)
    # A check takes all processors that there are, and waits for nobody's clock. The tests beside it do.
    child = subprocess.Popen((['nice', '-n', '10'] if checks(args) else []) + args, env=dict(os.environ, **{HELD: "1"}), preexec_fn=spare)
    for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(s, lambda n, _: child.send_signal(n))
    code = child.wait()
    peak = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / (2**30 if sys.platform == "darwin" else 2**20)
    with book(at) as b:
        b["runs"] = [r for r in b["runs"] if r["pid"] != me["pid"]]
        # What was left to do differs each time: the highest counts, and fades.
        if code >= 0:
            b["took"][me["what"]] = round(max(peak, b["took"].get(me["what"], 0) * 0.9), 1)
    return code if code >= 0 else 128 - code


if __name__ == "__main__":
    try:
        sys.exit(main())
    except FileNotFoundError as e:
        sys.exit(f"turn: {e}")
