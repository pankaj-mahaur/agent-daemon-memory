---
name: ci-pipeline-audit
description: "Use when CI builds got slow or queue, checks should be faster without losing tests, or nobody knows what really runs on merge. Audits the whole pipeline setup and proves what each check protects."
argument-hint: "[slow|flaky|too-green|noisy] [baseline revision] [investigate|fix]"
---
# CI pipeline audit

Find what protection the checks still give, and what cost can go while that protection stays. A verified fix, an evidenced recommendation and a decision to stop are all good results.

## When to use

- Runs got slow, or jobs wait long to start.
- Something that should have failed went green, or nobody is sure a test runs.
- Failures come and go across runs and point at the pipeline, a cache or shared artifacts.
- You plan to cache, prune or parallelise and want proof that nothing is lost.

## Not for

- One red test or one failed run: use <<item:debug-triage>>.
- Writing a new pipeline: use `ci-pipeline-starter`.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | standard |
| scope | project |
| roles | none |
| gate | plan, per-action |
| isolation | worktree |

For GitHub Actions read [the GitHub Actions notes](references/stack-github-actions.md) first.

1. Fix the scope. Asked to investigate means no lasting edits: temporary changes go only in a disposable worktree or throwaway branch with its own cache key, never on the shared branch or cache, and are discarded afterwards. Keep notes outside the repository.
2. Pin the baseline: revision, pipeline file revision, command, tool versions, host, selected tests, instrumentation, prerequisites. An old run is evidence only for the revision it ran. Follow the repository's own test notes.
3. Trace to what really executes: triggers, path filters, job graph, shared actions, manifest scripts, test discovery, who builds each artifact, who reads each report. Include generated files, runtime registration and spawned processes.
4. Check selection both ways. Every required file is found once per intended configuration. A test named explicitly but missing, or a missing required report, must end red. In the disposable copy, change a file the path filter should match and one it should not.
5. Pick suspects from existing timing and failure artifacts, then run only what a baseline needs.
6. Prove each suspicion. State the expected behaviour and its owner, then reproduce it against the real code.
   - Suspicious green: in a disposable copy, break the behaviour and confirm the gate turns red, then restore. Tests can repeat their own mock, import dead code or swallow a child process failure.
   - Drift: compare fixtures and mocks with what the real code, protocol and tool versions accept now. Keep deliberately bad fixtures and assert they are rejected.
   - Pruning or shared setup: map every distinct assertion to a scenario that stays, including malformed input, cancellation, cleanup failure, permissions and concurrency.
   - Report fake, boundary and real-engine evidence separately, and name what was skipped.
7. Classify each finding as reproduced defect, supported cost, hypothesis or no evidence available. Record command, output, exit status and other explanations. Retry only to test a named transient cause and keep the first failure.
   - Flaky: compare the failing revision with a clean baseline before blaming the change. Look for shared writers (give each one owner or a lock) and shared test state (give each test its own). A worker cap does not limit the processes each test spawns. A passing retry proves neither the cause nor a fix.
8. Measure before claiming speed. Compare equal completed work: same tests and count, skips, assertions, result code, coverage floor over the same files, tools and host.
   - Read both the child process result and its report: a profiling wrapper can exit 0 over a failed command.
   - Record wall time, CPU time and peak memory of the whole process family, and say which memory measure and sampling interval.
   - Separate cold, warm build and warm runtime cache. Repeat or alternate runs when noise could decide.
   - Split setup, build, tests, coverage, dependency wait and runner queue. Delay from creation to start includes dependency wait, so find when the job became eligible before blaming runners.
9. For each cache or artifact, follow it from producer to every reader and compare the key with the real inputs. In the disposable copy, change one input and see a miss. Try a restore miss, a half-finished producer and a stale report. Never let a cached pass stand in for a live check of a host or provider.
10. Expand the matrix and read every job before saying the run passed. Look at the required gate when a dependency failed, was cancelled or was skipped. A missing or malformed required result fails closed.
11. For log noise, keep exit codes, errors, counts and full machine-readable files. In the disposable copy, inject an error into authored code and confirm it still fails.
12. Cut cost in this order: proven duplicate preparation, reused immutable setup, fewer process launches, and only then coverage.
13. With authority to change: make the smallest structural fix, add a test that is red before it for this fault, retest consumers and cache or discovery behaviour, then get current-head CI. Merge only if that was granted.
14. Report per issue: revision, reproduction, consequence, correction, limits. Give speed as workload plus numbers, never a bare percentage.

## Stops

- No authority to change: report only.
- The baseline cannot be reproduced: record the finding as a hypothesis and say what evidence is missing.
- The remaining gain is unproven, or would trade correctness for guessed speed.

## Done means

- Every finding has a class and a command or artifact behind it.
- Any claimed speedup rests on equal work; any new guard has been seen to fail.
- Unmeasured parts are named.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- A green wrapper over a failed child, a stale success report or a skipped job read as a pass. This costs most, because nobody looks again.
- Getting green with blanket retries, longer timeouts, silenced errors or deleted assertions.
- Comparing runs that did different work.
