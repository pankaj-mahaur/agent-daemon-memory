# Contract

Shared rules: [_core.md](../../verify-tests/references/_core.md) · [_evidence.md](../../verify-tests/references/_evidence.md)

## When

- A shared API, OpenAPI/GraphQL/protobuf schema, event payload, config or file format changes.
- A provider and its consumers live in different repos or deploy separately.

## Skip when

- The interface is private to one module and all callers change in the same diff (types and tests cover it).

## Steps

1. Find the repo's contract setup first: Pact files (paths probed at runtime), an OpenAPI spec, `schemathesis.toml`, `buf.yaml`, a CI contract job.
2. Diff the schema on base vs head. Classify each change: additive (new optional field) or breaking (removed or renamed field, new required input, narrowed type, changed status code).
3. Run provider verification against the running provider:
   - OpenAPI: Schemathesis (VERIFIED: `schemathesis.toml`, `st run`) against a local server.
   - Consumer-driven: Pact — file paths unverified, probe `--help` at runtime.
   - protobuf: `buf breaking` — probe `--help` at runtime.
4. If no tool is available, compare the schemas with a small script (see Scaffold). That fallback covers response fields only — partial. It does not catch new required inputs, narrowed enums, changed status codes or removed paths; check those by hand or report them as not covered.

## Trust check

- For each break class the diff touches (removed/renamed field, new required input, narrowed enum, status code, removed path), seed one break and confirm the check fails. If it still passes, that class is not covered — say so.
- The spec used is the one the provider serves, not a stale copy.

## Exit criteria

- No breaking change, or every breaking change is versioned (new path or version) and listed for the user.

## Evidence to report

- Spec files compared, list of additive and breaking changes, verification command and result, seeded-break result.

## Anti-patterns

- Editing the consumer contract to match the new provider without asking.
- Regenerating the spec from the new code and calling it "compatible".
- Treating "tests pass" as "consumers still work".

## Scaffold

Response fields only — partial. No Schemathesis; node only. `v1.json` has required `id`, `name`; `v2.json` renames `name` to `fullName`.

**Ran:** `node check.mjs v1.json v1.json /user` (node v26.13.1, temp folder)
**Result:** `compatible`
**Trust check:** seeded rename, `node check.mjs v1.json v2.json /user` → `BREAKING: removed required field "name"`, exit 1

```js
// check.mjs — compare a 200 response schema in two OpenAPI docs.
import { readFileSync } from "node:fs";
const [oldF, newF, path] = process.argv.slice(2);
const schema = (f) => JSON.parse(readFileSync(f, "utf8")).paths[path].get.responses["200"].content["application/json"].schema;
const o = schema(oldF), n = schema(newF);
const breaks = [];
for (const k of o.required ?? []) {
  if (!n.properties?.[k]) breaks.push(`removed required field "${k}"`);
  else if (n.properties[k].type !== o.properties[k].type) breaks.push(`field "${k}" type ${o.properties[k].type} -> ${n.properties[k].type}`);
}
if (breaks.length) { console.log("BREAKING: " + breaks.join("; ")); process.exit(1); }
console.log("compatible");
```
