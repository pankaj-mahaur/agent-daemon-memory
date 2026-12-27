---
name: tool-selection-guide
description: "Use when choosing whether a helper tool is worth it: doc search index, code graph, repo packer, output sandbox or browser automation. Says when each pays off and when plain tools win."
---
# When a helper tool pays off

Read when: you are about to set up or reach for an index, graph, packer, output sandbox or browser driver.

## Pick by the question

| Class | Pays off when | Skip when | Trap |
|---|---|---|---|
| Plain search and ranged reads | You know a name, string or file | You can only describe the thing | Reading whole files to find one line |
| Local document index | Many notes or docs, asked in other words than they use | A handful of files | A project that was never indexed returns nothing, which reads as "does not exist" |
| Code knowledge graph | A large codebase and questions about what connects to what | A small repo or a one-file fix | Feeding it images and video costs much and rarely answers code questions |
| Repo packer | A new session or outside reviewer needs the whole project at once | You need one module | The pack is a snapshot, and may carry secrets or generated files |
| Output sandbox | Logs, test runs or data where only a count or match matters | You need the exact text to edit it | A filter that matches nothing looks like a clean result |
| Browser automation | Behaviour that exists only in a rendered page or a logged-in dashboard | A documented API or a plain fetch gives the data | It acts as the signed-in person: get a yes before anything that submits, buys or deletes |

## Before relying on one

1. Set it up before the task that needs it, not in the middle.
2. Check it sees this project: query for something you know is there.
3. Check freshness after large changes. Rebuild, or treat answers as hints and open the file.
4. If two tries bring nothing useful, use plain search and say so.
