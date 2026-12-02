# Figures the deck may use

Every number on a slide must appear here, spelled the same way (check_facts.py compares them as written). Source: PROJECT_GUIDE.md section, or the command that produced it.

| Figure | Meaning | Source |
| --- | --- | --- |
| ₹2,000, ₹3,000, ₹5,000 | budgets shown in results | §10 |
| ₹1,000, ₹10,000 | budget range in the performance charts | §7 benchmark |
| ₹1,991 | optimal basket cost at ₹2,000 | §10 |
| ₹2,997 | optimal basket cost at ₹3,000 | §10 |
| 11.921 | optimal score at ₹2,000 | §10 |
| 17.090 | optimal score at ₹3,000 | §10 |
| 22.887 | optimal score at ₹5,000 | §10 |
| 159%, 322%, 199%, 100%, 101%, 311% | ₹2,000 optimum: protein, fibre, iron, calcium, vitamin A, vitamin C (% of RDA) | §3, §10 |
| 634% | vitamin C at ₹5,000 | synopsis limitations |
| 107.2% | greedy score vs optimum at ₹2,000 (breaks minimums) | §10 |
| 107.8% | DP score vs optimum at ₹2,000 (breaks minimums) | §10 |
| 100.3%, 100.5% | greedy, DP at ₹3,000 | §10 |
| 7% | greedy looks about 7% better than the optimum at ₹2,000 (107.2%), only by breaking minimums | §10 |
| 13,434,600 | branch-and-bound nodes at ₹2,000 | §10 |
| 13.4 | million branch-and-bound nodes at ₹2,000 | §5.5 |
| 1,951 | integer-program nodes at ₹2,000 | §10 |
| 993, 705 | integer-program nodes at ₹3,000, ₹5,000 | §10 |
| 869, 178 | branch-and-bound nodes at ₹3,000, ₹5,000 | §10 |
| 542 | billion combinations per half (meet in the middle, 30 items) | §5.4 |
| 200,000 | integer-program node limit; meet in the middle per-half limit | §5.4, §5.7 |
| 0.002% | greedy below the optimum at ₹5,000 (99.998%) | /api/solve at ₹5,000 |
| 1.11% | greedy never further below the optimum without minimums | §10 |
| 98.9% | greedy's worst share of the optimum (₹1,000) | §10 chart |
| 0.06, 0.57 | DP ms at ₹1,000 and ₹10,000 in the benchmark run shown on the slide | assets/perf-budget.jpg |
| 0.09, 132 | integer-program ms at 10 and 160 items in that run | assets/perf-items.jpg |
| 0.003 | greedy ms | §10 |
| 160 | largest catalogue in the scaling chart | §7 benchmark |
| ₹1,415 | Basket 1 (essentials) cost | §5.10 |
| ₹583, ₹585 | Basket 2 spent / money left after Basket 1, at ₹2,000 | §5.10 |
| ₹1,998 | both baskets together at ₹2,000 | §5.10 |
| ₹1,420 | top of the one-basket range | §5.10 |
| 8.3% | single optimum's extra nutrition at ₹2,000 | §5.10 |
| 0.8% | single optimum's extra nutrition at ₹5,000 | §5.10 |
| ₹2,240 | best split across the three apps at ₹2,000 | §10 |
| ₹2,115, ₹1,982, ₹2,397 | Zepto, Instamart, Blinkit totals at ₹2,000 (each short of some items) | §10 |
| ₹1,333, ₹234, ₹673 | best split at ₹2,000: Blinkit, Zepto, Instamart shares (sum ₹2,240) | web app Where to buy (assets/hi-split.png) |
| ₹15 | saving of the exact fee-aware split over the old method | §5.9 |
| ₹99 | free-delivery amount on all three apps | §4 |
| ₹25, ₹30 | delivery fees below ₹99 | §4 |
| ₹6, ₹5, ₹10 | greedy counter-example prices and budget | §5.2 |
| 1,000 | RDA calcium (mg) and vitamin A (µg) | §3 |
| 1,620, 900, 570, 30,000, 2,400 | monthly minimums: protein g, fibre g, iron mg, calcium mg / vitamin A µg, vitamin C mg | §3 |
| 2026 | data year (prices 21–24 Oct 2026) | §4 |
| 2017 | IFCT 2017 nutrient tables | §4 |
| 2020 | ICMR-NIN 2020 RDA | §3 |
| 400001 | Mumbai PIN code for app and JioMart prices | §4 |
| 86 of 90 | app prices read from the apps (2-digit, listed for reference) | §4 |
| 21 | automated test groups (make test) | tests.cpp |
| 13 | bad-input API checks (make api-test) | §9 |
| 50 | ms per shopper solve (integer program only) | §7 |
| 8080 | local port of the live demo (localhost:8080) | README |
| ₹0 | lowest budget in the DP table | §5.3 |
