# BasketBound — Project Guide

BasketBound answers one question: **with a fixed monthly grocery budget, how many units of each item should a household buy to get the most nutrition, while meeting a minimum for every nutrient?** It solves that question with five algorithms from the Design and Analysis of Algorithms (DAA) syllabus and compares them. It then prices the chosen basket on Blinkit, Zepto and Swiggy Instamart side by side, the way ride apps compare fares, and finds the cheapest split across the apps, delivery fees included, with a small integer program per combination of apps (and a min-cost max-flow for the min cut). Finally, it proves the problem NP-hard by a reduction from subset sum.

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
| `make api-test` | Starts the server on a free port and checks every endpoint's JSON, including bad input (needs `python3`) |
| `make data` | Rebuilds `data/items.csv` after you edit `data/prices.csv` |
| `make data-check` | Checks the data files against each other and that `items.csv` matches what `make data` would write now |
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
│   │                         subset-sum reduction, app quotes, fee-aware split + min cut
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
├── tests/
│   ├── api_smoke.py          HTTP checks of every endpoint (make api-test)
│   └── data_check.py         Cross-file data checks (make data-check)
├── docs/superpowers/plans/   The improvement roadmap and its progress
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

For the Where to buy screen, each of the 30 items was searched on Blinkit, Zepto and Swiggy Instamart with the delivery location set to Mumbai 400001 (Fort), the same area as the JioMart prices.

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

Edit `data/prices.csv` (price, pack size, monthly limit or IFCT code), then run `make data` in `cpp/`. `build_items.cpp` reads the IFCT table with a quote-aware CSV parser (IFCT fields contain commas) and writes `data/items.csv`. It writes to `items.csv.tmp` first and replaces `items.csv` only when every row has been built, so a bad row (an unknown IFCT code, a duplicate name, a price or pack size of 0) stops with a message and leaves the old file untouched.

### Changing data safely

1. Edit `data/prices.csv` for reference prices, or `data/platform_prices.csv` and `data/platforms.csv` for the apps. Update the `source` and `date` columns, and the notes in `platforms.csv`, so every number says where it came from.
2. Run `make data` if you touched `prices.csv`.
3. Run `make data-check`. It checks:
   - each file's header, and that prices, pack sizes and limits are numbers in range (whole rupees where the algorithms need them);
   - item names are unique and every IFCT code exists in the IFCT table;
   - `items.csv` lists the same items, in the same order and with the same price and limit, as `prices.csv`, and is exactly what `make data` would write now;
   - `platform_prices.csv` has exactly one row for every item on every app, names only known items and apps, uses `site`, `estimate` or `unavailable` as its source, and leaves the price empty on `unavailable` rows.
4. Run `make test` and `make api-test`, then restart the server.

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

Instead of one list of N combinations, it builds two lists of about √N each. Time O(2^(M/2) · M) for M quantity choices. It is exact, but only feasible for small catalogues: with all 30 items one half alone has about 542 billion combinations, so it refuses (limit: 200,000 per half). With minimums the last step compares pairs one by one, so it also refuses when that would mean more than 10⁹ pairs. With the first 10 items it runs in under half a second even with every minimum switched on.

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

A safety limit of 200,000 nodes stops it on a pathological input. If it stops there, its row says "Stopped at node limit", its best basket so far is shown in that row only, and the Basket screen shows it labelled "Best found, not proven optimal", and it is not priced on the apps. The real catalogue needs at most a few thousand nodes.

### 5.8 Subset-sum reduction: NP-hardness (Unit VI)

**Subset sum** is NP-complete: given positive whole numbers w₁, …, wₙ and a target T, does some subset add up to exactly T?

**Reduction (takes O(n) time):** for each number wᵢ, create an item with price wᵢ, score wᵢ and a limit of one unit. Set the budget to T and use no minimums.

**Why it works:** every basket's score equals its cost, and the cost is at most T. So the best basket scores exactly T **if and only if** some subset sums to T. If BasketBound could always be solved in polynomial time, subset sum could be too, and so could every problem in NP. Therefore BasketBound is **NP-hard**.

