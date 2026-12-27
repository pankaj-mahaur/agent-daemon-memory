---
name: django-testing-kit
description: "Use when setting up or writing tests in a Django or DRF project with pytest-django and factory_boy: settings, fixtures, factories, what to assert per layer and the traps."
---
# Django testing kit

Read when: you set up or write tests for a Django or DRF project that uses pytest-django and factory_boy.

## Settings

```ini
# pytest.ini
[pytest]
# the test settings module, never the live one
DJANGO_SETTINGS_MODULE = config.settings.test
# a marker that is not listed here stops the run
markers =
    integration: several apps in one test
    slow: left out of the quick local run
addopts = --strict-markers --reuse-db --nomigrations
```

- After a model or migration change run once with `--create-db`, or the reused database is stale.
- `--nomigrations` builds tables from the models, so a broken or data migration never runs. Keep `makemigrations --check` and a CI job that migrates an empty database.
- In test settings: `PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]` (tests only), local-memory cache, fake keys for outside services.
- Use the production database engine. SQLite differs in locking, case sensitivity, constraints and JSON behaviour, so green there can break live.
- Celery eager mode skips serialization and worker timing. Assert that the task was queued, and test the task body by calling it.

## Fixtures

```python
# conftest.py
import pytest
from rest_framework import test as drf_test

from . import factories


@pytest.fixture
def owner(db):
    return factories.UserFactory()


@pytest.fixture
def owner_client(owner):
    signed_in = drf_test.APIClient()
    signed_in.force_authenticate(owner)
    return signed_in
```

`force_authenticate` bypasses the authentication classes. `force_login` starts a session without checking any credentials; the classes still run on the request. Keep a few tests that log in or send a real token, or a broken auth setting passes.

## Factories

```python
class UserFactory(factory.django.DjangoModelFactory):
    username = factory.Sequence("member-{}".format)
    password = factory.django.Password("only-for-tests")
    email = factory.LazyAttribute(lambda row: row.username + "@test.invalid")

    class Meta:
        model = User
        skip_postgeneration_save = True

    @factory.post_generation
    def groups(obj, create, wanted, **extra):
        if wanted and create:
            obj.groups.set(wanted)
```

- A plain string in `password` is stored unhashed and login fails; `Password` hashes it.
- With `skip_postgeneration_save`, a hook that changes a field must call `save()` itself.
- `django_get_or_create` ignores new values for a row that already exists.
- Use `SubFactory` for required relations and pass only what the test is about.

## What to assert per layer

| Layer | Cover | Easy to miss |
|---|---|---|
| Model | defaults, managers, methods and their failure path | validators run on `full_clean()`, not on `save()` |
| Serializer | output fields, valid save, each rule by its field key | decimals render as strings by default |
| View | status, anonymous, another user's object, owner | an invalid POST creates no row |
| API list | pagination keys, filters, search | the query count guard below |
| Email | outbox length, recipient, subject | use the `mailoutbox` fixture |
| Outside service | call arguments | patch where the name is looked up |

One integration test per critical flow, such as sign up, log in and buy. Do not test Django or a third-party library.

## Traps

### Database access

A test needs the `django_db` mark or the `db` fixture. A fixture that touches the database requests `db` itself.

### Commit hooks

`transaction.on_commit` callbacks do not fire in a rolled-back test, so the test passes while nothing happens. Run them:

```python
def test_order_sends_mail(django_capture_on_commit_callbacks, mailoutbox):
    with django_capture_on_commit_callbacks(execute=True):
        place_order()
    assert len(mailoutbox) == 1
```

`django_db(transaction=True)` gives real commits and is slower.

### Query per row

Guard list endpoints with `django_assert_num_queries` or `django_assert_max_num_queries`. Create at least three rows: with one row an N+1 looks fine.

### Settings and time

Change settings through the `settings` fixture, which restores them. Freeze time where logic depends on the date.

### Passes alone, fails in the suite

Something is left over from an earlier test. Clear the cache between tests, since rollback does not. Avoid database writes in module or session fixtures, and do not assert ids or sequence numbers. To find the culprit, run the failing test after one half of the earlier tests, then the other, and keep halving.

## Coverage

```text
pytest --cov=<apps dir> --cov-report=term-missing
```

These options need the `pytest-cov` plugin. Use the project's own threshold if it has one; if not, read the missed lines and start with code that holds rules or permissions. Coverage shows what never ran, not that anything was asserted.
