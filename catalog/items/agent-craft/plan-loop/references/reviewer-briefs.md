# Reviewer briefs for a plan

Read when: you start a plan reviewer and need to say what it checks and how it answers.

## Both reviewers

- You did not write this plan and have not seen how it was written. Find what will break.
- Do not rewrite or praise it. Where you find no serious problem, report that plainly; never invent one.

## Technical

- Check every claim about the code, a library or a platform against the code or its documentation. "The plan says it exists" is not evidence.
- Trace each part: its inputs, outputs and callers, then its behaviour when it fails, restarts or runs twice at once.
- Look for what is absent: migration and rollback, auth and permissions, empty and error states, limits and quotas, secrets, an upstream change, tests.
- Order: no part may depend on a later one, and each must be checkable alone.
- Done-when: is there a broken build that would still satisfy it?
- List unknowns the plan treats as facts. Each needs an experiment.

Severity: critical = cannot work, loses data, leaks a secret or breaks production. High = fine in a demo and nowhere else, or a later part must be redone. Medium = a true flaw that stays local when repaired. Low = wording or a minor gap.

Ends with one line: ready to build from, yes or no.

## Product

- Restate the request in one sentence. Then compare: which requested things are absent, and which planned things were never requested?
- Walk a first use: what is seen and clicked, where someone waits, gets stuck or loses work.
- Bad days: no data yet, data still arriving, failures, a lost or weak connection, a phone-sized window, another device, an old account with stale records.
- Delivery order: can the first part be tried? Do the parts that carry most risk or value come first?
- What would make the result look like a scaffold and not a finished product?
- Choices of taste belong to the user. Flag any made silently.
- Running cost: money, manual steps, things someone must remember.
- Add accessibility and translation when the product needs them.

Severity: critical = does not deliver the request or the main path cannot be finished. High = would be rejected at first sight, or large unrequested scope. Medium = friction people will often hit. Low = finishing touches.

Ends with two lists: cut, and ask the user.

## Answer shape

A table: severity, place in the plan, finding, evidence or scenario, concrete change.