**BasketBound is also in NP** (in its decision form "is there a basket scoring at least S?"): a proposed basket can be checked in Θ(n) time by adding up its cost and nutrients. Being in NP and NP-hard makes the decision version NP-complete.

`subset_sum_via_basket` performs the reduction and solves the result with the DP. It runs in Θ(n · T): polynomial in T's value but not in its bit length, which is consistent with NP-hardness (no contradiction with P vs NP). The Syllabus map step lets you try it live.

### 5.9 Comparing grocery apps: quotes and the best split (Units II, V and VI)

Once the optimal basket is known, the Where to buy screen answers the ride-app question: *what would this exact basket cost on each app?*

**One quote per app** (`quote_platform`): for every basket line, buy as many units as the app sells, up to its per-item limit; add up item costs; add the delivery fee unless the total reaches the app's free-delivery amount. Units the app can't supply are listed as missing. `compare_platforms` sorts the quotes with our merge sort: apps that can deliver the whole basket first, then the cheapest.

**The best split** (`best_split`) buys each item where it's cheapest across several apps, counting delivery fees exactly. It has three layers:

1. **Every combination of apps** (Unit II, recursive enumeration of subsets): with 3 apps that is 7 non-empty combinations. A combination is the exact set of apps that get an order, so each app in it must receive at least one unit.
2. **A small integer program for each combination** (Unit VI, the same simplex inside branch and bound). Its variables are y[i, p], the units of item i bought on app p (from 0 up to the app's per-item limit, and 0 where the app doesn't sell the item), plus one 0/1 flag f[p] per app meaning "this order clears the free-delivery amount". The constraints are:
   - no item is bought more times than the basket wants it;
   - each app in the combination gets at least one unit, and at least its minimum order in rupees;
   - f[p] can be 1 only if app p's subtotal is at least its free-delivery amount: subtotal[p] − free_above[p] · f[p] ≥ 0.

   It is solved in two passes. The first maximises the units bought. The second keeps that many units and minimises items cost + Σ fee[p] · (1 − f[p]). Every coefficient is a whole number of rupees, so a branch whose LP value cannot beat the best total by at least ₹1 is cut.
3. **The winner** is the combination that buys the most units, then costs least in total.

Before this model, fees were added after a min-cost flow had picked the cheapest items. That could miss a plan where a slightly dearer item lifts an app over its free-delivery amount. The test `split_crosses_free_delivery_threshold` has exactly that case: the cheapest items come to ₹130 including a ₹30 fee, while buying one item ₹12 dearer on the other app clears that app's free-delivery amount, for ₹112 in total. On the real ₹2,000 basket the exact model saves ₹15 over the old one (₹2,240 instead of ₹2,255).

**Min-cost max-flow and the min cut** (Unit V): for the winning combination the same network as before is built,

```
source ──(units wanted)──▶ item ──(cap = app's per-item limit, cost = app's price)──▶ app ──▶ sink
```

and solved by successive shortest augmenting paths found with **Bellman-Ford** (it copes with the negative costs on reverse edges). By the max-flow min-cut theorem, the vertices still reachable from the source in the final residual graph (found by BFS) form a cut whose capacity equals the flow. Items left on the source's side are the units *no* assignment can supply. At ₹5,000 the basket needs 12 bunches of spinach but each app allows 10 per order, so no single app can deliver it, while the split buys all 105 units.

### 5.10 Essentials first, then extras (Units III and VI)

The single optimised basket maximises the total score, so with spare money it piles up whatever is cheapest per % of RDA (at ₹2,000, vitamin C reaches 311%). The **Essentials + extras** view on the Basket screen splits the money differently:

