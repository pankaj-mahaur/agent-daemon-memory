---
name: test-data-factories
description: "Use when tests repeat long object literals, one schema change breaks many of them, or random and time-based data makes runs differ. Factories, builders, seeds, clocks and honest stand-ins."
---
# Test data factories

Read when: you write or repair the data your tests build, in any language.

## Factory first

A factory returns a valid object with defaults and takes overrides. A test names only the fields it is about.

```ts
let seq = 0;
type UserOverrides = Partial<Omit<User, "address">> & {
  address?: Partial<User["address"]>;
};

export function makeUser(over: UserOverrides = {}): User {
  seq += 1;
  return {
    id: "user-" + seq,
    email: "user" + seq + "@example.com",
    createdAt: new Date("2024-01-15T12:00:00Z"),
    ...over,
    address: { city: "Testville", country: "XX", ...over.address },
  };
}

makeUser({ address: { city: "Otherville" } }); // country stays "XX"
```

- The nested merge sits after `...over`. A spread alone replaces the whole nested object and drops the other keys.
- Unique columns come from a counter, not from a faker, which collides sooner or later.
- Named variants, such as an admin, are thin wrappers over the base factory.
- Return a new object each call. A shared default array or object leaks between tests.
- Build without saving when the test needs no database row.

## Builder

Use one only when overrides become unreadable, such as an order with many lines. Chain methods for what varies. `build()` fills the defaults and computes totals from the parts; never accept a hand-typed total.

## Defaults that lie

A default that already satisfies the rule under test makes a test pass for the wrong reason. Set that field in the test, even if it matches the default.

For invalid data, override one field of a valid object so only one rule is under test. Cover empty, very long, non-ASCII, zero, negative and maximum.

## Determinism

### Clock

No current time in defaults. Use a fixed date, and freeze or inject a clock where logic reads "now". Test end of month, leap day, a daylight-saving change and another time zone.

### Randomness

Never assert on a random value: override it first. Take the seed from an environment variable, otherwise pick one, and print it, so a failure can be rerun.

| Tool | Seeding |
|---|---|
| `@faker-js/faker` | `faker.seed()` returns the seed it picked (v6 or later) |
| the same, dates | relative dates start from now; set `faker.setDefaultRefDate` (v8 or later) |
| factory_boy | `factory.random.reseed_random(seed)` |

The same seed gives the same values only with the same number of calls, so adding one call shifts everything after it. Keep one test that compares a seeded sequence with stored values, so a library upgrade that changes output is noticed.

Reset counters between tests only if assertions depend on them.

## Stand-ins and snapshots

### Same shape as the real path

Sandbox or fake data must carry the same fields as the real source. Add one test that compares the key sets of both paths; a change often lands in only one of them.

### Real data

Use `example.com` addresses and invented values. Never copy real user records.

### Snapshots

Only for small, stable output. Strip timestamps and ids, read every change before accepting it, and keep explicit assertions beside them.

## Check your setup

Run the files in random order, several times. Then run twice with one printed seed and compare the results. A difference means a clock, a random source or shared state is still loose.

For bugs found once, add the case that reproduces it to the factory's tests, especially for fields a path once left out.
