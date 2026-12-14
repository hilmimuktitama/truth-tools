# Truth Tools — Dashboard Design

Status: Design spec v2 (read-only, agent-driven; aligned with [agent-interface.md](agent-interface.md) and [check-registry.md](check-registry.md)).
Prototype: [spikes/ui-prototype/index.html](../../spikes/ui-prototype/index.html).

## Model: Agent drives, human understands

- **AI agent** edits `truth.config.json`, rules, checks and runs the engine via the `truth` CLI.
- **Dashboard** is **read-only** and runs locally in the browser (no build step, no uploads, works offline).
- Wherever a human wants a change, a small **Ask agent** button opens an editable one-line request with **Copy** (for example: `Change rule R-QA (handoff buffer) from 3 to __ days. Reason: __`).

## Design rules

- **5-second scan on Home:** answers *"What changed, which dates cannot be true, and what do I do?"* in ~37 UI words before any click (excluding item titles and dates).
- **Visual, not verbal:** proportional timeline bars (committed date vs earliest possible + crimson `+Nd` overhang), violet rule chips, colour + icon + border cues.
- **Progressive disclosure:** checker audit steps, SHA-256 hashes, Trust Ladder, Lean explanation, delayed link lists, and "Not proven wrong" items stay behind one click.
- **Short text everywhere:** labels ≤ 3 words; no multi-paragraph essays.

## Three places (plus two overlays)

### 1. Dates (Home)
1. **Alert strip** *(only when needed)*: unmissable dashed orange strip if any finding could not be verified or any check failed.
2. **Verdict bar:** `N Cannot be true`, optional `Could not verify` / `Needs info` / `◇ Signals`, muted `○ N Not proven wrong`, and a `✓ Re-checked · Lean: planned` button.
3. **What changed** *(from `report.changes`)*:
   - First run (`previous_run: null` or missing): one quiet line — *"First run — nothing to compare"*.
   - Subsequent runs: one line per change — verdict changes with arrows (worsened first, then changed, then cleared), config changes (`path before → after`, actor, reason), and input file hash changes.
   - Direct edits with `reason: null` surface first in a dashed warning row badged **`! No reason given`**.
4. **Wrong dates list:** each contradiction shows item title, ID/team, shared-scale committed → earliest timeline bar with crimson `+Nd`, clickable violet rule chips (`◆ R-QA +3d`), and the top fix chip.
5. **Signals** *(only when > 0)*: separate dashed amber container (`◇ Signals · not proofs`), never counted as contradictions.
6. **Not proven wrong:** collapsed disclosure at the bottom (neutral slate `○`, never green).

### 2. Single Finding (1 click from any row)
- **Header:** `← Dates`, prev/next pager, **Print** (one-page receipt), **JSON** receipt download.
- **Hero:** verdict badge, trust badge, committed vs earliest dates, full-width stacked proof timeline (`■ Hard fact`, `▲ Estimate`, `◆ Team rule`) with a vertical `Due` cutoff line and attribution chips.
- **Proof chain (`<ol>`):** numbered steps, clickable violet rule chips opening the Rule drawer (setting, scope, delayed links, affected findings, **Ask agent**), and a small **Ask agent** button on every step.
- **Options:** two columns (`Keep <date>` and `Re-plan`, with dependency removals only in Re-plan), each row pairing a short outcome tag with **Ask agent**.
- **Checker proof & hashes:** collapsed `<details>` listing checker status, checks, source check links, and input SHA-256 hashes.

### 3. Checks & Rules (read-only)
- **Header:** `Checks & Rules` + **`+ Add check`** (opens one-box Ask agent modal with copyable agent prompt).
- **How it checks:** 5-column pipeline strip (`Sources → Rules → Checks → Checker → Results`) rendered purely from `report.pipeline`. Clicking any node opens its read-only detail drawer with **Ask agent**.
- **Team rules:** always visible — rule ID, template, days, scope, expandable **`N links`** pill listing delayed edges (`LUM-141 → LUM-142 (+3 days)`), and **Ask agent**.
- **Checks & Calendar:** read-only status (`On`/`Off`), trust badges, active params, min-miss threshold, calendar mode, weekends, holidays, and **Ask agent** controls.

### Overlays
- **`?` Trust & audit drawer:** 3-step Trust Ladder (Active / Active / **Planned — not yet built**), 2-line tape-measure Lean summary, what is not covered, input SHA-256 hashes, local-only note.
- **`Load` modal:** drop/pick any `truth-report/v2` JSON report or switch to the bundled sample.

## Honesty invariants

| Rule | Enforcement |
| --- | --- |
| **"Cannot be true"** | Shown only when `checker.accepted === true`. Unaccepted findings render as **Could not be verified**. |
| **"Not proven wrong"** | Neutral slate with hollow ring `○`. Never green, never "on track" or a guarantee. |
| **Signals** | Separate dashed section and count (`◇`). Never added to contradictions. |
| **Lean proof** | Explicitly marked **planned** (`Planned — not yet built`) until proven. |
| **Extension trust** | Every check/finding shows its trust tier badge (`✓ Re-checked`, `◐ Extension`, `◇ Signal`). Failed extension findings display fixed text, never finder prose. |
| **Failures** | Unmissable top alert strip for `check_failed` findings or failed pipeline nodes. |

## Accessibility, responsive layout & print

- **Never colour-only:** every state pairs colour with an icon (`!`, `✕`, `?`, `◇`, `○`, `■`, `▲`, `◆`), border/fill pattern, and short text.
- **Keyboard & ARIA:** skip link, landmarks, native `<button>` triggers, visible 2px `:focus-visible`, `Escape` closes drawers/modals and restores focus, `aria-live` status announcements.
- **1400px & 375px:** zero horizontal overflow; single-column stacked cards and proof steps on narrow screens.
- **Print (`@media print`):** hides navigation and buttons; prints the active finding as a one-page Proof Receipt with input hashes and Lean-planned footer.
