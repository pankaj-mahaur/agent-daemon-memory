#!/bin/sh
# Scaffold: a tiny JavaScript project with three passing tests, in a git repo.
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
test("drops punctuation", () => assert.equal(slugify("a, b!"), "a-b"));
EOF
git init -q
git add -A
git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "fixture"
