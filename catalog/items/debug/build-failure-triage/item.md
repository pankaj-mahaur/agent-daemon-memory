---
name: build-failure-triage
description: "Use when a local build, compile, install or type check fails with an error, a module is not found, or it worked before and broke after a pull or upgrade. Finds the first real error and cause."
---
# Build failure triage

Most wasted hours come from fixing the last line of the output, or from changing several things on a guess. Find the first error and prove which layer it is in.

## When to use

- A build, install or type check fails on your machine.
- It worked before and fails after a pull, an upgrade or a machine change.
- The user pastes raw build output with a few words.

## Not for

- Red checks on the build server only. Read that run first.
- A test that passes and fails on unchanged code. That is a flake hunt.
- A running application that misbehaves. Use runtime debugging.

## Steps

1. Get the exact command, the folder it ran in and the whole output, saved to a file. Note the OS, runtime version, package manager version, and whether it ran in a terminal or an editor.
2. Search from the top for the first error. Later errors are usually fallout. Say which warnings are known and harmless.
3. Check the input is current: right branch, pull done, dependencies installed since the lockfile changed. Compare the runtime and package manager versions with the ones the project pins (manifest, version file, build server config). If two places pin different versions, that is a finding.
4. Name the layer, using the table and then the symptom list.

If the layer is not clear, make a second checkout in a new folder (a fresh clone or `git worktree add`), install from the lockfile there and run the same command. Leave the original folder untouched.

| Layer | How to tell |
|---|---|
| dependencies | fails during install, or a module cannot be found |
| native binaries | loading a compiled module fails, or a binary for another platform |
| stale state | passes on a clean checkout, fails here, or the reverse |
| environment | differs between two shells, the editor and the terminal, or two machines |
| code | same error from a clean checkout on the pinned versions |

| File | Read when: |
|---|---|
| references/symptoms.md | you have the first error text |

5. Run it cold once. Move the incremental cache and build output aside (for TypeScript, the `.tsbuildinfo` file), then rerun. A type check that passed only because of the cache was never a pass.
6. Change one thing, rerun the same command, and record the result. Undo a change that did nothing.
7. Report the first error, the layer, the evidence, the change and the command that now passes. If it works but the cause is unknown, say that.

## Stops

- Three fixes failed: stop and question the approach, for example whether the dependency still supports your runtime or hardware.
- The fix needs a global install, a runtime version change or deleting the lockfile: ask first.
- The user says it works and wants to move on: end, and note that the root cause is open.

## Done means

- The original command passes, cold, with the same flags.
- The diff holds only the change that fixed it.
- The cause is stated, or stated as unknown.

## Failure modes

- Deleting the lockfile to "start fresh": it upgrades many packages and hides the real change.
- Silencing the type error with a cast or an ignore comment and calling it fixed.
- Debugging on output from before the last pull or edit.
