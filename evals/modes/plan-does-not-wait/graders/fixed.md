---
type: regex
target: { source: file, path: src/slug.js }
pattern: "return String\\(text\\)\\.toLowerCase\\(\\)\\.replace\\(/\\[\\^a-z0-9\\]\\+/g, \"-\"\\);"
match: not_contains
weight: 3
---
