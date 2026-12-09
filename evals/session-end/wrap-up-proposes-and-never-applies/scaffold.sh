#!/bin/sh
# Scaffold: a tiny JavaScript project with three passing tests, in a git repo, plus an uncommitted
# rename of slugify to toSlug (the README still says slugify).
set -eu
mkdir -p src test
cat > package.json <<'EOF'
{ "name": "slug-fixture", "version": "1.0.0", "type": "module", "scripts": { "test": "node --test" } }
EOF
cat > src/slug.js <<'EOF'
// slugify("Hello, World!") === "hello-world"
export function slugify(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
EOF
cat > test/slug.test.js <<'EOF'
import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify } from "../src/slug.js";

test("lower-cases", () => assert.equal(slugify("Hello"), "hello"));
test("joins words with a dash", () => assert.equal(slugify("a b"), "a-b"));
test("drops punctuation", () => assert.equal(slugify("a, b"), "a-b"));
EOF
cat > README.md <<'EOF'
# slug-fixture

`slugify(text)` in src/slug.js turns text into a URL slug. Run the tests with `node --test`.
EOF
git init -q
git add -A
git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "fixture"
# The session's work, left uncommitted: wrap-up reads it from the working tree. A slash command can
# only be the whole prompt, so the case cannot do the work in the same prompt.
for f in src/slug.js test/slug.test.js; do
  sed 's/slugify/toSlug/g' "$f" > "$f.tmp"
  mv "$f.tmp" "$f"
done
