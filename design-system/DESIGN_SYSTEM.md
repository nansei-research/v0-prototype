# Nansei design system

Version 1.0, 18 Dec 2026. For developers and their coding agents building Nansei apps, starting with the farmer app.

The files in this repo are the source of truth. If this document and `design-system/tokens.css` disagree, the CSS wins; fix this document.

**Agents: read sections 1, 3, 6 and 9 before writing any UI.**

---

## 1. Rules (the short version)

1. Link `design-system/tokens.css` and use its **role tokens** (`--ns-bg`, `--ns-primary`, `--ns-dry-text` …). **Never write a hex value in component code.** If no token fits, add a role token in `tokens.css` and explain why in the PR.
2. Use `design-system/components.css` classes (`ns-btn`, `ns-card`, `ns-chip` …) before writing new component CSS.
3. **One screen, one job, one main action.** The main action is a full-width `ns-btn--primary` at the bottom.
4. **Soil moisture is always Dry / OK / Wet**, shown as colour **plus a word plus an icon**. Never colour alone, and never "good/bad".
5. **Farmers see plain sentences, never index names** (no NDVI, NDMI, LSWI, VH, "soil moisture m³/m³"). The team view may show indices.
6. **Every reading shows its date and when the next one is expected.** Cloudy or missing data says so.
7. Text is at least 17 px for reading, tap targets at least 48 px, main button 56 px tall. Text contrast is at least 4.5:1 (all role pairs below already pass).
8. Every user-facing string goes through the app's i18n dictionary (English and Tamil). Use the font stacks from `tokens.css` so Tamil renders.
9. Use the logo files from `/` as they are: don't recolour, stretch, crop or re-draw them.

---

## 2. What's in this repo

| Path | What it is |
|---|---|
| `nansei-logo.svg` | Stacked logo (mark above NANSEI). Default for splash, login, documents |
| `nansei-logo-horizontal.svg` | Mark left, NANSEI right. **Use in app headers** |
| `nansei-mark.svg` | Symbol only. App icon, favicon, small spaces |
| `nansei-wordmark.svg` | NANSEI letters only |
| `*-reversed.svg`, `*-white.svg` | White lettering for dark backgrounds |
| `png/` | Mark at 32, 64, 192, 512 px; logo at 1200 px |
| `design-system/tokens.css` | All tokens as CSS custom properties (**source of truth**) |
| `design-system/tokens.json` | Same tokens as JSON, generated (for native apps, charts, Figma) |
| `design-system/components.css` | Ready-made component classes |
| `design-system/preview.html` | Every swatch, ramp and component on one page. Open it in a browser |
| `design-system/tools/mix_palette.py` | The colour recipes (section 3). Regenerates the palette |
| `design-system/build_tokens_json.py` | Regenerates `tokens.json` from `tokens.css` |
| `tools/vectorize_logo.py`, `tools/make_svgs.py` | How the vector logo was traced from the source JPG |
| `source/` | The original logo JPG the vectors were traced from |

Quick start in a web app:

```html
<link rel="stylesheet" href="design-system/tokens.css">
<link rel="stylesheet" href="design-system/components.css">
<body class="ns-app"> … </body>
```

---

## 3. Colour

### How the palette was made

The logo has three families: **leaf** (greens), **water** (blues) and **soil** (browns), plus a near-black wordmark. The app does **not** use the logo's saturated colours for UI. Every UI colour is **mixed** from the logo's pigments plus white, in the OKLab colour space, like paint. Each colour's recipe is written next to it in `tokens.css`.

One mixing rule matters: **each family is mixed only from its own pigments.** Greens come from leaf + lime, browns from ochre + soil, blues from water + indigo. Mixing greens with browns (near-complements) turns both to olive mud, which was tried and rejected. The families meet on a warm off-white neutral instead.

The logo's own colours (`--ns-logo-*`) are for the logo and brand illustrations only.

### Palette families

| Family | Tokens | Use |
|---|---|---|
| Neutrals | `paper`, `linen`, `stone-200`, `stone-300` | Page, sunken areas, borders |
| Sage (pastel green) | `sage-50 … sage-300`, `sage-600`, `sage-800` | Highlight surfaces, "OK", main button |
| Sand and clay (pastel brown) | `sand-50 … sand-300`, `clay-600`, `clay-800` | Secondary surfaces, crop context, "Dry" |
| Mist and denim (blue) | `mist-100`, `mist-300`, `denim-600`, `denim-800` | Water questions, links, "Wet" |
| Loam (text) | `loam`, `loam-2`, `loam-muted` | Text: a warm near-black, not pure black |
| Honey | `honey-100`, `honey-300`, `honey-800` | Notices (clouds, missing data) |

### Role tokens (use these in components)

