# React notes for characterization tests

Read when: the untested code renders UI with React. Checked against the Testing Library and Mock Service Worker documentation on 2026-12-24.

## Query priority

Prefer the first that works: by role, label text, placeholder, text, display value; then alt text or title; a test id last. Tests tied to what users perceive survive a markup refactor, which is the point of pinning behaviour.

## Network

With Mock Service Worker, start the server before all tests, reset its handlers after each test and close it after all. Set it to fail on requests no handler covers, so a missed call cannot reach a real service.

## Async

Wait for the visible result to appear instead of sleeping for a fixed time.
