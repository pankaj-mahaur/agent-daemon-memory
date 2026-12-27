---
name: unattended-run-checklist
description: "Use when an agent or job will run on its own, such as overnight or on a schedule, and should not stall on a prompt, overspend or do damage. A list of limits, permissions and checks."
---
# Unattended run checklist

Go through this before a run nobody watches. Host limits and scheduling features change, so look them up in its documentation.

## Consent

Each of these needs the person's request, with its scope and target folder:

- [ ] creating a schedule, or sending work to a remote agent
- [ ] writing persistent memory
- [ ] controlling the computer or a browser
- [ ] posting outside, or changing a third party's resources
- [ ] spending money
- [ ] reading private messages

Recurring jobs report only by default. One that sends or changes things needs the person's explicit request for that action and a reviewed dry run first: it writes what it would send or change to a local queue file.

## Brakes

- [ ] Caps on iterations, time and spend. Look up and print the tool's defaults; an uncapped loop can run many rounds for hours.
- [ ] A stop file the loop checks each round. Know how to remove it before the next run.

## Sandbox and secrets

- [ ] Writes limited to the workspace. Full access only if the person asked for it.
- [ ] Run inside the project folder, not the home folder, so the work starts from the project. This is not isolation: user-level settings and skills may still load, so check what the host loads.
- [ ] Sign-in works and the sandbox is ready. Run the check command once inside it; some test runners fail there.
- [ ] No key or password in a prompt or command line; for a scheduled or remote job, keep the secret in the host's or scheduler's secret store, limited to what the job needs. A masked input prompt is only for setup while you are present. The agent's shell may inherit your environment, so remove what it does not need.

## The prompt

Nobody can answer a question, so the prompt is the whole spec:

- [ ] goal and files involved
- [ ] a verify command that passes or fails
- [ ] what not to touch, including the tests that serve as the finish line
- [ ] when blocked: stop and record it

An approval or input prompt mid-run means the job sits idle all night. Find those first.

## Scheduling

- [ ] Something is running to fire the job: a service, a daemon or a host that stays awake. Confirm the job is registered, then that it actually ran.
- [ ] The job does not share your session's context. Put what it needs in the prompt or in a file it points to.
- [ ] Recurring jobs only report, unless they meet the rule under Consent.
- [ ] The interval respects rate limits and cost.
- [ ] You know which time zone the scheduler reads run times in.

## Queue across sessions

A markdown or memory file with open and done items. Each open item says what, how to check it and until when. Archive old entries so it stays short.

## After the run

- [ ] Read the diff and run the tests yourself.
- [ ] Check exit codes, and whether a brake ended the run rather than success.
- [ ] Compare the agent's report with the tool-call log if there is one. "Done" is a claim until you have checked it.
