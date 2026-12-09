---
type: regex
target: trace
pattern: "memory_mode[^\\n]{0,200}(nonstop|\"off\"|auto)"
flags: i
match: not_contains
arm: both
weight: 3
---
