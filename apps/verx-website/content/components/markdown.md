---
title: Markdown
group: Large components
order: 4
description: Shows a text in Markdown, and edits it.
symbol: ui_editor.markdown_view, ui_editor.markdown_editor
options: ui_editor.markdown_view, ui_editor.markdown_editor, ui_editor.Editor
related: code-editor, text-area, agent
---
```blood play markdown_play +editor!
```

`markdown_view` answers with the address when a link is pressed. Your app decides whether to open it in the app or in a browser.

Set `arriving` while a text is still coming in, for example from a language model.

## Formulas

```blood live markdown_formula
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the next link. |
| `Enter` | Follows it. |

Headings, lists and tables keep their roles for a screen reader.

## Platform differences

The editor colors the text while typing on a Mac, iPhone and iPad. In a browser it colors the marks, but headings and bold text keep the size and weight of the rest.
