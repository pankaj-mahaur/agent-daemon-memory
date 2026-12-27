---
name: caching-patterns
description: "Use when you want to cache or memoize slow or costly work, or a cache returns old or wrong data. Key, cache-aside, read-through or write-through, when to clear an entry, stampedes, broken files."
---
# Caching patterns

Cache only when the work is costly, inputs repeat and some staleness is acceptable. Do not cache data that must be fresh; stream very large results instead.

## The key

Include everything that changes the output:

- the input, by content hash rather than path or name
- every parameter and option
- a version of the code or the stored format
- tenant or user, whenever results differ by caller

A key missing one of these returns wrong answers, not slow ones. It is the costliest mistake here.

## Pick a pattern

| Pattern | How | Fits |
|---|---|---|
| Content hash | SHA-256 of the bytes, read in chunks (64 KB is common); one entry file per hash, no index file | processing the same files again |
| Cache-aside | read cache; on a miss read the source, store with an expiry; on write update the source, then delete the key | records read often |
| Read-through | the cache layer loads the source itself on a miss | many callers share one loading rule |
| Write-through | each write updates the source and the cache in one path | reads must see a write at once and every writer uses that path |

With a content hash, a renamed file still hits and an edited one misses.

## Invalidation

Name one and name every writer:

- version or content in the key: nothing to delete
- expiry: say how stale is acceptable
- explicit delete on every write path, including jobs and admin tools

Adding an expiry does not fix writes that need immediate effect.

## Stampede

Many callers miss a hot key together. Use a per-key lock or one shared in-flight computation, random jitter on expiry, or serve the old value while one caller refreshes.

## Misses and broken entries

- "Not found" may be cached with a short expiry. Never cache a transient error as a result.
- A parse error, a missing field or a cache that is down means recompute, never crash. Catch those errors specifically.
- Write entry files to a temporary file, then rename.
- Do not deserialise untrusted entries with a format that can run code.
- Test for a missing value, not a falsy one, or an empty list and zero are recomputed every time.

## Code shape

Keep the computing function pure and put the cache in a thin wrapper with an off switch (for a command line tool, a no-cache flag). Log hit or miss with a truncated key; keys and logs hold no secrets or personal data.

Django offers view, template fragment and low-level `get`/`set` caching. Each needs the same key and invalidation decisions, and a fragment that differs per user needs the user in its key.

In Python, feed `hashlib.sha256` one chunk at a time and keep the entry in a frozen dataclass.

| Stack | File |
|---|---|
| TypeScript | `references/stack-typescript.md` |

## Done

- The key's parts are written down, with the invalidation and the allowed staleness.
- A test shows that changing a parameter gives a miss.
- A test shows that a corrupt entry is recomputed.
