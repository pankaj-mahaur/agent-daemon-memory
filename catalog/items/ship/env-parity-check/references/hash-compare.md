# Hash compare outline

Read when: you have to produce the hash lists for an environment.

An outline to adapt, read-only. It prints names, short keyed hashes and a count of skipped lines, never the text of a line. Check how your loader treats duplicates, comments, quotes, escapes, interpolation and multiline values, and match it.

## Script

```text
import hashlib, hmac, re, sys
salt = sys.stdin.readline().strip().encode()
if not salt:
    sys.exit("empty salt: nothing was hashed")
path, found, skipped = sys.argv[1], dict(), 0
text = open(path, encoding="utf-8", errors="replace").read()
if path.startswith("/proc/"):
    found = dict(e.split("=", 1) for e in text.split("\0") if "=" in e)
else:
    block = r"-----BEGIN[\s\S]*?(?:-----END.*|\Z)"
    upper, lower = r"[A-Z_][A-Z0-9_]*", r"[a-z_][a-z0-9_]*"
    name = r"(?:export )?(" + upper + "|" + lower + r")[ \t]*=(?!=)[ \t]*"
    value = r'''(?:"((?:\\[\s\S]|[^"\\])*)"|'([^']*)'|(["'])|(''' + block + r")|(.*))"
    entry = re.compile(r"^[ \t]*(?:" + block + "|" + name + value + ")", re.M)
    for m in entry.finditer(text):
        key, double, single, unclosed, pem, plain = m.groups()
        if unclosed:
            sys.exit("unclosed quote in the value of " + key)
        if key:
            found[key] = double or single or pem or re.split(r"(?:^|\s)#", plain or "")[0].strip()
    rest = entry.sub("", text).splitlines()
    skipped = sum(1 for r in rest if r.strip() and not r.strip().startswith("#"))
for key, val in sorted(found.items()):
    print(key, hmac.new(salt, val.encode(), hashlib.sha256).hexdigest()[:12] if val else "EMPTY")
print("skipped lines:", skipped)
```

## Running it

- Make one random salt per run. Pass it on standard input, never as an argument, because other users can read arguments. The script stops on an empty salt or an unclosed quote.
- Use the same script and salt in every environment. Different normalising or salts make everything look different.
- The last duplicate wins here, and space then `#` starts a comment after an unquoted value. Say so in the report if your loader does otherwise.
- In files, names in mixed case are counted as skipped, so that a line of encoded text is not printed as a name. A line that is not a clean entry is counted too, and a text block between BEGIN and END markers with no name is passed over. If the count is above zero, say so in the report and do not print those lines.
- Before the first real run, try it on a made-up file that holds a quoted multiline key, and check that no line of the key appears.
- Keep shell tracing off. Compare the sorted lists with a diff, then delete them.
