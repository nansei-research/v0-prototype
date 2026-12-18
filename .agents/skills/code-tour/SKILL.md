---
name: code-tour
description: Explain how a codebase, feature, or code path works, as a guided tour from entry point to output, tailored to the audience (new engineer, senior engineer, or non-technical teammate such as PM, designer, field or ops staff). Use for onboarding, "how does X work?", "where is Y handled?", "explain this repo", walking a stakeholder through what a feature actually does, or answering a non-technical question about product behaviour from the code.
metadata:
  version: "1.0.0"
  category: productivity
---

# Code tour

Answer from the code, not from assumptions. Every claim about behaviour should trace to a file you read.

## 1. Set the audience and question

If unclear, ask once: **who is this for** (new engineer / experienced engineer / non-technical) and **what do they need to do with it** (change it, debug it, decide something, explain it to a customer)?

## 2. Explore

- Start from the docs: `README`, `AGENTS.md`/`CLAUDE.md`, `docs/`.
- Find the entry points: `package.json` main/scripts, `index.html`, route files, CLI entry, `main.py`, cron/schedule config.
- Follow one real path end to end: user action or trigger → handlers → logic → data store or external API → what the user sees.
- Note config, env vars, feature flags and external services on the way.

## 3. Write the tour

### For engineers
```
## <Feature> in one paragraph
## Map
<5–10 key files, one line each: path — role>
## The path: <trigger> → <result>
1. path/file.js:120 `functionName` — what happens here and why
2. ...
## Data
<shapes, where stored, who writes and reads>
## Gotchas
<non-obvious rules, known weak spots, things that look wrong but are intentional>
## To change X, touch
<files + tests>
```
Keep code quotes short; link `file:line` instead of pasting whole functions.

### For non-technical readers
- No code, no file paths in the main text (put them in a short appendix if useful).
- Explain in terms of what the user does and sees: "When a farmer taps *Log watering*, the app saves it on the phone first, then sends it when there's signal."
- Use one simple diagram (numbered steps or a Mermaid flowchart) for flows with more than three steps.
- Separate clearly: **what it does today**, **what it doesn't do**, **what's uncertain**. Don't round "partly built" up to "works".

## 4. Close the loop

End with "Not covered" (parts you didn't read) and offer to save the tour to `docs/tours/<topic>.md` so the next person doesn't have to ask.
