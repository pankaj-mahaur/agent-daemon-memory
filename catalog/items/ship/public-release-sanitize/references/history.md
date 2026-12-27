# History audit

Read when: the project had version history before the copy.

1. Search every commit and branch of the original, not only the current files, for the secrets and terms you replaced.
2. List each secret found: what it opens, and whether it was ever pushed or shared.
3. Choose:

| Situation | Do |
|---|---|
| Publishing the staging copy with a new history | old commits stay private; rotate any secret that had been shared |
| The old history must be public | rotate first; rewriting it needs the user's explicit yes and breaks existing clones |
| The repository was already public | treat each secret as taken and rotate it; copies and forks keep old commits |

The default is a new history and rotation, with the original left as it is.
