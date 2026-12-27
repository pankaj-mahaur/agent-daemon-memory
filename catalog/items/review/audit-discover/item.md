---
name: audit-discover
description: "Use for looking over a whole feature, API or area to say what is broken or weak: security, speed, launch, docs or dependencies. Independent reviewers, one ranked list, code left as is."
---
# Audit and report, no fixes

## When to use

- You want problems found across a surface (sign-in, an API, a docs set, the dependencies) and no edits.
- Fixing comes later, as its own run that you start.

## Not for

- Signing off one change: use final-review.
- Working through findings you already have.
- Debugging one reported failure.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | panel |
| scope | one surface with its paths and exclusions (required) |
| kind | security, perf, prod, docs, a11y, deps or dead-code |
| roles | none |
| gate | a yes to the cost line before a wide run; per-action for anything that is not a read |
| stop.check | every chosen lens returned, every kept finding scored, and traced or marked investigate |
| caps | at most 4 lenses; perRun 24 |
| cost-line | 4 + 1 |
| stagnation | a further round adds no new root cause |
| isolation | none (the report files are the only writes) |

1. Write the scope in one line: surface, paths, what is left out. With several surfaces, take one at a time, riskiest first: sign-in and permissions, inbound callbacks, jobs, data layer, logging, client state, error screens, build.
2. Read what the project says it should do, what is known broken and earlier audit reports. For security and data audits, mark the trust boundaries (browser, proxy, API, database, cache, workers).
3. Run it where that is safe: start it, use it, run its non-writing checks. Note "ran" or "read only"; a config file is not proof that something is live.
4. Pick the kind. Use the matching audit method if you have it installed; if not, the lens cards carry it alone and the report says so. Cards are in <<item:lens-cards>>.

| Kind | Method | Lenses |
|---|---|---|
| security | security audit | security-auth, security-input, secrets-and-config |
| perf | performance-audit | performance, state-and-concurrency |
| prod | readiness-audit | deploy-and-ops, secrets-and-config, cost-and-spend |
| docs | <<item:docs-audit>> | docs-drift |
| a11y | <<item:a11y-pass>> in report mode, which changes no file | accessibility |
| deps | dependency-audit | dependency-and-supply-chain, licence-and-provenance |
| dead-code | dead-code-review, report only | simplifier |

5. Start one fresh reader per lens. Each gets the scope and its card, and no conclusions from you or from the others. Readers only read and run commands that change nothing. Without helpers, run the lenses one after another and keep each list apart. A normal run is at most 5 calls. A surface too large for one reader makes the run wide: split it into separate slices and run the same lenses over each, plus one scorer. For 9 calls or more, print the total and wait for a yes. A wide run may add a second round over the paths the first left unread; it ends the run if it adds no new root cause.
6. A separate scorer rates each finding 0 to 100 on how sure and how harmful. Drop those under 50 and say how many, but keep one that would be serious if true and cannot yet be settled. Drop what the linter or compiler already reports. If the scope is a change, list older problems apart.
7. Trace or reproduce every kept finding. Drop those shown to be wrong or harmless, and count them. One you cannot settle stays only if it would be serious, marked "investigate" with the evidence that would settle it; drop and count the rest.
8. Merge by root cause (ten symptoms of one cause are one finding) and rank: Blocker, Should-fix, Note. For security, critical and high are Blocker, medium is Should-fix, low is Note.
9. Each finding carries: title, severity, file and line (or "pattern-level"), failing scenario (input or state, path, wrong outcome), who or what data is affected, smallest fix in one sentence, how to verify. An "investigate" finding also names the missing evidence.
10. Find an existing report or progress file for this surface before creating one. Write the report (scope; method: lenses, ran or read; findings; fix chunks in dependency order; not audited) and a progress file with id, severity, status open, evidence and check per finding.
11. Offer the fixing run. Do not start it.

## Stops

- No scope you can state in one line: ask.
- A check would write to a live system: leave it out and list it as not checked.
- A secret value shows up: record where, never the value.
- Call cap reached: label the run capped and list what remains.

## Done means

- The report and progress file exist, and no audited file changed.
- The run is labelled converged (stop check met) or capped.
- A clean surface is reported as clean, with what was checked. No severity is raised to look thorough.
- Lessons go to the project's wrap-up.

## Failure modes

- Padding with style notes. Three real blockers beat thirty nits.
- Proposing a rewrite where a finding was asked for.
- Saying nothing about areas you did not look at, which reads as "fine".
