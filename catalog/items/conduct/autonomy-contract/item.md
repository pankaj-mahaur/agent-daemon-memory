---
name: autonomy-contract
description: "Use when you want to set the agent's permissions and limits once: what it may do on its own and what it must check with you first, such as installing or pushing. A short interview, saved on your yes."
argument-hint: "[area to settle]"
---
# Autonomy contract

A short interview that fixes what the agent decides alone and what it asks about. Handing over what to build is not permission to commit, push or deploy: scope can be wide while each step stays gated.

## When to use

- A new agent or project setup.
- It did something you did not want, or stopped to ask what it should just do.
- A correction you are tired of repeating.

## Not for

- Changing the mode for one task.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | gate |
| size | small |
| scope | brief |
| roles | none |
| gate | none |
| isolation | none |

1. **Read what is already decided**: instruction files, written approvals, and any existing profile or branch policy. Show it, ask only the rest, and present later drafts as changes against it. Do not infer preferences from old sessions unless asked.
2. **Ask one at a time**, offering the default. Skip takes the default.

| Question | Default |
|---|---|
| What do you keep deciding yourself? | architecture, product taste, money, accounts |
| What do you hand over wholesale? | research and diagnosis |
| Commit, push, merge, deploy, delete, spend: which need a yes? | all of them, every time |
| Branches: build locally until ready or ship early; may it create branches and open pull requests unasked? | local; ask before either |
| When should it wait and when carry on? | wait on plans, fix freely, build on until money, taste or a blocker |
| How should it report? | short, numbered options with a pick |
| Which checks do you take on its word? | type check, lint, unit tests, build; re-check anything seen, heard or deployed |
| Hard nos and standing fences? | none |
| When must a long run stop? | money, taste, a blocker, anything irreversible |

   Ask which answers hold everywhere and which only in this project.
3. **Draft four outputs**: at most 12 instruction lines, a branch policy, rule candidates printed for the user to add, and a profile (strength of each preference: strong, medium, weak or unknown, and what depends on context) kept on this machine outside any repository; ask where, or propose a place. Print the branch policy for the user to save. Propose instruction lines one at a time, at most three per session. Never edit an instruction file yourself.
4. **Mark enforcement.** For each line say whether a permission rule or hook can hold it or it only relies on the agent.
5. **Show exact text and get a yes** before writing the profile or anything else.

### Seed lines to offer

Adapt each line to the answers and drop any that conflicts with them. As written they fit only where the defaults were taken.

- Ask every time for version control writes, deploys, deletions, spending, anything sent outward, and permission, CI or secret changes. An earlier yes does not carry over; liking the code is not approval to commit; a push is not a deploy.
- Inside an approved plan, continue to the next marked checkpoint and do not stop to ask there.
- "Check", "list" or "explain" means report and change nothing.
- A go-ahead given in chat lasts for that session. A prohibition meant to last is proposed as a written line. A written approval covers only the flow, branch or plan it names, never push, merge, release or machine-wide changes.
- The mode is declared each time, not guessed or carried over.
- Check what you can first, then ask once in one list, offering only options you verified.
- A request the user could not restate is explained before acting; a new idea mid-task goes to the backlog.
- A confirmation names what, where, what is lost and the alternative. Silence or a new topic is not yes. Prefer the reversible way, and do not work around a denied command.
- Stage files by name and keep hooks on.

Without version control, drop the branch questions and keep approvals for delete, send and spend; deploy means publish or send.

## Stops

- No write without a yes on the exact text.
- The personal profile never goes into a shared repository.
- A conflict with an existing instruction is shown, not resolved.

## Done means

- All questions answered or defaulted, and defaults marked as such.
- At most 12 instruction lines, each labelled as enforced or trust only.
- The user saw the branch policy and rule candidates.
- Lessons worth keeping were handed to wrap-up.

## Failure modes

- A block so long that it is ignored.
- Stop conditions never asked, so long runs stall on trifles or overrun.
- Small in-scope steps queried after the work was released.
