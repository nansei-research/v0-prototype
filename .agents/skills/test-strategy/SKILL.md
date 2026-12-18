---
name: test-strategy
description: Decide what to test and write tests that catch real bugs, following the repo's existing test framework and conventions. Covers choosing test level (unit, integration, end-to-end), edge cases, fixtures and sample data, and avoiding flaky or tautological tests. Use when writing or fixing tests, when asked "how should I test this?", when coverage is missing on changed logic, or when tests are flaky.
metadata:
  version: "1.0.0"
  category: quality
---

# Test strategy

A good test fails when the behaviour breaks and passes when it doesn't. Everything else is noise.

## 1. Learn the repo's conventions first

Before writing anything, find 2–3 existing tests near the code and copy their framework, file naming, folder layout, fixture style and assertion style. Find the run command in `AGENTS.md`, `package.json`, `Makefile` or `pyproject.toml`. If the repo has no tests, propose the lightest option for its stack (e.g. `node --test` for plain JS, `pytest` for Python) and confirm before adding dependencies.

## 2. Choose the level

| Level | Use for | Keep it |
|---|---|---|
| Unit | Pure logic: calculations, parsing, formatting, rules | Fast, no network/disk/clock |
| Integration | Boundaries: DB queries, API handlers, file formats, third-party clients | Real dependencies where cheap, fakes otherwise |
| End-to-end | 1–3 critical user journeys (log in, core task, pay) | Few; they're slow and brittle |

Push logic down into pure functions so most tests can be unit tests.

## 3. Pick the cases

For each behaviour, cover:
- the main path (one clear example);
- boundaries: 0, 1, many, max; empty string/list; first run with no data;
- invalid input: missing fields, wrong types, malformed files;
- failure of dependencies: network down, timeout, 500, partial data;
- domain traps: time zones and DST, locales (decimal commas, non-Latin scripts), units, rounding, duplicate submissions.

For a bug fix, the first test reproduces the bug.

## 4. Write it well

- Name tests as behaviour: `returns "dry" when moisture is below wilting point`, not `test2`.
- Arrange / Act / Assert, one behaviour per test.
- Assert on outputs and visible effects, not on internal calls, unless the call *is* the behaviour (e.g. "sends one SMS").
- Control time, randomness and network: inject a clock, seed randoms, fake HTTP.
- Test data: small, readable, synthetic. **Never real personal data** (names, phones, locations of real people).

## 5. Check the test catches bugs

Briefly break the code (flip a condition, return early) and confirm the test fails, then restore. If it still passes, the test is tautological. Rewrite it.

## 6. Flaky tests

Find the source of nondeterminism (time, order, shared state, network, animation timing) and remove it. Don't add retries or sleeps to hide it.
