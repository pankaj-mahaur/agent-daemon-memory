---
name: agent-tool-design
description: "Use when adding or reshaping a tool an agent calls, or when the agent picks the wrong one, cannot recover from a failed call or gets too much data back. Rules for actions, replies and errors."
---
# Agent tool design

The agent knows a tool only through its name, its description, its inputs and what comes back. Design each of these for a reader who cannot see the code.

## Start from the choice

Write down two or three requests the tool should serve and one that belongs to a neighbour. Read only the names and descriptions: is the right tool obvious each time? If not, rename, narrow or merge before touching the code.

- Say in the description when to use the tool and when to use another one.
- Accept only the inputs the job needs, typed, with the allowed values listed where there are few.
- Prefer two clear tools to one whose behaviour flips on a flag.

## How much one call does

- Join steps that are always done together, when the extra round trips cost something.
- Split off anything that is hard to undo, such as deleting, publishing or changing access, so that it can be approved and logged alone.

## What comes back

- Lead with whether it worked, in the same place every time.
- Return what the next decision needs, including the ids a follow-up call takes.
- Limit long results, state that they were cut and say how to fetch the rest.
- For a large document nobody asked to read, return where it is.

## When it fails

Write each error message as an instruction to the caller: what was wrong with the call, what to change, and whether trying again is safe. Say when to give up and report, or the same call gets repeated.

The costliest case is a write that timed out and may have happened. Say that the result is unknown and name the call that checks it, or accept a key from the caller so that a repeat does nothing.

## Check it with real tasks

Keep a small set of tasks the tool exists for. Run them before and after a change and read the transcripts. Count finished tasks, wrong tool picks, repeated calls and the cost of each success. Repeated calls to one tool usually point at its inputs or its error messages.
