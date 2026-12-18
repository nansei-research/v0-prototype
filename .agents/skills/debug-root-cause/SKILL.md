---
name: debug-root-cause
description: Systematically find the root cause of a bug, failing test, crash, wrong output or production incident before changing code. Reproduce, form hypotheses, test them with evidence, fix the cause (not the symptom), and add a regression test. Use when something "doesn't work", a test fails, an error or stack trace is pasted, behaviour differs between environments, or a user reports a problem.
metadata:
  version: "1.0.0"
  category: productivity
---

# Debug to root cause

The fastest fix is the one you don't have to redo. Don't edit code until you can explain the cause.

## 1. Pin down the symptom

Write down, in one or two lines: **expected** vs **actual**, where (environment, device, browser, data), since when, and how often. If the user pasted an error, read the full stack trace and find the first frame in *our* code.

## 2. Reproduce

Get a reliable reproduction, ideally a failing test or a one-line command. If you can't reproduce it:
- compare environments (versions, env vars, data, feature flags, time zone, locale, network);
- ask for the exact steps, input data, or logs. Don't guess-fix an unreproduced bug.

## 3. Narrow down

Use the cheapest tool that halves the search space:
- `git log` / `git bisect` when it used to work ("since when?" → which commit);
- read the code path from input to wrong output; check each hand-off;
- add temporary logging at boundaries (input in, output out) rather than everywhere;
- shrink the input until the bug disappears; the last thing removed is a clue.

## 4. Hypotheses, then evidence

List 2–4 candidate causes, most likely first. For each, name the observation that would confirm or kill it, then run that check. Record results briefly:

```
H1 cache returns stale tile — KILLED (cache disabled, still fails)
H2 lat/lng swapped in parser — CONFIRMED (log shows 79.8, 11.9 for Puducherry)
```

## 5. Fix the cause

- Fix where the wrong value is **created**, not where it's noticed.
- Search for the same pattern elsewhere (`grep` the function or idiom); fix or list the siblings.
- Keep the fix minimal; a refactor goes in its own change.

## 6. Prove it

- Add a regression test that fails before the fix and passes after.
- Run the related test suite, not just the new test.
- Remove the temporary logging.

## 7. Report

```
Cause: <one sentence>
Why it happened: <the deeper reason: missing validation, unclear contract, untested path>
Fix: <file:line, what changed>
Regression test: <name>
Also affected: <other places, fixed or ticketed>
```
If the deeper reason is a process gap (no test for X, unclear rule), suggest the one-line `AGENTS.md` rule or test that would prevent a repeat.
