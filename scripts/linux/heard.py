#!/usr/bin/env python3
"""What a screen reader finds in the programs that are open, by AT-SPI as Orca does it: a line for each thing, further in for what is
inside of it. With a word it does what a screen reader does to press: `heard.py press NAME`,
`heard.py focus NAME`, and `heard.py 30 NAME` for a slider."""
import sys

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi

#: What is said of a thing beside its name. That it can be seen or is enabled is so nearly always.
TOLD = ["CHECKED", "SELECTED", "EXPANDED", "FOCUSED", "EDITABLE", "PRESSED", "INDETERMINATE", "MODAL", "REQUIRED", "INVALID_ENTRY"]


def number_of(it):
    """Our boxes all have one, for the few that are sliders."""
    value = it.get_value_iface()
    return value if value and Atspi.Value.get_maximum_value(value) > Atspi.Value.get_minimum_value(value) else None


def about(it):
    states = it.get_state_set()
    said = [s.lower() for s in TOLD if states.contains(getattr(Atspi.StateType, s))]
    if not states.contains(Atspi.StateType.SENSITIVE):
        said.append("disabled")
    if states.contains(Atspi.StateType.EXPANDABLE) and not states.contains(Atspi.StateType.EXPANDED):
        said.append("folded")
    if states.contains(Atspi.StateType.FOCUSABLE):
        said.append("focusable")
    value = number_of(it)
    if value:
        said.append("%g of %g to %g" % (Atspi.Value.get_current_value(value), Atspi.Value.get_minimum_value(value), Atspi.Value.get_maximum_value(value)))
    text = it.get_text_iface()
    if text:
        said.append("text %r" % Atspi.Text.get_text(text, 0, min(Atspi.Text.get_character_count(text), 60)))
    act = it.get_action_iface()
    if act:
        names = [Atspi.Action.get_action_name(act, i) for i in range(Atspi.Action.get_n_actions(act))]
        if names:
            said.append("does " + "/".join(names))
    if it.get_description():
        said.append("described %r" % it.get_description())
    level = (it.get_attributes() or {}).get("level")
    if level:
        said.append("level " + level)
    return said


def walk(it, depth, every):
    every.append((depth, it))
    for i in range(it.get_child_count()):
        child = it.get_child_at_index(i)
        if child and child.get_state_set().contains(Atspi.StateType.VISIBLE):
            walk(child, depth + 1, every)


def main():
    desk = Atspi.get_desktop(0)
    every = []
    for i in range(desk.get_child_count()):
        app = desk.get_child_at_index(i)
        if app and app.get_toolkit_name() == "GTK":
            walk(app, 0, every)
    if len(sys.argv) > 2:
        wanted = " ".join(sys.argv[2:])
        for _, it in every:
            if it.get_name() != wanted:
                continue
            if sys.argv[1] == "focus" and it.get_component_iface() and Atspi.Component.grab_focus(it.get_component_iface()):
                return 0
            act = it.get_action_iface()
            if sys.argv[1] == "press" and act and Atspi.Action.get_n_actions(act):
                # In no order that means something.
                names = [Atspi.Action.get_action_name(act, i) for i in range(Atspi.Action.get_n_actions(act))]
                if Atspi.Action.do_action(act, names.index("it.press") if "it.press" in names else 0):
                    return 0
            if sys.argv[1] not in ("press", "focus") and number_of(it) and Atspi.Value.set_current_value(number_of(it), float(sys.argv[1])):
                return 0
        print("heard: nothing to %s is called %s" % (sys.argv[1], wanted))
        return 1
    for depth, it in every:
        said = about(it)
        # A box that says nothing is not worth a line.
        if it.get_name() or said or depth < 2:
            print("%s%s %r%s" % ("  " * depth, it.get_role_name(), it.get_name(), "  (" + ", ".join(said) + ")" if said else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())