1. **Basket 1 · Essentials** (`essentials_basket`): the cheapest basket that meets every minimum. It is a **min-cost covering integer program**: minimise Σ cᵢ·xᵢ subject to Σ nᵢₖ·xᵢ ≥ mₖ for each nutrient, 0 ≤ xᵢ ≤ qᵢ and Σ cᵢ·xᵢ ≤ B. It is solved with the same simplex inside branch and bound; prices are whole rupees, so a branch is cut unless its LP bound can save at least ₹1. Several baskets may share the least cost C\*, so the existing integer program then picks the most nutritious one with budget C\*.
2. **Basket 2 · Extras** (`extras_basket`): the money left, B − C\*, buys the most nutrition by a **second priority the user picks** (Balanced, More protein, Iron & calcium, Vitamins). This is the bounded knapsack again, solved by the **DP** of section 5.3, with each food's limit reduced by what Basket 1 already took. It ignores the minimums, which Basket 1 has already met.

At ₹2,000, Basket 1 costs ₹1,415 and brings every nutrient to at least 100%; Basket 2 spends ₹583 of the ₹585 left, for ₹1,998 in total.

The app shows a second basket only when it adds something:
- **The budget is just enough for the targets** (₹1,415–₹1,420 here): the money left buys nothing more within the monthly limits, so there is **one basket**, with a line saying why.
- **Money is left after every target is met:** both baskets appear. Each card lists what that basket alone contributes, as a % of each target: Basket 1 reaches the targets, and Basket 2 shows what it adds on top. Each nutrient bar shows both parts.
- **No targets are set:** there is nothing for Basket 1 to reach, so the whole budget goes into one basket by the chosen priority. Splitting the decision into two steps can only lose nutrition compared with choosing everything at once (the single optimum scores 8.3% more at ₹2,000, falling to 0.8% at ₹5,000). The app shows that difference rather than hiding it. The test `essentials_then_extras_match_brute_force` checks both steps against exhaustive search.

### 5.11 Summary

