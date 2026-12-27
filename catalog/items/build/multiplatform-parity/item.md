---
name: multiplatform-parity
description: "Use when web and mobile or desktop clients must not drift apart: finds each copy of a rule or field, updates every client or records the gap, then compares them on identical data."
---
# Multiplatform parity

Clients that share a backend do not share screens, navigation, styling, storage or often even types. A change made in one stays there, and nothing fails: the other client silently ignores the new field or keeps the old rule.

## When to use

- A change to a feature, response field, business rule or catalogue that two clients present.
- You are about to call a feature done after building it on one platform.
- Someone reports that one client behaves differently from the other.

## Not for

- Closing a large backlog where one platform is far behind the other.
- Matching a redesigned page to its reference section by section.
- Making one codebase run on several operating systems.

## Steps

1. **Find the records.** Look for a parity tracker and a list of duplicated logic, in the docs and the project instruction file. If neither exists, propose one file with three tables: screen pairs, duplicated logic (both file paths), known gaps.
2. **Classify the change.** Shared once: backend, contract types, validation schemas. Done per client: UI, navigation, forms, storage, notifications, media, and any hand-written copy of response types.
3. **Search before you edit.** For each field, constant or function touched, search every client for its name and for the old literal values. A copy can have another name, so check the duplicated-logic table too.
4. **Change the contract safely.** Add fields; do not rename or retype them. An installed mobile or desktop build keeps sending and reading the old shape for weeks or longer. Rebuild generated types.
5. **Apply to each client**, or record the gap: platform, what is missing, why, date, and whether it is deliberate or pending.
6. **Verify on the same data.** Show one fixture or account on both clients side by side, including an empty value and a long one. A passing type check does not prove that a field is drawn.
7. **Update the tables** in the same change: new duplicated pairs, closed gaps.

Before adding code to a shared package, check that it imports nothing platform-specific, such as browser globals or native modules.

## Stops

- The change would remove or rename something a released client still uses.
- It is unclear whether the other platform should have the feature: ask.
- The other client's code is not available: record the gap and say it was not changed.

## Done means

- Each client is changed and was seen with the same data, or has a dated gap entry.
- The search for the old names and values returns only intended hits.
- Both clients type-check and build, or the report says which was not run.

## Failure modes

- Checking the tracker and not the code: trackers lag.
- Reporting a recorded, deliberate gap as a new bug. Read the gap list first.
- Testing only the newest client build, while users still run the previous one.
