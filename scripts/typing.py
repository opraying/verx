#!/usr/bin/env python3
"""Typing with the input methods for Chinese and Japanese, in a simulator of an iPhone: that no letter is lost, whatever happens in the middle of a word.

    scripts/typing.py [--on UDID] [--app FILE.app]

It makes e2e/typing/cmd/ios, or takes FILE.app, installs it anew, touches the keys on the screen (scripts/touch.py), and reads what the app was told.
A simulator without these keyboards gets them, which takes a restart, and has its own again after. A few minutes.
"""
import argparse, json, pathlib, plistlib, signal, subprocess, sys, time

import in_front

ROOT = pathlib.Path(__file__).resolve().parent.parent
ID = "dev.blood.typingtrial"
KEYBOARDS = ["zh_Hans-Pinyin@sw=Pinyin-Simplified;hw=Automatic", "ja_JP-Romaji@sw=QWERTY-Japanese;hw=Automatic"]


def sim(*words):
    return subprocess.run(["xcrun", "simctl", *words], capture_output=True, text=True, check=True).stdout.strip()


def keyboards(on):
    return plistlib.loads(sim("spawn", on, "defaults", "export", "-g", "-").encode()).get("AppleKeyboards", [])


def use(on, all_):
    sim("spawn", on, "defaults", "write", "-g", "AppleKeyboards", "-array", *all_)
    sim("shutdown", on)
    sim("boot", on)
    sim("bootstatus", on)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--on", metavar="UDID")
    p.add_argument("--app", metavar="FILE.app")
    a = p.parse_args()
    on = a.on or in_front.booted()
    # Also who stops it gets the keyboards back.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))
    app = a.app
    if not app:
        out = ROOT / ".scratch" / "typing"
        subprocess.run([sys.executable, ROOT / "scripts/apple.py", "app", "e2e/typing/cmd/ios", "--name", "TypingTrial", "--id", ID, "--on", "ios", "--out", out], check=True)
        app = out / "TypingTrial.app"
    with in_front.alone(on):
        own = keyboards(on)
        more = [k for k in KEYBOARDS if k.split("@")[0] not in [o.split("@")[0] for o in own]]
        if more:
            use(on, own + more)
        try:
            wrong = trials(on, app)
        finally:
            if more:
                use(on, own)
    sys.exit(wrong)


def trials(on, app):
    subprocess.run(["xcrun", "simctl", "uninstall", on, ID], capture_output=True)
    sim("install", on, str(app))
    news = pathlib.Path(sim("get_app_container", on, ID, "data")) / "Documents" / "news.txt"
    wrong = []

    def trial(name, steps, right):
        """Starts the app and touches it. `right` is all it was told."""
        subprocess.run(["xcrun", "simctl", "terminate", on, ID], capture_output=True)
        news.unlink(missing_ok=True)
        sim("launch", on, ID)
        time.sleep(1)
        done = subprocess.run([sys.executable, ROOT / "scripts/touch.py", ID, *steps, "wait 1", "--on", on], capture_output=True, text=True)
        said = [l for l in (news.read_text() if news.exists() else "").splitlines()[1:] if not l.startswith("busy")]
        ok = done.returncode == 0 and said == right
        print("ok  " if ok else "FAIL", name, flush=True)
        if not ok:
            wrong.append(name)
            print(done.stdout + done.stderr + "told " + json.dumps(said, ensure_ascii=False))

    pinyin, kana = "keys 换行", "keys 改行"
    trial("a word is told once it is chosen, and Return after it is heard", ["find Line", pinyin, "spell nihao", "find 你好", "find Return"], ["line [你好]", "entered [你好]"])
    trial("Return in the middle of a word ends that, and nothing else", ["find Line", pinyin, "spell nihao", "find Return", "wait 1", "find Return"], ["line [nihao]", "entered [nihao]"])
    trial("a word is cut only once it is there", ["find Few", pinyin, "spell nimenhao", "find 你们好", "spell dajiahao", "find 大家好"], ["few [你们好]", "few [你们好大]"])
    trial("another field: the word stays", ["find Line", pinyin, "spell nihao", "find Few", "wait 1", "spell ma", "find Area"], ["line [nihao]", "few [ma]"])
    trial("the page goes: the word was told before", ["find Line", pinyin, "spell nihao", "find 你好", "spell ma", "find Go away", "wait 1", "find Come back"],
          ["line [你好]", "line [你好ma]", "away [你好ma] [] []", "back [你好ma] [] []"])
    trial("the same from a text of several lines", ["find Area", pinyin, "spell nihao", "find Go away"], ["area [nihao]", "away [] [] [nihao]"])
    trial("what is sent is all there, and the field is empty after", ["find Line", pinyin, "spell nihao", "find Send", "wait 1", "spell ma", "find 吗"], ["line [nihao]", "sent [nihao]", "line [吗]"])
    trial("everything around is shown anew all the time", ["find Busy", "find Line", pinyin, "spell nihao", "wait 1", "find 你好", "spell shijie", "wait 1", "find 世界"], ["line [你好]", "line [你好世界]"])
    trial("who goes to the home screen and comes back types on in the same field", ["find Few", "keys return", "type ab", "home", "wait 2", "back", "wait 2", "type cd"], ["few [a]", "few [ab]", "few [abc]", "few [abcd]"])
    # The system ends the word itself.
    trial("a word that is being composed is not lost by that", ["find Area", pinyin, "spell nihao", "home", "wait 2", "back", "wait 2", "spell ma", "find 吗"], ["area [nihao]", "area [nihao吗]"])
    trial("Japanese: a word is told once it is chosen", ["find Line", kana, "spell nihongo", "find 日本語", "wait 1", "find Return"], ["line [日本語]", "entered [日本語]"])
    trial("Japanese: the space key turns it, and Return takes that", ["find Line", kana, "spell nihongo", "find space", "wait 1", "find Return", "wait 1", "find Return"], ["line [日本語]", "entered [日本語]"])
    # The keyboard marks the word it would take, and the field has the kana until then.
    trial("Japanese: turned and not taken, it is sent as the field shows it", ["find Line", kana, "spell nihongo", "find space", "wait 1", "find Send"], ["line [にほんご]", "sent [にほんご]"])
    trial("Japanese: everything around is shown anew all the time", ["find Busy", "find Line", kana, "spell nihongo", "wait 1", "find 日本語"], ["line [日本語]"])
    trial("Japanese: lines", ["find Area", kana, "spell nihongo", "find Return", "wait 1", "find Return", "spell ka", "find Line"], ["area [にほんご]", "area [にほんご/]", "area [にほんご/か]"])
    subprocess.run(["xcrun", "simctl", "uninstall", on, ID], capture_output=True)
    return 1 if wrong else 0


main()
