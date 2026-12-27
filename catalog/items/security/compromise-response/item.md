---
name: compromise-response
description: "Use when a machine, server, site or account may be hacked or infected: contain it, rotate access from a clean device, hunt for what stays behind, then rebuild or restore."
argument-hint: "[what you saw, and on which machine or account]"
---
# Compromise response

A scanner that removes what it found has not ended the intrusion. Stolen sessions, keys and added logins keep working.

## When to use

- A scanner flagged malware, or a machine or site behaves as if someone else is using it.
- An account shows logins, mail rules, devices or charges you did not make.
- A provider, client or visitor reports that your site or server is abusing them.

## Not for

- One secret committed or pasted somewhere, with no sign of intrusion: <<item:secret-leak-response>>.
- A vulnerability notice with nothing exploited: <<item:security-advisory-triage>>.
- A service that is down with no sign of an attacker.
- Systems you do not own or are not asked to defend.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | pipeline |
| size | one incident: the affected machine, plus every account it could reach |
| scope | your own systems or ones you are asked to defend |
| roles | none |
| gate | plan for containment and rotation; per-action for every deletion, revocation, rebuild or shutdown |
| isolation | none |

1. **Ask where this session runs.** If it runs on the suspect machine, give the user the full plan and timeline to carry to a clean device before anything is disconnected, and continue there.
2. **Write the report back** in your own words: what was seen, when, on what, what has already been done, and the scanner's counts as printed. Start a timeline; add every action to it.
3. **Contain.** First disconnect the machine or block its traffic at the firewall or provider. Then, on a cloud server, take a disk snapshot. Only then do anything else; do not wipe or reinstall yet. Prefer leaving it running if someone will examine memory; power it off if it is actively destroying data. Where only an account is affected, sign out all its sessions and suspend unknown apps and keys from a clean device.
4. **Move to a clean device.** Never type a new password on the suspect machine: anything entered there may be captured again.
5. **Rotate, account by account, in this order:** primary email and sign-in provider, password manager, hosting and cloud, source control, databases, third-party API keys, then SSH and deploy keys, package registry tokens and CI secrets. For each:
   - remove unknown recovery details, second factors, users, keys, connected-app grants and mail forwarding rules
   - then change the password or key
   - then sign out all sessions and revoke tokens; a password change alone may leave a stolen cookie or token working

   Put new database passwords and API keys only on a rebuilt system, or a cleaned one where step 8 allows cleaning.
6. **Hunt for what stays behind** with [where to look](references/where-to-look.md). List findings before deleting any, and keep a copy of each as evidence.
7. **Do not trust a clean result alone.** It speaks only for what was actually checked, so read the report for anything skipped or failed. Then run a second, independent tool.
8. **Decide: clean or rebuild.** If the attacker had administrator or root, or you cannot say how far they got, rebuild from a known-good image and restore data only, from a backup older than the first sign. Restore code from source control after reviewing recent commits.
9. **Find the way in** (unpatched software, reused or leaked password, exposed port or panel, rogue extension or download) and close it before reconnecting.
10. **Work out the reach.** For each stolen credential, list what it could reach, and check the provider, repository and tool audit logs for the period for what was accessed.
11. **Tell who needs to know:** clients, hosting provider, users whose data was reachable. Data breaches can carry legal notice deadlines; check the current rule for your places of business early.
12. **Watch** for at least a few weeks: logins, outbound traffic, new scheduled jobs, changed files.

## Stops

- Before any deletion, revocation that could lock you out, rebuild or shutdown: show the exact list and wait for a yes.
- Signs of theft, extortion or other people's data exposed: bring in a professional responder and keep the evidence untouched.
- Never paste a password, key or recovery code into the chat; refer to it by name.
- No clean device available: say so and do not rotate from the suspect one.

## Done means

The entry point is named or recorded as unknown, access is rotated and old sessions revoked, an affected system is rebuilt where step 8 requires it, or else cleaned, with two independent tools clean and the where-to-look list worked through, and the timeline lists what was and was not verified. Say "unknown" where it is. Hand any lasting lesson to wrap-up.

## Failure modes

- Changing passwords on the infected machine.
- Removing the flagged files and reconnecting with the same keys.
- Restoring a backup taken after the intrusion began.
- Wiping first and losing the only record of how they got in.
