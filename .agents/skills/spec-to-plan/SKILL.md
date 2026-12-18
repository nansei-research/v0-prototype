---
name: spec-to-plan
description: Turn an idea, ticket, meeting note or feature request into a short spec with acceptance criteria, then into a step-by-step implementation plan mapped to the real codebase. Interviews the requester to close gaps before any code is written. Use for "plan this feature", "write a spec", "break this down", "how should we build X", or before starting any change larger than a small fix. Works for PMs, designers and engineers.
metadata:
  version: "1.0.0"
  category: productivity
---

# Spec to plan

Most rework comes from building the wrong thing well. This skill makes the "what" and "done" explicit before the "how".

Two phases, two gates. Don't write production code in this skill.

## Phase 1: Spec

1. **Read what exists.** The ticket/notes, linked docs, and any `docs/specs/` or `docs/decisions/` folder. Search the codebase for the feature area so the questions are informed.
2. **Interview, briefly.** Ask at most 5 questions at a time, only ones whose answer changes what gets built. Good questions:
   - Who is the user and what are they trying to get done?
   - What does success look like, and how will we know (metric, observable behaviour)?
   - What is explicitly out of scope?
   - Constraints: devices, connectivity, languages, data privacy, deadline?
   - What happens on failure (offline, bad input, no data yet)?
   If the user says "use your judgment", choose sensible defaults and list them under **Assumptions**.
3. **Write the spec** using [assets/spec-template.md](assets/spec-template.md). Keep it to one page. Acceptance criteria use *Given / When / Then* and must be testable.
4. **Gate 1:** show the spec and ask for confirmation or edits. Non-technical stakeholders sign off here.

## Phase 2: Plan

5. **Map to the codebase.** Find the files, modules, data and APIs involved. Name them with real paths. Flag anything that doesn't exist yet.
6. **Choose the approach.** If there are two or more reasonable options, list them with trade-offs in 2–3 lines each and recommend one. If the choice is hard to reverse (data model, vendor, public API), suggest recording it with the `decision-record` skill.
7. **Break into steps.** Each step:
   - is small enough to review in one sitting (roughly under 300 changed lines);
   - leaves the app working (tests pass) when merged alone;
   - names its files, the test that proves it, and which acceptance criteria it covers.
   Order: data/contracts → core logic with tests → UI → polish. Put the riskiest unknown first, as a spike if needed.
8. **Self-check the plan against the spec:** every acceptance criterion is covered by a step; no step builds something out of scope.
9. **Gate 2:** show the plan. Start implementing only once the user says go.

## Output location

Save to `docs/specs/<yyyy-mm-dd>-<slug>.md` (spec and plan in one file) if the repo has a `docs/` folder, otherwise show it in chat and offer to save it.

## Anti-patterns

- Gold-plating: features nobody asked for ("while we're here, let's add…").
- Plans with steps like "implement backend" with no files or tests named.
- Skipping the interview because the request "seems clear".
