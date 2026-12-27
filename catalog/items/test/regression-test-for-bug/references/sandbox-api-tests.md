# Sandbox-mode API tests

Read when: a bug sits in an API handler that has its own mock or sandbox mode.

## Setup

- Turn the mock mode on in test setup, using the application's own switch.
- Set outside service addresses and keys to dummy values, so a mistake cannot reach a real service.
- Call the handler in process with a built request: method, body, headers, a test user.
- Assert status, the required fields and the named regression case.

## Python with pytest

The names `app`, `client`, `APP_MODE` and the route are examples.

```python
import pytest

REQUIRED = ["id", "total", "currency", "note"]

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("APP_MODE", "mock")
    monkeypatch.setenv("PAY_URL", "outside-service.invalid")
    from myapp import create_app
    return create_app().test_client()

def test_order_list_keeps_note_field(client):
    res = client.get("/orders", headers={"X-User": "test-user"})
    assert res.status_code == 200
    rows = res.get_json()["orders"]
    assert rows, "no rows: the loop below would check nothing"
    for row in rows:
        assert set(REQUIRED) <= row.keys()
```

## Node with Express

Built-in test runner plus the `supertest` library, so no port is opened by hand. The app is loaded only after the mode is set.

```js
import { test } from "node:test";
import { deepStrictEqual, ok, strictEqual } from "node:assert";
import supertest from "supertest";

Object.assign(process.env, { APP_MODE: "mock", PAY_URL: "outside-service.invalid" });
const WANTED = ["id", "total", "currency", "note"];

test("order list keeps the note field", async () => {
  const { app } = await import("../app.js");
  const reply = await supertest(app).get("/orders").set({ "x-user": "test-user" });
  strictEqual(reply.status, 200);
  ok(reply.body.orders.length, "no rows to check");
  const gaps = reply.body.orders.flatMap((o) => WANTED.filter((k) => !(k in o)));
  deepStrictEqual(gaps, []);
});
```

## Limit

Mock mode proves the mock path only. If the bug was in a real query, also run it against a disposable test database, never a live one.
