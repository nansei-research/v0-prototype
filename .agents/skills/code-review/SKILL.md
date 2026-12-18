---
name: code-review
description: Review a code change (local diff, branch, or PR) against the team's quality bar. Triages the change as trivial or complex, applies the matching review lenses (correctness, tests, error handling, security, types, docs, agent instructions), and reports only high-confidence findings with severity and a concrete fix. Use when asked to review code, review a PR, check a diff, or "look over my changes" before merging.
metadata:
  version: "1.0.0"
  category: quality
---

# Code review

Review the change, not the codebase. Every finding must point at a changed line, say what breaks, and say how to fix it.

## Step 1: Gather the change

Run the bundled script from the repo root (works in any git repo):

```bash
bash <this-skill-dir>/scripts/gather-changes.sh [base-ref]
```

It prints the base ref, changed files, and line stats. If the user named a PR, fetch it first (`gh pr checkout <n>` or `gh pr diff <n>`). If there is no git repo, ask which files to review.

Read the full diff, then read each changed file in full where the diff alone lacks context.

## Step 2: Triage

Classify the change. When unsure, choose **complex**: over-reviewing is cheaper than missing a bug.

| Trivial (one pass, correctness lens only) | Complex (all applicable lenses) |
|---|---|
| Under 50 changed lines in one file | 50+ lines, or several modules |
| Docs, comments, renames, moves | New behaviour or feature |
| Non-security config | Auth, payments, personal data, secrets |
| Tests with no logic | API, schema or data-format changes |
| | Error handling, async, concurrency, caching |
| | Performance-critical paths |

Say the result in one line: `Triage: complex — 4 lenses (correctness, tests, error-handling, security)`.

## Step 3: Pick the lenses

Match changed paths to lenses. Lens checklists live in [references/lenses.md](references/lenses.md); read only the sections you need.

| Changed paths | Lens |
|---|---|
| Always | correctness |
| `*test*`, `*spec*`, `__tests__/` or logic with no test change | tests |
| `*handler*`, `*error*`, `try/catch`, network or IO calls | error-handling |
| auth, session, crypto, input parsing, SQL, file paths, env/secrets | security |
| `*.d.ts`, `types/`, `models/`, schemas | types-and-data |
| `*.md`, `docs/`, public API docstrings | docs |
| `CLAUDE.md`, `AGENTS.md`, `.cursor/rules/*`, `**/SKILL.md` | use the `agent-instructions-review` skill |
| UI files (`*.css`, `*.html`, `*.tsx`, `*.vue`, `*.svelte`) | use the `design-system` skill for token/component checks |

**Running lenses.** If your tool can run subagents in parallel (Claude Code), launch one per lens in a single message and merge the results. Otherwise (Cursor, or no subagents) run the lenses one after another in this conversation. Either way, if a lens can't run, say which and why. Never skip one silently.

## Step 4: Verify every finding

Before reporting, confirm each finding against the code:
- The line is changed or added in this diff (pre-existing issues go in a separate, optional "noticed while reviewing" list).
- You read the surrounding code, and the issue is not already handled elsewhere (a caller validates input, a wrapper catches errors, a test covers it).
- You can describe the concrete input or state that triggers it.

Score confidence 0–100. **Report only findings at 80 or above.** Merge duplicates from different lenses into one finding and raise its confidence.

## Step 5: Report

Use the format in [references/severity-and-output.md](references/severity-and-output.md): a one-paragraph verdict, then findings sorted by severity, each with file:line, the trigger, and the fix. End with what you did **not** check (e.g. "did not run the app", "no tests for the iOS path").

If nothing survives verification, say "No actionable issues found" and list the lenses that ran. Don't pad the review with style nits to look thorough.

## Rules

- Be specific: `api/farms.js:42 — divides by plot.area, which is 0 for new plots → NaN reaches the map`, not "consider edge cases".
- Include the corrected code when the fix is short.
- Style the linter already enforces is not a finding.
- Don't approve or merge. The human owns that decision.
