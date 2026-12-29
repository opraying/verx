---
title: Terminal
group: Large components
order: 5
description: A field for commands with what they answered above it.
symbol: ui_terminal.terminal_view
options: ui_terminal.Terminal, ui_terminal.Line, ui_terminal.Tone, ui_terminal.Asked
related: code-editor, command-palette, agent
---
```blood play terminal_play placeholder='Type_a_command
```

The component shows lines and reads commands. It runs nothing itself: your app gets `.Run(command)` and adds the answer with `ui_terminal.keep`. The word `clear` answers `.Clear`.

## Colors for the lines

```blood live terminal_log
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Enter` | Runs the command. |
| `ArrowUp`, `ArrowDown` | Brings back earlier commands. |

The role is `region`, named by `title`.

## Platform differences

It is not a terminal emulator: programs that draw on the whole screen do not work in it. Running a program of the system is possible in desktop apps only.