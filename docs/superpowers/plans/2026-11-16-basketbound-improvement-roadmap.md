# BasketBound Improvement Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make BasketBound safer at its API boundary, preserve the distinction between proven and partial results, make grocery-app split pricing exact with delivery fees, improve solver scalability, and add enough automated coverage to protect the existing learning workflow.

**Architecture:** `data/` is the source-of-truth catalogue and price input; `cpp/build_items.cpp` derives nutrient rows into `data/items.csv`. The C++ core in `cpp/basketbound.cpp` owns all optimization, LP, flow, and pricing logic. `cpp/server.cpp` loads the catalogue once and exposes four JSON endpoints. `web/app.js` owns browser state and renders the seven-step workflow from those responses.

**Tech Stack:** C++17; clang++/g++; bundled cpp-httplib 0.18.3; bundled nlohmann/json 3.11.3; plain HTML/CSS/JavaScript; CSV data from IFCT and grocery-price snapshots.

## Global Constraints

- Preserve the five algorithm demonstrations, seven workflow steps, public endpoint names, and current default user flow.
- Keep the C++17/no-runtime-dependency build; do not add a library for parsing, sorting, flow, LP, or testing unless the project explicitly changes that constraint.
- The integer program remains the reference answer only when it proves optimality; partial searches must never be presented as exact.
- Keep price and nutrient provenance visible; do not silently replace unavailable prices or alter generated data without updating its source row.
- Validate all request values before solver execution; never silently truncate fractional integers or expose internal exception text.
- Preserve the existing uncommitted `PROJECT_GUIDE.md` work while editing documentation; inspect the leading `q` first instead of overwriting it blindly.
- Every implementation task ends with the smallest relevant test, then the full `make -C cpp test` gate and `node --check web/app.js` where frontend files are involved.

---

## Current Understanding

### Runtime flow

```text
prices.csv + IFCT compositions + platform CSVs
        │
        ├─ build_items.cpp ──> items.csv
        │
        └─ server startup ──> catalogue + app prices in memory
                                  │
browser inputs ── POST /api/solve ─┤
                                  ├─ greedy / DP / MITM / B&B / ILP
                                  ├─ optimal basket -> app quotes
                                  └─ optimal basket -> app subset enumeration + min-cost flow
                                  │
                         JSON response -> app.js state -> seven UI steps
```

The user-facing optimization is a bounded integer knapsack with six nutrient covering constraints. Greedy and DP intentionally ignore nutrient minimums; meet-in-the-middle, branch-and-bound, and the LP-based integer program enforce them. The integer program is the current exact reference and feeds the basket, app comparison, and summary cards.

The current app split is exact for item prices and flat delivery fees only after a minimum-cost assignment has been selected. Because fees/free-delivery thresholds are added after that assignment, it can miss a slightly more expensive item assignment that crosses a free-delivery threshold. The guide already documents this limitation.

### Baseline evidence

- `./cpp/build/tests` passes: `all checks passed`.
- `node --check web/app.js` passes.
- The repository starts clean except for the pre-existing `M PROJECT_GUIDE.md` edit.
- The project has 30 catalogue items, 90 platform rows, and 4 unavailable platform rows.
- A live server smoke test was not possible in this environment because the server could not bind local ports 18080/18081; the endpoint path therefore still needs an execution-time check when implementation begins.

### Highest-value improvement areas

1. API validation and exception handling are incomplete: integer fields are accepted as numbers and then cast, and handlers do not catch every standard exception.
2. The integer program has no practical node/time guard, while constrained meet-in-the-middle can degrade to a large pairwise scan.
3. The delivery-fee/free-threshold model is the main correctness gap in the grocery comparison.
4. Tests cover the solver core well but do not exercise the JSON contract, server process, or browser state transitions.
5. Generated CSVs have no explicit cross-file validation or drift check.
6. The documentation is strong but contains the current uncommitted leading `q` typo and should be updated only with care.

## Planned File Map

### Existing files likely to change

- `cpp/basketbound.hpp`: solver limits/statistics and any exact split-model interfaces.
- `cpp/basketbound.cpp`: solver guardrails, constrained MITM behavior, and fee-aware split optimization.
- `cpp/server.cpp`: strict request validation, response status semantics, content type, and exception boundary.
- `cpp/tests.cpp`: regression, solver-limit, exact split, and data-contract assertions.
- `cpp/Makefile`: explicit test targets for core, API, and data validation.
- `web/app.js`: request helper, partial-result messaging, and stale/loading/error states.
- `PROJECT_GUIDE.md` and `README.md`: corrected contract and limitations after behavior changes.

### New files proposed during implementation