| Algorithm | Unit | Handles minimums? | Optimal? | Time |
| --- | --- | --- | --- | --- |
| Greedy (fractional knapsack, rounded) | IV | No | No (fractional version is) | Θ(n log n) |
| Dynamic programming | III | No | Yes, without minimums | Θ(B · Σ log qᵢ) |
| Meet in the middle | II | Yes | Yes | O(2^(M/2) · M) |
| Branch and bound | IV | Yes | Yes, once it finishes | Exponential worst case |
| Integer program (simplex + B&B) | VI | Yes | Yes (reference) | Exponential worst case, few nodes in practice |
| App quotes | I–II | — | Exact per app | Θ(n · P) plus merge sort of P quotes |
| Best split across apps (subsets + integer program, min cut by min-cost max-flow) | II, V, VI | — | Exact, including fees, free-delivery amounts and minimum orders | 2^P subsets × a small integer program each |
| Essentials (min-cost covering IP) + extras (DP on the leftover) | VI, III | Yes (Basket 1 meets them) | Each step is exact; together they can score below the single optimum | IP worst case exponential; DP Θ(B · Σ log qᵢ) |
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
| III | Dynamic programming (knapsack, coin change) | Bounded-knapsack table with reconstruction; the extras basket on the leftover money |
| IV | Fractional knapsack, greedy correctness proof | Greedy basket and the bound inside branch and bound |
| IV | Backtracking, subset sum | Branch and bound |
| V | Ford-Fulkerson (min-cost variant), max-flow min-cut, bipartite matching | Units routed from items to apps; the min cut names the units no app can supply |
| VI | Modelling with ILP | The integer program, the min-cost essentials basket, and the fee-aware best split across apps |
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
  "platforms": [{ "enabled": true }, …one per app],
  "extras_weights": [3, 1, 1, 1, 1, 1]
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
    "split": { "apps": ["Blinkit", "Zepto", "Instamart"], "total": 2240, "items_cost": 2240, "fees": 0,
               "supplied": 54, "wanted": 54, "plan": { "Blinkit": { … }, "Zepto": { … }, "Instamart": { … } },
               "missing": [], "cut": [ … ], "subsets_tried": 7, "proven": true },
    "lines": [{ "item": "Wheat atta", "units": 10, "prices": [{ "price": 48, "source": "site" }, …] }, …]
  }
}
```

`status` is one of:

| Status | Meaning |
| --- | --- |
| `ok` | The algorithm finished. For the exact methods this means the basket is proven optimal |
| `limit` | Branch and bound (20 million nodes) or the integer program (200,000 nodes) hit its node limit. The best basket found so far is still shown in that row, but it is not proven optimal |
| `infeasible` | No basket within the budget meets every minimum |
| `skipped` | Meet in the middle refused: more than 200,000 combinations in one half, or more than 10⁹ pairs to check against the minimums. `note` gives the count |

`basket` and `platforms` come from the integer program's answer and are `null` when no basket meets the minimums, or when the integer program stopped at its node limit (only a proven optimum becomes the reference basket). `split.proven` is `false` only if the fee-aware split itself hit its node limit.

`two_baskets` holds the essentials-first plan:
- `status` is `ok`, `limit` or `infeasible`.
- When it is `ok`, there are also `essentials`, `extras` and `combined` (each with `qty`, `cost`, `score`, `rda_pct`, `nutrients` and `mins_met`), `extras_budget` (the money left after Basket 1), `leftover` (unspent after both), and `platforms` (the combined basket priced on the apps, in the same shape as above).
- `extras_weights` (optional, 6 numbers from 0 to 100) sets Basket 2's priority; it defaults to `weights`.

Two optional fields make the shopper screens fast:
- `"algorithms": "exact"` runs only the integer program, in about 50 ms. The default, `"all"`, also runs greedy, DP, meet in the middle and branch and bound; at ₹1,415–₹2,000 branch and bound alone takes 2–4 s. The response echoes the field as `algorithms`.
- `"extras_only": true` returns just `{ "two_baskets": … }`. The app uses it when only Basket 2's priority changed. `platforms` is also `null` if the app price files are missing, and holds an `error` message if every app is switched off.

### `GET /api/benchmark`

Running times of greedy, DP, branch and bound and the integer program, by catalogue size (10–160 items, resampled from the real items at ₹3,000) and by budget (₹1,000–₹10,000 on the real items), each the median of three runs, plus greedy's score as a percentage of the optimum. Computed once on the first request and then reused.

### `POST /api/subset-sum`

`{ "numbers": [3, 34, 4, 12, 5, 2], "target": 9 }` → `{ "found": true, "subset": [4, 5], "ms": 0.005 }`.

### Input checks

Every request is validated before any algorithm runs. Bad input gets HTTP 400 with a plain message in `{ "error": … }`. Anything unexpected inside the server gets HTTP 500 with `{ "error": "internal error" }`; the details go to the server's own log, not to the browser. Every API answer is JSON.

| Field | Allowed |
| --- | --- |
| request body | a JSON object, at most 1 MB |
| budget | a whole number, 1 – 50,000 (2000.5 is rejected, not rounded) |
| min_pct | 6 numbers, 0 – 1,000 (decimals allowed) |
| weights, extras_weights | 6 numbers each, 0 – 100 (decimals allowed); extras_weights is optional |
| algorithms / extras_only | `"all"` or `"exact"` / `true` or `false`; both optional |
| items | absent, or one entry per catalogue item, in order |
| item price / max_qty | whole numbers, 1 – 100,000 / 0 – 100 |
| item / platform `enabled` | `true` or `false` (absent means `true`) |
| platforms | absent, or a list of `{ enabled }` objects, at most one per app |
| subset-sum numbers / target | 1 – 40 whole numbers of 1 – 100,000 / a whole number, 0 – 100,000 |

---

## 8. The web app

The app has two parts, chosen from the top bar (a bottom tab bar on phones): **Plan groceries** for a shopper, and **Algorithm lab** for the DAA material. Each screen has its own address, so the browser's Back and Forward buttons and direct links work:

| Address | Screen |
| --- | --- |
| `#plan` | Plan (the default; any unknown address goes here) |
| `#basket` | Your basket |
| `#where-to-buy` | Where to buy |
| `#lab/compare`, `#lab/performance`, `#lab/syllabus` | Algorithm lab sections |

![The Basket screen on a laptop](docs/screenshots/desktop-basket.jpg)

