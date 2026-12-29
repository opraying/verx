---
title: Code editor
group: Large components
order: 2
description: Edits or shows source code with colors.
symbol: ui_editor.code_editor, ui_editor.code_view
options: ui_editor.code_editor, ui_editor.Editor, ui_editor.code_view
related: diff, markdown, terminal, text-area
---
```blood play code_editor_play height!=100..400@180/20_px
```

The first text is the id of the field. It has to be unique in the window. The answer has the new `text`. If `select` is set, pass it to `todo.select` in `update`, so that the cursor is where the user expects it.

## Only show code

`code_view` has line numbers and can mark a line.

```blood live code_editor_view
```

## Keyboard and accessibility

The editor is the text field of the system, so its usual keys work. `Tab` indents.

## Platform differences

| System | While typing |
| --- | --- |
| Mac, iPhone, iPad | The text has its colors. |
| Browser | The text has its colors. While an input method composes a word, it is plain. |