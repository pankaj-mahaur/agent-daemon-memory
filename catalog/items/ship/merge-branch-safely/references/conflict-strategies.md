# Conflict strategies

Read when: a file conflicts and you need to choose how to resolve it.

| File looks like | Strategy | How |
|---|---|---|
| Both sides only add: imports, style blocks, config entries, routes, enum values | Union | Keep both, remove duplicates, check order |
| Shared side restructured it, your side made a local improvement | Base plus graft | Start from the shared version and re-apply your additions |
| Lock files, generated code, build output, snapshots | Regenerate | Take the shared version, then run the generator or package manager on the merged manifests |

## Base plus graft

Read your additions as the diff from the merge base to your tip for that path:

```text
git diff origin/<shared>...HEAD -- <path>
git checkout --theirs -- <path>
```

Re-apply those hunks by hand, then type check and lint that one file before you stage it.

## Regenerate

Never hand-merge a lock file. After regenerating, check that dependencies your branch added are still in the manifest.