| Role | Token | Contrast |
|---|---|---|
| Page background | `--ns-bg` | |
| Card / input | `--ns-surface` (white) | |
| Grouped area, nav background | `--ns-surface-sunken` | |
| Highlighted card, selected, active nav | `--ns-surface-sage` | |
| Secondary card, crop context | `--ns-surface-sand` | |
| Water question card | `--ns-surface-mist` | |
| Border / strong border | `--ns-line` / `--ns-line-strong` | |
| Body text | `--ns-text` | 15.6:1 on bg |
| Secondary text | `--ns-text-2` | 13.9:1 |
| Captions, dates | `--ns-text-muted` | 5.3:1 (never lighter) |
| Main button | `--ns-primary` + `--ns-on-primary` | 5.3:1 |
| Secondary button | `--ns-secondary` + `--ns-on-secondary` | 7.7:1 |
| Link, focus ring | `--ns-link`, `--ns-focus-ring` | 4.8:1 |
| Notice | `--ns-notice-bg/-line/-text` | 6.0:1 |
| Error | `--ns-error-bg/-line/-text` | 6.0:1 |

### Status: soil moisture

| Status | Icon | Chip background | Chip text | Chip border | Strong colour (icon, map, legend) |
|---|---|---|---|---|---|
| Dry | sun | `--ns-dry-bg` | `--ns-dry-text` (8.6:1) | `--ns-dry-line` | `--ns-dry` |
| OK | check | `--ns-ok-bg` | `--ns-ok-text` (7.7:1) | `--ns-ok-line` | `--ns-ok` |
| Wet | drop | `--ns-wet-bg` | `--ns-wet-text` (6.0:1) | `--ns-wet-line` | `--ns-wet` |

The thresholds that decide Dry/OK/Wet live in the app's config, not here. They are placeholders until the agronomy lead sets them.

### Changing the palette

Edit a recipe in `design-system/tools/mix_palette.py`, run it to check contrast (it prints every text pair), copy the new hex into `tokens.css`, run `python3 design-system/build_tokens_json.py`, and open `preview.html` to look at it. Don't hand-pick hex values that aren't mixed from the pigments.

---

## 4. Type

| Role | Token | Font |
|---|---|---|
| Headings | `--ns-font-display` | Poppins 600 (geometric, like the wordmark), Noto Sans Tamil fallback |
| Body, numbers | `--ns-font-body` | Inter 400/500/600, Noto Sans Tamil fallback |

Scale: `--ns-text-xs` 13 (map credits only), `sm` 15 (captions, dates), **`md` 17 (body minimum)**, `lg` 20 (card titles), `xl` 24 (screen titles), `2xl` 28 (home headline). Line height 1.45 for body, 1.2 for headings. Weights: 400, 500, 600 only. Use `font-variant-numeric: tabular-nums` (`.ns-num`) for numbers in columns.

Fonts load from Google Fonts via `tokens.css`. For offline use, self-host the same families.

---

## 5. Space, shape, layout

- Spacing: 4-px steps, `--ns-space-1` (4) to `--ns-space-10` (40). Lay out siblings with flex/grid `gap`, not margins.
- Radius: `sm` 8 (chips, inputs), `md` 14 (cards, buttons), `lg` 20 (maps, hero cards), `pill`.
- One shadow level, `--ns-shadow`, for raised cards only.
- Farmer app column: max 480 px, centred on larger screens. Design at 390 × 844 first, and check at 360 px.

### Screen anatomy (farmer app)

From top to bottom:
1. **Header** (`.ns-header`): horizontal logo, language toggle, log out.
2. **Body** (`.ns-body`): screen title with its date line, then the hero (a map or the main card), then supporting cards.
3. **Main action** (`.ns-action-bar` with one `.ns-btn--primary`).
4. **Bottom nav** (`.ns-nav`): Home, Water, Crop, Log, Updates, each with icon and label.

No bottom sheets or drawers. One screen is one question or one view.

---

## 6. Components

All classes are in `design-system/components.css`. Examples:

```html
<!-- Main action -->
<div class="ns-action-bar"><button class="ns-btn ns-btn--primary">Log watering</button></div>

<!-- Secondary and quiet buttons -->
<button class="ns-btn ns-btn--secondary">Send a photo</button>
<button class="ns-btn ns-btn--quiet">Not now</button>

<!-- Big pictured answers: Right / Wetter / Drier, Yes / No -->
<div class="ns-choices">
  <button class="ns-choice" aria-pressed="false"><svg>…</svg>Right</button>
  <button class="ns-choice" aria-pressed="false"><svg>…</svg>Wetter</button>
  <button class="ns-choice" aria-pressed="false"><svg>…</svg>Drier</button>
</div>

<!-- Status chips -->
<span class="ns-chip ns-chip--dry"><svg>sun</svg>Dry</span>
<span class="ns-chip ns-chip--ok"><svg>check</svg>OK</span>
<span class="ns-chip ns-chip--wet"><svg>drop</svg>Wet</span>

<!-- Count of open questions -->
<span class="ns-badge">3 to confirm</span>

<!-- Cards -->
<div class="ns-card">…</div>
<div class="ns-card ns-card--mist">West got wetter between 21 Nov and 3 Dec. Did you water it?</div>
<div class="ns-card ns-card--sand">North-East looks weaker than the rest</div>

<!-- Notice (clouds, missing data) and error -->
<div class="ns-notice" role="status"><svg>cloud</svg><span>No clear image this week (clouds). Last clear view: 7 Dec.</span></div>
<div class="ns-notice ns-notice--error" role="alert">Couldn't send. We'll try again when you're online.</div>

<!-- Form field -->
<label class="ns-field"><span class="ns-label">Mobile number</span><input class="ns-input" inputmode="numeric"></label>

<!-- Bottom nav: mark the current item -->
<nav class="ns-nav"><a href="#/home" aria-current="page"><svg>…</svg><span>Home</span></a> …</nav>
```

