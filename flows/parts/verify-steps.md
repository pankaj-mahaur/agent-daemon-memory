### Verification evidence

When the memory server is connected, the `tester` verifies with its tools, not the shell, after it runs the checks: `verify_run` (budget `agent`, cwd = the run's workspace root) and `verify_trust` (cwd = the same root, base = the run's base snapshot, so a test the run skipped, weakened or deleted is flagged). Their verdict and trust flags go into the review input, and the run result carries them as `verification`.

- Only the verdict `pass` is a pass. `fail`, `incomplete`, `counts-unknown` (tests ran, exit 0, counts unknown), `nothing`, `no-tests` and `not-run` are reported as they are, never as passing.
- A read-only or plan-only work mode runs nothing: `verify_run` answers `not-run` and the run says so.
- Without the memory server the verify tools are missing: say "verification was not run: the checks ran as plain commands and carry no verify evidence", and never claim a pass from them.

Before you say done, with the memory server connected, call `verify_status` with cwd = the run's workspace root as the evidence gate, and give the run's `verification` verdict word with the checks' evidence. If it is not `pass`, the answer is "not verified", with the word.
