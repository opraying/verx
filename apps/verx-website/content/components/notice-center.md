---
title: Notification center
group: Feedback
order: 8
description: A bell with the number of unread notifications, and the list of them.
symbol: ui_kit.notice_center, ui_kit.notice_list
options: ui_kit.Notices, ui_kit.Notice, ui_kit.NoticeDid
related: toast, list, user-menu
---
```blood play notice_center_play +removes&loading
```

Your app keeps the notifications. `notices_after` applies what the user did.

## In a page

```blood live notice_center_page
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Enter`, `Space` | On the bell: opens the panel. On a row: opens the notification. |
| `ArrowUp`, `ArrowDown` | Moves among the rows. |
| `Home`, `End` | Moves to the first or the last row. |
| `Delete` | Removes the row, if `removes` is set. |
| `Escape` | Closes the panel. The focus returns to the bell. |

## Platform differences

None in behavior. This list is inside your app. For notifications of the operating system see [Platform services](/docs/platform-services).
