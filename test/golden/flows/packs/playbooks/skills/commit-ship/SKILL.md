---
name: commit-ship
description: "Commit cleanly, then push and deploy only on a per-action yes from you, and prove the live result. The good path that git guardrails do not describe. Typed only."
argument-hint: "[what is being committed or shipped]"
disable-model-invocation: true
---
# Commit and ship: one yes per action, then prove it live

Change: $ARGUMENTS

**Use when** work is verified and ready to go out.
Guardrails block dangerous commands. This says what the good path looks like. It prints publish lines for you to run; it never pushes.

## Steps

1. **Check who owns the next move.** Did you already commit or push from your own terminal? Read the status and the last few commits first.
2. **Organise before committing.** Remove scratch files and debug output. One concern per commit.
3. **Message only by default.** Draft a short conventional commit message and stop. Commit only when you said to, or when your work mode is commit-each.
4. **Commit** with files staged by name, never "everything", and never skipping hooks. If a hook fails, fix the cause. Scan the staged diff for secrets (keys, tokens, env files, private hostnames) first; on a match, unstage it and stop.
5. **Push needs its own yes,** every time, naming the branch. Confirm it is the branch you mean and that it was cut from your main branch. Print the line for you to run:

   ```print
   git push -u origin <branch>
   ```

6. **Merging is yours.** The branch goes up; you merge unless you hand that over explicitly.
7. **Deploy needs its own yes.** Use the project's own deploy path, never a hand-rolled copy. Check that env files are not swept in.
8. **Prove it live.** The new build is the one answering: check from outside, not from the build log.
9. **Report the sync line** so you never have to ask "pushed?":
   `HEAD=<short hash> on <branch>, ahead/behind origin 0/0, tree clean`

## Rules

- One approval covers one action. "Looks good" is not "commit it", and one push yes is not the next.
- Never push to a colleague's shared branch.
- Never use a checkout or hard reset as a "restore" on files that were never committed.

## Stop and ask

- Before every commit, push, merge and deploy.
- When the staged diff holds anything that looks like a secret.

## Done means

The sync line is true and, if deployed, the live check passed. Otherwise the report says plainly which step did not happen. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Treating one yes as a standing yes.
- A deploy that returns 200 from a cache of the old build.
- Committing scratch files because "everything" was easier than naming them.
