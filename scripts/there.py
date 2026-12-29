#!/usr/bin/env python3
"""Works on the machine with Windows, so that this one has less to do: its Windows, its Android emulator, and Linux in its WSL.

    scripts/there.py sync [--all]             sends what changed here to the same place there; --all looks at every file there too,
                                              for when something was changed there. It takes minutes
    scripts/there.py linux COMMAND…           the same, and runs the command there in Linux
    scripts/there.py windows COMMAND…         the same, and runs it in Windows
    scripts/there.py remove                   when a worktree is no longer needed: deletes what is there of it, with its caches
        --get PATH                            before the command: brings a file or folder back when it is done, from the same place there
        --no-sync                             before the command: runs it with what is there already

    scripts/there.py linux --get desk.png scripts/linux_ui.py run probes/tour/cmd/linux --picture desk.png

WINDOWS_SSH says how to reach the machine, as ssh has it: user@host. The folders there are as here: this one goes to
D:/Workspace/blood-objc, a worktree in .scratch/NAME to .scratch/NAME in it, so two that work at once do not write over each
other. What was deleted here is deleted there too, but nothing that git ignores is touched on either side. What was sent is
written down there, in .scratch/sent.tsv: rsync needs 10 ms for each file of Windows it looks at, and there are more than 10,000.
"""
import hashlib
import os
import re
import shlex
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
#: The rsync of macOS cannot say where the other one is on Windows without this one's options.
RSYNC = next((p for p in ("/opt/homebrew/bin/rsync", "/usr/local/bin/rsync") if os.path.exists(p)), "rsync")
SSH = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "LogLevel=ERROR"]
#: Not sent, and not deleted there.
KEPT = [".git", ".scratch/", ".blood/", "__pycache__/", ".DS_Store", "/blood-src/", "/scratchpad/", "node_modules/"]


def host():
    return os.environ.get("WINDOWS_SSH") or sys.exit("WINDOWS_SSH does not say where the machine is")


def place():
    """Where this checkout is there, as D:/Workspace/blood-objc/.scratch/linux."""
    common = subprocess.run(["git", "-C", ROOT, "rev-parse", "--path-format=absolute", "--git-common-dir"], check=True, capture_output=True, text=True).stdout.strip()
    inside = os.path.relpath(ROOT, os.path.dirname(common))
    if inside.startswith(".."):
        sys.exit("a worktree has to be in .scratch of the first checkout, so that it has a place there")
    return "D:/Workspace/blood-objc" + ("" if inside == "." else "/" + inside)


def as_unix(path, before=""):
    """D:/x as /d/x, or as /mnt/d/x."""
    return re.sub(r"^(\w):", lambda m: before + "/" + m[1].lower(), path)


def rsync(*words, **more):
    return subprocess.run([RSYNC, "-a", "--no-perms", "--rsync-path=C:/msys64/usr/bin/rsync", "-e", shlex.join(SSH), *words], **more).returncode


def files():
    """What git knows here or would, and the hash of each."""
    said = subprocess.run(["git", "-C", ROOT, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], check=True, capture_output=True).stdout
    found = {}
    for name in sorted(set(filter(None, said.decode().split("\0")))):
        path = os.path.join(ROOT, name)
        if os.path.islink(path):
            found[name] = "link " + os.readlink(path)
        elif os.path.isfile(path):
            with open(path, "rb") as f:
                found[name] = hashlib.sha256(f.read()).hexdigest()
    return found


def ask(command, text=None):
    return subprocess.run([*SSH, host(), command], input=text, text=True).returncode


def gone(name):
    """The folder that went with the file, if one did: rsync wants to see the one that what it deletes is in."""
    while os.path.dirname(name) and not os.path.exists(os.path.join(ROOT, os.path.dirname(name))):
        name = os.path.dirname(name)
    return name


def begin():
    """A new worktree starts there as a copy of the first checkout, with what was sent of that, so that only the difference is sent."""
    if "/.scratch/" not in place():
        return
    main, new = (p.replace("/", "\\") for p in (place().split("/.scratch/")[0], place()))
    # Below 8 robocopy means that all is well.
    ask('cmd /c "if not exist %s\\.scratch\\sent.tsv if exist %s\\.scratch\\sent.tsv '
        "(robocopy %s %s /E /MT:16 /XD .git .scratch .blood blood-src scratchpad out /NFL /NDL /NJH /NJS /NP >nul "
        '& if not errorlevel 8 (mkdir %s\\.scratch 2>nul & copy /y %s\\.scratch\\sent.tsv %s\\.scratch\\ >nul))"' % (new, main, main, new, new, main, new))


