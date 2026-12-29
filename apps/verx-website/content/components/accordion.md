---
title: Accordion
group: Navigation
order: 9
description: Sections that open and close under each other.
symbol: ui_kit.accordion_of, ui_kit.collapsible
options: ui_kit.Accordion, ui_kit.Section, ui_kit.Fold
related: tabs, tree, facts
---
```blood play accordion_play several&+empties&icons&~settle:Motion
```

`several` allows more than one open section. Without `empties` one section always stays open.

## A single section

```blood live accordion_single
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to a header, then into the open section. |
| `ArrowUp`, `ArrowDown` | Moves among the headers. |
| `Home`, `End` | Moves to the first or the last header. |
| `Enter`, `Space` | Opens or closes the section. |

Each header says whether its section is open.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.