### Plan groceries (three screens)

The flow borrows patterns from apps people already know: Eat This Much (a few questions, then one "generate" button, with the budget as a hard cap), Nielsen Norman Group's advice to hide rarely used settings until needed, Cronometer's nutrient bars, Google Flights' "Best / Cheapest" tabs, and the cart screens of Zepto, Blinkit and Instacart.

1. **Plan**:
   - **The budget.** A large ₹ field with presets. The budget covers **groceries at reference prices** (government averages and JioMart). App prices and delivery fees are shown separately on Where to buy and are not part of the budget.
   - **A nutrition priority.** Balanced, More protein, Iron & calcium or Vitamins. Each sets the optimiser's weights (all 1; protein 3; iron and calcium 2; vitamins A and C 2). A weight says what the optimiser *favours*; it does not promise an amount. Editing a weight by hand under Customise shows **Custom**.
   - **The foods to include.** Chips grouped as grains and dals, dairy and eggs, vegetables and fruits. Switching off the last food is blocked.
   - **Customise.** Collapsed until opened. It holds each nutrient's minimum (% of RDA) and weight, plus the price and monthly-limit table.
   - **Build my basket.** It runs the solver, then opens the Basket. The app solves the starting inputs in the background as it loads, so the first Build is instant.
2. **Basket**:
   - The total ("of ₹2,000 · items only") with a status badge:
     - **Optimal:** the integer program proved it is the best basket.
     - **Best found, not proven optimal:** the integer program stopped at its node limit, but the basket is valid.
   - "All 6 targets met", shown only when every nutrient total really reaches its minimum.
   - Product tiles with quantity and line cost. Opening a tile shows that food's share of each nutrient.
   - A **Monthly nutrition** card: amount bought, target and % per nutrient, with a bar that turns green when met. Tapping a nutrient shows the three foods that supply most of it.
   - If no basket meets the targets, the screen says so and offers fixes: raise the budget by ₹500, lower the targets to 90%, include all foods, or open Customise.
   - A switch at the top changes between **One basket** (the default) and **Essentials + extras** (section 5.10):
     - Basket 1 is the cheapest way to every target.
     - Basket 2 spends the leftover on a priority chosen right there.
     - Each nutrient bar shows Basket 1's part in dark green and Basket 2's in light green, against a 100% line.
     - The view says how much more nutrition the single optimised basket gives.
     - Where to buy prices whichever view is showing.
     - Basket 2 appears only when money is left after every target is met; each basket lists what it contributes on its own (section 5.10).
   - The shopper screens ask the server for the integer program alone, so Build takes about 50 ms. The Algorithm lab runs all five algorithms when you open Compare algorithms.
3. **Where to buy**:
   - **Best split** tab: the exact cheapest way to buy the basket across the apps, delivery included, with a per-app breakdown and a shopping list you can tick off and copy. It compares against the cheapest single app only when one app has everything.
   - **Single app** tab: the ride-style cards for each app.
   - Turning an app off re-prices the comparison; the basket itself does not change.
   - In the essentials + extras view, a switch picks **Both baskets** (one combined order, the default), **Basket 1** or **Basket 2** (each priced as its own order). In Both mode, every line of the shopping list is tagged with the basket it belongs to.
   - "Compare every price" opens the full price table.

**Changing an input after a build** marks the results out of date:
- They stay visible, labelled "Previous result", with a **Rebuild my basket** button.
- Where to buy is unavailable until you rebuild.

**Requests:**
- If you build again while a solve is running, the newer request wins and the older answer is ignored.
- If the server can't be reached, the screen says so and offers **Retry**.

Your inputs, including the chosen priority, are saved in the browser and survive a reload.

### Algorithm lab

