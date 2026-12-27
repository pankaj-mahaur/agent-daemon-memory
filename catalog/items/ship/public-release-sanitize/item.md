---
name: public-release-sanitize
description: "Use when a private project is to be made public or open source. Works on a fresh copy, blocks on any secret or private name, and stops before anything is pushed."
argument-hint: "[project path] [licence]"
---
# Sanitise a private project for release

The original is never changed. Everything happens in a copy, and the copy is published only by the user.

## When to use

- A private project is going public.
- A prepared public copy has been edited and needs its gate again.

## Not for

- A routine push to an already public repository.
- A leaked credential: revoke it first, that is incident work.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | loop |
| size | full |
| scope | one project, one staging folder |
| roles | none |
| gate | plan on the dry run; per-action for repository creation and push |
| stop.check | the scan report says `not blocked` |
| caps | 3 fix and rescan rounds; perRun 8 |
| cost-line | 8 |
| stagnation | a round that leaves the same blocking finds |
| isolation | workspace: a new staging folder outside the source tree |

1. Collect the source path, the licence, account or organisation, repository name, a one-line description, and public strings that may stay (the project's own address, a security contact).
2. Write a private-terms file outside both trees: account name, home folder, people, clients, other projects, internal hosts. Only the scan reads it. It is never copied or committed.
3. Dry run: list what would be copied, left out and flagged. Get agreement to the plan.
4. Copy to staging without version history, dependency folders, build output, caches or environments. Never copy env, key, certificate or credential files. Leave out plans, handoff notes and local agent settings.
5. Replace secrets and internal references with named placeholders; do not delete working code. Add an example env file with names and no values. Check fixtures, prompts and docs for real names. Make no commit yet: staging stays a plain folder.
6. Scan the staging copy with every pass in references/scan-report.md. The scanner reads and reports; it does not fix. Keep the report outside staging.
7. On `blocked`, fix, then run every pass again, not only the one that found something. After the third failed round the result is `capped`: hand over the findings. A result that is not `blocked` is `converged`.
8. Package: readme, setup steps, contributing guide, licence file, issue templates, agent instructions file. Keep third-party licence notices. State only commands you ran.
9. Scan once more: new text brings names and paths back.
10. Read references/history.md and decide what the old history needs.
11. After the last scan comes out unblocked, have the user confirm the commit author name and mail address, which become public. Then start the history with one single commit. Check that it holds exactly the scanned files and that the working tree is clean. If anything needs a fix after that, delete the staging history, fix, scan and commit anew; never add a fix commit.
12. Report the staging path, licence, files made, verdict and where the report is. Print the publish commands, run from staging:

```print
gh repo create <account>/<name> --public --source . --push
```

If the work is shared among several people or agents, <<item:release-role-cards>> covers how to brief them.

## Stops

- Before copying: the dry run needs a yes.
- Before any repository is created or anything is pushed: wait for the user.
- A blocking find after three rounds, or a licence you cannot settle for bundled code: stop. On abort, remove the staging folder.

## Done means

- The last scan ran after the last edit and was not `blocked`.
- Staging holds one commit and a clean working tree; the report is not in it.
- The source tree is unchanged and nothing was pushed by you.
- Offer any lesson about what slipped through at wrap-up.

## Failure modes

- Copying the old history keeps every removed secret.
- A report that quotes a secret is a new leak.
- A secret that was ever pushed or shared must be rotated. Deleting the file or rewriting history does not take it back.
- The scan finds only the terms you listed: an empty private-terms file passes everything.
