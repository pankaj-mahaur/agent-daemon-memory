# Parser sketch

Read when: you are writing the parsing code.

## Python

Needs a YAML library with a safe loader.

```python
import json, re, yaml

BLOCK = re.compile(r"<my[-_:]tag>(.*?)</my[-_:]tag>", re.S | re.I)
FENCE = re.compile(r"^`{3}[\w-]*\s*\n(.*?)\n`{3}$", re.S)

def parse_block(text, required={"title": str}):
    found = BLOCK.findall(text)
    if not found:
        return {"ok": False, "reason": "no block"}
    raw = found[-1].strip()
    fenced = FENCE.match(raw)
    raw = fenced.group(1) if fenced else raw
    error = "wrong shape"
    for name, load in (("json", json.loads), ("yaml", yaml.safe_load)):
        try:
            value = load(raw)
        except Exception as exc:
            error = str(exc)
            continue
        if isinstance(value, dict) and all(
                isinstance(value.get(k), t) for k, t in required.items()):
            return {"ok": True, "value": value, "via": name}
    return {"ok": False, "reason": error}
```

## JavaScript

Same order: find all blocks and keep the last, strip code fences, `JSON.parse`, then a JSON5 or YAML library, then check keys and value types:

```javascript
const BLOCK = /<my[-_:]tag>([\s\S]*?)<\/my[-_:]tag>/gi;
const last = [...text.matchAll(BLOCK)].at(-1)?.[1]?.trim();
const raw = last?.replace(/^`{3}[\w-]*\s*\n([\s\S]*?)\n`{3}$/, '$1');
```

## Note on YAML

Some YAML loaders read bare words such as `no` or `on` as booleans. The value type check catches this.
