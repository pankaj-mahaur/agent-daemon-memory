---
name: fresh-clone-smoke-test
description: "Use when checking that the README install steps work from scratch on a clean copy, so a newcomer can set the project up unaided. Clones into an empty folder, runs it and lists what is missing."
---
# Fresh-clone smoke test

Find out what the README fails to say. A project that works in your own checkout proves little: the checkout holds files, settings and habits a newcomer does not have.

## When to use

- Before a release, a public launch or handing the project to someone.
- After changing install steps, dependencies, required settings or the build.
- Someone says setup failed for them and it works for you.

## Not for

- Running the test suite on your working copy.
- Repairing a machine where an install is already broken.
- Testing a deployed service. This stops at a working local copy.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | light |
| scope | project |
| roles | none |
| gate | per-action |
| isolation | new folder outside every project |

1. Note what will be tested: the remote address, the branch and the commit. A clone takes only what was pushed: if the commit is not on the remote, stop and ask the user to push it, or print the push command for them.
2. Make a new empty folder outside every project, so that no parent folder lends it settings or instruction files. Clone the noted branch from the remote, not from your local path: `git clone --branch <branch> <remote> <new folder>`. Run `git rev-parse HEAD` in it; if it does not match the noted commit, stop.
3. Look for leftovers on the machine: a global install of the same tool, its settings folder, environment variables the project reads, a service already on its port. Record each one. Where you can, run the test in a spare user account or a container; where you cannot, say in the report that these may have helped.
4. Read only the README, and the pages it links to. Do not open the source, your notes or your shell history.
5. Run its commands in the order written, one at a time, copied exactly. After each, keep the command, the exit code and the last lines of output. Commands a person must run (sign-in, keys, elevated rights) are printed for them, one at a time.
6. When a step fails or is missing, write a gap row before you work round it. Then make the smallest fix a newcomer could have guessed. If they could not have guessed it, mark the row `blocker` and say where your knowledge came from.
7. Run the health command the README names (`doctor`, `status`, `--version` or the like). Check that the path and version it reports belong to the new folder, not to an older install. No such command is itself a gap.
8. Run one smoke test: the main thing the project is for, with a real input and a visible result. A server that starts is not enough; send it one request and read the answer.
9. Report the gap list, then cleanup commands limited to the new folder and what this run added. Compare with the leftovers from step 3 and name anything that was already there as not to be removed. Print the commands and run none of them.

```text
| # | README step | What happened | What I had to know | Severity | README fix |
|---|---|---|---|---|---|
```

Severity: `blocker` (cannot continue without outside knowledge), `friction` (guessable), `wording`.

## Stops

- The commit to test is not on the remote. Ask the user to push it, or print the push command.
- The cloned commit differs from the noted one.
- Before a step that installs system-wide, changes shell profiles, uses elevated rights or costs money.
- A step needs a real secret or a production system. Ask for a test value, or mark the step not tested.
- A step would delete or overwrite something that existed before the run. Print it instead.
- The README pipes a download into a shell: read the script first, or stop.

## Done means

- The commit tested is named.
- Health command and smoke test each show their real output, or are marked failed or not run.
- Every workaround has a gap row with a proposed README line.
- Cleanup commands are printed and nothing was deleted.
- A lesson worth keeping was offered at wrap-up.

## Failure modes

- Fixing as you go without writing it down. The run then passes and the README stays wrong.
- Trusting a green health command that resolved to the old global install.
- A warm package cache or a saved sign-in carries a step that fails for others. Name it under untested.
- Re-running after README edits in the same folder. Start again from an empty one.
