---
name: commit-ship
description: "Commit cleanly, do only the push or deploy steps your request names, and prove the live result. The good path that git guardrails do not describe. Typed only."
argument-hint: "[what is being committed or shipped]"
disable-model-invocation: true
---
# Commit and ship: only what was asked, then prove it live

Change: $ARGUMENTS

**Use when** work is verified and ready to go out.
Guardrails block dangerous commands. This says what the good path looks like. It prints publish lines for you to run; it never pushes. A step your request doesn't name is reported as not done, never asked about.

## Steps

1. **Check who owns the next move.** Did you already commit or push from your own terminal? Read the status and the last few commits first.
2. **Organise before committing.** Remove scratch files and debug output. One concern per commit.
3. **Message only by default.** Draft a short conventional commit message. Commit only when your request says to, or when your work mode is commit-each; otherwise the message is the result of this step.
4. **Commit** with files staged by name, never "everything", and never skipping hooks. If a hook fails, fix the cause. Scan the staged diff for secrets (keys, tokens, env files, private hostnames) first; on a match, unstage that file, commit the rest and report it.
5. **Push is yours.** Check which branch it is and that it was cut from your main branch, then print the line for you to run:

   ```print
   git push -u origin <branch>
   ```

6. **Merging is yours.** The branch goes up; you merge unless your request hands that over.
7. **Deploy only when your request names it** and what it needs is already pushed. Use the project's own deploy path, never a hand-rolled copy. Check that env files are not swept in.
8. **Prove it live.** The new build is the one answering: check from outside, not from the build log.
9. **Report the sync line** so you never have to ask "pushed?":
   `HEAD=<short hash> on <branch>, ahead/behind origin 0/0, tree clean`

## Rules

- A request covers the actions it names. "Looks good" is not "commit it", and one deploy is not the next.
- Never push to a colleague's shared branch.
- Never use a checkout or hard reset as a "restore" on files that were never committed.

## Defaults

- A commit, push, merge or deploy your request doesn't name: not done, listed with its command.
- A deploy whose rollback you can't name, or a red check: don't deploy; report it and go on with the rest.

## Done means

The sync line is true and, if deployed, the live check passed. Otherwise the report says plainly which step did not happen. Hand any lesson worth keeping to wrap-up.

## Failure modes

- Treating one request as a standing permission.
- A deploy that returns 200 from a cache of the old build.
- Committing scratch files because "everything" was easier than naming them.
