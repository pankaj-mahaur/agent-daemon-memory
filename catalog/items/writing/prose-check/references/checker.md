# The checker

Read when: you are about to copy the script.

Standard library only; no writes, no network.

```python
import re, sys
try:
    text = open(sys.argv[1], encoding="utf-8").read()
    prof = open(sys.argv[2], encoding="utf-8").read() if len(sys.argv) > 2 else ""
    block = re.search(r"^#+ Hard rules[ \t]*\n(.*?)(?=^#|\Z)", prof, re.M | re.S | re.I)
    rows = [(s.strip(), re.fullmatch(r"[-* ]*(\w+):[ \t]*(.+?)[ \t]*", s)) for s in (block[1].split("\n") if block else []) if s.strip()]
    r = dict(m.groups() for _, m in rows if m); extra = open(r["banned_file"], encoding="utf-8").read().splitlines() if "banned_file" in r else []
    limit, on = int(r.get("max_sentence_words", "25")), {k: r[k].lower() for k in ("dashes", "bullets", "channel") if k in r}
except (IndexError, OSError, ValueError) as e: print("cannot read a file or a profile number:", e); sys.exit(2)
if prof and not block: print("no hard rules block found, using defaults")
for s, m in rows: m or print("line not read:", s[:60])
for k in set(r) - {"max_sentence_words", "banned", "banned_file", "dashes", "bullets", "channel"}: print("unknown key:", k)
for k, v in on.items(): v in (("plain", "personal", "document") if k == "channel" else ("ban", "off")) or print("unknown value:", k, v)
banned = [p.strip().replace("\u2019", "'") for p in r.get("banned", "").split(",") + extra if p.strip()]; plain, hits = on.get("channel") != "document", []
text = re.sub(r"^(```|~~~).*?^\1", lambda m: "\n" * m[0].count("\n"), text, flags=re.M | re.S); text = "\n".join("" if s.lstrip().startswith(">") else s for s in text.replace("\u2019", "'").split("\n"))
for n, s in enumerate(text.split("\n"), 1):
    hits += [(n, "banned", p) for p in banned if re.search(rf"(?<!\w){re.escape(p)}(?!\w)", s, re.I)]
    if on.get("dashes") == "ban" and re.search("[\u2013\u2014]|\\w -{1,2} ", s): hits.append((n, "dash", s[:60]))
    if (plain or on.get("bullets") == "ban") and re.match(r"\s*([-*+]|\d+\.) ", s): hits.append((n, "bullet", s[:60]))
    if plain and re.match(r"#+ |.*\*\*\S", s): hits.append((n, "markdown", s[:60]))
for m in re.finditer(r"\S.*?(?:[.!?](?=\s|$)|(?=\n[ \t]*(?:\n|[-*+#] |\d+\. ))|\Z)", text, re.S):
    if len(m[0].split()) > limit: hits.append((text.count("\n", 0, m.start()) + 1, "long", " ".join(m[0].split())[:60]))
for hit in sorted(hits): print("%d: %s: %s" % hit)
for rule in sorted({h[1] for h in hits}): print(rule, sum(h[1] == rule for h in hits))
sys.exit(1 if hits else 0)
```
