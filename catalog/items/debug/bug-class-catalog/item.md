---
name: bug-class-catalog
description: "Use when a bug feels like a familiar kind of mistake, such as a bulk action reporting success wrongly, or when reviewing code. Gives a search pattern, symptom, quick check and fix for each."
---
# Recurring bug classes

Read when: you are reviewing a page, feature or service, or a bug is vague and you want code patterns to search for.

Open only the section for your layer: web interface, API or data. A search hit is a suspect, not a bug: read the lines, run the check, then fix every instance of that root cause together. Point `rg` at your source folders; the patterns are written for JavaScript and TypeScript unless marked. Keep access, validation and origin rules as they are while reproducing. A trap special to your project belongs in your project notes.

## Web interface

### Swallowed errors

- Search (add `-U` to `rg`):

```text
catch\s*(\([^)]*\))?\s*\{\s*(//[^\n]*\s*)?\}
except[^\n]*:\s*(#[^\n]*)?\n\s*pass\b
rescue[^\n]*\n\s*(nil|end)\b
\.catch\(\s*(\(\s*\w*\s*\)|\w+)\s*=>\s*(null|undefined|\{\s*\})\s*\)
```

- Symptom: a save looks successful, data stays old, no message. Worst in refresh-after-save and token refresh.
- Check: block that request in the browser and see whether anything is shown or logged.
- Fix: log it and show it, rethrow when the caller must know. A deliberate swallow states which error and why.

### Missing async cancellation

- Search: `useEffect`, `onMounted`, `ngOnInit`, `onMount` bodies that await or chain a promise and return or register no cleanup.
- Symptom: old data flashes after navigation; quick filter changes show the wrong result.
- Check: throttle the network and change the filter twice fast.
- Fix: an abort signal passed to the request, or a cancelled flag set in cleanup.

### Auth redirect loop

- Search: `push\(.*(login|signin)` in guards, middleware and interceptors.
- Symptom: Back returns to the login screen again and again.
- Check: logged out, open a protected page, log in, press Back.
- Fix: replace the history entry on forced redirects. An ordinary logout may still push.

### Bulk action with partial failure

- Search: success handlers of bulk save, delete and import.
- Symptom: some rows fail and the screen clears all (input lost) or keeps all (duplicates on retry).
- Check: make one row invalid and save a batch, on test data.
- Fix: the response lists saved keys and failed rows with reasons; clear only saved rows and retry only failed ones. Forcing all-or-nothing just to hide it is not the fix.

### Native control in a themed interface

- Search: `<select|type="(date|time|color)"` where a themed component exists.
- Symptom: a popup unreadable in dark mode or ignoring the theme.
- Check: open it in every theme.
- Fix: use the project's themed component.

### Wildcard style beating utility classes

- Search in stylesheets: `[\w\])>-]\s+\*\s*[,{:]`, and keep hits that set colour, background or another property a utility also sets.
- Symptom: a colour utility on a child has no effect.
- Check: inspect the computed style and see which rule wins.
- Fix: remove the wildcard or narrow it to named elements.

## API

### Literal mismatch at a boundary

- Search: `(role|status|type)\w*\s*(===?|!==?)\s*['"]` and `case ['"]`, then compare with the server's enum values.
- Symptom: a gated control never appears, or a badge always shows the default. Usual causes: plural against singular, casing, a boolean sent as a string.
- Check: print the raw response value beside the compared literal.
- Fix: shared constants or one helper, tested against a real response.

### One request per item

- Search: `for .*await|\.map\(\s*async|Promise\.all\(.*\.map`
- Also run with `rg -U`, for a loop body on later lines, and read any other loop whose body awaits:

```text
for\s*\([^\n]*\{\s*\n[^}]*await
```
- Symptom: a slow page with many near-identical requests or queries.
- Check: count them for a list of known size.
- Fix: a batch or aggregate on the server. With no endpoint for it, record a follow-up; do not hide it behind a spinner.

### Allow rule that misses the bare prefix

- Search: `startsWith\(['"]/[^'"]*/['"]\)` and `/:path` rules in proxy, rewrite and middleware files.
- Symptom: the list root is refused or not found while detail routes work, or the reverse.
- Check: request both the bare prefix and a child path.
- Fix: match the path equal to the prefix, or starting with the prefix plus a slash.

### Envelope read as a bare array

- Search: `(\.json\(\)\s*\)?|\.data)\s*\.(map|filter|length)`
- Also read each place where a parsed body is stored in a variable and then used as an array.
- Symptom: an empty list, or a type error on the first array method.
- Check: look at the raw body.
- Fix: read the named field and type the response.

## Data

### List stays old after a change

- Search every create, update and delete call: `\.(post|put|patch|delete)\(`
- Symptom: success, yet the old value shows until the cache expires.
- Check: list every key that reads this data (lists, counts, per-user variants) against the ones the change invalidates. Clearing that one family fixes the screen.
- Fix: invalidate every affected family through one helper. Never flush a whole shared cache.

### Period label not tied to state

- Search: `(last|past) \d+ (days|weeks|months)` in titles, axis labels and tooltips.
- Symptom: the heading names one period while the data is another.
- Check: change the period selector and read the heading.
- Fix: derive label and query from the same value.

### Seed data aged out of the window

- Search seed scripts: `20\d\d-\d\d-\d\d`
- Symptom: dashboards show zero everywhere although no code changed.
- Check: read the newest record's date.
- Fix: seed dates relative to today, then reseed a disposable local database, never a shared or live one.