def sync(everything=False):
    there = host() + ":" + as_unix(place()) + "/"
    now = files()
    if not everything:
        begin()
    with tempfile.TemporaryDirectory(prefix="there-") as folder:
        sent = os.path.join(folder, "sent.tsv")
        before = None
        if not everything and rsync(there + ".scratch/sent.tsv", sent, stderr=subprocess.DEVNULL) == 0:
            with open(sent) as f:
                before = dict(reversed(line.rstrip("\n").split("\t", 1)) for line in f)
        if before is None:
            print("there.py: looking at every file there, which takes minutes", file=sys.stderr)
            if ask('cmd /c "if not exist %s mkdir %s"' % ((place().replace("/", "\\") + "\\.scratch",) * 2)):
                return 1
            code = rsync("--delete", *["--exclude=" + k for k in KEPT], ROOT + "/", there)
        else:
            changed = {n if n in now else gone(n) for n in {**before, **now} if before.get(n) != now.get(n)}
            # Those that are here no more are deleted there.
            code = rsync("--from0", "--files-from=-", "--delete-missing-args", "--force", ROOT + "/", there, input="\0".join(changed).encode()) if changed else 0
        if code or before == now:
            return code
        with open(sent, "w") as f:
            f.writelines("%s\t%s\n" % (h, n) for n, h in now.items())
        return rsync(sent, there + ".scratch/")


def fetch(path):
    """From here, as it was given to the command there."""
    inside = os.path.relpath(os.path.abspath(path), ROOT)
    if inside.startswith(".."):
        sys.exit("not in this checkout: " + path)
    os.makedirs(os.path.dirname(os.path.join(ROOT, inside)), exist_ok=True)
    return rsync(host() + ":" + as_unix(place()) + "/" + inside, os.path.dirname(os.path.join(ROOT, inside)) + "/")


def linux(words):
    # HOME comes along from here through ssh and Windows, and is another there.
    return ask("wsl -- bash -s", "\n".join([
        'export HOME=$(getent passwd "$(id -u)" | cut -d: -f6)',
        'export PATH="$HOME/.blood/bin:$HOME/.local/bin:$PATH"',
        # Linux is slow with the disks of Windows, and Blood there keeps another store in the workspace.
        'export BLOOD_DB="$HOME/.cache/blood-there/%s"' % (os.path.basename(place()) if "/.scratch/" in place() else "main"),
        "cd %s || exit 1" % shlex.quote(as_unix(place(), "/mnt")),
        # What is left of these lines is not for the command to read.
        shlex.join(words) + " < /dev/null",
    ]) + "\n")


def windows(words):
    # In a file, as the shell that ssh starts there has other ideas about quotes. env.cmd finds Blood and the build tools.
    name = "there-%d.cmd" % os.getpid()
    folder = place().replace("/", "\\")
    with tempfile.TemporaryDirectory(prefix="there-") as here:
        with open(os.path.join(here, name), "w", newline="") as f:
            f.write("\r\n".join([
                "@echo off",
                "cd /d %s || exit /b 1" % folder,
                "call scripts\\windows\\env.cmd",
                subprocess.list2cmdline(words).replace("%", "%%"),
            ]) + "\r\n")
        if rsync(os.path.join(here, name), host() + ":" + as_unix(place()) + "/.scratch/"):
            return 1
    file = "%s\\.scratch\\%s" % (folder, name)
    code = ask("cmd /c %s" % file)
    ask("cmd /c del %s" % file)
    return code


def remove():
    if "/.scratch/" not in place():
        sys.exit("only what belongs to a worktree in .scratch is deleted")
    name = shlex.quote(os.path.basename(place()))
    code = ask("wsl -- bash -s", 'export HOME=$(getent passwd "$(id -u)" | cut -d: -f6)\nfor i in blood-there blood-linux-ui blood-linux; do rm -rf "$HOME/.cache/$i"/%s; done\n' % name)
    folder = place().replace("/", "\\")
    return ask('cmd /c "if exist %s rmdir /s /q %s"' % (folder, folder)) or code


def main():
    words = sys.argv[1:]
    if words == ["remove"]:
        return remove()
    if not words or words[0] not in ("sync", "linux", "windows"):
        print(__doc__)
        return 2
    what, words = words[0], words[1:]
    if what == "sync":
        return sync("--all" in words)
    back, send = [], True
    while words and words[0] in ("--get", "--no-sync"):
        if words.pop(0) == "--get":
            back.append(words.pop(0))
        else:
            send = False
    if not words:
        sys.exit("what is to be run there?")
    if send and sync():
        return 1
    code = linux(words) if what == "linux" else windows(words)
    return code or max([fetch(p) for p in back], default=0)


if __name__ == "__main__":
    sys.exit(main())
