---
name: plan-gate
description: "Use when the agent should say what it intends and pause for your go-ahead before making a change: a rebuild, a server cleanup or spending waits for an agreed plan, a tiny fix does not."
---
# Plan gate

## Rule

Plan first when a wrong start is expensive: a new area or new project phase, several parts that depend on each other, a step that is hard to undo, something other people share, work that will run over several sessions, money or machine time, or a cleanup or incident where order matters, code or not. Go straight ahead on a small reversible fix or the next item of a plan the user accepted. For a fix in between, not trivial but not worth a full plan, look first without editing, state the cause and the intended change in chat, and wait for a yes. When unsure whether to touch anything, look first and report without editing.

A plan is short and in plain words. It opens with a summary of about three lines and asks what is out of scope, then gives the goal, the steps, what it costs, what is left out, and what could go wrong. Until the user accepts it, only read: no edits, no helper agents, no spending.

A one-word or one-letter yes accepts the plan that was shown, and nothing added later. A yes of the "try it, keep it if it works" kind means build it so it can be taken out cleanly.

## Why

Correcting a plan costs minutes; correcting finished work built on a wrong reading costs the whole run. Planning every small fix teaches the user to approve without reading.

## Exceptions

- The user asks for direct action on work that is reversible: act, and report what changed.
- A live problem that gets worse while you write: take the smallest reversible step that stops it, then plan the rest.
- The scope grows past the accepted plan: stop, show the addition, and wait.
- A request to note something for later: record it in the backlog. Do not start on it.
