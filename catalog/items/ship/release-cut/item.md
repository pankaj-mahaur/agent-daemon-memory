---
name: release-cut
description: "Use when you want to cut, tag or ship a version, or ask what goes into the next release. Three gates, a one-screen GO or NO-GO, then a stop."
argument-hint: "[version or hotfix]"
---
# Cut a release

Three gates over one pinned commit range, then you decide.

## When to use

- A version is about to be tagged or published.
- Someone asks what the next release contains.

## Not for

- Deploying a build.
- A push that releases nothing.

## Steps

### Parameters

| Field | Value |
|---|---|
| shape | chain |
| size | full |
| scope | last release tag to a pinned head commit |
| roles | none |
| gate | plan on the range; per-action for pull request, merge, tag push and publish |
| isolation | workspace |

1. Fetch. Find the last release tag, record the head commit of {default branch}, list commits and changed files between them, and confirm the range. If the head moves, start again.
2. Notes. Draft the change log as Added, Changed, Fixed, worded for users. Read the diff for breaking changes the commit messages hide: removed or renamed options, changed defaults, stored-data formats. Put them first. Breaking is a major version, a feature a minor, only fixes a patch; candidates get a pre-release suffix. Below 1.0, say which rule the project uses for breaking changes.
3. Verify at the project's strictest level: the full {test command}, lint, build and a real run of the product. Read CI job by job: a job allowed to fail leaves the run green. If stored data changes, show that the previous version still starts on the new state. Internal dependencies are pinned to exact versions, and each is published before the package that pins it.
4. Review the whole range diff, not the last change: debug output, unfinished files, secrets, the version in every place it appears (manifest, lock file, change log, badge, docs), claims in public text without proof.
5. Add the project's own release checks, if it lists any.
6. Show one screen: version, highlights, what ran and its result, findings, how to roll back, GO or NO-GO. Stop.
7. A yes to the summary covers the pull request only: move Unreleased to a dated version heading with a compare link, bump versions, open it and wait for checks. Ask again, merge, and wait for checks on {default branch}. Compare the merge commit with the pinned head: if anything but the version bump and change log differs, start again from step 1.
8. Print the tag and release commands for the user to run, with notes from that change log section and absolute links. Confirm the tag push, then publishing, each on its own.

```print
git tag -a v1.4.0 <merge-commit> -m "v1.4.0"
git push origin v1.4.0
gh release create v1.4.0 --verify-tag --title "v1.4.0" --notes-file notes.md
```

Add `--prerelease` for a candidate. If you let the release command create the tag from a commit instead, give `--target` the full commit SHA.

Hotfix: branch from the released tag, take only the fix, bump the patch, run the same three gates on the small range, then bring the fix back to the development line. A narrower test matrix is allowed only if the summary says so.

## Stops

- The range is not confirmed.
- Any gate fails: the answer is NO-GO with the reason.
- After the summary: no pull request without a yes, and merge, tag push and publish each need their own. "Release it" said earlier is none of them.

## Done means

- The tag sits on the merge commit whose checks passed.
- Every version location agrees and the release page shows that change log section.
- Offer any lesson from a failed gate at wrap-up.

## Failure modes

- Tagging the branch head instead of the merge commit.
- A published tag moved or deleted: ship a new patch instead.
- Notes generated from pull request titles, which miss breaking changes.