- `tests/api_smoke.py`: standard-library HTTP smoke tests that launch the local server, exercise all four endpoints, and terminate it safely.
- `tests/data_check.py` or a small C++ data-check executable: cross-file CSV/schema validation without changing tracked generated data.
- `cpp/split_model_tests.cpp` only if the split model becomes too large for the existing self-check file; otherwise keep tests in `cpp/tests.cpp`.

## Implementation Roadmap

### Task 1: Lock down the API contract and error boundary

**Files:**
- Modify: `cpp/server.cpp:94-117,176-280,304-359`
- Modify: `cpp/Makefile:20-28`
- Create: `tests/api_smoke.py`

**Interfaces:**
- Preserve `GET /api/catalogue`, `POST /api/solve`, `GET /api/benchmark`, and `POST /api/subset-sum`.
- Add internal integer validation for `budget`, item `price`, item `max_qty`, subset-sum `target`, and subset-sum numbers; retain decimal validation for `min_pct` and `weights`.
- Return JSON with `Content-Type: application/json` for every API response.
- Convert malformed input to HTTP 400 and unexpected solver/data failures to a generic HTTP 500 response; do not leak exception text from internal failures.

- [x] Add the integer validator and reject `2000.5`, `47.2`, and `2.5` instead of truncating them.
- [x] Reject an `items` array with the wrong catalogue length and a `platforms` array with malformed entries.
- [x] Add `api-test` to the Makefile that builds the server and runs `python3 tests/api_smoke.py`.
- [x] Make the smoke test assert catalogue shape, default solve shape, one invalid request, one infeasible request, one subset-sum success, and one subset-sum validation failure.
- [x] Run `python3 tests/api_smoke.py`; expected result: all HTTP checks pass and the server exits cleanly.
- [x] Run `make -C cpp test`; expected result: `all checks passed`.

### Task 2: Make solver completion status trustworthy

**Files:**
- Modify: `cpp/basketbound.hpp:18-22,58-61,79-85`
- Modify: `cpp/basketbound.cpp:251-299,306-371,516-579`
- Modify: `cpp/server.cpp:216-267`
- Modify: `cpp/tests.cpp:84-155,317-326`
- Modify: `PROJECT_GUIDE.md:244-255,269-283,406-427`

**Interfaces:**
- Keep `Stats::complete` as the source of truth for search completion.
- Add the same completion accounting to the integer program; a partial ILP result must be reported as `limit` and must not populate the exact reference basket.
- Keep meet-in-the-middle's existing `skipped` behavior, but add a guard for the constrained pairwise scan so a request cannot create an unbounded practical workload.

- [ ] Add an explicit integer-program node limit and propagate `Stats::complete` through the server response.
- [ ] Stop the ILP cleanly at the limit, retain the best incumbent only for display, and mark it non-proven in JSON and the UI.
- [ ] Add a constrained-MITM pair-work limit and make the existing length-error-to-`skipped` path include the reason.
- [ ] Add tests for an ILP limit, a partial incumbent, and a constrained MITM refusal.
- [ ] Update the browser copy so only `status: "ok"` is called “proved optimal.”
- [ ] Run the new limit tests and `make -C cpp test`; expected result: full completion still matches the previous reference answers.

### Task 3: Replace the fee-blind app split with an exact fixed-charge model

**Files:**
- Modify: `cpp/basketbound.hpp:159-179`
- Modify: `cpp/basketbound.cpp:780-851`
- Modify: `cpp/tests.cpp:172-243`
- Modify: `cpp/server.cpp:120-174`
- Modify: `web/app.js:488-609`
- Modify: `PROJECT_GUIDE.md:297-318,491-499,520-526`

**Interfaces:**
- Preserve `SplitPlan` and its response fields (`apps`, `plan`, `subtotal`, `items_cost`, `fees`, `total`, `supplied`, `wanted`, `missing`, `cut`, `subsets_tried`).
- Preserve the lexicographic objective: maximize supplied units first, then minimize item cost plus delivery fees.
- Keep per-item caps, unavailable items, minimum orders, and free-delivery thresholds in the model.

The exact model should use integer item-to-app quantities `y[i,p]`, an activation flag per app, and a free-delivery flag per active app. For each app, enforce its subtotal from `y[i,p]`, its minimum order when active, and either the below-threshold fee state or the threshold-cleared zero-fee state. Solve first for maximum supplied units, then constrain that unit count and minimize item cost plus fees. Reuse the existing LP relaxation/branch-and-bound machinery or a narrowly specialized integer model; do not add a third-party optimizer.

