# Reading a remote repository with Repomix

Read when: the answer needs more than two or three files of a public repository.

Pack once, search the pack, then read line ranges. Fetching files one by one costs a call per file and gives no search across them.

## With the Repomix tool server

| Step | Tool | Note |
|---|---|---|
| Pack | `pack_remote_repository` | Returns an `outputId`; reuse it, do not pack again |
| Search | `grep_repomix_output` | JavaScript regular expressions, with context lines |
| Read | `read_repomix_output` | Give `startLine` and `endLine` from the search hits |

## Keeping a large repository small

- `includePatterns`: comma-separated globs such as `docs/**,src/**,README.md`.
- `compress`: keeps signatures and structure and drops bodies. Do not use it for the safety read, which needs the bodies.
- `style`: `xml` (default), `markdown`, `json` or `plain`.

## From the command line

This downloads and runs the packer itself and writes a file, so agree to it first.

```text
npx repomix --remote owner/repo --include "docs/**,README.md" --style markdown
```

## Limits

- A packed file is a snapshot. For history, issues and pull requests use the host's own tool.
- The pack does not hold everything: ignored files, the contents of binary files and files its secret scan flags are left out.
- Before calling the safety read complete, compare the pack with the repository file list. Read anything missing that would run on install at the pinned commit, and report what could not be read.
