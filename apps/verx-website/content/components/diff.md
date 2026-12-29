---
title: Diff
group: Large components
order: 3
description: Shows what changed between two texts.
symbol: ui_editor.diff_view, ui_editor.diff
options: ui_editor.diff_view, ui_editor.DiffLine, ui_editor.Change
related: code-editor, table
---
```blood play diff_play around:Lines_around=0..3@3
```

The last argument is the number of unchanged lines around each change. The default is 3.

## Count the changes

`ui_editor.diff` returns the changes as data.

```blood live diff_lines
```

## Keyboard and accessibility

A diff adds no keys. Added and removed lines have a sign as well as a color.

## Platform differences

None. The kit draws this component itself, so it behaves the same on every system.