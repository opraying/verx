#!/usr/bin/env python3
"""Touch an app in an iPhone or iPad simulator with real fingers, by XCUITest.

    scripts/touch.py dev.blood.uiphone 'tap 200 420' 'wait 1' 'shot page.png'
    scripts/touch.py dev.blood.uiphone --fresh --file steps.txt --on UDID

The app has to be installed, as `scripts/apple.py app … --on ios --run` does. Places are points from the top left corner.

    tap X Y              press X Y SECONDS         drag X1 Y1 X2 Y2 SECONDS (it rests first)
    lead X1 Y1 X2 Y2 SECONDS (drags and then rests there that long)
    double X Y           pinch FACTOR NAME (two fingers on what VoiceOver calls so)
    hover X Y            click X Y (the pointer of an iPad)
    swipe X1 Y1 X2 Y2    find NAME (tap what VoiceOver calls so)
    hold_on NAME (press that long)       twice NAME (tap that twice)       aside NAME (drag that to the left)
    part TEXT (tap the picture whose name for VoiceOver begins so)
    answer NAME (press that button of a question of the system, before any other step: those say no to it)
    notice TEXT (tap the notification that says so, once it is there)     unfold TEXT (press it long, for its buttons; then answer NAME)
    stop (end the app)
    keys NAME (another keyboard on the screen, whose Return says so)     spell LETTERS (its keys, one after the other)
    type TEXT (\\n is Return)     key cmd+k, shift+tab, down (of a keyboard with keys)
    hold cmd|ctrl|alt|shift SECONDS (such a key by itself)
    wait SECONDS     home     back (to the app)     turn left|up
    shot FILE (a picture)         tree FILE (what VoiceOver sees)     desk FILE (the same of the home screen)
"""
import argparse, os, pathlib, subprocess, sys

import in_front

ROOT = pathlib.Path(__file__).resolve().parent.parent
PROJECT = ROOT / "scripts" / "touch" / "Touch.xcodeproj"


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("app", help="its bundle id")
    p.add_argument("steps", nargs="*")
    p.add_argument("--file", help="read the steps from this file, one on a line")
    p.add_argument("--fresh", action="store_true", help="start the app anew")
    p.add_argument("--on", metavar="UDID", help="the simulator; the booted one if left out")
    a = p.parse_intermixed_args()
    steps = a.steps + (pathlib.Path(a.file).read_text().splitlines() if a.file else [])
    on = a.on or in_front.booted()
    work = ROOT / ".scratch" / "touch"
    work.mkdir(parents=True, exist_ok=True)

    def absolute(step):
        word, _, rest = step.partition(" ")
        return f"{word} {pathlib.Path(rest).resolve()}" if word in ("shot", "tree", "desk") else step

    (work / "steps.txt").write_text("\n".join(absolute(s) for s in steps) + "\n")
    env = dict(os.environ, TEST_RUNNER_STEPS=str(work / "steps.txt"), TEST_RUNNER_APP=a.app, TEST_RUNNER_FRESH="1" if a.fresh else "0")
    # Without this it looks for reasons for minutes when a step fails.
    quick = ["-collect-test-diagnostics", "never"]
    with in_front.alone(on):
        ran = subprocess.run(
            ["xcodebuild", "test", "-project", str(PROJECT), "-scheme", "Touch", "-destination", f"id={on}", "-derivedDataPath", str(work / "build")] + quick,
            env=env, capture_output=True, text=True)
    if ran.returncode != 0:
        lines = [l for l in (ran.stdout + ran.stderr).splitlines() if "error:" in l]
        sys.exit("\n".join(lines) or ran.stdout[-2000:])


main()
