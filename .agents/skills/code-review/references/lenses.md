# Review lenses

Each lens is a focused checklist. Apply only the lenses that triage selected. A lens finds problems; it doesn't rewrite code.

## correctness (always)
- Does the code do what the PR/ticket says? Compare against the stated intent, not your guess.
- Off-by-one, wrong comparison operator, inverted condition, wrong default.
- Null/undefined/empty: empty list, zero, missing field, first run with no data.
- Units and formats: metres vs km, UTC vs local time, string vs number, locale decimal separators.
- State: stale caches, mutation of shared objects, ordering assumptions, race between two async calls.
- Removed code: was anything still calling it? Search for the old name.

## tests
- Is new behaviour covered by at least one test that would fail without the change?
- Do tests assert outcomes, or only that code ran (`expect(fn).not.toThrow()` alone is weak)?
- Edge cases from the correctness lens: is the nastiest one tested?
- Flakiness: real time, randomness, network, ordering between tests.
- Mocks that make the test pass whatever the code does.
- Changed logic with **no** test change is itself a finding (MEDIUM, or HIGH on critical paths).

## error-handling
- Empty `catch` blocks, `catch` that logs and continues as if nothing happened.
- Fallbacks that hide failure: returning `[]`, `0` or a default object when the real call failed, so the UI shows "no data" instead of "couldn't load".
- Errors swallowed in promises (missing `await`, no `.catch`, fire-and-forget).
- User-facing messages: does the user learn what happened and what to do next?
- Retries without limits or backoff; partial writes left behind after a failure.

## security
- Untrusted input reaching SQL, shell, file paths, HTML (`innerHTML`), redirects, or `eval`.
- Secrets, tokens or API keys in code, logs, client bundles, or committed config.
- AuthZ: can user A read or change user B's data by changing an ID?
- Personal data (names, phone numbers, locations) logged, cached client-side, or sent to third parties without need.
- New dependencies: maintained, widely used, pinned? Typosquat-looking names?

## types-and-data
- Do types/schemas describe reality, including optional and nullable fields?
- Invariants enforced at the boundary (parse, don't validate repeatedly downstream).
- Breaking changes to stored data or public API: is there a migration or version bump?
- Enums and magic strings duplicated in several places.

## docs
- Do README/docs changes match the code in this diff (commands, flags, paths)?
- Comments that explain *what* (delete) vs *why* (keep). Comments now wrong after the change.
- Public functions or endpoints added without a one-line contract.
