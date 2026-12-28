---
name: project
description: "Research, plan in parts, review the plan in rounds until it holds, then build it part by part. Typed only: /{{f}}:project <goal> [--continue]."
argument-hint: "<goal> [--continue]"
context: true
script: project-run
---
# /{{f}}:project: research → plan in parts → review rounds → build per part

Goal: $ARGUMENTS

{{> rules}}

{{> context}}

{{> mode}}

## Steps

This preset is for work with several parts and real unknowns: a new subsystem, a front end, a rewrite, a migration. If the goal turns out to be one part, plan that one part and go on the same way.

When the data block shows `git: none`, `git: unborn`, or a `state` other than `ok`, there is no safe snapshot to work from: change nothing and end with the reason in one line. If `worktrees-ignored: no`, add the line `.claude/worktrees/` to `.git/info/exclude` yourself and say so in the summary.

### Clarify (you, no agent, no questions)

Write down, from the goal, the repo and its docs: the goal and how the user will know it is met (measurable); what is out of scope; the constraints; and the decisions that are matters of taste. For each open point take the choice that fits the repo best and is easiest to change later, and record it as an **assumption**: none is made silently. Then list the research questions, each one answerable ("which session store survives a restart on one server", not "research auth"), in at most three sets: the upstream or reference source you build on; the engineering domain (libraries, platform quirks, testing); how others built the same thing and what went wrong for them. Where the code fits in is your own read, not a research set.

{{> choices}}

This preset has no depth. The plan and the research notes go into the folder the task text names; with none named, they stay in this conversation. Nothing is written outside that folder, and run agents write no documents: you write them from their reports, in your own words.

The summary shows the goal, the assumptions and the research questions, not a plan. Its cost line covers the planning stage (at most 24 agents); each part then costs what `/{{f}}:iterate` costs.

If `$ARGUMENTS` names a plan file the user's folder already holds, skip to the first part that file does not mark done.

The planning stage reads and never edits: it runs read-only, like `/{{f}}:critique`, on a snapshot of the user's tree. Nothing changes in the repo until a part is applied.

{{> recall}}

### Research, plan, review rounds (the workflow)

1. **Research** (`researcher`, at most 3 in parallel): one question set each, a word cap, concrete names and links, and `VERIFIED` or `UNVERIFIED` on every claim. A summary is a lead, not a fact: open every claim the plan will rest on (a price, a limit, a licence, "X supports Y") at its source yourself. Write each topic's note in your own words, never pasted source text. One round, plus a second only for questions the first raised; two rounds that do not settle a question mean a spike, not more reading.
2. **Plan v1** (`planner`, `deep`): a goal with success criteria; a decisions table where every row says why and cites the research; the parts, each small enough for one `/{{f}}:iterate` loop, with owned files, dependencies, a tier, skills and a **Done-when** of checkable statements, each ending with the command that checks it where one exists; risks; what stays for later; a revision log.
3. **Review rounds** (`reviewer`, `deep`): fresh reviewers who have not seen the conversation, in two lenses at once, **technical** (every claim checked against the code and the docs, not against the plan's word) and **product** (the ask, the first-use path, the order of delivery, what the user must decide), then one `validator` that tries to disprove their findings. Severities: critical (cannot work, loses data, leaks a secret, breaks production), high (works only in the demo case or forces a rewrite of a later part), medium, low; a risk that a spike or a gate with a fallback already covers is medium, or rounds never converge. The `planner` then applies every confirmed finding or declines it with a written reason, and bumps the version. The plan is **final** at the first round with no confirmed critical or high finding; lows are fixed or logged and never reopen it. Caps: {{caps}}. Findings still open after the last round go into the plan as **risks**, and the work goes on: more rounds will not fix them.

{{> workflow}}

{{> workflow-args-project}}

### The final plan (shown, not approved)

The planning run ends here, with nothing to apply. Show the plan and a three-line summary: rounds run, findings by severity per round, what was declined and why. Then start building. If the user sends changes meanwhile, relaunch the same run with `plan` and `notes`: research and plan v1 are skipped, the notes are applied, and review rounds continue within the caps. Run a spike for every unknown a part rests on, and for every critical still open, before that part, at most 3 spikes per command: a small time-boxed run on one yes-or-no or numeric question, whose result goes into the plan and whose code is never applied. Write the plan file (with a per-part status column) only into the folder the user named.

### Build, one part at a time

For each part in order, do the steps of `/{{f}}:iterate` with the part's Done-when commands as its exit checks, the part and the final plan as its task, and the same profile. A part with no command to check it goes by the steps of `/{{f}}:build` instead. Each part is its own run with its own workspace and its own Apply: it starts from the tree as it is, so a part is applied before the next one begins. Mark the part done in the plan file once it is applied.

Move on to the next part by yourself and report "part N of M" in one line between parts (`--continue` is accepted and changes nothing), at most 6 parts per command. After the sixth, end: list the parts left and the command that continues, `/{{f}}:project <plan file>`, or, with no plan file, `/{{f}}:project <goal>, from part 7` typed in this conversation. A part that was not applied is marked **not done** with its reason; go on with every part that doesn't depend on it. A new dependency or a migration file is written like any other change and named in the summary; running a migration on real data, or deleting data, is never part of a run: list it as not done. The run ends with the plan, and one final summary covers all parts.

{{> finish}}

{{> fallback-full}}
