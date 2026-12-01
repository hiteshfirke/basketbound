# BasketBound Presentation (14 slides) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Optional unattended route: the fleet-hq story loop (Ralph-style), described at the end.

**Goal:** A 14-slide PowerPoint deck (`presentation/deck.pptx`, plus a PDF copy) that presents BasketBound for the DAA project viva. It starts with a cover slide and ends with a thank-you slide.

**Architecture:** genoffice's staged deck pipeline:
1. `style.md`: the design system.
2. `outline.json`: 14 entries, each with a real-figure brief.
3. One `pages/NN.json` spec per slide, each checked with `slides check`.
4. `create --type pptx --spec`, then render, audit and at most two fix rounds.

Every number comes from `presentation/facts.md`, which cites `PROJECT_GUIDE.md`. A small script fails the build if a slide carries a figure that `facts.md` does not.

**Tech Stack:** genoffice 0.13.886 (CLI, `slides` domain; search, image search and image generation are configured); Python 3 for the figure check; the running BasketBound app (port 8080) for screenshots.

**Spec:**
- the user's request: 14 slides including the cover and thank-you pages, use the installed skills and fleet-hq;
- `PROJECT_GUIDE.md` (source of every fact);
- the synopsis doc (https://claude.ai/artifact/GPbeUYRAzNphnzfhL7Gd15).

**Skills and fleet-hq rules used:**
- fleet-hq Rule 9 routes a named .pptx to `genoffice` (outline → per-page spec → render).
- Rule 3 sizes this task as **S2** (one new artifact, about 20 files).
- Rule 4 sets the gate at **V3**: render, audit, and look at every slide.
- Ponytail parsimony:
  - reuse existing screenshots and the app's own charts;
  - no new diagrams where a screenshot already shows it;
  - no animations (`morph-ppt` skipped, YAGNI).
- `must-not-break`: the one thing this deck must never break is **its numbers matching the project** (Task 1 check).
- `apple-slides-pdf`: one idea per slide, calm layout.
- `one-three-one-rule`, only if a design choice is disputed.
- The fleet-hq story loop (Ralph) is an optional runner.

## Global Constraints

- Exactly 14 slides: 1 = cover, 14 = thank you / questions.
- Canvas 1280 × 720 px (genoffice spec units). Title 32–44 pt, body 14–18 pt (classroom projector), hero numbers up to 80 pt.
- Palette, from the web app's design tokens:
  - background `#F5F6F8`
  - card `#FFFFFF`
  - text `#111827`, secondary text `#4B5563`
  - accent `#087A33` (green), second accent `#F59E0B` (amber, fills only, with dark text)
  - border `#E5E7EB`
  - No other colours.
- Font: Inter if installed, otherwise leave `font` unset (engine default).
- Every figure appears in `presentation/facts.md` with its source section in `PROJECT_GUIDE.md`. No invented numbers, no "XX%".
- Prices are labelled "October 2026, Mumbai" wherever app prices appear.
- Cover fields still needed from the user: roll number, division, guide's name, college/department. Until then they are tokens like `{{roll_no}}`, which the outline check flags; they are filled before the build.

## Review Focus

1. **A figure on a slide that differs from the project** (₹2,240 written as ₹2,255, "16 tests" instead of 21). → Task 1 `check_facts.py` must fail on it. Test: put a wrong figure into a page and expect exit 1.
2. **Text overflowing its box on the projector**, especially long algorithm names and the ILP formula. → Task 6: `slides audit` shows zero `text_overflow`, and each slide's PNG is checked by eye.
3. **Screenshots too small to read on a projector.** → Task 2 captures at 1440×900 and crops to the region shown; Task 6 checks the rendered PNG.
4. **Cover still showing `{{…}}` tokens.** → Task 6: `grep -c '{{' pages/01.json` must be 0 before the build.
5. **Two consecutive slides with the same layout** (the audience loses its place). → `slides check outline.json` enforces it; Task 1 verifies.

---

## File structure

```
presentation/
  style.md          design system (genoffice stage 1)
  outline.json      14 entries (stage 2)
  facts.md          every figure the deck may use, with its PROJECT_GUIDE.md section
  check_facts.py    fails if a page's ₹ / % / count is missing from facts.md
  assets/           screenshots and chart PNGs (Task 2)
  pages/01.json … 14.json   one spec per slide (stage 3)
  deck.pptx, deck.pdf, shots/   build and QC output (Task 6)
```

## The 14 slides

| # | Title | Type · layout | Content (all figures from facts.md) | Visual |
|---|---|---|---|---|
| 1 | BasketBound: Constrained Basket Optimization | cover · `cover_split_color` | Subtitle "Most nutrition from a monthly grocery budget"; DAA project; Hitesh Firke; `{{roll_no}}`, `{{division}}`, `{{guide}}`, `{{college}}`; date | App logo mark; green 40% block |
| 2 | ₹2,000 a month: what should a family buy? | content · `hero_big_number` | Hook: 30 foods, 6 nutrients, monthly RDA targets; habit vs nutrition per rupee. Big number "₹2,000 → 54 packs, all 6 targets met" | none (type-led) |
| 3 | The problem, precisely | content · `left_text_right_image` | Bounded knapsack + covering constraints; xᵢ, cᵢ, qᵢ, B, mₖ; the score = sum of % RDA ÷ 100 | The ILP model as an equation (`insertEquation` / LaTeX), large |
| 4 | Real data | data · `kpi_cards_row` | Prices: DoCA 21 Oct 2026 (15 items) + JioMart Mumbai (15); IFCT 2017 nutrients; 86 of 90 app prices from Blinkit, Zepto, Instamart (24 Oct 2026) | 4 KPI cards |
| 5 | All six DAA units, doing real work | content · `three_column_cards` (2 rows × 3) | Units I–VI, one line each (from the syllabus table) | Unit tag per card |
| 6 | Fast baselines: greedy and DP | content · `two_column_comparison` | Greedy: fractional knapsack, exchange argument, Θ(n log n), ₹6/₹5/₹5 counter-example 7 vs 10. DP: bounded knapsack, binary splitting, Θ(B·m) pseudo-polynomial; both ignore minimums | Small recurrence line under DP |
| 7 | Exact search: meet in the middle and branch and bound | content · `two_by_two_grid` | Meet in the middle: halves, quicksort, binary search, 542 billion per half → skipped on 30. Branch and bound: two bounds, 13.4 million nodes at ₹2,000 | 2×2 cards: idea / cost for each |
| 8 | The exact reference: integer program + NP-hardness | content · `left_text_right_image` | Own bounded two-phase simplex + LP branch and bound, 1,951 nodes / ~16 ms at ₹2,000. NP-hard: subset sum ≤p BasketBound in O(n); DP Θ(n·T) is pseudo-polynomial | Screenshot: Lab → Syllabus map, subset-sum demo |
| 9 | Results: the optimum and how close each algorithm gets | data · `chart_with_insight` | Table for ₹2,000 / ₹3,000 / ₹5,000: greedy 107.2%, DP 107.8% (break minimums), B&B = IP; optimum ₹1,991 · 11.921 | Screenshot: Lab → Compare algorithms table |
| 10 | Performance: theory meets measurement | content · `two_column_comparison` | DP time grows with the budget (pseudo-polynomial); the IP grows fastest with items; greedy within 1.11% without minimums | Two Lab → Performance chart PNGs side by side (time vs items, time vs budget) |
| 11 | Essentials first, then extras | content · `hero_big_number` | Basket 1 ₹1,415 = every target at least cost; Basket 2 ₹583 of ₹585 left; single optimum gives 8.3% more at ₹2,000 (0.8% at ₹5,000); one basket at ₹1,415–₹1,420 | Screenshot: Basket two-basket view |
| 12 | Where to buy: Blinkit, Zepto, Instamart | data · `kpi_cards_row` | No single app has everything; exact fee-aware split ₹2,240 on 3 apps (₹15 below the old method); Units II, V, VI | Screenshot: Where to buy |
| 13 | The app, the tests, and what's next | content · `left_text_right_image` | Plan → Basket → Where to buy + Algorithm lab; ~50 ms solves; 21 test groups + 13 bad-input API checks + data check; limitations: one-day prices, linear score, assumed fees; future: cap at 100% RDA, variety rules | Phone + laptop screenshots |
| 14 | Thank you, questions? | closing · `closing_thank_you` | GitHub link github.com/hiteshfirke/basketbound; "Live demo: make run → localhost:8080" | none |

Core hook for `outline.json`: "₹1,991 buys every nutrient at 100% or more, and the obvious greedy answer looks 7% better only by breaking calcium."

---

### Task 1: Design system, outline, fact sheet and figure check

**Files:**
- Create: `presentation/style.md`, `presentation/outline.json`, `presentation/facts.md`, `presentation/check_facts.py`

**Interfaces:**
- Produces:
  - `facts.md`: a Markdown table `figure | meaning | PROJECT_GUIDE.md section`;
  - `check_facts.py <pages_dir>`: exit 0 / 1, printing `NN.json: "<figure>" not in facts.md`.

- [ ] **Step 1:** `genoffice guide slides design` and `genoffice guide slides spec`. Write `style.md` with the Global Constraints palette, type scale, layout library (the layouts in the table) and the style sentence "Calm grocery-app clarity: white cards on light grey, one green accent, numbers large."
- [ ] **Step 2:** Write `facts.md` from `PROJECT_GUIDE.md` sections 4, 5, 10 and 11. It covers every figure in the slide table; for example:

  | Figure | Meaning | Source |
  | --- | --- | --- |
  | ₹1,991 | optimum cost at ₹2,000 | §10 |
  | 11.921 | optimum score at ₹2,000 | §10 |
  | 13,434,600 | branch-and-bound nodes at ₹2,000 | §10 |
  | 1,951 | integer-program nodes at ₹2,000 | §10 |
  | ₹1,415 | essentials cost | §5.10 |
  | ₹2,240 | best split at ₹2,000 | §10 |
  | 8.3% | single optimum vs two baskets at ₹2,000 | §5.10 |
  | 86 of 90 | app prices from the apps | §4 |
  | 21 | test groups | `make test` |
  | 13 | bad-input API checks | §9 |
- [ ] **Step 3: Write the failing check first.** `check_facts.py` extracts every `₹[\d,]+`, `\d+(\.\d+)?%` and bare number of 3 or more digits from all `text` fields in `pages/*.json`, and fails on any not listed in `facts.md`. Test fixture: `pages/_test.json` containing `"₹2,255"`. Run `python3 presentation/check_facts.py presentation/pages`. Expected: exit 1, naming `"₹2,255"`. Then delete the fixture.
- [ ] **Step 4:** Write `outline.json` (topic, core hook, the 14 entries with type, layout, brief and `image_queries`; local asset paths for screenshots). Run `genoffice slides check presentation/outline.json --json`. Expected: `status: ok` with no errors (no back-to-back layout repeats, at least 3 content layouts).
- [ ] **Step 5:** Commit:

  ```bash
  git add presentation/style.md presentation/outline.json presentation/facts.md presentation/check_facts.py
  git commit -m "docs(deck): style, outline and fact sheet"
  ```

### Task 2: Capture visuals

**Files:**
- Create: `presentation/assets/{lab-compare,lab-performance,lab-syllabus,basket-two,where,plan,mobile-basket}.png`

- [ ] **Step 1:** Start the app (`preview_start basketbound`). At 1440×900, take screenshots of:
  - `#lab/compare` (after the full run);
  - `#lab/performance` (the time-vs-budget chart);
  - `#lab/syllabus` (the subset-sum demo with 3,34,4,12,5,2 → 9);
  - `#basket` in Essentials + extras;
  - `#where-to-buy` (Best split);
  - `#plan`;
  - a 375 px phone view of `#basket`.
  - Reuse `docs/screenshots/*.jpg` where they already match.
- [ ] **Step 2:** Check each image is readable at 50% scale. A chart's axis labels must be legible; crop to the relevant card where they aren't.
- [ ] **Step 3:** Commit:

  ```bash
  git add presentation/assets
  git commit -m "docs(deck): screenshots for slides"
  ```

### Task 3: Pages 01–05 (cover, hook, formulation, data, syllabus)

**Files:** Create `presentation/pages/01.json` … `05.json`.

- [ ] For each page N in turn:
  1. Re-read `style.md` and outline entry N.
  2. Write `NN.json`, echoing the entry's `title`, `type` and `layout`.
  3. Run `genoffice slides check presentation/pages/NN.json --json`.
  4. Fix until `detail.audit`, `detail.outline.findings` and `detail.style.offPalette` are empty.
  5. Run `python3 presentation/check_facts.py presentation/pages`, which must exit 0.
- [ ] Page 03: the ILP as an equation element; if the spec doesn't support equations, use a 20 pt monospace text block copied from the guide's model.
- [ ] Commit:

  ```bash
  git add presentation/pages/0[1-5].json
  git commit -m "docs(deck): slides 1-5"
  ```

### Task 4: Pages 06–10 (algorithms, results, performance)

Same loop as Task 3, for `06.json`–`10.json`.
- No two neighbouring slides share a layout; the outline check enforces this for content slides.
- Commit with the message "docs(deck): slides 6-10".

### Task 5: Pages 11–14 (two baskets, apps, app and tests, thank you)

Same loop, for `11.json`–`14.json`.
- Page 14 adds image credits only if a searched photo was used anywhere; the plan uses none.
- Commit with the message "docs(deck): slides 11-14".

### Task 6: Build, quality check (V3) and PDF

**Files:**
- Create: `presentation/deck.pptx`, `presentation/deck.pdf`, `presentation/shots/`

- [ ] **Step 1:** `grep -c '{{' presentation/pages/01.json` must print 0. Fill the cover tokens with the user's details first.
- [ ] **Step 2:** `genoffice create --type pptx --spec presentation/pages --outline presentation/outline.json --out presentation/deck.pptx --json`. Expected: `status: ok`, 14 slides (`genoffice info presentation/deck.pptx`).
- [ ] **Step 3:** `genoffice slides audit presentation/deck.pptx --json`. Expected: `detail.issues` is empty; otherwise apply its `suggest` ops via `slides apply`.
- [ ] **Step 4:** `genoffice render presentation/deck.pptx --out presentation/shots --grid --json`. Look at the contact sheet and every slide PNG: readable at projector distance, nothing clipped, numbers match `facts.md`. At most two fix rounds (`slides replace --slide n --spec pages/NN.json`).
- [ ] **Step 5:** `genoffice convert presentation/deck.pptx --to pdf --out presentation/deck.pdf --json` (a backup for the viva PC).
- [ ] **Step 6:** Write the verification envelope (fleet-hq Rule 4):

  ```json
  {"size":"S2","gate":"V3","cmd":"slides audit + render --grid + check_facts.py","passed":true,"evidence":"0 issues, 14 slides"}
  ```
- [ ] **Step 7:** Commit:

  ```bash
  git add presentation/deck.pptx presentation/deck.pdf
  git commit -m "docs(deck): build 14-slide deck"
  ```

---

## Optional: run Tasks 3–5 unattended with the fleet-hq story loop (Ralph-style)

`agent-tools/workflow-chains/story_loop.py` runs one user story per fresh `claude -p`, keeping state only in `prd.json`, `progress.txt` and git. It marks a story passed only when `--check` exits 0, and then commits.

- `presentation/prd.json`:
  - `branchName: "deck"`;
  - `userStories`: `S01`…`S14`, one per page, titled for example "Write pages/07.json per outline entry 7 and style.md";
  - each with `priority` equal to its page number and `passes: false`.
- `presentation/check.sh`:
  - `genoffice slides check presentation/outline.json`;
  - every `presentation/pages/*.json` that exists, through `slides check`;
  - `check_facts.py`;
  - exits 1 on any error.
- Run it in a separate worktree so unattended edits stay off `main`:

  ```bash
  git worktree add ../BasketBound-deck
  cd ../BasketBound-deck
  python3 ~/Documents/fleet-hq/agent-tools/workflow-chains/story_loop.py --repo . --check "bash presentation/check.sh" --budget-usd 5 --max-iterations 20
  ```
- Tasks 1, 2 and 6 stay interactive. They need judgment: the palette, which screenshots, and looking at the render.

**Recommended:** run the plan natively in this session (about 1–2 hours). With only 14 pages sharing one style, a fresh agent per page mostly re-reads the same context. The story loop pays off if you want it to run while you're away.

## Self-review

- **Coverage:** every slide in the table has a task (Tasks 3–5), cover and thank-you included, for exactly 14. The fleet-hq rules (9, 3, 4, ponytail, must-not-break, story loop) each have a place.
- **Figures:** each Review Focus item has a check (`check_facts.py`, audit, the token grep, the outline check, the PNG look).
- **Open:** the cover details (roll number, division, guide, college) are needed from the user before Task 6.
