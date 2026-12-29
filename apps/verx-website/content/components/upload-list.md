---
title: File upload
group: Fields
order: 13
description: A drop area for files with a row of progress for each.
symbol: ui_kit.upload_list
options: ui_kit.Uploads, ui_kit.Upload, ui_kit.UploadState, ui_kit.UploadDid
related: progress, list, form
---
```blood play upload_list_play disabled
```

Press the area to add a file. The example makes up the file and its progress.

The component only shows the files. Your app opens the file dialog on `.Choose`, sends the files and updates `sent` and `state`. `upload_of` checks a new file against `kinds` and `most_bytes`. `uploads_after` applies retry, remove and undo to your list.

## Every state

With `rows_only` there is no drop area.

```blood live upload_list_states
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Enter`, `Space` | On the area: asks for files. On a row button: presses it. |
| `ArrowUp`, `ArrowDown` | Moves among the buttons of the rows. |
| `Home`, `End` | Moves to the first or the last button. |

The rows are one tab stop. Each progress bar has the role `progressbar`.

## Platform differences

Opening the file dialog belongs to the platform services. See [Files and dialogs](/docs/platform-services). Dropping files needs a pointer.
