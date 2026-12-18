---
name: decision-record
description: Write a short Architecture/Product Decision Record (ADR) that captures a hard-to-reverse choice, the options considered, and why. Also finds and summarises past decisions so the team and agents don't relitigate them. Use when choosing a framework, vendor, data model, API shape, hosting, or process; when someone asks "why do we do it this way?"; or when the spec-to-plan skill flags an irreversible choice.
metadata:
  version: "1.0.0"
  category: consistency
---

# Decision record

Teams lose more time re-arguing old decisions than making new ones. An ADR is a one-page memory that people and agents can both read.

## When to write one

Write one when the choice is **hard to reverse** or **will be questioned later**: data model or storage, external vendor or API, framework or language, security/privacy approach, hosting, conventions that every file must follow. Skip it for choices one PR can undo.

## Writing a new record

1. Find the folder: `docs/decisions/` (create it if missing). Number sequentially: `0007-use-maplibre-for-maps.md`.
2. Check for existing records on the same topic. If one exists, the new record **supersedes** it. Update the old one's status line to `Superseded by 0007`.
3. Gather the facts: ask the user for the context and constraints; search the code for the current state. Don't invent benchmarks, costs or quotes. Mark unknowns as unknowns.
4. Fill [assets/adr-template.md](assets/adr-template.md). Keep it under one page. Options get honest pros **and** cons, including the chosen one.
5. If the decision creates a rule agents must follow (e.g. "all dates stored as UTC ISO strings"), propose a one-line addition to `AGENTS.md` that links the ADR.

## Answering "why do we…?"

Search `docs/decisions/` (and `git log -S "<keyword>"` when there's no record). Answer with the decision, the date, the main reason, and a link. If no record exists, say so and offer to write one from what you can find.
