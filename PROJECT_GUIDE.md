# BasketBound — Project Guide

BasketBound answers one question: **with a fixed monthly grocery budget, how many units of each item should a household buy to get the most nutrition, while meeting a minimum for every nutrient?** It solves that question with five algorithms from the Design and Analysis of Algorithms (DAA) syllabus and compares them. It then prices the chosen basket on Blinkit, Zepto and Swiggy Instamart side by side, the way ride apps compare fares, and finds the cheapest split across the apps with min-cost max-flow. Finally, it proves the problem NP-hard by a reduction from subset sum.

All algorithms are written by hand in C++17. A small C++ web server runs them and serves a web app (plain HTML, CSS and JavaScript) that walks through the workflow step by step.

---

## Contents

1. [Running the project](#1-running-the-project)
2. [Folder layout](#2-folder-layout)
3. [The problem, precisely](#3-the-problem-precisely)
4. [The data](#4-the-data)
5. [The algorithms](#5-the-algorithms)
6. [How the project maps to the syllabus](#6-how-the-project-maps-to-the-syllabus)
7. [The server and its API](#7-the-server-and-its-api)
8. [The web app, step by step](#8-the-web-app-step-by-step)
9. [Testing](#9-testing)
10. [Results](#10-results)
11. [Limitations and possible extensions](#11-limitations-and-possible-extensions)

---

## 1. Running the project

You need a C++17 compiler (Apple clang on macOS works). Nothing else needs installing: the HTTP and JSON libraries are single header files inside the project.

```bash
cd cpp
make run
```

The first run compiles everything (about 20 seconds), then prints `BasketBound running at http://localhost:8080`. Open that address in a browser. Press `Ctrl+C` in the terminal to stop the server.

| Command (run inside `cpp/`) | What it does |
| --- | --- |
| `make run` | Builds the server if needed and starts it on port 8080 |
| `make test` | Builds and runs the self-checks in `tests.cpp` |
| `make data` | Rebuilds `data/items.csv` after you edit `data/prices.csv` |
| `make clean` | Deletes the `build/` folder |
| `./build/server --port 9090` | Starts the server on another port |

After editing data, restart the server. After editing anything in `web/`, just refresh the browser.

---

## 2. Folder layout

```
BasketBound/
├── cpp/                      All algorithms and the server (C++17)
│   ├── building_blocks.hpp   Units I–II by hand: merge sort, randomized quicksort,
│   │                         binary search, recursive enumeration of combinations
│   ├── basketbound.hpp       Types (Item, Platform, Totals…) and every solver's declaration
│   ├── basketbound.cpp       Every solver: fractional knapsack, greedy, DP, meet in the
│   │                         middle, branch and bound, simplex, integer program,
│   │                         subset-sum reduction, app quotes, min-cost max-flow split
│   ├── benchmark.hpp/.cpp    Running-time measurements for the Performance step
│   ├── server.cpp            Web server and JSON API
│   ├── build_items.cpp       Builds data/items.csv from prices + the IFCT table
│   ├── tests.cpp             Self-checks against brute force and the standard library
│   ├── Makefile
│   └── third_party/          cpp-httplib 0.18.3 (HTTP) and nlohmann/json 3.11.3 (JSON)
├── web/                      The web app
│   ├── index.html            Layout of the seven steps
│   ├── style.css             Visual design
│   └── app.js                Talks to the API and draws every step
├── data/
│   ├── prices.csv            Hand-collected prices, pack sizes, IFCT food codes, sources
│   ├── items.csv             Generated: price, monthly limit and 6 nutrients per pack
│   ├── platform_prices.csv   Each item's price on Blinkit, Zepto and Instamart, with source
│   ├── platforms.csv         Each app's delivery fee, free-delivery amount, delivery time, limits
│   └── ifct2017_compositions.csv   Indian Food Composition Tables 2017 (528 foods)
├── README.md                 Short how-to
└── PROJECT_GUIDE.md          This document
```

---

## 3. The problem, precisely

### Inputs

For each of the n items (n = 30 in the real catalogue):

| Symbol | Meaning | Example (Soya bean) |
| --- | --- | --- |
| cᵢ | price of one pack, in whole rupees | ₹34 |
| qᵢ | most packs worth buying in a month | 8 |
| nᵢₖ | amount of nutrient k in one pack | 75.6 g protein |

Plus a monthly budget **B** (in rupees), a minimum **pₖ** for each nutrient as a percentage of its daily allowance, and a weight **wₖ** for each nutrient.

The six nutrients and their daily allowances (approximate ICMR-NIN 2020 values for an adult):

| Nutrient | Daily RDA |
| --- | --- |
| Protein | 54 g |
| Fibre | 30 g |
| Iron | 19 mg |
| Calcium | 1,000 mg |
| Vitamin A | 1,000 µg |
| Vitamin C | 80 mg |

### Decision

xᵢ = the number of packs of item i to buy, a whole number from 0 to qᵢ.

### The score

Every nutrient is measured as a share of one month's allowance (RDA × 30 days), so grams of protein and milligrams of iron end up on the same scale. One pack of item i is worth

    vᵢ = Σₖ wₖ · nᵢₖ / (RDAₖ × 30)

and a basket scores Σ vᵢ · xᵢ. With all weights at 1, **the score is simply the sum of the six "% of RDA" figures divided by 100**. For example, the ₹2,000 optimum provides 159% protein, 322% fibre, 199% iron, 100% calcium, 101% vitamin A and 311% vitamin C: 1.59 + 3.22 + 1.99 + 1.00 + 1.01 + 3.11 = 11.92, which is its score of 11.921.

### Constraints

    maximise    Σ vᵢ·xᵢ
    subject to  Σ cᵢ·xᵢ ≤ B                 (budget)
                Σ nᵢₖ·xᵢ ≥ mₖ   for each k   (nutrient minimums, mₖ = RDAₖ × 30 × pₖ / 100)
                0 ≤ xᵢ ≤ qᵢ,  xᵢ integer     (monthly limits)

This is a **bounded knapsack problem with extra covering constraints**: the budget is the knapsack capacity, prices are weights, scores are values, and each item can be taken up to qᵢ times. Without the minimums it is exactly the bounded knapsack; the minimums make it harder, because a basket can be "cheap and high scoring" yet useless if, say, calcium is too low.

### Why minimums matter

The score is linear, so without minimums the best basket simply piles up whatever gives the most RDA per rupee, which tends to be vitamin C from guava and amla. The minimums force a balanced basket: at ₹2,000 the optimum is held back by calcium (exactly 100%) and vitamin A (101%), the two binding constraints.

---

## 4. The data

### Prices (collected 21–22 October 2026)

| Source | Items | Notes |
| --- | --- | --- |
| Department of Consumer Affairs price monitoring portal (fcainfoweb.nic.in), all-India average retail prices, 21 Oct 2026 | Rice, wheat atta, chana dal, toor dal, moong dal, masoor dal, bajra, jowar, ragi, milk, eggs, banana, potato, onion, tomato | The portal lists ₹/kg; eggs and bananas are taken as per dozen |
| JioMart, Mumbai 400001, 22 Oct 2026 | Rajma, soya bean, peanuts, sesame, poha, paneer, apple, orange, guava, amla, spinach, amaranth leaves, carrot, cabbage, cauliflower | Pack sizes as listed (e.g. 4 apples ≈ 750 g) |

Chicken and fresh methi were not listed on JioMart, so amaranth leaves and cauliflower replaced them. Prices are rounded to whole rupees, which the dynamic-programming table needs.

### Nutrients

From the **Indian Food Composition Tables 2017** (National Institute of Nutrition), using the open machine-readable copy published as the `@ifct2017/compositions` dataset. Each row of `prices.csv` names an IFCT food code (for example `B021` is red gram dal, i.e. toor dal). IFCT gives grams per 100 g of edible portion; `build_items.cpp` scales each value to the pack's weight. Vitamin A is computed as retinol + β-carotene ÷ 8 (the ICMR-NIN 2020 conversion).

### Monthly limits

`max_qty` keeps the basket realistic: at most 10 kg of atta, 30 litres of milk, 12 bunches of spinach and so on per month. Without limits, the optimum would buy absurd amounts of the single best-value item.

### Grocery app prices (collected 24 October 2026)

For the Compare apps step, each of the 30 items was searched on Blinkit, Zepto and Swiggy Instamart with the delivery location set to Mumbai 400001 (Fort), the same area as the JioMart prices.

- **Which listing:** the cheapest plain listing per gram (no organic, flavoured or ready-to-eat products), with packs between half and double our pack size so bulk packs don't skew the price. Fruit and vegetables use whatever pack the app sells.
- **Pack conversion:** `platform_prices.csv` keeps the app's own product, pack and price; the server converts it to our pack size (price × our grams ÷ listed grams) and rounds to whole rupees.

| App | Prices from the app | Estimated | Not sold | Notes |
| --- | --- | --- | --- | --- |
| Blinkit | 29 | 0 | 1 | Amaranth leaves were out of stock |
| Zepto | 29 | 0 | 1 | Zepto asked guests to log in after 26 searches, so guava, spinach and amaranth leaves were read from a signed-in session; amla was out of stock with no price shown |
| Instamart | 28 | 0 | 2 | Guest searches were rate-limited ("429 Too Many Requests") and then asked to log in, so the rest were read from a signed-in session; no whole soya bean (only soya chunks) and no fresh amla (only amla powder) were listed; carrots showed a price but were sold out at that moment |

Where an app had no exact match, the closest plain product was used: whole red masoor (malka) for masoor dal and ragi flour for ragi on Instamart, and Yelakki bananas on Instamart, which listed no Robusta. Produce sold by the piece is converted by count (for example 7 bananas = 7/12 of our 12-banana pack).

**Estimates:** none remain; all 86 listed prices come from the apps. If a price cannot be read in a later update, the rule is to fill it with our base price × that app's median ratio of app price to base price over the items it did show (1.19 for Blinkit, 1.02 for Zepto and 1.17 for Instamart today) and mark it `estimate` in the file, which the app shows as "est.".

`platforms.csv` holds each app's delivery terms:

| App | Delivery fee | Free above | Delivery time | Per-item limit | Source |
| --- | --- | --- | --- | --- | --- |
| Blinkit | ₹25 | ₹99 | 8 min | 10 | Fee seen on an ₹84 cart and free on a ₹112 cart; ₹99 is inferred between them; the cart accepted 10 units of one item; a ₹2 handling charge is not modelled |
| Zepto | ₹30 | ₹99 | 7 min | 10 | Delivery time seen (7 min as a guest, 5 min signed in); "Unlock free delivery: shop for ₹99" seen while signed in; fee and limit assumed |
| Instamart | ₹30 | ₹99 | 13 min | 10 | "Free delivery on orders above ₹99" and delivery time seen while signed in (a guest session had shown ₹199); fee and limit assumed |

No app showed a minimum order, so `min_order` is 0 for all three.

### Rebuilding the item table

Edit `data/prices.csv` (price, pack size, monthly limit or IFCT code), then run `make data` in `cpp/`. `build_items.cpp` reads the IFCT table with a quote-aware CSV parser (IFCT fields contain commas) and writes `data/items.csv`.

---

## 5. The algorithms

All five basket algorithms receive the same items, budget and minimums. Two of them (greedy and DP) cannot handle the minimums and ignore them; the other three enforce them.

### 5.1 Building blocks (Units I and II) — `building_blocks.hpp`

These replace the C++ standard library so that every algorithm in the syllabus is visibly implemented.

**Merge sort.** Splits the array in half, sorts each half recursively, then merges. Recurrence T(n) = 2T(n/2) + Θ(n), which the Master theorem (case 2) solves to Θ(n log n) in every case. It is *stable*: equal keys keep their original order, so items with the same nutrition per rupee stay in catalogue order. Used to rank items by score per rupee.

**Randomized quicksort.** Picks a random pivot and partitions three ways (less than, equal to, greater than the pivot). A random pivot makes every input behave like the average case: expected Θ(n log n). It recurses on the smaller side and loops on the larger side, so the stack depth stays O(log n). Used in meet in the middle to sort half-baskets by cost, with a fixed seed so results are repeatable.

**Binary search.** Finds the last element whose key is at most x in a sorted array, halving the range each step: Θ(log n). Used in meet in the middle.

**Recursive enumeration of combinations.** Generates every vector (k₁, …, kₘ) with 0 ≤ kᵢ ≤ limitᵢ, building it one position at a time and abandoning a prefix as soon as it goes over budget. Used in meet in the middle.

### 5.2 Fractional knapsack and greedy (Unit IV)

```
FRACTIONAL-KNAPSACK(items, B)
    sort items by vᵢ / cᵢ, highest first          ▹ merge sort
    left ← B, value ← 0
    for each item i in that order
        take ← min(qᵢ, left / cᵢ)                  ▹ may be a fraction
        value ← value + take · vᵢ
        left ← left − take · cᵢ
    return value
```

**Why it is optimal (exchange argument):** take any fractional basket that spends a rupee on a lower-density item while a higher-density item is not at its limit. Moving that rupee to the higher-density item never lowers the score. Repeating this turns any basket into the greedy one without losing score, so greedy is optimal *when fractions are allowed*. Its value is therefore an **upper bound** on every whole-unit basket that ignores the minimums.

**The greedy basket** rounds this down to whole units (buy ⌊left / cᵢ⌋ of each item in density order). It runs in Θ(n log n), dominated by the sort. It is *not* optimal for whole units: a cheaper combination can beat the item with the best ratio. The test `greedy_counterexample` shows this: items costing ₹6, ₹5 and ₹5 with a ₹10 budget, where greedy scores 7 but the optimum scores 10.

### 5.3 Dynamic programming: bounded knapsack (Unit III)

Each item with limit q is split into 0/1 "bundles" of 1, 2, 4, … units (binary splitting), so any count from 0 to q can be formed from a subset of bundles, and the item contributes only ⌈log₂(q + 1)⌉ bundles instead of q.

```
DP(items, B)
    best[0..B] ← 0
    for each bundle j with cost cⱼ and score vⱼ
        for b ← B down to cⱼ                       ▹ descending: each bundle used once
            if best[b − cⱼ] + vⱼ > best[b]
                best[b] ← best[b − cⱼ] + vⱼ
                took[j][b] ← true
    walk the bundles backwards from b = B, taking bundle j whenever took[j][b],
    to rebuild the basket
```

Recurrence: best_j[b] = max(best_{j−1}[b], best_{j−1}[b − cⱼ] + vⱼ). Time Θ(B · m) with m = Σ ⌈log₂(qᵢ + 1)⌉ (about 75 bundles here). This is **pseudo-polynomial**: polynomial in the *value* of B, but B takes only log B bits to write down, so it is exponential in the input's length. It is optimal when there are no minimums; it ignores them.

### 5.4 Meet in the middle (Unit II, divide and conquer)

1. Split the items into two halves.
2. For each half, list every affordable quantity vector by recursive enumeration (its cost, score and nutrient totals).
3. Sort the right half's list by cost with randomized quicksort, and keep a running "best score so far" along it.
4. For each left basket, binary-search the right list for the most expensive basket that still fits the leftover budget; the running best gives the best partner in O(log n).
5. With minimums, scan the right list instead and keep only pairs that meet every minimum.

Instead of one list of N combinations, it builds two lists of about √N each. Time O(2^(M/2) · M) for M quantity choices. It is exact, but only feasible for small catalogues: with all 30 items one half alone has about 542 billion combinations, so it refuses (limit: 200,000 per half). With the first 10 items it runs in about 1 ms.

### 5.5 Branch and bound (Unit IV, backtracking)

A depth-first search over the quantity of each item, like the backtracking algorithm for subset sum. Items are ordered by score per rupee, and quantities are tried from largest to smallest.

At each node it computes two bounds over the items not yet decided:

- **Score bound:** the fractional-knapsack value of the remaining items with the remaining money. If current score + this bound ≤ the best basket found so far, the branch cannot win, so it is cut.
- **Feasibility bound:** for each nutrient with a minimum, the most of it the remaining money could buy (again by a fractional knapsack). If even that cannot reach the minimum, the branch is cut.

It is exact once the search finishes, but exponential in the worst case. The weakness is that the score bound ignores the minimums, so at tight budgets it prunes poorly: at ₹2,000 it visits 13.4 million nodes (about 2 seconds). A safety limit of 20 million nodes stops it from running forever; if it hits the limit, the result is labelled "not proven optimal".

### 5.6 The simplex method (used by the integer program)

`solve_lp` maximises c·x subject to "≤" and "≥" rows and bounds lo ≤ x ≤ hi. It is a **bounded-variable, two-phase simplex**:

- Variables are shifted to y = x − lo so every variable runs from 0 to u = hi − lo.
- Bounds are handled implicitly: a non-basic variable sits at 0 or at u, and the ratio test also stops when the entering variable reaches its own bound (a "bound flip"). So the tableau has one row per real constraint, not one per variable. Here that is 7 rows (budget + 6 minimums) instead of about 37.
- Phase 1 adds an artificial variable to each "≥" row and minimises their sum to find a feasible starting point; if that sum cannot reach zero, the problem is infeasible.
- Phase 2 maximises the real objective.
- Dantzig's rule (largest reduced cost) chooses the entering column; after a run of degenerate pivots it switches to Bland's rule, which provably cannot cycle.

The first version handled bounds as extra rows and used only Bland's rule; it took 28 s on a 160-item catalogue. The bounded-variable version takes about 0.13 s on the same input.

### 5.7 Integer program (Unit VI)

The ILP model from section 3, solved by **LP-based branch and bound**:

```
NODE(lo, hi)
    solve the LP relaxation with bounds lo ≤ x ≤ hi
    if infeasible, or its value ≤ best found so far: return
    if every xᵢ is a whole number: record the basket if it is better; return
    pick the most fractional xᵢ
    NODE with xᵢ ≥ ⌈xᵢ⌉                            ▹ rounded-up side first
    NODE with xᵢ ≤ ⌊xᵢ⌋
```

The LP relaxation already respects the budget *and the minimums*, so its value is a much tighter bound than branch and bound's fractional knapsack. That is why it proves the ₹2,000 optimum in 1,951 nodes (about 16 ms) while combinatorial branch and bound needs 13.4 million. It is the **exact reference** that every other algorithm is compared against.

### 5.8 Subset-sum reduction: NP-hardness (Unit VI)

**Subset sum** is NP-complete: given positive whole numbers w₁, …, wₙ and a target T, does some subset add up to exactly T?

**Reduction (takes O(n) time):** for each number wᵢ, create an item with price wᵢ, score wᵢ and a limit of one unit. Set the budget to T and use no minimums.

**Why it works:** every basket's score equals its cost, and the cost is at most T. So the best basket scores exactly T **if and only if** some subset sums to T. If BasketBound could always be solved in polynomial time, subset sum could be too, and so could every problem in NP. Therefore BasketBound is **NP-hard**.

**BasketBound is also in NP** (in its decision form "is there a basket scoring at least S?"): a proposed basket can be checked in Θ(n) time by adding up its cost and nutrients. Being in NP and NP-hard makes the decision version NP-complete.

`subset_sum_via_basket` performs the reduction and solves the result with the DP. It runs in Θ(n · T): polynomial in T's value but not in its bit length, which is consistent with NP-hardness (no contradiction with P vs NP). The Syllabus map step lets you try it live.

### 5.9 Comparing grocery apps: quotes and the best split (Units II and V)

Once the optimal basket is known, the Compare apps step answers the ride-app question: *what would this exact basket cost on each app?*

**One quote per app** (`quote_platform`): for every basket line, buy as many units as the app sells, up to its per-item limit; add up item costs; add the delivery fee unless the total reaches the app's free-delivery amount. Units the app can't supply are listed as missing. `compare_platforms` sorts the quotes with our merge sort: apps that can deliver the whole basket first, then the cheapest.

**The best split** (`best_split`) buys each item where it's cheapest, across several apps. It has two layers:

1. **Every combination of apps** (Unit II, recursive enumeration of subsets): with 3 apps that is 7 non-empty combinations.
2. **Min-cost max-flow for each combination** (Unit V):

```
source ──(units wanted)──▶ item ──(cap = app's per-item limit, cost = app's price)──▶ app ──▶ sink
```

This is a bipartite matching between units and apps, with capacities and costs. Like Ford-Fulkerson, it repeatedly pushes flow along augmenting paths, but always along the **cheapest** path (successive shortest paths). The cheapest path is found with **Bellman-Ford**, a dynamic-programming relaxation that copes with the negative costs on reverse edges in the residual graph. The result buys as many units as possible at the lowest total item cost.

Delivery fees are then added for each app that receives an order (waived above its free-delivery amount), and combinations where an order falls below an app's minimum are dropped. The plan buying the most units, then costing least, wins.

**Min cut:** by the max-flow min-cut theorem, the vertices still reachable from the source in the final residual graph (found by BFS) form a cut whose capacity equals the flow. Items left on the source's side are the units *no* combination of apps can supply. At ₹5,000 the basket needs 12 bunches of spinach but each app allows 10 per order, so no single app can deliver it, while the split buys all 105 units.

**Known limit:** delivery fees are added after each combination's cheapest assignment, so the split is exact for item prices and flat fees. It could miss a plan that pays slightly more per item in order to cross a free-delivery amount.

### 5.10 Summary

| Algorithm | Unit | Handles minimums? | Optimal? | Time |
| --- | --- | --- | --- | --- |
| Greedy (fractional knapsack, rounded) | IV | No | No (fractional version is) | Θ(n log n) |
| Dynamic programming | III | No | Yes, without minimums | Θ(B · Σ log qᵢ) |
| Meet in the middle | II | Yes | Yes | O(2^(M/2) · M) |
| Branch and bound | IV | Yes | Yes, once it finishes | Exponential worst case |
| Integer program (simplex + B&B) | VI | Yes | Yes (reference) | Exponential worst case, few nodes in practice |
| App quotes | I–II | — | Exact per app | Θ(n · P) plus merge sort of P quotes |
| Best split across apps (subsets + min-cost max-flow) | II, V | — | Exact for item cost and flat fees | 2^P subsets × (units · V · E) |
| Subset-sum reduction | VI | — | Decides subset sum exactly | Θ(n · T) |

---

## 6. How the project maps to the syllabus

| Unit | Syllabus topic | Where it is used |
| --- | --- | --- |
| I | Asymptotic analysis | Θ / O bound for every solver; measured on the Performance step |
| I | Searching | Binary search in meet in the middle |
| I | Graph traversal (BFS) | Reachable set in the residual graph, which gives the min cut |
| I | Proving correctness | Every exact solver checked against brute force |
| II | Merge sort, Master theorem | Ranking items by score per rupee |
| II | Randomized quicksort | Sorting half-baskets by cost |
| II | Recursive enumeration of combinations | Listing quantity choices in meet in the middle, and every subset of apps for the best split |
| II | Divide and conquer | Meet in the middle |
| III | Dynamic programming (knapsack, coin change) | Bounded-knapsack table with reconstruction |
| IV | Fractional knapsack, greedy correctness proof | Greedy basket and the bound inside branch and bound |
| IV | Backtracking, subset sum | Branch and bound |
| V | Ford-Fulkerson (min-cost variant), max-flow min-cut, bipartite matching | Best split of the basket across grocery apps; units no app can supply |
| VI | Modelling with ILP | The integer program |
| VI | Reductions, NP-hardness, class NP | Subset sum ≤p BasketBound; Θ(n) certificate check |

---

## 7. The server and its API

`server.cpp` loads the data once at start-up, serves the `web/` folder, and answers four JSON endpoints on `127.0.0.1` only (not reachable from other machines).

### `GET /api/catalogue`

The nutrients (key, label, unit, daily RDA), the 30 items (price, limit, nutrients per pack, price source and date, and each item's price on every app with its source) and the 3 grocery apps with their delivery terms.

### `POST /api/solve`

Request:

```json
{
  "budget": 2000,
  "min_pct": [100, 100, 100, 100, 100, 100],
  "weights": [1, 1, 1, 1, 1, 1],
  "items":  [{ "enabled": true, "price": 47, "max_qty": 10 }, …one per catalogue item],
  "platforms": [{ "enabled": true }, …one per app]
}
```

`items` and `platforms` are optional; `items`, if given, must list every catalogue item in order, and any app missing from `platforms` counts as enabled. The server applies the edits, drops disabled items, computes each item's score from the weights, and runs all five algorithms in turn, timing each one.

Response (shortened):

```json
{
  "budget": 2000,
  "mins": { "protein_g": 1620, … },
  "fractional_bound": 12.858,
  "results": [
    { "id": "greedy", "name": "Greedy", "unit": "Unit IV", "status": "ok",
      "ms": 0.01, "cost": 1983, "score": 12.779, "mins_met": false,
      "pct_of_exact": 107.2, "rda_pct": { … }, "qty": { "Wheat atta": 10, … } },
    …
  ],
  "basket": { "items": [ … ], "cost": 1991, "score": 11.921, "rda_pct": { … } },
  "platforms": {
    "quotes": [{ "name": "Zepto", "items_cost": 2115, "fee": 0, "total": 2115, "eta_min": 7,
                 "supplied": 50, "wanted": 54, "missing": [{ "item": "Amla", "units": 4 }],
                 "estimated_lines": 0 }, …],
    "split": { "apps": ["Blinkit", "Instamart"], "total": 2255, "items_cost": 2255, "fees": 0,
               "supplied": 54, "wanted": 54, "plan": { "Blinkit": { … }, "Instamart": { … } },
               "missing": [], "cut": [ … ], "subsets_tried": 7 },
    "lines": [{ "item": "Wheat atta", "units": 10, "prices": [{ "price": 48, "source": "site" }, …] }, …]
  }
}
```

`status` is `ok`, `limit` (branch and bound hit its node limit), `infeasible` (no basket meets the minimums) or `skipped` (meet in the middle refused a catalogue that is too large). `basket` and `platforms` come from the integer program's answer and are `null` when no basket meets the minimums. `platforms` is also `null` if the app price files are missing, and holds an `error` message if every app is switched off.

### `GET /api/benchmark`

Running times of greedy, DP, branch and bound and the integer program, by catalogue size (10–160 items, resampled from the real items at ₹3,000) and by budget (₹1,000–₹10,000 on the real items), each the median of three runs, plus greedy's score as a percentage of the optimum. Computed once on the first request and then reused.

### `POST /api/subset-sum`

`{ "numbers": [3, 34, 4, 12, 5, 2], "target": 9 }` → `{ "found": true, "subset": [4, 5], "ms": 0.005 }`.

### Input checks

Every request is validated before any algorithm runs; bad input gets HTTP 400 with a plain message.

| Field | Allowed |
| --- | --- |
| budget | 1 – 50,000 |
| min_pct | 6 numbers, 0 – 1,000 |
| weights | 6 numbers, 0 – 100 |
| item price / max_qty | 1 – 100,000 / 0 – 100 |
| platforms | a list of `{ enabled }`, one per app |
| subset-sum numbers / target | 1 – 40 numbers of 1 – 100,000 / 0 – 100,000 |
| request body | at most 1 MB |

---

## 8. The web app, step by step

The left sidebar holds the monthly budget (with ₹2,000 / ₹3,000 / ₹5,000 presets), the **Find best basket** button and the seven workflow steps. The four cards at the top of every page summarise the current best basket: its cost and share of the budget, the units to buy, whether all minimums are met (and the tightest nutrient), and how long the integer program took to prove it optimal.

The app solves once as soon as it opens, so every step has results immediately. If you change any input afterwards, the results dim and an **Update results** button appears until you solve again. Your inputs are saved in the browser and survive a reload; **Reset all inputs** restores the defaults.

| Step | What you see and do |
| --- | --- |
| 1. Goals | Set each nutrient's minimum (% of RDA) and score weight |
| 2. Items | Turn items on or off, edit prices and monthly limits, search; "First 10 only" lets meet in the middle run |
| 3. Compare algorithms | All five algorithms side by side, with a panel explaining the selected one (see the walkthrough below) |
| 4. Basket | Any algorithm's basket as a shop bill; bars of each nutrient against RDA (red where below your minimum); which item supplies most of each nutrient |
| 5. Compare apps | Ride-app-style cards pricing the optimal basket on Blinkit, Zepto and Instamart (total, fee, delivery time, missing items, estimated prices flagged); the best split across apps with what to buy where; a price-per-pack table with the cheapest app per item highlighted; switch apps on or off to re-price instantly |
| 6. Performance | Three charts (time vs items, time vs budget, greedy's score vs the optimum) with hover values and a "Show the numbers" table |
| 7. Syllabus map | Where every unit is used, the ILP model, and the live subset-sum reduction |

The visual design (sidebar, KPI cards, comparison table with side panel) was generated with Google Stitch and then built with the project's real data.

---

## 9. Testing

`make test` runs `tests.cpp`. Every check must pass:

| Check | What it proves |
| --- | --- |
| `exact_solvers_match_brute_force` | On 40 random 6-item instances (with and without minimums), meet in the middle, branch and bound and the integer program all equal an exhaustive search; DP equals the unconstrained optimum |
| `exact_solvers_agree_on_larger_instances` | On 15 random 25-item instances (too big for brute force), branch and bound and the integer program agree |
| `baskets_respect_budget_and_limits` | No algorithm overspends or exceeds a monthly limit |
| `greedy_counterexample` | Greedy scores 7 where the optimum scores 10 |
| `infeasible_minimums_return_nothing` | Impossible minimums give "no basket", not a wrong one |
| `branch_and_bound_node_limit` | The node limit stops the search and reports it |
| `meet_in_the_middle_refuses_large_inputs` | Too many combinations raises a clear error |
| `simplex_known_answer` | The simplex solves a hand-checked LP and detects an infeasible one |
| `min_cost_split_matches_brute_force` | On 40 random instances, the min-cost max-flow split buys as many units as an exhaustive search, at the same lowest cost |
| `quotes_apply_fees_min_order_and_limits` | Delivery fee and its waiver, the minimum-order flag, per-item limits and items an app doesn't sell |
| `split_weighs_prices_against_fees` | Splitting wins when fees are small and loses when each extra app adds a large fee; all 3 app combinations are tried; quotes are sorted cheapest first |
| `split_reports_items_no_app_sells` | An item no app sells is reported missing, and the min cut is exactly the saturated edge |
| `building_blocks_match_standard_library` | Merge sort (including stability), randomized quicksort and binary search agree with the C++ library |
| `fractional_knapsack_bounds_whole_baskets` | The fractional value is never below any whole-unit basket |
| `subset_sum_reduction_matches_brute_force` | The reduction answers 60 random subset-sum instances correctly |
| `dataset_loads` | The real data loads, and on it branch and bound equals the integer program |

---

## 10. Results

With every nutrient at 100% of RDA and the real 30 items:

| Budget | Greedy | Dynamic programming | Branch and bound | Integer program |
| --- | --- | --- | --- | --- |
| ₹2,000 | 107.2% of optimum, minimums broken | 107.8%, minimums broken | Optimal, 13,434,600 nodes, ~2 s | **Optimal: ₹1,991, score 11.921**, 1,951 nodes, ~16 ms |
| ₹3,000 | 100.3%, minimums broken | 100.5%, minimums broken | Optimal, 869 nodes | **Optimal: ₹2,997, score 17.090**, 993 nodes |
| ₹5,000 | 100%, minimums met | 100%, minimums met | Optimal, 178 nodes | **Optimal: ₹5,000, score 22.887**, 705 nodes |

Meet in the middle is skipped on all 30 items (about 542 billion combinations per half). On the first 10 items it finds the same optimum as the others in about 1 ms.

**The ₹2,000 basket:** 10 kg wheat atta, 3 kg each of bajra, jowar and ragi, 6 kg potatoes, 5 packs of soya bean, 2 packs of sesame, 1 pack of guava, 4 packs of amla, 8 bunches of amaranth, 2.5 kg carrots and 4 cabbages: 54 units, ₹1,991. It gives 159% protein, 322% fibre, 199% iron, 100% calcium, 101% vitamin A and 311% vitamin C of the daily allowance on average.

**The same baskets on the grocery apps** (delivery included):

| Budget | Zepto | Instamart | Blinkit | Best split |
| --- | --- | --- | --- | --- |
| ₹2,000 basket | ₹2,115, 50 of 54 units (no amla) | ₹1,982, 45 of 54 units (no soya bean or amla) | ₹2,397, 46 of 54 units (no amaranth) | **₹2,255** on Blinkit + Instamart, all 54 units |
| ₹3,000 basket | ₹3,105, 63 of 67 units | ₹3,151, 58 of 67 units | ₹3,431, 59 of 67 units | **₹3,187** on all three, all 67 units |
| ₹5,000 basket | ₹5,139, 99 of 105 units | ₹5,334, 91 of 105 units | ₹5,643, 95 of 105 units | **₹5,207** on all three, all 105 units |

The apps cost more than the reference prices the basket was chosen with (mostly government averages). No single app can deliver any of these baskets: only Blinkit had amla, only Blinkit and Zepto had whole soya bean, Blinkit was out of amaranth leaves, and at ₹5,000 the 10-per-item limit leaves spinach short. A single app's lower total therefore means a smaller order, and the best split is the cheapest way to get every unit. The API reports a `saving` only when some single app can deliver the whole basket.

**What the results show:**

- Greedy and DP look better than the optimum at low budgets only because they ignore the minimums; once the budget is large enough for the minimums to be slack (₹5,000), every algorithm agrees.
- Both exact search methods find the same basket, but their bounds differ enormously: the LP bound (which includes the minimums) needs 1,951 nodes where the fractional-knapsack bound needs 13.4 million.
- On the Performance step, DP's time grows in step with the budget (about 0.1 ms at ₹1,000 to 0.7 ms at ₹10,000), showing its pseudo-polynomial bound, while greedy stays near 0.003 ms. Without minimums greedy is never more than 1.11% below the optimum.

---

## 11. Limitations and possible extensions

**Limitations**

- Prices are a one-day snapshot: national averages for 15 items and Mumbai online prices for the rest.
- IFCT values are per 100 g of edible portion; peel, seeds and cooking losses are not subtracted.
- The score is linear, so it still rewards excess vitamin C beyond the minimums.
- Taste, variety, cooking time and shelf life are not modelled, so at these prices no dairy is chosen: by IFCT values, ragi, sesame and leafy greens give more calcium per rupee than milk or paneer.
- App prices are one day's listings for one Mumbai area; 86 of the 90 app prices were read from the apps and the other 4 are items an app did not sell or had out of stock that day (none are estimated), and some fees and per-item limits are assumed (see section 4).
- Branch and bound can take seconds at tight budgets; the integer program is the practical exact method.

**Possible extensions**

- Cap each nutrient's contribution at 100% of RDA (a linear trick in the integer program) so the score stops rewarding excess.
- Add variety constraints (for example, at least one dairy item and three vegetables).
- Choose the basket with each app's prices directly (re-optimise per app), instead of pricing the reference-price optimum.
- Model free-delivery thresholds exactly with an integer program over the apps, instead of adding fees after each combination's flow.
- Warm-start the simplex between branch-and-bound nodes for larger catalogues.
