---
name: write-skill
description: Create or improve an agent skill (SKILL.md folder) that follows the team's standard and works in both Claude Code and Cursor. Interviews for the workflow, writes a trigger-rich description, keeps the body short with details in references/, adds scripts for deterministic steps, and validates the result. Use when someone says "make a skill", "turn this into a skill", "we keep explaining X to the agent", or wants to change an existing skill.
metadata:
  version: "1.0.0"
  category: meta
---

# Write a skill

A skill is worth writing when the team has explained the same workflow to an agent three or more times, or when a mistake keeps recurring.

## 1. Capture the workflow

Ask for (or extract from the conversation): the task, who uses it (engineers, PMs, ops), the steps an expert follows, what "good output" looks like, and 2–3 real example requests. If a teammate already did it well once, use that transcript as the source.

## 2. Folder layout (Agent Skills standard)

```
skills/<name>/
├── SKILL.md            # required: frontmatter + instructions
├── references/         # optional: details loaded only when needed
├── scripts/            # optional: deterministic steps (bash/python/node)
└── assets/             # optional: templates, examples
```

## 3. Frontmatter: portable fields only

```yaml
---
name: kebab-case-name          # 1–64 chars, a-z 0-9 -, must equal folder name
description: <what it does>. Use when <triggers: phrases users say, file types, situations>.
metadata:
  version: "1.0.0"
  category: quality | productivity | consistency | communication | meta
---
```
- The **description decides whether the skill fires.** Lead with the action, then "Use when…" with the real words people type. Max 1024 chars.
- Avoid tool-specific fields (`allowed-tools`, `model`, `disable-model-invocation`, hooks). Not every tool honours them. Put tool-specific behaviour in the body as "If your tool supports X…".

## 4. Body rules

- Under ~200 lines; hard limit 500. Move detail to `references/` and link it one level deep with relative paths.
- Numbered steps with gates where a human must confirm.
- Say what to do when something is missing (no tests, no git, no design system); don't let the agent guess.
- Write instructions, not explanations: "Run `x`", "Report only findings ≥ 80 confidence".
- Use scripts for anything deterministic (gathering a diff, validating a file). Reference them as `<this-skill-dir>/scripts/…`.
- Never include secrets, internal hostnames, or real personal data.
- Don't restate what models already do well ("write clean code").

## 5. Validate and test

1. Run `bash scripts/validate-skills.sh` from the skills repo root.
2. Try the 2–3 example requests in a fresh session in **both** Claude Code and Cursor. Check it triggers, and that the output matches "good".
3. Also try one request that should **not** trigger it.
4. Run the `agent-instructions-review` skill on the new SKILL.md.

## 6. Ship

Bump `metadata.version`, add a line to the catalog in `README.md`, and open a PR with the `pr-ready` skill.
