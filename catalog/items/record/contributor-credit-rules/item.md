---
name: contributor-credit-rules
description: "Use when release notes or an announcement thank contributors and a name may be missed, doubled or guessed. Collects who did the work, verifies their accounts and credits each change once."
---
# Contributor credit rules

The costly mistake is writing prose from a generated draft. The draft has already lost people, and editing it cannot bring them back. Build the contribution record first, then write.

## Pin the range

- Start: the last published release tag. End: one exact commit hash on the release branch. A branch name moves while you work.
- Fetch full history and tags. A shallow clone silently hides authors. Check with the first command below: if it prints `true`, fetch with `--unshallow`, otherwise without it. `--unshallow` stops with an error on a complete clone, so it cannot always be used.

```text
git rev-parse --is-shallow-repository
git fetch --unshallow --tags origin   # printed true
git fetch --tags origin               # printed false
git log BASE_TAG..END_SHA --format=fuller
```

## Collect

Git gives authors and trailers, not account names or issue links. Get those from the hosting service:

- every pull or merge request whose merge commit is in the range;
- its author and co-authors;
- issues it is confirmed to close, and who reported each;
- direct commits with no request: keep the commit link and the known person.

Hosting APIs return pages. Read every page. If one fetch fails, stop and rerun into a new file; a partial list looks exactly like a complete one.

## Verify identity

- Use the account the hosting service links to the commit.
- No linked account means unresolved. Keep the git name in the private record and publish no handle. A handle guessed from a name or email can thank a stranger.
- The person who pressed merge is not a stand-in for an unknown author.

## Who is named

| Case | Public credit | Kept in record |
|---|---|---|
| Human author or co-author | yes | yes |
| Reporter of an issue confirmed closed | yes | yes |
| Reporter only mentioned in passing | no | optional |
| Bot or AI agent account | no | yes |
| Maintainer who asked not to be thanked | no | yes |
| Unresolved identity | no | yes |

Keep an explicit exclusion list for bots and agents. Some agent trailers resolve to ordinary user accounts, so filtering by account type misses them.

## Credit once

- One change can appear in highlights, details and migration notes: thank on one line only.
- Several changes merged into one line keep every name.
- Write references to other repositories in full; a bare number points at the wrong place.
- Reverted work did not ship. Check before claiming it. Look at the change itself for backports, unusual merges and unlinked references.

## Keep the record

- Store it with the release as evidence, including internal work left out of the prose. No tokens or environment dumps.
- A wording fix can reuse it. New commits after END_SHA mean rebuild it.
- Do not patch generated credit lines by hand to satisfy a check; regenerate them.
- If a release bot also writes this text, freeze it first and let any run in progress finish. Confirm which file or page the published notes are read from.
- If the service limits note length, split or fail. Never cut names off the end.
- Never re-tag or republish a package only to fix wording.

## Check before publishing

- Every request in the range appears in the record.
- No handle appears twice for one change.
- Each published handle traces to a linked account. This proves what the metadata says, not who typed the patch.
