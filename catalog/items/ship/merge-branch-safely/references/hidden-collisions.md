# Collisions Git cannot see

Read when: the merge is clean or resolved, but numbers, ids or moved files may collide.

- Two migrations with the same number, or two migration heads.
- Two sections or items with the same number in a document.
- A duplicate enum value, error code or id.
- A file added on one side inside a folder the other side moved: it stays stranded at the old path.
- Two routes that now claim the same URL.
- A name one side removed or renamed that the other side still calls. Search for callers of every dropped name.
- A pull request description that no longer matches the diff.

When you renumber, count the references to each of the two and change the one with fewer. In an append-only log with entries for the same day, keep both.
