# Tour file check

Read when: validating a `.tour` file before handing it over or reusing it.

Run from the repository root with the tour path as the argument. It only reads. It does not check column numbers, `uri` targets or whether the line says what the step claims.

```text
import json, os, re, sys

steps = json.load(open(sys.argv[1], encoding="utf-8"))["steps"]
bad = []
if not any(k in steps[0] for k in ("file", "directory")):
    bad.append("step 1 has no file or directory")
for n, s in enumerate(steps, 1):
    if "directory" in s and not os.path.isdir(s["directory"]):
        bad.append(f"step {n}: missing directory")
    if "file" not in s:
        continue
    if not os.path.isfile(s["file"]):
        bad.append(f"step {n}: missing file")
        continue
    text = open(s["file"], encoding="utf-8", errors="replace").read()
    size = len(text.splitlines())
    sel = s.get("selection", {})
    for line in [s.get("line")] + [p["line"] for p in sel.values()]:
        if line is not None and not 1 <= line <= size:
            bad.append(f"step {n}: line {line} outside 1..{size}")
    if "line" not in s and "pattern" in s and not re.search(s["pattern"], text, re.M):
        bad.append(f"step {n}: pattern matches nothing")
print("\n".join(bad) or "anchors ok")
sys.exit(1 if bad else 0)
```

Patterns are tested here with Python's syntax; the editor uses its own, so keep them simple.
