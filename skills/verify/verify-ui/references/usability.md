# Usability (a checklist for a human)

Shared rules: [_core](../../verify-tests/references/_core.md) (trust checks, exit codes) and [_evidence](../../verify-tests/references/_evidence.md) (evidence format). Component tests live in verify-tests.

## When
- A new flow, a changed flow, or new wording a person must understand.
- Before showing a feature to users for the first time.

## Skip when
- No change in what a person sees or does.
- A tiny fix inside a flow that keeps the same steps.

## Steps
1. Repo first: look for existing research notes, personas or a `docs/ux` folder and reuse their tasks.
2. List 2–5 real tasks a user does with the change, each with a success signal ("lands on the welcome screen").
3. For each task add heuristic checks: status is visible, words match the user's words, easy way out, errors say how to fix, nothing to remember between screens, consistent with the rest of the product.
4. Hand the checklist to a human with how to open the build. Ask them to think aloud and note time and help needed.
5. Turn their findings into bugs or acceptance rows ([acceptance](acceptance.md)).

- Tool absent from the repo: report "not run: tool absent" and go on; never add a dependency or config on your own. Use `npx` only for tools already in the lockfile; any download (a first-time `npx` fetch, `npx playwright install`, browsers) is skipped and reported, unless the user already asked for it. Any new suppression, ignore or baseline update goes in the report for the user's approval.

## Trust check
- The checklist names concrete tasks and success signals; a checklist that says "is it easy?" checks nothing.
- The result field says NOT RUN until a human fills it.

## Exit criteria
- The checklist exists and was handed over. Status stays "needs a human" until a person reports back.

## Evidence to report
- The checklist file and who it went to. Later: the human's notes and the issues filed from them.

## Anti-patterns
- The agent claiming a usability pass, or "simulating" a user.
- Tasks that describe the UI ("click the blue button") instead of the goal.
- Only the happy path; no task with a mistake to recover from.

## Scaffold

Turns tasks into a checklist for a human; the script has no way to write a pass.

**Ran:** `node usability-checklist.mjs` (Node 26, temp folder, no packages)
**Result:** a two-task checklist headed "result: NOT RUN", exit 0
**Trust check:** searched the output for a pass (`grep -ci pass`) → 0 hits; only NOT RUN appears

```js
// Turns user tasks into a checklist for a HUMAN tester. It never records a pass.
const tasks = [
  { task: "Create an account with your email", success: "lands on the welcome screen" },
  { task: "Try a wrong email, then fix it", success: "understands the error without help" },
];
const heuristics = ["Status is visible", "Words match the user's words", "Easy undo / way out",
  "Errors say how to fix them", "Nothing to remember between screens"];
const out = ["# Usability checklist (for a human; result: NOT RUN)", ""];
tasks.forEach((t, i) => out.push(`## Task ${i + 1}: ${t.task}`, `Success: ${t.success}`,
  ...heuristics.map((h) => `- [ ] ${h} — notes:`), "- Time taken: ___  Help needed: yes/no", ""));
console.log(out.join("\n"));
```
