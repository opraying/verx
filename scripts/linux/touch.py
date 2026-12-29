#!/usr/bin/env python3
"""Fingers on a touch screen, for the Wayland desktop of KDE, which lets a program play them (org_kde_kwin_fake_input):

    touch.py tap X Y
    touch.py hold X Y MS              rests there and goes up
    touch.py swipe X Y DX DY [MS]     goes up while it still moves
    touch.py drag X Y DX DY [MS]      rests before it moves, and before it goes up
    touch.py pinch X Y FACTOR         two fingers, 60 points from X Y in the beginning

Points count from the corner of the screen. A picture taken while it runs shows what a finger that is down does.
"""
import sys
import time

import fingers

STEP = 0.012


class Hand:
    def __init__(self):
        self.d = fingers.Desktop()
        registry, found = self.d.offers()
        maker = "org_kde_kwin_fake_input"
        if maker not in found:
            sys.exit("this desktop has no " + maker)
        self.hand = self.d.new()
        self.d.say(registry, 0, found[maker], maker, 2, self.hand)
        self.d.say(self.hand, 0, "touch.py", "tests")
        list(self.d.heard())

    def tell(self, what, *args):
        self.d.say(self.hand, what, *args)

    def down(self, x, y, who=0):
        self.tell(4, who, int(x * 256), int(y * 256))
        self.tell(8)

    def to(self, x, y, who=0):
        self.tell(5, who, int(x * 256), int(y * 256))
        self.tell(8)

    def up(self, who=0):
        self.tell(6, who)
        self.tell(8)

    def path(self, x, y, dx, dy, ms):
        n = max(int(ms / 1000 / STEP), 1)
        for i in range(1, n + 1):
            self.to(x + dx * i / n, y + dy * i / n)
            time.sleep(STEP)


def main():
    kind, (x, y, *more) = sys.argv[1], map(float, sys.argv[2:])
    h = Hand()
    if kind == "pinch":
        h.down(x - 60, y)
        h.down(x + 60, y, 1)
        for i in range(1, 25):
            off = 60 * (1 + (more[0] - 1) * i / 24)
            h.to(x - off, y)
            h.to(x + off, y, 1)
            time.sleep(STEP)
        h.up(1)
        h.up()
    else:
        h.down(x, y)
        if kind == "tap":
            time.sleep(0.06)
        elif kind == "hold":
            time.sleep(more[0] / 1000)
        elif kind == "swipe":
            h.path(x, y, more[0], more[1], more[2] if len(more) > 2 else 180)
        elif kind == "drag":
            time.sleep(0.75)
            h.path(x, y, more[0], more[1], more[2] if len(more) > 2 else 500)
            time.sleep(0.3)
        h.up()
    list(h.d.heard())
    time.sleep(0.05)


main()
