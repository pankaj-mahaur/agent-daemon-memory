---
name: ci-test-failure-patterns
description: "Use when tests pass locally but fail on CI, or fail on one OS or in Docker only. Lookup table of symptom, cause and fix for paths, line endings, timeouts, environment and shell differences."
---
# CI test failure patterns

Search for your symptom. Each row is a difference between machines, not a reason to loosen a test.

## Paths and filesystems

| Symptom | Cause | Fix |
|---|---|---|
| two paths to the same temp folder compare unequal on macOS | `/tmp` and `/var` are symlinks into `/private` | resolve both sides to real paths before comparing |
| same on Windows, with a `~1` in one path | the temp variable holds a short 8.3 name | resolve with the native real-path call |
| a module is not found on Linux only | letter case differs from the file name | match the case exactly |
| a test of another platform's paths flips by runner | made-up paths are parsed with the host's rules | call the POSIX or Windows path functions explicitly |
| "which file is newer" fails now and then | two writes got the same timestamp | set the modification time in the test |
| golden file differs only by line endings | checkout converted to CRLF | pin line endings in `.gitattributes` |

## Processes and cleanup

| Symptom | Cause | Fix |
|---|---|---|
| temp folder removal fails with "not empty" or "busy", or the folder comes back | a detached child is still writing | wait for it, stop it, or disable the background job in the test |
| the same after creating commits | git started background maintenance | set `maintenance.auto` to false in the test repository |
| creating a lock file fails with a permission error on Windows | the previous file is still being deleted | retry that error briefly in the lock code |
| a process reported dead although it is working | the sandbox or container has its own process ids | observe its effect, not its pid |
| test is cancelled with a promise still pending | the only timer was unreferenced, so the event loop ended | keep a referenced handle while the test waits |
| the job hangs until the time limit | a prompt opened the console device and waits | inject the input; prompt only when stdin is a terminal |

## Shells and environment

| Symptom | Cause | Fix |
|---|---|---|
| an argument starting with `/` arrives as a Windows path | Git Bash path conversion | set `MSYS_NO_PATHCONV=1` for that one command, never for the whole suite |
| a variable is missing only on Windows after copying the environment | names ignore case there, but a plain copy does not (`Path`, `PATH`) | look the name up without regard to case |
| first PowerShell call times out on a fresh runner | cold start is slow | give that step its own longer limit, measured |
| commit fails asking who you are | the runner has no git identity | set one inside the test repository |
| branch `main` not found in a fixture | the runner's default branch name differs | name the branch at `git init` |
| history or tag lookups come up empty | shallow checkout | fetch the depth the test needs |
| date or number assertions off | another time zone or locale | set both in the test |

## Runners and output

| Symptom | Cause | Fix |
|---|---|---|
| compiled binary crashes or will not load in a slim container | built for glibc, image uses musl | run that test on a glibc image |
| text on screen is there but the pattern misses it | a long temp path wrapped the line | match across line breaks |
| output parsing finds nothing | the test runner's default reporter differs by version or without a terminal | choose the reporter explicitly |
| a speed limit fails on shared or slow disks | the limit measures the machine's load | compare with a reference measured in the same run |
| many unrelated tests fail at once on one machine | a stray repository or config file above the temp folder | remove the stray only if it is yours; make tests set their own root |
| job cancelled after a long wait, no steps ran | no runner was assigned | rerun; not a code fault |
