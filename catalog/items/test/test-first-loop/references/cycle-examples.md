# One cycle in three languages

Read when: you want to see red, least code and one injected boundary double in your stack.

The behaviour: "a code is rejected once it has expired". The clock is the boundary, so it is passed in. Write the test, run it, see it fail, then add the code. Use the project's runner if it differs.

## TypeScript

Runner shown: the built-in `node:test`.

```ts
// code.test.ts
import { strictEqual } from "node:assert/strict";
import test from "node:test";
import { isUsable } from "./code.ts";

test("rejects a code once it has expired", () => {
  const oneTickLate = () => 1001;
  strictEqual(isUsable({ expiresAt: 1000 }, oneTickLate), false);
});

// code.ts, after the red run
export function isUsable(code: { expiresAt: number }, now: () => number): boolean {
  return now() < code.expiresAt;
}
```

## Python

Runner shown: pytest.

```python
# test_code.py
from code_rules import is_usable

def test_rejects_a_code_once_it_has_expired():
    code = {"expires_at": 1000}
    usable = is_usable(code, now=lambda: 1001)
    assert usable is False

# code_rules.py, after the red run
def is_usable(code, now):
    return now() < code["expires_at"]
```

## Go

Runner shown: the standard `testing` package.

```go
// code_test.go
package code

import "testing"

func TestRejectsExpiredCode(t *testing.T) {
    c := Code{ExpiresAt: 1000}
    got := c.IsUsable(func() int64 { return 1001 })
    if got {
        t.Fatal("expired code was accepted")
    }
}

// code.go, after the red run
package code

type Code struct{ ExpiresAt int64 }

func (c Code) IsUsable(now func() int64) bool { return now() < c.ExpiresAt }
```

A single test cannot yet tell this from `return false`. The next behaviour, "accepts a code before it expires", forces the real comparison.
