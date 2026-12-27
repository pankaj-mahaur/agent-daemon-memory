---
name: workflow-forensics
description: "Use when agents report success but files are missing, or you must see what a multi-agent run did: survey the transcripts, then replay writes and edits, dry run first."
---
# Workflow forensics

Agents say they wrote files and the files are not there, or a multi-agent run ends and you do not know who did what. The transcripts usually still hold every file the agents wrote and edited, so read them before running anything again.

## Where to look

Claude Code keeps subagent transcripts as `agent-<id>.jsonl` in your home folder, in `.claude/projects/<project>/<session>/subagents/`. Search that folder recursively, because orchestrated runs may nest one level deeper.

| File | Read when: |
|---|---|
| references/scripts.md | you are about to survey or recover a run |

## Order

1. Check the obvious places first: another worktree, another branch, a different working directory. A file written elsewhere is not lost.
2. Copy the transcript folder somewhere safe and work on the copy.
3. Survey. For each agent: which tools it used, which files it wrote, and whether it returned its structured result (only if the run asked for one).

   ```text
   python3 survey.py <copy-of-subagents-folder>
   ```

4. Replay as a dry run, and read every line. `<run-root>` is the folder the run worked in, as the transcripts record it. It lets you restore into a different folder, such as a separate worktree at `<project-root>`.

   ```text
   python3 replay.py <copy-of-subagents-folder> <project-root> <run-root>
   ```

5. Write the recovered versions to a new folder outside the project, and compare each "differs" file with the project's copy.

   ```text
   python3 replay.py <copy-of-subagents-folder> <project-root> <run-root> --out <new-folder>
   git diff --no-index <project-root>/<file> <new-folder>/<file>
   ```

6. Apply. Files that already exist with other content are kept.

   ```text
   python3 replay.py <copy-of-subagents-folder> <project-root> <run-root> --apply
   ```

7. Add `--overwrite` only after those comparisons. It overwrites and first saves a `.bak` copy beside the file.
8. Run the project's build or tests, and compare with version control before committing.

## Reading the survey

| What you see | Meaning | Next step |
|---|---|---|
| no structured result | the agent stopped early or returned prose | treat its work as partial, check its last files |
| no Write or Edit, but claims of work | it only reported, or changed files by shell | read its shell calls |
| same path under two agents | they overwrote each other | compare the versions by hand |

## What replay cannot see

- Files changed by shell commands, formatters, generators or other tools. This is the gap that costs most: the tree looks restored and is not.
- Calls with no successful result are left out on purpose.
- An edit whose old text is not found, or is found twice without replace-all, marks the file, and a marked file is not written. A later full write of the same file clears the mark.
- An edit can apply twice without a warning: when its new text holds its old text, as with an added line, it matches again and duplicates the content. Replay only against the commit the run started from, in a separate worktree. The CHECK mark catches some of these cases, not all.

## Done means

Every file the survey lists is written, identical, or named by you as deliberately left, and the checks of the project pass.
