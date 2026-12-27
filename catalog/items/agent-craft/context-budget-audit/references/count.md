# Counting script

Read when: the host shows no token figures and you want per-file estimates.

Read it first, save it as `count_context.py` outside the project, then run it. It only reads files.

Pass only the instruction, rule, skill and agent folders, not the whole host config folder: its logs, history and settings files would be counted as context. A linked folder found inside one of them is not walked: each prints a `skipped link` line, so run again with it added until none is left that belongs.

## Script

```text
import sys, pathlib
# usage: python count_context.py WINDOW_TOKENS CHARS_PER_TOKEN FOLDER_OR_FILE...
window, ratio, seen, rows = int(sys.argv[1]), float(sys.argv[2]), {}, []
for arg in sys.argv[3:]:
    root = pathlib.Path(arg).expanduser()
    if not root.exists():
        print("missing:", root)
    for f in [root] if root.is_file() else sorted(root.rglob("*")):
        if f.is_symlink() and f.is_dir():
            print("skipped link, pass it as its own folder:", f)
        if not f.is_file() or f.suffix not in {".md", ".txt", ".json", ".yaml", ".yml", ".toml"}:
            continue
        body = f.read_text(errors="replace")
        if body in seen:
            print("copy:", f, "of", seen[body])
            continue
        seen[body] = f
        tokens = int(len(body) / ratio)
        rows.append((tokens, len(body.splitlines()), f))
for tokens, lines, f in sorted(rows, reverse=True):
    print(f"{tokens:>7} tok {lines:>5} ln  {f}")
total = sum(r[0] for r in rows)
share = 100 * total / window
print(f"total {total} tok, {share:.1f}% of {window}")
```

## Reading the result

Take the ratio from a sample counted by the host or the model's tokenizer.

The total counts whole files. Bodies that load only on use are not part of the start cost, so subtract them before you judge the share. Tool schemas are not files here: count tools and estimate them separately.
