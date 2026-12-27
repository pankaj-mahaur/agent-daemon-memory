---
name: enforcement-ladder
---
# Enforcement ladder

Read when: a rule for an agent must hold, and you need to know whether anything besides the agent's memory holds it.

## The five rungs

| Rung | What holds it | How it gives way |
|---|---|---|
| 1. Convention | a line in an instruction file | the agent forgets, misreads or is talked round |
| 2. Command rules | an engine that matches a command or file and asks or stops | a form or path the rule does not cover |
| 3. Host permissions | ask or deny rules in the host settings | another spelling of the same action; a looser mode, for calls no rule covers |
| 4. Pre-tool hook | your script inspects the call and can block it | pattern gaps; a crashing script may let the call through |
| 5. CI or pre-commit | a check on what was produced | a local hook can be skipped; CI only sees what reaches it |

Rung 5 does not stop an action. It stops a result from being merged. A required CI check on a protected branch cannot be skipped from the agent's shell, as long as the agent's credentials cannot change the protection.

For shared history, the strongest control is on the server: branch protection that refuses pushes that rewrite history. It holds for every client, not only the agent.

## Choosing a rung

Take the lowest rung that holds against the cost of one mistake.

| If a mistake is | Use at least |
|---|---|
| cheap and easy to undo (style, naming) | convention |
| annoying to undo (wrong branch commit) | command rules or an ask rule |
| irreversible, outward or paid (history rewrite, push, deploy, delete, spend) | ask or deny rule, plus server-side protection where it exists |
| a secret or broken code reaching others | CI as well |

Move a rule up when it was broken once at real cost, or you had to repeat it. Move it down when it prompts on harmless commands: people who click yes all day stop reading the prompt.

## Ask or stop

An ask rule should ask every time. A yes given once is not a standing yes, least of all for push, merge, release or machine-wide changes.

Host facts for Claude Code, from its docs, checked 2026-12; re-check them, and check your own host separately:

- Rules are evaluated deny, then ask, then allow. A matching ask rule prompts even if an allow rule also matches.
- A rule matches the command as written, after compound commands are split and some wrappers removed. The docs say it is not a security boundary around the program.
- Exit code 2 from a PreToolUse hook blocks the call and shows stderr to the model. Exit code 1 does not block. A guard that fails with 1 is no guard.
- A hook that answers "allow" does not override a deny or ask rule.
- Explicit ask and deny rules still hold in the mode that skips permission prompts, and `dontAsk` denies instead of asking. That mode removes the default prompts for calls no rule covers. Test in the mode you really use.

## The honest table

Keep one row per rule. "Convention only" is an allowed answer; a claimed rung that was never seen to fire is not.

```text
| Rule | Rung that holds it today | Proof | Gap |
|---|---|---|---|
| no history rewrite | convention only | none | add server protection |
| ask before push | ask rule | prompt seen on a dry run | other spellings |
```

## Look for defeats

- A broad allow rule that catches the spellings your ask rule misses.
- A hook that logs and exits 0.
- A script that hides its own errors, or depends on a tool that is not installed.
- A text match as the only guard on something irreversible. It can miss a variant and also fire on text that merely quotes the command.
- A settings file the agent can edit, holding the rule meant to limit it.

## Prove it

1. Use a disposable clone or a dry run; never aim the trial at a live target.
2. Feed the guard a payload that should be stopped and see it stop.
3. Feed it a normal command and see it pass.
4. Write the date and the mode in the Proof column.

When you add a hook to existing settings, merge it into the list that is there; do not replace the file.

Until a rule has passed this, assume nothing will stop a wrong command. If a guard stops something you need, report it to the user; do not find another route to the same effect.

For a full pass over an agent setup, see <<item:agent-config-audit>>. For format, type and test checks on code, see <<item:quality-gates-setup>>.
