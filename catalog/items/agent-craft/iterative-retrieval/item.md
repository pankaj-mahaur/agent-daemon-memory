---
name: iterative-retrieval
description: "Use when a subagent searches once and misses the key module, or keeps reading files without end. A brief for searching in rounds, sorting what turns up and stopping at enough."
---
# Iterative retrieval

A subagent cannot know at the start which files matter or what the codebase calls things, and a file list picked in advance can miss the one that counts. Let it search in cycles and learn between them. Give it the task in one line, starting keywords, search roots and the loop below.

## One round

1. Search wide from the purpose of the task, not only from the words in it.
2. Sort what turns up by opening enough of each file to say why it matters.

| Group | The file |
|---|---|
| core | would have to be read or changed to do the task |
| context | explains a type, convention or caller the core relies on |
| noise | neither: note it and do not return to it |

3. Write down the questions still open, such as where a value is set or who calls a function.
4. Start the next round from those questions, using the names the core files use (what you call a discount may be a price adjustment there).

## When to stop

- Stop when the open questions that matter are answered, or a round adds nothing to core.
- Give a round limit in the brief. Three is a reasonable default. At the limit, return what there is and name the gaps.
- Each round adds to the lists. It does not start them over.

## Text for the brief

```text
Find the context for: {task}
Start with: {keywords} under {search roots}
Search in rounds. Sort each file into core (read or change it), context
(explains what core relies on) or noise, with one line saying why.
After each round list the open questions and search for those next,
using the names found in core files.
No results: try other words.
Stop when the open questions are answered, a round adds nothing to core,
or after {round limit} rounds.
Return: core and context files with reasons, open questions, ruled out.
```

Put the open and ruled-out lists into your next delegation, so nobody repeats the search.

## Traps

- Zero results usually means wrong words, not absent code. Change the words before concluding.
- The grouping is the agent's judgement. Open the key files yourself before you rely on them.
