# TypeScript patterns

Read when: you are writing a cache in TypeScript or Node.

## Cache-aside around a repository

Wrap the repository instead of putting cache calls inside it.

1. Build the key from the entity name, the id and a format version.
2. Read the shared cache. A failed read or a parse error is a miss.
3. On a miss, call the underlying repository. Store the value as JSON with an expiry in seconds (300 is an example, not a rule); log and ignore a failed write. Errors from the repository pass through.
4. Give the wrapper an `invalidate(id)` method that deletes the key, and call it on every write path.

Storing nothing for "not found" means misses hit the source every time. If that matters, store a marker with a short expiry.

```typescript
let raw: string | null = null;
try {
  raw = await cache.get(key);
} catch (err) {
  console.warn("cache read failed", err);
}
if (raw !== null) {
  try {
    return JSON.parse(raw) as Item;
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
  }
}
const item = await repo.find(id);
if (item !== null) {
  try {
    await cache.set(key, JSON.stringify(item), 300);
  } catch (err) {
    console.warn("cache write failed", err);
  }
}
return item;
```

The `cache.set` signature here is a placeholder for your client's expiry option. A cast does not check the shape: validate it if old entries can survive a deploy, or change the version in the key.

## File results keyed by content

Stream the file through `createHash("sha256")` from the built-in `crypto` module and take the hex digest. Do not read a large file into memory to hash it.
