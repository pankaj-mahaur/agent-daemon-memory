---
name: final-review
description: "Use when you are about to commit, merge or deploy: senior sign-off on the task's diff in any stack. Review first, fix only blockers and should-fixes, label the evidence, give one verdict."
---

# Final review: review first, fix second

A last check that works in any stack. A project's own commands, checklist and protected paths are applied in addition to it.

A change is judged by what was seen, never by how sure anyone feels. **State only what you watched happen.** "It ought to work" proves nothing.

## When to use

Work on a task is done and the next move is a commit, a merge, a deploy or a handover.

## Not for

- Auditing an entire repository.
- Slipping new features in.

## Rules

- **Scope**: the files changed for this task, and whatever they reach directly (a shared stylesheet or include touches each page that loads it). The rest of the repository is left alone.
- **Start by assuming it works.** Before changing a line, show the fault with a trigger, a count or a measurement. A bad feeling while reading is not evidence.
- **Only Blockers and Should-fix get fixed.** Other findings are written down and left as they are.
- Do not add dependencies, abstractions, config or renames, unrelated docs or tests, or rewrite code to your own taste.
  - Writing a reproduction or regression test first, when that is feasible, belongs to the fix it covers.
  - Whatever the task itself asks to change is not a matter of taste.
- Saying "this was right already" counts as a result, and brevity is welcome in the report.
- **An unrun gate counts against the change.** Name it and give the reason. A risk must not hide among the passes.
- Note failures and warnings that were there before. Output with warnings is not "clean". An old bug that is small, inside scope and provable can be fixed, marked pre-existing.
- Being asked to review is not permission to edit. Commit, merge and deploy happen only on the user's instruction; a push is printed for them and you never run it.

**Severity**

| Level | What it covers | What you do |
|---|---|---|
| **Blocker** | Broken behaviour or build, a security hole, leaked or lost data, wrong results, a required gate left unrun | Fix |
| **Should-fix** | A clear gain in quality or correctness that is small and contained | Fix |
| **Note** | Matters of taste, guesses, product choices, things outside the task | Mention only |

An unmet acceptance requirement can never be filed as a Note.

## Steps

1. **Fix the scope and the bar.** Reread the request and what "done" means for it. Look at the branch, where it started, and the whole diff with untracked files included.
2. **Take a checkpoint** first: copy the changed files to a place outside the repository. That keeps this task's edits distinct from older uncommitted ones and guards against loss.
3. **Pick up the project's checklist**, if there is one (a review file, or a review part in the agent instructions), with its commands, stack items and protected areas.
4. **First reading: behaviour.** Follow the normal path and one that fails. Test every acceptance point by what happens, since code being present shows nothing. Feed in empty, bad and edge values and stale or partial records, and visit each branch you changed (signed in, signed out, without a profile).
5. **Second reading: attack it.** Go through the diff again asking about who may do what and who owns it, leaks of secrets or data, outside input that ends up in markup, a shell or a query, old callers of each contract, the order of migration and deploy, repeated or retried calls, and two users at once. Any new way to write needs answers: who can call it, is shared state written, is there authentication and a rate limit.
6. **Cover each relevant area**, and write N/A against the others.
   - Correctness, layering and structure
   - Over-building: an abstraction with a single caller, a setting nobody varies, stored state that could be derived
   - Leftovers and unused code
   - Type boundaries: casts nobody checked, outside data taken on trust
   - Screens in the loading, empty, error, disabled and focused states; accessibility; phone-width layout
   - Speed and security
   - Privacy, so that logs and URLs carry nothing personal
   - Settings that assume one environment, and the gap between a local machine and production
7. **Verify by running things.**
   - Type check, lint, tests and the **production** build of the project. Getting a page from a dev server does not verify a build.
   - Use the real thing as its user does, once along the normal path and once along a failing one.
   - A check the project lacks is "not configured", never "passed".
   - When a green result precedes something irreversible, hold it up to the traps listed further down.
8. **Tag every piece of evidence** as *Agent-run* (executed by you just now), *User-confirmed* (they told you they tested it), *Inferred* (read from the code, not run again) or *Blocked* (impossible to run, plus why). Do not roll the four into a single "verified".
9. **Write the report** in this order.
   1. **Verdict**, one of three: **Ship** (all gates ran, all passed), **Ship with notes** (all passed, some named risks are the user's call), **Fix first** (some gate failed or never ran)
   2. **State**: whether the work is local, committed or pushed, and whether CI saw the exact last commit
   3. **Blockers**, each with `file:line`, the fault, what sets it off and the remedy
   4. **Should-fix**, laid out likewise
   5. **Notes**: items left untouched on purpose, with reasons
   6. Three separate lists: **Verified** (each with its proving number or output), **Not verified**, **Pre-existing**; say which areas were N/A
10. **Now repair** Blockers and Should-fix items, and nothing else, provided edits are allowed. Repeat the checks they affect, reread the resulting diff and say which findings changed status.
11. **Leave committing alone** until the user asks. A deploy does not end the review: probe the live system again for the markers you used locally, with one control that has to keep passing.

## Verification traps: green results on broken things

- **Status 200 alone proves little.** Require the status, a body with content and a counted marker. Give each probe a control that must still succeed, and show that the old thing is gone as well as the new one there.
- **Counting lines differs from counting matches**, and after `cmd | tail && echo OK` the status seen belongs to `tail`. Read the exit code itself.
- **Browsers paper over bad markup.** Compare opening with closing tags in the delivered HTML. Something on screen may still not take a click, so hit-test its middle.
- **A config key or environment variable may be written and then read by nothing.**
- **Every gate needs a way to fail.** A predicate computed twice will always agree with itself, a control may not use the code being tested, and a check that merely reads never goes red. Break the guard once on a disposable copy, never live, with the original saved first, and see a test turn red.
- **A comment, or your own freshly added words, can satisfy a text search.** Assert what must be true instead.
- **Total failure points at the test rig.** Read one output before anything else. An old server still holding the port may answer in place of the new build, so run one per session and put a build marker into the probes.
- **Data:** an "add if missing" statement leaves an existing column's type alone, and production can be stricter than your machine. Make migrations additive, back up before them, and run each twice.
- **Security:** code that only a forged request reaches still counts. Sending out a token differs from checking it, a protected page may return 200 along with its content, and a repair can do more harm than the fault.
- **Once deployed**, probe production with those markers and the control, and set page sizes against the numbers from before.

## Stops

- Asked only to review: report, and edit nothing.
- A required gate will not run: name it with the reason and give **Fix first**.
- Commit, merge and deploy wait for the user's word. Pushing is theirs.

## Done means

The single verdict and its lists are delivered, each permitted fix has been checked again, and no commit was made unasked.

## Examples

- **Minor interface fix.** Ship; local and uncommitted; zero Blockers; a single Should-fix, a stray debug print in `Cart.tsx:88`. Agent-run: types, 42 tests, a production build. Phone width: Inferred.
- **A demanded check is out of reach.** The task wants it confirmed on staging and you have no way in. The verdict is **Fix first** with that point marked Blocked; neither a mock nor a local run replaces it.

## Failure modes

- A review that grows into refactoring.
- A personal preference filed under Should-fix.
- Green obtained by softening a test, loosening a permission or wiping a cache.
- Reporting a lint pass for a project without a lint script.
- Treating a 200 as proof for the user experience, or an older commit's green CI as sign-off.
