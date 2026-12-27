---
name: review-verify-fix
description: "Use when a wide set of pages, forms, routes or files no longer agrees with a reference: agents report findings, others try to refute them, then what survives is fixed and re-measured."
---
# Review, verify, fix

A wide pass where no finding is fixed until someone else has tried to break it, and no fix counts until someone else has measured it.

## When to use

- Many screens, routes or files are checked against one reference (a design, a spec, a security rule).
- The user wants the findings fixed, not only listed, and accepts the cost of several agents.

## Not for

- One diff. A plain review and fix loop is cheaper.
- One doubted claim, or a sweep that ends in a list with no fixes.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | full |
| scope | brief |
| roles | none |
| gate | plan before fan-out; per-action for commits |
| stop.check | a round confirms nothing at medium or above and the suite passes |
| caps | 3 rounds; perRun 29 |
| cost-line | 7 + 7 + 1 + 7 + 7 |
| stagnation | a round finds only faults in earlier fixes |
| isolation | workspace |

1. Name the surface and the reference, and cut the surface into slices by section or by lens. Show the slices, the number of agents and the cost, and wait for a yes. The cost line is the most one round uses: reviewers, verifiers, the first fixer of step 5, parallel fixers, then agents that measure again. So cut at most 7 slices; one verifier or fixer may take several claims. That yes covers one round; each further round needs a new count and a new yes. Run at most four agents at once unless the user asks for more.
2. Record the revision under review. Nobody edits the tree while it is being reviewed or verified: a verdict on a file that changed since is void.
3. Give each slice to a read-only reviewer with the artifact, the criteria and a skip list of known or out-of-scope issues. Leave out what you suspect. Each finding carries severity, file and line, the failing case and how it was measured.
4. Give each claim to a verifier that did not find it. Pass the claim only, without the reviewer's numbers, or the verifier repeats them. It restates the claim as something observable, runs the real thing, makes sure its check can fail (right server and build, not a cache or an empty reply) and returns holds, refuted or not proven, plus anything the reviewer missed. When it refutes, read why: it may have disproved the wording while the defect remains.
5. Fix only what holds. One agent goes first and alone on shared files and components, lists every user of each, and measures them all.
6. Run fixers in parallel, each owning named files. A change needed elsewhere is written down for you, not made. Fixers fix the root cause and never commit; you integrate.
7. Each fixer measures before and after; the after result is provisional while others are still editing. Once all fixers of the round have stopped, integrate and record the new revision. A different agent then measures again on it: a fix is new code nobody has reviewed. For a guard or security fix, break the new check on a disposable copy and confirm a test fails.
8. A refactor goes as sequential steps you make yourself. Capture reference output before the first step and compare ordered lines after each; comparing as sets lets reordering and duplicates through. Commit only as the project's rules allow.
9. Run `{test command}` and review the whole change. Start another round on what is left. If a round finds only faults in earlier fixes, stop reading diffs and check the whole surface against one blunt rule that must always hold.

Without subagents, run each stage in a fresh session and say the independence is weaker.

## Stops

- The third round still finds a high-severity problem: the design is wrong. Report `capped` with what is open.
- Green would need a weaker test, a wider permission or a removed check: stop and ask.
- An agent failed: list what it already wrote before you run it again.

## Done means

- The last round confirmed nothing at medium or above and the suite passed: report `converged`, else `capped`.
- The report lists confirmed, refuted, not proven and not covered. Nothing only read is called verified.
- Lessons about recurring defect types are offered at wrap-up.

## Failure modes

- An agent says done and nobody opens the files or reruns its check.
- A wait loop that searches the process list for a command name matches itself and never ends.
- Two slices own the same file and one fix silently overwrites the other.
