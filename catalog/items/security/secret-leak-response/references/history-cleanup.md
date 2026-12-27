# Removing a secret from git history

Read when: the value or other sensitive data must be removed from git history.

Revoke first. A rewrite changes commit ids, can disturb open pull requests, and cannot reach forks or other people's clones.

1. Agree a pause with everyone who pushes. Merge or close open pull requests.
2. Work in a fresh clone. Keep an untouched copy elsewhere, private, and delete it once done.
3. Use git-filter-repo (2.47 or later for the sensitive-data option). You make `to-redact.txt` yourself, outside the clone, one string to remove per line. You type these:

```print
git filter-repo --sensitive-data-removal --replace-text ../to-redact.txt --replace-message ../to-redact.txt
git filter-repo --sensitive-data-removal --invert-paths --path path/to/file
```

The first replaces listed strings in file contents (`--replace-text`) and in commit and tag messages (`--replace-message`); the second drops a file (add a `--path` for each former name). Before you delete the clone, save the "First Changed Commit(s)" note from the tool output, and count the pull-request refs listed in `.git/filter-repo/changed-refs`.

4. Check the rewritten clone before any push. You type these, with your value and path; the value stays out of the chat:

```print
git log --all --oneline -S'the-value'
git log --all --oneline -F --grep='the-value'
git for-each-ref --format='%(refname) %(contents)' refs/tags | grep -F 'the-value'
git log --all --oneline -- path/to/file
```

The first searches file changes, the next two commit and tag messages, the last the file path. All must print nothing for what you removed. Then check that the current files still build. Push only when the search and the build are clean. Delete the redaction list and clear the typed value from your shell history.

5. After a separate yes, you type:

```print
git push --mirror origin
```

A mirror push overwrites every ref on the remote, so check the remote address first. Hosted pull-request refs are read-only and will report errors.

6. On GitHub, ask Support to remove cached views and pull-request references: give repository, affected pull requests and first changed commit, never the value.
7. Ask fork owners to delete or clean their forks. Everyone re-clones; merging an old branch brings the data back.
