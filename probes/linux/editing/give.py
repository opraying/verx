"""Puts something on the clipboard of GTK and stays for as long as it is wanted, or gives words to whoever they are dragged to.

    give.py [primary] text WORDS… | html | image | long N | lines | none | drag WORDS… | drag lines
"""
import sys
import gi
gi.require_version("Gtk", "4.0")
from gi.repository import Gdk, GLib, GObject, Gtk

# "primary" in front: what a middle click pastes.
primary = sys.argv[1] == "primary"
if primary:
    del sys.argv[1]
what, more = sys.argv[1], sys.argv[2:]
LINES = "one\r\ntwo\nthree \U0001F44B\U0001F3FD"
Gtk.init()
loop = GLib.MainLoop()


def text(s):
    v = GObject.Value(); v.init(str); v.set_string(s)
    return Gdk.ContentProvider.new_for_value(v)


def raw(kind, data):
    return Gdk.ContentProvider.new_for_bytes(kind, GLib.Bytes.new(data))


if what == "drag":
    w = Gtk.Window(title="Giver", default_width=180, default_height=60)
    b = Gtk.Label(label=" ".join(more))
    d = Gtk.DragSource()
    d.set_actions(Gdk.DragAction.COPY)
    d.connect("prepare", lambda *_: text(LINES if more == ["lines"] else " ".join(more)))
    b.add_controller(d)
    w.set_child(b)
    w.present()
else:
    given = {
        "text": lambda: text(" ".join(more)),
        "lines": lambda: text(LINES),
        "html": lambda: Gdk.ContentProvider.new_union([raw("text/html", b"<b>bold</b> and <i>more</i>"), text("bold and more")]),
        "image": lambda: Gdk.ContentProvider.new_for_value(Gdk.MemoryTexture.new(2, 2, Gdk.MemoryFormat.R8G8B8A8, GLib.Bytes.new(b"\xff\0\0\xff" * 4), 8)),
        "long": lambda: text(("line \u00e4 \U0001F600 of words\n" * (int(more[0]) // 20))),
        "none": lambda: None,
    }[what]()
    d = Gdk.Display.get_default()
    c = d.get_primary_clipboard() if primary else d.get_clipboard()
    c.set_content(given)
GLib.timeout_add_seconds(int(25), loop.quit)
loop.run()
