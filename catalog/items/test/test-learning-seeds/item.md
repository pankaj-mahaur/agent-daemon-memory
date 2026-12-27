---
name: test-learning-seeds
description: "Use when setting up what an assistant remembers about testing and proof in a project. Eleven starter lessons on checks that misled, failed early or were oversized, each with its limit."
---
# Test and proof lessons

Starter lessons for a project's memory. Each arrives waiting for your review, and the Not when column says where it did not hold.

## Lessons

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| A task was about to be reported done after a code change | The first manual try by the person failed | The proof did not match the change: a passing build had stood in for behaviour | The changed path was exercised: a test for logic, a real request for a server, the screen for a UI | The change was text only and reading it was the check |
| A server change had been checked by status code | The status was 200 and the feature was still broken | The body was never read | The response body was compared with what was expected | The endpoint only reported that the process was up |
| A local server check had passed | The change had no effect anywhere | An older process still held the port and answered | The listener on the port was identified before the result was trusted | The test harness started the server on a fresh free port itself |
| A new assertion had passed on its first run | It kept passing when the feature was off | It matched an empty or unrelated response | The feature was broken on a disposable copy and the check was seen to fail | The same test had already failed before the fix |
| A deploy had been checked on the live address | The old behaviour was still served | A cache answered instead of the new build | A build identifier was read past the cache | No cache sat between the client and the service |
| A setting had been verified by reading its file | The running service behaved as before | The process had not reloaded it, or another source overrode it | The effective value was read from the running system | The value was read fresh on every request |
| A data migration had finished without errors | Some records were wrong or missing | Exit status had been taken as proof of the data | Row counts and sampled records were compared before and after | The migration touched no existing rows, and that was confirmed |
| A local incremental type check had passed | A clean run elsewhere failed | State left by an earlier run had shaped the local result | The check was repeated without the saved build state | The tool was already run from a clean checkout |
| Tests had passed on a case-insensitive disk | An import was not found on the build server | The file name differed only in letter case | The import was spelled exactly as the file on disk | Local and build systems both treated case as significant |
| A pipeline had failed within seconds on every run | Code commits did not change the outcome | Setup had failed, such as a missing secret, and the named step never ran | The log of the first failing step was read | The log showed the failure came from the code under test |
| A small copy edit had gone through the full check routine | Much time went for no added certainty | The proof was not sized to the risk | One look at the rendered text was taken as enough | The text was legal, pricing or parsed by code |
