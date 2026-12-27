# The scan script

Read when: you are running the scan.

Save it outside the project, for example as `drift.py` in a temporary folder. It needs Python 3.8 or newer and only reads files.

```python
import math, pathlib, re, sys
DECL = re.compile(r"(?<![\w-])--[\w-]+\s*:[^;{}]*")
LIT = re.compile(r'#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\w-])|(?<![\w.#-])\d*\.?\d+(?:px|rem)\b')
def value(v):  # colour -> OKLab point; length -> pixels
    if not v.startswith("#"):
        return float(v.rstrip("pxrem")) * (16 if v.endswith("rem") else 1)
    h = v[1:] if len(v) == 7 else "".join(c * 2 for c in v[1:])
    r, g, b = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))]
    l, m, s = [(x * r + y * g + z * b) ** (1 / 3) for x, y, z in ((.4122, .5363, .0514), (.2119, .6807, .1074), (.0883, .2817, .6300))]
    return (.2105 * l + .7936 * m - .0041 * s, 1.9780 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s)
def gap(a, b):
    return math.dist(value(a), value(b)) if a[0] == "#" else abs(value(a) - value(b))
tokfile, root = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2])
tokens = [(n, v) for n, v in re.findall(r"(--[\w-]+)\s*:\s*([^;{}]+?)\s*;", tokfile.read_text()) if LIT.fullmatch(v)]
files = [f for f in root.rglob("*") if f.suffix in {".css", ".scss", ".js", ".jsx", ".ts", ".tsx", ".vue", ".svelte", ".html"}
         and not {"node_modules", "dist", "build"} & set(f.parts) and f.is_file()]
print(f"tokens read: {len(tokens)}, files scanned: {len(files)}")
for f in sorted(files):
    text = f.read_text(errors="replace")
    if f.resolve() == tokfile: text = DECL.sub(lambda m: "\n" * m[0].count("\n"), text)  # keeps line numbers
    for no, line in enumerate(text.splitlines(), 1):
        for lit in LIT.findall(line):
            d, name, v = min(((gap(lit, v), n, v) for n, v in tokens if (v[0] == "#") == (lit[0] == "#")), default=(9e9, "-", "-"))
            kind = "exact" if d < 1e-6 else "near" if d <= (0.02 if lit[0] == "#" else 1) else "none"
            print(f"{f}:{no}: {lit} -> {kind}: {name} ({v})")
```

Run it with the token file and the source folder:

```text
python3 -I drift.py path/to/tokens.css path/to/src
```

If a token name is declared twice (light and dark theme), both are candidates. Name the theme in the report. Zero values are listed too; skip them. Leave minified files out of the source folder.

In the token file, only the `--name: value` declarations are skipped; its other rules are scanned if it sits in the source folder. Declarations in other files are scanned like any line.
