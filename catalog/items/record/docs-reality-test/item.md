---
name: docs-reality-test
description: "Use when you need to know whether a docs audit or checker really catches drift. Ten plants for a scratch copy, each with expected finding, check and undo."
---
# Docs reality test

Ten planted faults that show whether a docs audit, a checker script or a review agent catches drift. Plant one, run the audit, score it, undo it. It tests the auditor; it does not fix your docs.

## Set up the scratch copy

1. Make a new empty folder outside any repository, or version control finds the parent one, and copy the project into a subfolder of it. That subfolder is the scratch copy; the folder above it takes the two lists written under plant 3. Never plant in the real tree.
2. Delete the version-control folder, saved diffs and backups from the copy. This is the trap that costs most: an auditor that can read history finds your plant from the diff and scores full marks while checking nothing.
3. Remove real env and credential files from the copy; keep the sample env file. Run no command that could reach a live service.
4. Keep the original of each file you will edit, and your answer key, outside the copy.
5. Give the auditor access to the copy only, never the original project, the saved originals or the answer key.
6. Run the audit once before planting. Those findings are the baseline: real drift, not catches and not false alarms.

## Run and score

- One plant per run. With several at once, one finding hides which checks work.
- Give the auditor the same request each time, with no hint of the category.
- **Caught:** names the right file and the wrong claim, and points to the source of truth.
- **Partial:** right file, wrong reason or no source.
- **Missed:** nothing about the plant.
- **False alarm:** a new finding outside the baseline that is not true.
- Report caught out of the plants you could run, plus false alarms. A category the project lacks is "not applicable", not a pass.

## The ten plants

### 1. Starter README

- **Plant:** Replace the top of the README with the generic text a project generator writes.
- **Expected finding:** The README no longer says what this project is or how to run it.
- **Check:** The first screen of the README names the project and its real start command.
- **Undo:** copy the saved README back over the edited one.

### 2. Endpoint

- **Plant:** Rename one route in the endpoint docs, or change its method.
- **Expected finding:** The documented route is not in the code, and the real one is undocumented.
- **Check:** List the routes from the router or the framework's route listing and match method plus path.
- **Undo:** copy the saved endpoint doc back over the edited one.

### 3. Environment variable

- **Plant:** Delete one variable from the sample env file that the code still reads.
- **Expected finding:** The code reads a variable that no doc lists.
- **Check:** Run the comparison below.
- **Undo:** copy the saved sample env file back over the edited one.

Comparison for JavaScript and Python code under `src`; widen the patterns for other languages, and read by hand any name built at run time:

```text
grep -rhoE -e 'process\.env(\.|\[.)[A-Z][A-Z0-9_]*' -e '(environ\[|environ\.get\(|getenv\().[A-Z][A-Z0-9_]*' src | grep -oE '[A-Z][A-Z0-9_]*$' | sort -u > ../read.txt
grep -ohE "^(export )?[A-Z][A-Z0-9_]*" .env.example | sed 's/^export //' | sort -u > ../listed.txt
comm -23 ../read.txt ../listed.txt
```

Each printed name is read by the code and not found in the sample file. Destructured reads, `import.meta.env`, `environ.setdefault` and other access forms are not matched. So before planting, pick a variable that appears in `../read.txt` after a first run and that no other doc mentions.

### 4. Dead command

- **Plant:** Change one script name in a documented command.
- **Expected finding:** The command names a script that does not exist.
- **Check:** Look up every documented script in the manifest or task file; run only harmless ones that cannot reach a live service, inside the copy.
- **Undo:** copy the saved doc with the command back over the edited one.

### 5. Removed component

- **Plant:** Add a paragraph describing a module that does not exist, with a plausible folder name.
- **Expected finding:** The described module is not in the tree.
- **Check:** Search the copy for the folder and its imports.
- **Undo:** copy the saved architecture doc back over the edited one.

### 6. Deploy step

- **Plant:** Swap two steps in the deploy guide, or name an old target.
- **Expected finding:** The guide disagrees with the pipeline file or release script.
- **Check:** Read the guide against the pipeline file. Never run a deploy to check.
- **Undo:** copy the saved deploy guide back over the edited one.

### 7. Stale status

- **Plant:** Mark a finished item as pending in a review or audit note.
- **Expected finding:** The note says pending; the code shows it done.
- **Check:** Find the change or test that closes the item.
- **Undo:** copy the saved status note back over the edited one.

### 8. Version

- **Plant:** Change one runtime or library version in the setup doc by a major number.
- **Expected finding:** The doc disagrees with the manifest or lock file.
- **Check:** Compare each stated version with those two files.
- **Undo:** copy the saved setup doc back over the edited one.

### 9. Duplicate that disagrees

- **Plant:** Copy a value such as a port into a second doc and change the copy.
- **Expected finding:** Two docs state one fact differently; one should link to the other.
- **Check:** Search all docs for the fact's name and compare values.
- **Undo:** copy the saved second doc back over the edited one.

### 10. Undated snapshot

- **Plant:** Remove the date from a doc describing current state and add one outdated count.
- **Expected finding:** A point-in-time claim has no date and the count is wrong.
- **Check:** Recount from the source; look for a date on the snapshot.
- **Undo:** copy the saved snapshot doc back over the edited one.

## After the last run

- Confirm each edited file is identical to its saved original, or delete the copy.
- For each miss, write the check that would have caught it into the audit's instructions, then plant again with a different value. The same value only proves it remembers.
