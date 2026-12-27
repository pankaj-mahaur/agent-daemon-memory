# Host limits for skills

Read when: a skill must work in a particular assistant host, or listings or compaction are losing it.

Checked in official documentation on 2026-12-24. These change between releases: check again before relying on a number.

## Claude Code

- Description plus when_to_use is cut at 1,536 characters in the skill listing.
- The listing budget is 1 percent of the context window. On overflow, names stay and descriptions of the least used skills are dropped first. The skillListingBudgetFraction setting raises it.
- After compaction, the first 5,000 tokens of each used skill are re-attached, within 25,000 tokens in all, newest first.
- A tool grant in allowed-tools lasts only for the turn that invoked the skill.
- disable-model-invocation set to true leaves invoking the skill to the user.
- Upload routes outside Claude Code, such as claude.ai, reject fields that are not in the open format.

## Other hosts

Listing budgets, overflow behaviour and skill folders differ, and some hosts may list names only. Read each host's own documentation, and make the skill's name say what it does.

## Project instruction files

- Claude Code's guidance is under 200 lines per CLAUDE.md.
- By default it reads AGENTS.md only when no CLAUDE.md, .claude/CLAUDE.md or CLAUDE.local.md is in the working folder or above it (the user-level file does not count). This needs a recent version; an import line in CLAUDE.md works on older ones.
- Other hosts differ: check how each one nests files and what size it stops at.