Behaviour rules:
- After any answer, show `ns-toast` "Thank you, noted" for about 2 s. Every answer is logged.
- A choice the farmer already made stays visible (`aria-pressed="true"`) and can be changed.
- Icons: inline SVG, 24-px grid, 2-px stroke, round caps and joins, `currentColor`. No emoji (they render differently on each phone).

---

## 7. Maps and data

- Satellite basemap, farm boundary in `--ns-map-outline` (white) with a dark halo, selected zone or tapped square in `--ns-map-highlight`.
- Show satellite readings as **square pixels** (nearest-neighbour, no smoothing into blobs), **clipped to the farm boundary**, about 80% opaque. State the square size ("Each square ≈ 20 m × 20 m").
- **Moisture pixels** use the class ramps, darker meaning further into the class: `--ns-data-dry-1..3`, `--ns-data-ok-1..3`, `--ns-data-wet-1..3`. So a pixel's colour always means the same as the chip.
- **Crop greenness** uses `--ns-data-green-1..3` (less green → greener), relative to the farm's own range. It never reuses the moisture colours.
- Every map has a legend (`.ns-legend`) with words, not just numbers.
- Charts: series in `--ns-chart-1..5` order, rain as bars in `--ns-data-rain`, dates as "15 Dec", gaps for missing data (never draw a line through a cloudy date).
- Map credits: collapsed to a small ⓘ that expands on tap, text "© Esri, Maxar, Earthstar".

---

## 8. Writing for farmers

- Short, plain sentences, at most about 12 words. Say what we saw and ask the farmer: "North-east corner looks dry. Right?"
- Name places by how farmers know them ("north-east corner", "West"), not IDs (Z1).
- Always say when: "Reading: 15 Dec · Next reading: 27 Dec".
- Say what we don't know: "No clear image this week (clouds)", "Did you water it, or did it rain?"
- Pilot scope: **no** watering advice, fertilizer doses, disease or pest names, or yield predictions.
- Frame farmers as helping tune the system: "Help us tune this for your farm."
- Greet by name ("Vanakkam, <name>"). Numbers farmers see are rounded and in plain units; no m³/m³.
- Tamil strings in the app are machine-drafted until a native speaker reviews them.

---

## 9. Checklist for coding agents

Before you finish a UI change, check:

- [ ] No hex colours, font names or pixel font sizes in component code; only `var(--ns-…)` tokens.
- [ ] Used an existing `ns-` class where one fits.
- [ ] One main action per screen, full width, at the bottom.
- [ ] Every moisture status shows colour + word + icon.
- [ ] No index names or jargon on farmer screens.
- [ ] Every reading shows its date and the next expected date; missing/cloudy is stated.
- [ ] Body text ≥ 17 px, tap targets ≥ 48 px, no horizontal scroll at 360 px.
- [ ] New strings added to the i18n dictionary in English and Tamil.
- [ ] Every user action is logged.
- [ ] Looked at the result at 390 × 844 (and in Tamil) before calling it done.

### Snippet for your project's CLAUDE.md / AGENTS.md

```markdown
## Design system
Use the Nansei design system (repo: nansei-research/nansei-design-system). Read its DESIGN_SYSTEM.md sections 1, 3, 6 and 9 before any UI work.
- Link design-system/tokens.css and design-system/components.css; use role tokens (--ns-*) and ns- classes. Never hard-code hex colours.
- Moisture status = Dry/OK/Wet with colour + word + icon. No index names (NDVI etc.) on farmer screens.
- One main action per screen. Body text >= 17px, tap targets >= 48px. Every string in English + Tamil.
- Run the checklist in DESIGN_SYSTEM.md section 9 before finishing.
```

---

## 10. Status and open points

- The vector logo was traced from `source/LLP logo - with background.jpg`. It matches the original closely (mean colour difference 1.9 per pixel), with shapes rebuilt as single outlines filled with left-to-right gradients sampled from the original. If the designer's original vector file turns up, replace these files with it.
- Poppins was chosen because it looks close to the wordmark's letterforms. The wordmark's actual font is **not confirmed**.
- The palette is v1, agreed on 18 Dec 2026. Notices (honey) sit close to sand on purpose so warnings stay calm; revisit if testers miss them.
- Light theme only for now. The farmer app is used outdoors.
- The farmer app prototype doesn't use these tokens yet; migrating it is the first job for this system.
