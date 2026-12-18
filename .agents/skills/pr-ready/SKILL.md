---
name: pr-ready
description: Get a branch ready to open as a pull request. Runs the project's lint, type-check and tests, self-reviews the diff, cleans up debug leftovers, writes a conventional commit message and a PR description from the team template. Use when the user says "ready for PR", "open a PR", "write the PR description", "prep this for review", or finishes a feature.
metadata:
  version: "1.0.0"
  category: quality
---

# PR ready

Goal: the reviewer spends their time on design and risk, not on things a machine could have caught.

## Step 1: Find the project's checks

Look, in this order, and use the first that exists:
1. `AGENTS.md` / `CLAUDE.md` "Commands" section.
2. `package.json` scripts (`lint`, `typecheck`, `test`), `Makefile`, `pyproject.toml`, `justfile`.
3. A `README` "Tests" section.

If none exist, say so and suggest adding them to `AGENTS.md` (don't invent commands).

## Step 2: Run them

Run lint → type-check → tests. Report the actual output for failures. Fix failures that this branch caused; for failures that also happen on the base branch, say so and don't fix them here.

## Step 3: Self-review

Get the diff (`git diff $(git merge-base origin/HEAD HEAD)`, or the `code-review` skill's `gather-changes.sh`) and check:
- [ ] No debug leftovers: `console.log`, `print(`, `debugger`, commented-out blocks, `TODO` without a ticket.
- [ ] No secrets, `.env` files, personal data or large binaries in the diff.
- [ ] No unrelated changes (formatting sweeps, drive-by refactors). If there are some, offer to split them out.
- [ ] New behaviour has a test; changed behaviour has an updated test.
- [ ] Docs/README/AGENTS.md updated if commands, setup or env vars changed.

For complex changes (see the `code-review` triage table), run the `code-review` skill and fix CRITICAL/HIGH findings before continuing.

## Step 4: Commit message

Conventional Commits, imperative, ≤ 72 chars in the subject:

```
<type>(<scope>): <what changed>

<why, in 1–3 lines. Link the ticket.>
```
Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`, `ci`. Follow any extra commit rules in the repo's AGENTS.md.

## Step 5: PR description

Fill [assets/pr-template.md](assets/pr-template.md). Rules:
- **Why** comes first, in plain language a non-engineer on the team can follow.
- **How to test** must be steps someone else can run, not "tested locally".
- **Risk** names the riskiest part and how you reduced it. "Low risk" alone is not an answer.
- Add screenshots for UI changes (before/after).

## Step 6: Hand off

Show the commit message and PR description. Commit, push or open the PR **only if the user asked**; then use `gh pr create --title ... --body-file ...` if available.
