---
title: Agent
group: Large components
order: 6
description: Permissions, plans and progress for apps with an AI agent.
symbol: ui_agent.permission, ui_agent.plan
options: ui_agent.Permission, ui_agent.PermissionGrant, ui_agent.Plan, ui_agent.PlanDid, ui_agent.State
related: markdown, terminal, steps, timeline
---
```blood play agent_play disabled
```

The user decides how far a permission goes: once, for an hour, or always. The component shows the question and the answer. Your app enforces it.

## A plan to approve

The user can rename, move, add and remove steps before the agent starts. `plan_after` applies the change to your steps.

```blood live agent_plan
```

## Other parts

`ui_agent` also has a list of tasks, a tree of agents, questions with choices and the controls for a running agent. See the [reference](/api/ui_agent).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the buttons. |
| `Enter`, `Space` | Presses the focused button. |

A screen reader says a new question. Set `takes_focus` to move the focus to the button that says no.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system. The package does not talk to a language model. That is the part of your app.
