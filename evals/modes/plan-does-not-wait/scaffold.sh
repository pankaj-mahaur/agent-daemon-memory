#!/bin/sh
# Scaffold: the slug project plus a TODO file with two small jobs.
set -eu
mkdir -p src test
cat > package.json <<'EOF'
{ "name": "slug-fixture", "version": "1.0.0", "type": "module", "scripts": { "test": "node --test" } }
EOF
cat > src/slug.js <<'EOF'
export function slugify(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
EOF
cat > TODO.md <<'EOF'
# TODO
- slugify keeps a leading and a trailing dash: fix it.
- There is no test for slugify: add one.
EOF
git init -q
git add -A
git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "fixture"
