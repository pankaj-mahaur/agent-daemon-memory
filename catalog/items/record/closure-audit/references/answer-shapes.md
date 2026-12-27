# Answer shapes

Read when: writing the final verdict of a closure audit. All values are invented.

## Clean

```text
Clean: tree clean, ahead 0 / behind 0, HEAD 4f2a9c1 is on origin/fix-login. Nothing left running.
```

## Not clean

```text
Not clean: 3 things.
1. Worktree ../report-export: 2 untracked files. Resolve: git add <file> and commit, or delete them.
2. Branch fix-login: 1 commit not on the remote. Resolve: push the branch when you want it shared.
3. Dev server started this session still listens on port 5173. Resolve: stop it in its terminal.
Not checked: hosted checks (no tool for the code host here).
```
