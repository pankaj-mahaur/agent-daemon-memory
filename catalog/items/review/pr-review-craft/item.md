---
name: pr-review-craft
description: "Use when reviewing someone's pull request, or your own before asking. A fixed reading order, four severity classes, comments that say what, why and what instead, and a clear decision."
---

# Pull request review craft

Read in the order of what is costly to change, label every comment, and end with a decision.

## When to use

- "Review my teammate's pull request."
- "How should I word these review comments?"
- "Self-review before I open the PR."

## Not for

- Signing off your own work for release.
- A bug hunt on a page or feature that ends in fixes. Use <<item:deep-review>>.
- A machine second opinion on a diff.
- Re-running a description's claimed checks before a merge.

## Steps

1. Intent first: title, description, linked issue. What behaviour changes, what scope is claimed, which trade-offs are stated, and does the diff match? With no description, ask for one. If the intent is unclear, ask before reading on.
2. Skim the file list, then read the expensive parts first, not alphabetically: data model and migrations, API contract, new dependencies.
3. Logic: normal path; error paths (bad input, dependency down, swallowed errors); edges (empty, null, zero, maximum, concurrent); security (input reaching queries, missing authorisation, secrets). Read surrounding files and callers, not only the hunks. Run the change, with care: first read its install scripts, new dependencies and migrations, then run it in a separate checkout or container with test data and no live credentials. If you cannot, say it was not run.
4. Tests after you understand the code: do they cover the described behaviour and the edges you found, test behaviour rather than internals, and fail without the change? Do mocks leave anything real under test?
5. Style last. It blocks only when a written project convention is broken. What a tool can enforce belongs in the tool.
6. Write each comment as defect, consequence, better option, pinned to a file and line. When unsure, ask a question. Avoid "this is wrong", "why didn't you", "add tests" without naming the behaviour, and "I would have done it differently".

```text
Blocking. The retry resends the charge when the reply times out, so a user can pay twice.
Send an idempotency key with the request and reuse it on each retry.
```

7. Class every comment. Use the team's class names if it has them.

| Class | Means |
|---|---|
| Blocking | wrong on the normal path, security hole, data loss, unversioned breaking change, no error handling on a critical path |
| Should-fix | likely edge failure, race, missing test for real behaviour, real performance problem, broken established pattern; fix before merge unless a reason is given |
| Suggestion | optional or preference |
| Praise | something specifically done well; include at least one |

8. Decide: approve, request changes or ask for a split, with the reason in a sentence or two. Group comments by class, then add a short summary. Post inline comments only on lines that are part of the diff; put the rest in the summary.

Per-type checks (migrations, API, security, dependencies) are in <<item:change-type-checklists>>.

Before you ask others to review your own change:

- Read the diff cold, as if a stranger wrote it, and explain every changed file.
- Run the tests and the change.
- Remove debug output and leftover notes, and look for secrets.
- Think what a careless or hostile user could do with each new input.
- Keep one purpose per change.
- Write the description from the final diff, not from memory; say what was not tested, and check it again after merging in the base branch.
- Use only label names that already exist in the repository.

## Stops

- Do not approve what you cannot explain.
- A diff of a couple of thousand lines gets a shallow review: ask for a split, or review it in several sittings.
- Post nothing until the user says yes for that change.
- If posting several comments is interrupted, check what already landed before sending the rest.
- Reply that something is fixed only after the fix is pushed, and name the commit.

## Done means

- Every comment has a class.
- At least one good thing is named.
- The decision and its reason are stated, along with what you did not run.

## Failure modes

- Commenting on names before checking the contract.
- A wall of nits that hides the one blocker.
- Approving on a good first impression, or without ever running the change.
- Blocking on taste.
