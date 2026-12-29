#!/usr/bin/env python3
"""Two fingers on a trackpad, for a Wayland desktop of wlroots such as sway: fingers.py DX DY. In points, as the desktop would
tell an app: positive to the right and down, which is what scrolls that way. They go up while they still move.

It speaks the protocol itself (wlr-virtual-pointer-unstable-v1), so nothing has to be installed.
"""
import os
import socket
import struct
import sys
import time

MOVES, PAUSE = 12, 0.012
VERTICAL, HORIZONTAL, FINGER = 0, 1, 1


class Desktop:
    def __init__(self):
        self.line = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.line.connect(os.path.join(os.environ["XDG_RUNTIME_DIR"], os.environ["WAYLAND_DISPLAY"]))
        self.last = 1
        self.rest = b""

    def new(self):
        self.last += 1
        return self.last

    def say(self, who, what, *args):
        body = b""
        for a in args:
            if isinstance(a, str):
                raw = a.encode() + b"\0"
                body += struct.pack("=I", len(raw)) + raw + b"\0" * (-len(raw) % 4)
            else:
                body += struct.pack("=i" if a < 0 else "=I", a)
        self.line.sendall(struct.pack("=IHH", who, what, 8 + len(body)) + body)

    def heard(self):
        """What the desktop says until everything before this was done: who, what, and the bytes of it."""
        done = self.new()
        self.say(1, 0, done)
        while True:
            while len(self.rest) < 8 or len(self.rest) < struct.unpack_from("=H", self.rest, 6)[0]:
                got = self.line.recv(65536)
                if not got:
                    sys.exit("the desktop hung up")
                self.rest += got
            who, what, size = struct.unpack_from("=IHH", self.rest)
            body, self.rest = self.rest[8:size], self.rest[size:]
            if who == done:
                return
            if who == 1 and what == 0:
                sys.exit("the desktop refused: %r" % body[12:])
            yield who, what, body


    def offers(self):
        """The registry, and what the desktop has: the name of each interface with its number."""
        registry, found = self.new(), {}
        self.say(1, 1, registry)
        for who, what, body in self.heard():
            if who == registry and what == 0:
                name, size = struct.unpack_from("=II", body)
                found[body[8:8 + size - 1].decode()] = name
        return registry, found


def main():
    dx, dy = float(sys.argv[1]), float(sys.argv[2])
    d = Desktop()
    registry, found = d.offers()
    maker, seat, hand = "zwlr_virtual_pointer_manager_v1", d.new(), None
    if maker not in found:
        sys.exit("this desktop has no " + maker)
    d.say(registry, 0, found["wl_seat"], "wl_seat", 1, seat)
    makes = d.new()
    d.say(registry, 0, found[maker], maker, 1, makes)
    hand = d.new()
    d.say(makes, 0, seat, hand)
    list(d.heard())
    now = lambda: int(time.monotonic() * 1000) & 0x7FFFFFFF
    both = [(axis, by) for axis, by in ((VERTICAL, dy), (HORIZONTAL, dx)) if by]
    for _ in range(MOVES):
        d.say(hand, 5, FINGER)
        for axis, by in both:
            d.say(hand, 3, now(), axis, int(by / MOVES * 256))
        d.say(hand, 4)
        time.sleep(PAUSE)
    d.say(hand, 5, FINGER)
    for axis, _ in both:
        d.say(hand, 6, now(), axis)
    d.say(hand, 4)
    list(d.heard())
    # Without its device the desktop would take the pointer away.
    time.sleep(1.5)


if __name__ == "__main__":
    main()
