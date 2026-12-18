---
name: release-notes
description: Turn merged pull requests, commits or a sprint's work into release notes and status updates for different audiences (users, internal team, leadership/funders) in plain language. Groups changes by impact, flags breaking changes and known issues, and never claims more than the code shipped. Use for "write release notes", "changelog", "what shipped this week/sprint", "update for stakeholders", or demo prep.
metadata:
  version: "1.0.0"
  category: communication
---

# Release notes

Engineers ship changes; stakeholders need outcomes. Translate one into the other without overstating.

## 1. Collect what shipped

Pick the range: a tag (`git log v1.2.0..HEAD`), a date (`--since="2 weeks ago"`), or merged PRs (`gh pr list --state merged --search "merged:>=YYYY-MM-DD" --json number,title,body,labels`). Read PR descriptions, not just titles. Skip merges, chores, CI and dependency bumps unless they change behaviour or security.

## 2. Ask (once) who it's for

| Audience | Wants | Style |
|---|---|---|
| End users | What's new for me, what changed, what to do | Short, benefit-first, no jargon |
| Internal team | What changed, risks, migrations, who to ask | Specific, links to PRs |
| Leadership / funders / partners | Progress against goals, risks, next steps | Outcome-first, 5–8 lines, numbers only if measured |

## 3. Write

Group by impact, not by repo area:
- **New**: what users can now do.
- **Improved**: faster, clearer, more reliable.
- **Fixed**: bugs users could have noticed.
- **Breaking / action needed**: always first if present.
- **Known issues**: honest and short.

Rules:
- Each line: what changed + why it matters, in one sentence. Link the PR for internal notes.
- Claims must match the code: "prototype", "behind a flag", "only on Android" when true. Don't invent usage or impact numbers. If a metric isn't measured, leave it out.
- Credit contributors in internal notes.
- Keep it short; the reader should finish in under a minute.

## 4. Output

Show the draft. Save to `CHANGELOG.md` (newest first, [Keep a Changelog](https://keepachangelog.com) headings) only if the repo uses one, and post or send only if the user asks.
