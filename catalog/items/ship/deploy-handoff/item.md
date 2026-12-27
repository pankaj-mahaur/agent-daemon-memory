---
name: deploy-handoff
description: "Use when an admin, client or teammate releases to production in your place: one command at a time with the output to expect, a unique success marker and the message to send them."
argument-hint: "[project] [environment]"
---
# Deploy hand-off

You prepare and check; another person runs the commands. The costly mistake is a pasted block that half fails while everyone reads it as success.

## When to use

- An operations person, a client or a teammate will run the deploy.
- You are asked for the commands to hand to whoever has server access.

## Not for

- A deploy that you run yourself with the user's approval.
- A status note with no commands in it.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| roles | none |
| gate | per-action |
| isolation | none |

1. Settle who is who: you prepare, the user approves and merges, the operator runs. Name who does build, gates, push, merge, migrate, deploy, verify and the rollback decision. Ask for the environment, how the operator reaches the server (their own jump host alias, their shared session) and what they may access.
2. Prepare: the exact commit merged where the server takes it, gates passed with output, migrations and new variable names listed (never values), rollback command written, and the backup and restore commands for whatever will be written (database, configuration).
3. Choose a marker only the new version has: a version endpoint, a commit id in the page, a new asset name. Check it is absent now. A bare 200 is not proof.
4. Send the message below as the briefing, before the first command. It gives an overview of the steps; the commands themselves follow one by one.
5. Hand over read-only checks first: host, user, folder, current commit, free disk, service state. Record this baseline.
6. Make the backup the first command after those checks. Have the operator show that the file exists and has a sensible size.
7. Give one command at a time. State the machine, user and folder, what it does, the expected output and what to do if it differs: stop and paste. Wait for the result before the next one.
8. Put long commands in a detached or reattachable session with a progress line, so a dropped connection does not kill them.
9. Do not type into another person's session; read a shared one only when allowed. Private keys never go to an intermediate machine or into a chat. The operator types secrets on the server, and pasted output must not contain them.
10. Verify from outside the server: marker present, error text absent, then service state and new log errors. Repeat a few minutes later.
11. On failure, stop, hand over the rollback command the same way, and confirm the old version is back.
12. Record what was deployed, by whom and what is open, and send the operator a short result note.

```text
Subject: [project], [environment]: deploy
Change: one or two plain lines
Version: commit or tag       Window: when
Before you start:
  backup and restore commands; migrations; new variable names;
  neighbours not to touch
Steps: a short numbered overview; commands follow one at a time
Done when: the marker shows
If it fails: stop condition and rollback command
Rollback does not undo:
Send back: the output after each command; reach me at
```

## Stops

- Hand over nothing before the rollback command is known.
- Stop on any output that differs from the expected one.
- You never push or deploy in this workflow.

## Done means

- Every command has its pasted result and the marker is seen live.
- The briefing, the result note and the record are written, open items named.
- Lessons go to wrap-up.

## Failure modes

- Empty output read as clean, when the operator may lack permission to read the log.
- The script's success message accepted in place of the live check.
- Assuming the operator's alias forwards a port that it does not.
