---
name: agent-instructions-review
description: Review new or changed AI-agent instruction files (AGENTS.md, CLAUDE.md, CLAUDE.local.md, .cursor/rules/*.mdc, .cursorrules, SKILL.md files) for accuracy against the codebase, clarity, conciseness, currency and actionability. Use when a diff touches any of these files, when asked to audit or improve AGENTS.md/CLAUDE.md/Cursor rules, or when agents keep ignoring or misreading project instructions.
metadata:
  version: "1.0.0"
  category: quality
---

# Agent instructions review

Instruction files are loaded into every agent session, so a wrong command or stale path costs every developer, every day. Review them like code.

## Scope

Target files: `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, `.claude.md`, `.cursor/rules/**`, `.cursorrules`, `**/SKILL.md`.

- **Reviewing a diff:** only flag issues in changed or added lines. If no target files changed, reply `No agent instruction files changed` and stop.
- **Auditing a file** (user asked for a full review): review the whole file, but for files over 500 lines start with the structure and the top 10 issues.
- **Formatting-only changes** (whitespace, reordering): report no findings and note the change is cosmetic.

## Process

1. List target files in the change (`git diff --name-only <base>`), then read each one in full for context.
2. **Verify against the repo. Don't assume.** For every command, path, script, env var or file mentioned in changed lines:
   - paths and files: check they exist (Glob/ls);
   - commands: check they exist in `package.json` scripts, `Makefile`, `pyproject.toml` etc.;
   - versions and tools: check against lockfiles / config.
3. Score each changed section on the six criteria below.
4. Report findings (confidence ≥ 80 only), with the corrected text.

## Six criteria

1. **Accurate:** commands, paths and workflows match the repo as it is today.
2. **Clear structure:** a newcomer can find build/test/run, key directories, and where things go.
3. **Non-obvious knowledge:** captures gotchas, conventions and "why we do it this way" that an agent can't infer from code.
4. **Concise:** no generic advice the model already follows ("write clean code", "use meaningful names"); no duplicated sections. Every line costs context in every session.
5. **Current:** no references to removed features, old tools, or dead links.
6. **Actionable:** every rule leads to a concrete, checkable behaviour ("run `npm test` before committing", not "make sure things work").

## Red flags

- Stale paths or commands; instructions that contradict each other or another instruction file.
- Same rule in both `AGENTS.md` and `CLAUDE.md` with different wording. Prefer one source: `CLAUDE.md` containing `@AGENTS.md`.
- Hard-coded values (URLs, IDs, versions) that will drift; point to the config file instead.
- Secrets, internal hostnames or personal data.
- Long tutorials that belong in `docs/` or a skill's `references/`.
- For `SKILL.md`: missing `name`/`description`; `name` not matching the folder; description that says *what* but not *when to use*; body over ~500 lines; references nested more than one level.

## Severity

- **CRITICAL:** wrong command or path that breaks a developer's or agent's workflow.
- **HIGH:** missing context for a non-obvious rule; stale reference; contradiction.
- **MEDIUM:** bloat, vagueness, minor inaccuracy.
- **LOW:** optional polish.

## Output

```
[HIGH] AGENTS.md:18 — says `npm run test:unit`; package.json only has `test`.
Fix: `npm test`
```
End with: files reviewed, checks run (e.g. "verified 7 paths, 4 commands"), and anything not verifiable.
