---
name: security-advisory-triage
description: "Use when a CVE, security flaw or vulnerability alert lands: is anything affected? Finds every copy on your servers, apps and images, checks versions and exposure, then patches and proves the fix."
---
# Security advisory triage

The copy you forget stays open. Build the full list first and judge afterwards.

## When to use

- "Are we hit by this?" about a published flaw.
- A scanner flags a package or image and someone has to decide what it means.

## Not for

- A server or account that looks broken into: <<item:compromise-response>>.
- Routine dependency updates with no advisory behind them.
- A leaked key or token: replace it first.
- A review of your own code for security flaws.

## Steps

1. Open the original bulletin, since a forwarded summary drops conditions. Note the vulnerable releases, the fixed ones, what the attacker must already have, and any reports of live abuse.
2. List the copies: each service and server, build machines, the images your images start from, code copied into repositories, interpreters shipped inside editors or tools, stray installs in other accounts.
3. Ask each copy which release it is: its own version flag, the lockfile's resolved entry, the files inside the image. A manifest range says nothing, and Linux distributions often fix a flaw while keeping the old upstream number, so read their tracker.

| File | Read when: |
|---|---|
| references/version-checks.md | you need commands for packages or container images |

4. Rate reach per copy: open to the internet or local only, weak feature enabled or not, and which data and credentials sit behind it.
5. Lead the reply with a grid.

```text
system | version found | affected (yes/no/unknown) | exposure | action
```

"Unknown" is a valid cell and must not turn into "no". A vulnerable release with the weak feature off is "yes, not exploitable now": quote the setting you read, and still give it a patch date, because the setting can change. A copy that is not affected gets one line:

```text
system | version found | not affected because | evidence | date
```

6. Queue the fixes by danger: what strangers can reach comes first. Give each a target release, the restart it forces and the way back.
7. Take a snapshot, then change one system at a time. Update packages through the lockfile and run {test command}. For containers, name the fixed image by exact tag or digest, pull, recreate everything built on it, and keep the previous image until the new one passes.
8. Go back down the list and measure again by the method of step 3. If a number cannot be trusted, find a harmless behaviour that only the repaired build shows. Never fire an exploit at production.
9. Write the outcome into the infrastructure notes, including what is still open.

## Stops

- Signs of a break-in turn this into an incident: stop patching, leave the evidence as it is and follow <<item:compromise-response>>.
- Restarting or patching anything shared or live waits for approval.
- Keep host names, log lines and secrets out of web searches and public trackers.

## Done means

- Each listed copy shows a measured release, or why none could be measured.
- Affected lines are fixed and re-measured, or carry an owner and a date.
- Hiding places and lessons found on the way were handed to wrap-up.

## Failure modes

- "We run the latest", said from memory.
- The obvious install is updated and a bundled one is not.
- The file on disk is new but the old process is still running.
- A moving tag serves a stale cached image.
- Evidence is wiped by a hasty rebuild.

## Project add-on

Empty by default. A project can list its systems, image owners and where findings are recorded.
