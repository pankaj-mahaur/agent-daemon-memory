### Size-up (you, no agent)

Name the files likely touched, the risk and the check commands, and read the data block. Pick a depth:

- **light**: a small, obvious change. No validator, at most 2 rounds. It still runs in the workspace: a small task is no reason to edit the user's tree directly.
- **full**: every step below.
- **too big** for one run: split it into parts and do one run per part, in order, each applied before the next starts. List the parts in the summary.

When the data block shows `git: none`, `git: unborn`, or a `state` other than `ok` (merge, rebase, cherry-pick, unmerged, sparse), there is no safe snapshot to work from: change nothing and end with the reason in one line. A dirty tree is fine: the run works from a snapshot of it. If `worktrees-ignored: no`, add the line `.claude/worktrees/` to `.git/info/exclude` yourself and say so in the summary.