| Section | What you see |
| --- | --- |
| Compare algorithms | All five algorithms side by side (cost, score vs the optimum, targets met, time, nodes), with a panel explaining the selected one; "View this basket on the Basket screen" shows any algorithm's basket |
| Performance | Three charts (time vs items, time vs budget, greedy's score vs the optimum) with hover values and a "Show the numbers" table |
| Syllabus map | Where every unit is used, the ILP model, and the live subset-sum reduction |

Screenshots of every screen, on a laptop and on a phone (including the out-of-date and no-basket states), are in `docs/screenshots/`.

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
| `integer_program_node_limit` | The integer program's node limit stops it and reports the result as not proven; any basket it returns is valid and never beats the true optimum |
| `meet_in_the_middle_refuses_large_constrained_scan` | With minimums, a scan of about 2.6 × 10¹⁰ pairs is refused instead of running for hours |
| `simplex_known_answer` | The simplex solves a hand-checked LP and detects an infeasible one |
| `min_cost_split_matches_brute_force` | On 40 random instances with no fees, the split buys as many units as an exhaustive search, at the same lowest cost |
| `quotes_apply_fees_min_order_and_limits` | Delivery fee and its waiver, the minimum-order flag, per-item limits and items an app doesn't sell |
| `split_weighs_prices_against_fees` | Splitting wins when fees are small and loses when each extra app adds a large fee; all 3 app combinations are tried; quotes are sorted cheapest first |
| `split_reports_items_no_app_sells` | An item no app sells is reported missing, and the min cut is exactly the saturated edge |
| `split_crosses_free_delivery_threshold` | A slightly dearer item that clears a free-delivery amount wins (₹112 instead of ₹130) |
| `essentials_then_extras_match_brute_force` | On 40 random instances, Basket 1 has the least cost that meets the minimums (and the best score at that cost), and Basket 2 equals the brute-force best on the leftover within the remaining limits |
| `fee_aware_split_matches_brute_force` | On 60 random instances with random fees, free-delivery amounts, minimum orders and per-item limits, the split equals an exhaustive search over every assignment |
| `building_blocks_match_standard_library` | Merge sort (including stability), randomized quicksort and binary search agree with the C++ library |
| `fractional_knapsack_bounds_whole_baskets` | The fractional value is never below any whole-unit basket |
| `subset_sum_reduction_matches_brute_force` | The reduction answers 60 random subset-sum instances correctly |
| `dataset_loads` | The real data loads (30 items × 3 apps of prices), and on it branch and bound equals the integer program |

Two more checks run outside `tests.cpp`:

- `make api-test` runs `tests/api_smoke.py`. It starts the server on a free port and checks the catalogue, a normal solve, 13 kinds of bad input (each must get a 400 with a message), impossible minimums (a 200 with no basket), and the subset-sum endpoint.
- `make data-check` runs `tests/data_check.py` on `data/` (see "Changing data safely" in section 4).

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
| ₹2,000 basket | ₹2,115, 50 of 54 units (no amla) | ₹1,982, 45 of 54 units (no soya bean or amla) | ₹2,397, 46 of 54 units (no amaranth) | **₹2,240** on all three, all 54 units |
| ₹3,000 basket | ₹3,105, 63 of 67 units | ₹3,151, 58 of 67 units | ₹3,431, 59 of 67 units | **₹3,187** on all three, all 67 units |
| ₹5,000 basket | ₹5,139, 99 of 105 units | ₹5,334, 91 of 105 units | ₹5,643, 95 of 105 units | **₹5,207** on all three, all 105 units |

The apps cost more than the reference prices the basket was chosen with (mostly government averages). No single app can deliver any of these baskets: only Blinkit had amla, only Blinkit and Zepto had whole soya bean, Blinkit was out of amaranth leaves, and at ₹5,000 the 10-per-item limit leaves spinach short. A single app's lower total therefore means a smaller order, and the best split is the cheapest way to get every unit. The API reports a `saving` only when some single app can deliver the whole basket.

**What the results show:**

- Greedy and DP look better than the optimum at low budgets only because they ignore the minimums; once the budget is large enough for the minimums to be slack (₹5,000), every algorithm that runs meets them: DP and branch and bound match the optimum and greedy is within 0.002% (meet in the middle still refuses 30 items).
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
- Warm-start the simplex between branch-and-bound nodes for larger catalogues.
