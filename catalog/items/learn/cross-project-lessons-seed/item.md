---
name: cross-project-lessons-seed
---
# Cross-project gotchas seed: common traps

## Lessons

These are starting notes, not rules. Offer each as a pending note; keep only those the user accepts for this project.

| When | Symptom | Cause | Fix | Not when |
|---|---|---|---|---|
| A branch was cut from a remote branch | A later push targets the base | A remote start point becomes upstream by default | Create it with tracking off (no-track option); verify: upstream column is empty before the first push | The branch should follow that base |
| A general branching habit was applied | Wrong or unwanted branch | A default was taken for the project rule | Read the instruction file or recent history; verify: branch matches what they show | Nothing is stated and the user chose |
| Files were committed one at a time | A commit carries an extra file or deletion | The index already held changes | Read the staged list before the first commit; verify: each commit summary lists only the intended file | All staged work belongs in one commit |
| A review finding was fixed | The next round faults the fix | The fix skipped the checks the first code had | Verify it the same way and aim the next review at it; verify: the check ran on the fixed code | Text change with no behaviour |
| A delegated worker hung or reported failure | A rerun duplicates or clobbers files | Status differs from what was written | Stop a silent one at about triple the peers' time, list its output before rerunning; after two spend-limit failures, do it yourself; verify: folder was read | The worker only reads |
| A script rewrote a file in place | Empty or cut file after an error | Opening for write truncates first | Build the content, write a temporary file, rename over; verify: size and item count match | Appending only |
| A deploy tool said success | Old behaviour still served | The report covers the command, not the running service | Ask the live service for a marker of the new build and one of an older change; verify: both returned | Nothing is served |
| A status was copied from an old note | New document states what is no longer true | Notes are snapshots | Check live state while writing and correct the old note; verify: a fresh source read backs each status | The text is history |
| A server was expected on a port | Probes pass against a stale process, or the wrong one gets killed | A port number does not identify a program | Read the listener's command line; stop only what you started, else ask; verify: it names the expected build | Your own isolated port just opened |
| One of several parallel files was fixed | Same fault elsewhere | The set was recalled from memory | List the set from disk (platforms, locales, endpoints); verify: the report names each with a result | There is only one |
| A key had to be confirmed | Value lands in logs or chat | Printing was the easy check | Compare digests or the last four characters; if a scanner flags a placeholder, exempt that placeholder value, not the variable name, and never put a real secret in an exemption; verify: no full value in output | A public identifier |
| An advisory was patched | Old version still runs | A floating tag reused a cache, or a consumer was not rebuilt | Pin the fixed release, rebuild every dependant, keep the old artifact for rollback; verify: each reports the new version | The part is not shipped |
| Docs listed a backup, alert or fallback | It was needed and nothing happened | Written down, never exercised | Trigger it once on purpose, on a safe target; verify: one delivery or restore observed | Marked as planned |
| A search or status command printed nothing | Something that exists is declared absent | Crash, wrong scope or swallowed error look the same | Search for something known to exist, or use a second method; verify: the control returns a hit | It reports zero and the control passes |
