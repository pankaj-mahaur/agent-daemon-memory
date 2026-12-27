# Scripts: survey and replay

Read when: agents reported finished work that is not on disk, or you need to know what a multi-agent run did.

Save the blocks as `events.py`, `survey.py` and `replay.py` (the last one is three blocks) in one folder outside the project. Copy the run's transcript folder first and point the scripts at the copy: old transcripts are deleted after the retention period (30 days by default, checked 2026-12). The line layout is not a documented interface, so open one line of yours and compare before trusting an empty result.

## events.py

```python
import glob, json, os

def agents(folder):
    for path in sorted(glob.glob(os.path.join(folder, "**", "agent-*.jsonl"), recursive=True)):
        calls, failed, done = [], set(), set()
        for line in open(path, encoding="utf-8", errors="replace"):
            try:
                row = json.loads(line)
                parts = row["message"]["content"]
            except (ValueError, KeyError, TypeError):
                continue
            for p in parts if isinstance(parts, list) else []:
                if p.get("type") == "tool_use":
                    calls.append((row.get("timestamp", ""), p["id"], p["name"], p.get("input", dict())))
                elif p.get("type") == "tool_result":
                    (failed if p.get("is_error") else done).add(p.get("tool_use_id"))
        yield os.path.basename(path), calls, done - failed
```

## survey.py

```python
import collections, sys
from events import agents

for name, calls, ok in agents(sys.argv[1]):
    tools = collections.Counter(c[2] for c in calls)
    wrote = sorted(set(c[3].get("file_path", "?") for c in calls if c[2] in ("Write", "Edit") and c[1] in ok))
    returned = any(c[2] == "StructuredOutput" and c[1] in ok for c in calls)
    print(name, "| structured result:", "yes" if returned else "NO", "|", dict(tools))
    for path in wrote:
        print("    ", path)
```

## replay.py

Arguments: the transcript copy, the folder to restore into, then the folder the run worked in, as the transcripts record it. Leave the third out only when both are the same folder.

```python
import argparse, os, shutil, sys
from events import agents

ap = argparse.ArgumentParser()
ap.add_argument("folder"); ap.add_argument("root"); ap.add_argument("original", nargs="?")
ap.add_argument("--apply", action="store_true"); ap.add_argument("--overwrite", action="store_true")
ap.add_argument("--out", help="new folder, outside the project, for recovered versions")
args = ap.parse_args()
root = os.path.realpath(args.root)
original = os.path.normpath(args.original or root)
if args.out and (args.apply or os.path.exists(args.out) or os.path.realpath(args.out).startswith(root + os.sep)):
    sys.exit("--out: dry run only, new outside folder")

def target(recorded):
    try:
        rel = os.path.relpath(os.path.normpath(os.path.join(original, recorded)), original)
        path = os.path.realpath(os.path.join(root, rel))
        inside = os.path.commonpath([root, path]) == root
    except ValueError:
        return None
    return path if inside and rel.split(os.sep)[0] != os.pardir else None
```

Append the replay itself:

```python
events = sorted((c for _, calls, ok in agents(args.folder) for c in calls if c[1] in ok and c[2] in ("Write", "Edit")), key=lambda c: c[0])
files, bad, disk, twice = dict(), set(), dict(), set()
for _, _, tool, a in events:
    path = target(a["file_path"])
    if path is None:
        print("OUTSIDE ROOT, skipped:", a["file_path"]); continue
    if tool == "Write":
        files[path] = a["content"]; bad.discard(path); twice.discard(path); disk.pop(path, None); continue
    text = files.get(path)
    if text is None and os.path.isfile(path):
        text = disk[path] = open(path, encoding="utf-8", newline="").read()
    if a["new_string"] and a["new_string"] in disk.get(path, ""):
        twice.add(path)
    n = 0 if text is None else text.count(a["old_string"])
    if n == 0 or (n > 1 and not a.get("replace_all")):
        print("UNMATCHED EDIT:", path, "matches:", n); bad.add(path); continue
    files[path] = text.replace(a["old_string"], a["new_string"])
```

And the report, which also writes:

```python
for path, text in sorted(files.items()):
    old = open(path, "rb").read() if os.path.exists(path) else None
    state = "new" if old is None else "same" if old == text.encode() else "differs"
    if args.out and path not in bad:
        copy = os.path.join(args.out, os.path.relpath(path, root))
        os.makedirs(os.path.dirname(copy), exist_ok=True)
        open(copy, "w", encoding="utf-8", newline="").write(text)
    if path in bad: state = "has unmatched edits, not written"
    elif args.apply and state == "differs" and not args.overwrite: state = "differs, kept (see --overwrite)"
    elif args.apply and state != "same":
        if old is not None:
            if os.path.exists(path + ".bak"): sys.exit("backup exists, move it first: " + path + ".bak")
            shutil.copy2(path, path + ".bak")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, "w", encoding="utf-8", newline="").write(text)
        state = "written"
    print(state, path, "(CHECK: edit text already on disk)" if path in twice else "")
```
