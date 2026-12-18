---
name: design-system
description: Build and review UI using the organisation's design system (tokens, components, patterns, accessibility, and writing rules) instead of ad-hoc styles. Finds the design system docs in the repo, picks the right component and tokens, and checks new UI for hard-coded colours, spacing, fonts, missing states and accessibility gaps. Use when creating or changing any screen, component, CSS, HTML or styling; when asked "which component should I use?"; or when reviewing UI changes.
metadata:
  version: "1.0.0"
  category: consistency
---

# Design system

Consistency across screens comes from using the same tokens and components every time. This skill makes the design system the default, not an afterthought.

## 1. Load the design system

Find it in the repo. Check, in order:
1. A path named in `AGENTS.md`/`CLAUDE.md` (e.g. "Design system: `design-system/DESIGN_SYSTEM.md`").
2. Files named `DESIGN_SYSTEM.md`, `tokens.css`, `tokens.json`, `components.css`, or a `design-system/` folder.
3. A UI component package in `package.json` dependencies.

Read the rules section and the agent checklist (if there is one) **in full**. Read component or pattern sections only as needed. If no design system exists, say so, follow the existing styles of nearby screens, and suggest creating one (see "Seeding a design system" below).

## 2. Build with it

- **Component first.** Use an existing component before writing a new one. If you need a variant, extend the component; don't fork it.
- **Tokens only.** Colours, spacing, radius, type size, shadows and z-index come from tokens (`var(--…)` or the theme object). No raw hex, px spacing or font stacks in feature code.
- **Every state.** Default, hover/focus, active, disabled, loading, empty, error, offline (if the app works in the field).
- **Accessible by default.** WCAG 2.2 AA: text contrast ≥ 4.5:1 (3:1 for large text and UI parts), visible focus, labels on inputs, touch targets ≥ 44×44 px, no meaning carried by colour alone, `alt` text on informative images.
- **Writing rules.** Follow the design system's voice and terminology section for labels, errors and empty states (e.g. plain words, short sentences, the user's language).

## 3. Review UI changes

For a diff touching styles or markup, check:
- [ ] Raw values: search the diff for `#[0-9a-fA-F]{3,8}`, `rgb(`, `px` spacing, `font-family`. Each should be a token unless the design system says otherwise.
- [ ] New components that duplicate existing ones.
- [ ] Missing states (above).
- [ ] Accessibility (above).
- [ ] Copy follows the writing rules.
- [ ] Layout works at the smallest supported screen (often 360 px wide).

Report like the `code-review` skill: file:line, the issue, and the token or component to use instead.

## 4. Gaps

If the design system lacks something you need, don't invent a silent one-off. Use the closest token/component, mark it `/* DS-GAP: <what's missing> */`, and list the gaps at the end so the design-system owner can decide.

## Seeding a design system

If the org has none yet, propose a minimal one: `tokens.css` (colour roles, type scale, spacing scale, radius), `components.css` for 5–8 core components, and a `DESIGN_SYSTEM.md` with rules, an agent checklist, and writing guidelines. Then add one line to `AGENTS.md` pointing to it.
