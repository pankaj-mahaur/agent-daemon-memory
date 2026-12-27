---
name: build-gotchas
description: "Use when a build or test run fails oddly: parts that passed alone break together, git merges a shared list without complaint yet wrongly, or the pipeline or live build disagrees with your laptop."
---

# Build and integration traps

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| An app first imported new workspace packages | The bundler reported that a `.js` import could not be resolved, though the `.ts` file existed | The bundler did not map the `.js` suffix to the source file | Configured the mapping, or removed the `.js` suffix from relative imports only (a blanket text replace also breaks package names ending in `.js`), then checked the diff | The packages were compiled before the app consumed them |
| A production build ran without the runtime secrets | The build crashed on an unset variable | A client was created when its module was imported | Created the client on first use | The variable was truly required at build time |
| Several green branches were merged | The combined result failed | Each had been tested only against the old base | Merged all into one local branch, ran the checks there, and shipped that exact tree | Only one branch was open |
| Two branches appended to one shared list | Git merged without a conflict but the order was wrong | Line-based merging accepted both additions | Read every shared list after each merge, not only conflicted files | Order had no meaning and a test enforced membership |
| A browser check looked for an element by a CSS module class | It passed in development and failed on the real build | Class names were hashed | Added `data-` attributes as test hooks | The class was a global one |
| A server was restarted between check runs | Checks reported the old behaviour | Stopping the task left a child process holding the port | Found the process on the port, confirmed its command, stopped it | The start command reported the port clash and failed the run |
| A build failed only in one developer's terminal | An unexplained framework error | A variable inherited from the editor changed the build | Cleared it and built again, and noted it in the project (for Next.js, see the stack note) | The same failure appeared in a clean shell |
| A test file deleted its database on exit | All tests passed but the file failed on Windows only | The file was still open | Closed it first, and made cleanup best effort without touching assertions | The handle was closed and the error was a different one |
| A full suite ran on a loaded machine | A slow test timed out | Contention, not a defect | Reran that file alone and recorded both results before deciding | It also failed alone |

Stack notes: read `references/stack-nextjs.md` for a Next.js app, `references/stack-windows.md` when a failure is on Windows only, and `references/stack-node.md` when Node tests run under Jest.
