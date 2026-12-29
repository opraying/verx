---
title: Comments
group: Display
order: 11
description: A thread of comments with replies and reactions.
symbol: ui_kit.comment_thread
options: ui_kit.Comments, ui_kit.Comment, ui_kit.CommentDid
related: avatar, timeline, text-area, emoji-picker
---
```blood play comments_play read_only
```

Your app keeps the comments. `comments_after` applies what the user did: it adds, edits or deletes a comment, or counts a reaction.

## While a comment is being sent

Show a comment at once with `posting: .Sending`. If it fails, the user can send it again or discard it.

```blood live comments_failed
```

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves from one comment to the next. |
| `ArrowLeft`, `ArrowRight` | Moves among the buttons of a comment. |
| `Escape` | Leaves the field for a reply or an edit. |

Each comment has the role `article`.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.
