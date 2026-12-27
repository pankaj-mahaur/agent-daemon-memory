---
name: compact-carry
description: "Use when you are about to compact the context or open a fresh chat for the next phase. Writes the short text that must survive and hands you the command to run yourself."
---
# Compact carry

A summary made at compaction keeps what happened and tends to lose why. Write the why down first. Nothing is compacted here: you run the command.

## When to use

- You want to compact now and keep the plan intact.
- A phase ended and the next one should start in a fresh chat.
- You want focus instructions for the compact command.

## Not for

- A handoff file that someone else picks up: use <<item:phase-handoff>>.
- Keeping a run of several days resumable through a state file: use long-run-continuity.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | the current conversation and the files it works on |
| roles | none |
| gate | the user runs the compact command or opens the new chat |
| isolation | none |

1. Judge the moment and say what you find. Ask one thing: could a reader who has only the project files and a short note take the next step correctly?
   - Yes: now is a good time to compact.
   - No, because of something you can write down: write it (steps 3 and 4), then compact.
   - No, because you are partway through a change whose details are hard to put in words: finish and check that piece first.
2. Sort what survives. For each thing the next step needs, ask where it can be read again. If a file or a command gives it back, note the path or the command. If it lives only in this conversation, such as a reason or a wish the user voiced, write it down. Tools differ in what they reload, so when unsure, write it down.
3. Write anything that must not be lost, such as the plan or decisions, to a file in the project. Look for an existing one before creating another.
4. Write the carry text, under 25 lines, in this shape. If you will compact, save it to a file in the project, because text left in the chat is summarised with the rest. Look for an existing carry file first and update it.

```text
Goal: <task>, serving <larger aim>
Decided: <choice> because <reason>
Constraints and preferences: <what the user asked for or ruled out>
Files: <paths that are open or changed>
Not done: <remaining work>
Next: <one concrete step>
Tried and failed: <approach> because <cause>
```

5. Leave out secrets, raw logs, long diffs and pasted file contents. Give paths.
6. To compact, print the command for your tool with one focus sentence that names the carry file and the next phase. Many coding assistants use this form; check yours.

```print
/compact Keep the decisions and failed approaches; read <carry file> first; next is <next phase>.
```

7. For a fresh chat instead, print the whole carry text as the first message to paste.

A snapshot hook or plugin that runs before compaction often records counters and touched files only. Do not count on it for reasons.

## Stops

- Half-finished edit: recommend finishing it, and compact only if the user still wants to.
- The command is the user's to run. Print it and end the turn.

## Done means

- The carry text is under 25 lines, and each decision has its reason.
- Failed approaches are listed, or stated as none.
- What had to survive is on disk, and its path is in the carry text.
- On the compaction path, the carry text is saved and the printed command names its file.
- Anything learned about the work goes to wrap-up.

## Failure modes

- Waiting for automatic compaction, which arrives at an arbitrary point, often mid-task.
- Carrying the story of the session in place of its current state.
- A decision carried without a reason gets argued again.
- A dead end left out gets tried again.