- [ ] Add the smallest exact model interface needed for integer quantities, binary activation, and binary free-delivery state.
- [ ] Preserve the current flow/min-cut information for unavailable or cap-blocked units in the returned `SplitPlan`.
- [ ] Add a regression case where the cheapest item assignment leaves an app below its threshold but a slightly dearer assignment crosses the threshold and wins overall.
- [ ] Retain existing tests for app fees, min orders, caps, unavailable items, and subset enumeration.
- [ ] Update the UI only where needed to explain threshold-aware totals; keep the current cards and price matrix.
- [ ] Run all split tests, `make -C cpp test`, and the API smoke test; expected result: old fee cases remain unchanged and the new threshold case chooses the lower true total.

### Task 4: Validate and reproduce the data pipeline

**Files:**
- Modify: `cpp/build_items.cpp:44-77`
- Modify: `cpp/Makefile:23-28`
- Modify: `cpp/tests.cpp:317-326`
- Create: `tests/data_check.py` or a focused C++ data-check executable
- Modify: `PROJECT_GUIDE.md:133-181`

**Interfaces:**
- Keep `prices.csv` as the editable source and `items.csv` as generated output.
- Keep current platform price semantics: prices are converted to the catalogue pack size and unavailable rows remain unavailable.

- [ ] Validate required headers, positive pack grams/prices, non-negative limits, unique item names, valid IFCT codes, and exact item-name coverage across generated files.
- [ ] Validate that every platform row references a known item/platform and that each item/platform pair appears exactly once.
- [ ] Make the generator write a temporary output and replace `items.csv` only after a complete successful generation, so a bad IFCT row cannot leave a partial file.
- [ ] Add a `data-check` Make target and make `dataset_loads` assert the generated row counts and platform matrix dimensions.
- [ ] Run the check against the real data and against a temporary malformed fixture; expected result: the real data passes and malformed references fail with a useful message.

### Task 5: Improve browser request state without changing the workflow

**Files:**
- Modify: `web/app.js:267-301,613-626,758-783`
- Modify: `web/index.html:52-84,139-215,217-241`
- Modify: `web/style.css:111-143,320-344` only if state styling needs a new visual state

**Interfaces:**
- Keep the existing local-storage key and seven step IDs.
- Keep the current automatic initial solve and app-toggle repricing behavior.

- [ ] Add one request helper that sets JSON headers, parses JSON errors consistently, and applies an `AbortController` timeout to solve, benchmark, and subset-sum requests.
- [ ] Ensure a failed refresh leaves the previous result visibly stale rather than presenting it as current.
- [ ] Disable or label controls during active work and expose useful `aria-busy`/live status without blocking navigation to the syllabus and performance steps.
- [ ] Render an explicit partial/non-proven state when Task 2 returns `status: "limit"`.
- [ ] Run `node --check web/app.js`, the API smoke test, and a manual browser pass through all seven steps at desktop and narrow widths.

### Task 6: Reconcile documentation and add a maintenance handoff

**Files:**
- Modify: `README.md:1-44`
- Modify: `PROJECT_GUIDE.md:1-526`
- Create: `docs/architecture.md` only if the guide becomes too long to hold the operational contract clearly

- [ ] Resolve the existing leading `q` in `PROJECT_GUIDE.md` without discarding the user’s intended documentation change.
- [ ] Document the actual API validation rules, result-status semantics, solver safety limits, exact fee-aware split behavior, and data-check commands.
- [ ] Keep the algorithm explanations aligned with the implementation and clearly label intentionally unconstrained Greedy/DP results.
- [ ] Add a short “change data safely” section covering `prices.csv`, `make data`, `data-check`, and provenance updates.
- [ ] Verify every command in the docs from a fresh build directory and run the complete validation envelope.

## Execution Order and Gates

1. Task 1 — API contract and test harness; gate V2: core tests plus API smoke.
2. Task 2 — completion status and workload guards; gate V2: solver-limit regressions plus core tests.
3. Task 3 — exact fee-aware split; gate V2: split brute-force/regression suite plus API smoke.
4. Task 4 — data validation and safe generation; gate V2: real and malformed fixture checks.
5. Task 5 — browser state and accessibility; gate V3: API smoke plus browser walkthrough.
6. Task 6 — documentation reconciliation; gate V1: command/doc verification and final status review.

Do not start Tasks 3–5 until Task 1 has established a response contract. Do not claim the app comparison is exact until the threshold regression and API smoke test pass. Do not overwrite or revert the current `PROJECT_GUIDE.md` edit during any task.

## Plan Self-Review

- Spec coverage: architecture, runtime behavior, correctness, safety, scalability, data, UI, tests, and documentation each have a task.
- Placeholder scan: no task depends on an unspecified subsystem, new dependency, or unnamed endpoint.
- Type/contract consistency: existing endpoint names and `SplitPlan` response fields are preserved; new status handling is explicitly tied to `Stats::complete`.
- Scope control: no unrelated refactor, deployment, live-price refresh, authentication, or mobile redesign is included.

