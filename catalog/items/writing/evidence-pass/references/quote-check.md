# Quote and secret scan sketch

Read when: you script the quote check and the secret scan.

Point it at copies or read-only paths. It prints counts and locations and writes nothing.

## Script

```python
import json, pathlib, random, re, sys
DOCS = sorted(pathlib.Path("docs").rglob("*.md"))
NOTES = sorted(pathlib.Path("findings").rglob("*.md"))  # secret scan only
CORPUS_DIRS = ["sources", "findings"]
SHAPES = [
    r"AKIA[0-9A-Z]{16}",
    r"gh[pousr]_[A-Za-z0-9]{30,}",
    r"sk-[A-Za-z0-9_-]{20,}",
    r"BEGIN [A-Z ]*PRIVATE KEY",
]
KEYS = re.compile("|".join(SHAPES))
norm = lambda s: " ".join(s.lower().split())
corpus = "\n".join(
    norm(p.read_text(encoding="utf-8", errors="replace"))
    for d in CORPUS_DIRS for p in pathlib.Path(d).rglob("*") if p.is_file())
assert corpus and DOCS, "nothing to check"
```

The loop, in the same file:

```python
report = {"docs": len(DOCS), "tested": 0, "missing": [], "secrets": []}
for doc in DOCS + NOTES:
    lines = doc.read_text(encoding="utf-8").splitlines()
    hits = []
    for n, line in enumerate(lines, 1):
        if KEYS.search(line):
            report["secrets"].append(f"{doc}:{n}")
        if doc not in DOCS:
            continue
        m = re.search(r'"([^"]{12,})"', line)
        if m:
            hits.append((n, norm(m.group(1))[:60]))
    size = len(hits) if "--all" in sys.argv else min(8, len(hits))
    for n, q in random.Random(1).sample(hits, size):
        report["tested"] += 1
        if q not in corpus:
            report["missing"].append(f"{doc}:{n}")
print(json.dumps(report, indent=2))
```

## Before you trust it

- Zero quotes tested is a broken run, not a pass.
- If sources are escaped (JSON lines, HTML), decode them first or every quote will miss.
- The key patterns are a floor. Add the shapes your own services issue.
- Intermediate notes go in `NOTES`, not `DOCS`: their folder is part of the corpus, so every quote in a note would find itself.
- A quote found only in a note an agent wrote is not evidence yet. Trace it to a raw source, or count it as unfound.
- For the proof run with a planted quote, pass `--all` so that the quote is certainly tested.
