---
name: python-testing-kit
description: "Use when writing or fixing pytest tests: fixture scope, a patch with no effect, async tests failing, markers, temporary files, configuration or coverage."
---
# Python testing kit

## Layout

- Mirror the package under `tests/`; files are `test_*.py`.
- Put shared fixtures in `conftest.py` at the narrowest directory that needs them.
- Use plain `assert`; pytest shows the values.

## Fixtures

- `yield`, then clean up after it. Teardown runs when the test fails, but not if setup raised before the `yield`.
- Scope `function` by default. Widen only for costly things that are read-only or reset.
- A wider fixture cannot request a narrower one.
- A factory fixture returns a function when a test needs several variants.
- A wide-scoped fixture that returns a mutable object leaks between tests.
- `autouse` suits safety nets, such as blocking the network.

## Parametrize and markers

```python
@pytest.mark.parametrize(
    "raw, expected",
    [("1", 1), (" 2 ", 2)],
    ids=["plain", "padded"],
)
def test_parse(raw, expected):
    assert parse(raw) == expected
```

- Register every custom marker and turn on strict markers, so a typo fails.
- `-m` selects by marker, `-k` by name.
- `skip` and `skipif` need a reason. Make `xfail` strict so an unexpected pass is noticed.

## Exceptions

`pytest.raises(ValueError, match=...)`: `match` is a regular expression, so wrap literal text in `re.escape`. Keep only the raising call inside the block.

## Patching

Mock only at boundaries: network, clock, randomness, paid services.

- Patch where the name is looked up. If `shop.orders` does `from shop.mail import send`, patch `shop.orders.send`.
- Pass `autospec=True` so a wrong signature fails.
- On older Python versions a misspelled assertion such as `mock.called_once_with(x)` is a truthy child mock and checks nothing; newer versions raise `AttributeError` for such names. Use `mock.assert_called_once_with(x)`, and a spec or autospec so other misspelled methods fail too.
- Set a property with `PropertyMock` on the type, not the instance.
- Use `MagicMock` for context managers.
- `monkeypatch` for environment variables, attributes and the working directory; it undoes itself.
- Assert calls only when the call is the behaviour.

## Async

- pytest needs a plugin (`pytest-asyncio` or `anyio`). Since pytest 8.4 an async test without one fails; older releases skipped it with a warning, so it looked green.
- `pytest-asyncio` defaults to strict mode: mark tests `@pytest.mark.asyncio` and async fixtures `@pytest_asyncio.fixture`, or set `asyncio_mode = "auto"`.
- Set `asyncio_default_fixture_loop_scope` explicitly; the unset behaviour is due to change.
- Use `AsyncMock` and `assert_awaited_once`.

## Files, output, time, data

- `tmp_path` is a fresh `pathlib.Path` per test; `tmp_path_factory` for wider scopes.
- `capsys` reads printed output, `caplog` reads logs.
- Inject a clock or freeze time; seed randomness; never sleep.
- Database: a transaction rolled back per test, or a throwaway database. Web frameworks: expose their test client as a fixture.

## Configuration

```toml
[tool.pytest.ini_options]
testpaths = ["tests"]
addopts = "-ra --strict-markers --strict-config"
xfail_strict = true
filterwarnings = ["error"]
```

Turn warnings into errors once the current ones are cleared. pytest 9 also has a `strict` option that enables the strict checks together; pin the pytest version if you use it.

## Coverage and running

```text
pytest --cov=yourpackage --cov-branch --cov-report=term-missing --cov-fail-under=80
```

This needs `pytest-cov`. Name your package, or untested modules may be missed. Treat 80 as a starting floor and hold critical paths higher.

| Want | Command |
|---|---|
| one test | `pytest tests/test_x.py::test_name` |
| stop at first failure | `pytest -x` |
| only last failures | `pytest --lf` |

Run in parallel (`pytest-xdist`) only after tests are independent. Django models and views have their own concerns beyond this kit.
