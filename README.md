# BasketBound

Constrained basket optimisation for the DAA course project: choose how many units of each grocery item to buy in a month so that nutrition is as high as possible within a budget, per-item limits and minimum daily allowances. All algorithms are written in C++; the web app is plain HTML, CSS and JavaScript.

**Team (Division E):** 20 – Hitesh Firke, 68 – Laxmikant Kadam, 73 – Aayush Kore, 75 – Rajat Kumar. **Guide:** Prof. Vijayendra Gaikwad. Vishwakarma Institute of Technology.

For a full explanation of the problem, data, every algorithm, the API, the web app, tests and results, read [PROJECT_GUIDE.md](PROJECT_GUIDE.md).

## Run the web app

```bash
cd cpp
make run
```

Open http://localhost:8080. **Plan groceries** walks a shopper through three screens:
1. **Plan:** a budget, a nutrition priority and the foods to include.
2. **Basket:** the optimal basket, with the nutrients it covers. Or switch to **Essentials + extras**: the cheapest basket that meets every target, then a second basket from the money left, on a priority you choose.
3. **Where to buy:** the cheapest split across Blinkit, Zepto and Instamart, with a shopping list.

**Algorithm lab** holds the DAA side: the five algorithms compared, running-time charts, and the syllabus map with the live subset-sum reduction.

![The Basket screen](docs/screenshots/desktop-basket.jpg)

Other commands, all from `cpp/`:

| Command | What it does |
| --- | --- |
| `make test` | Checks every exact solver against brute force and against each other |
| `make api-test` | Starts the server and checks every API endpoint, including bad input (needs `python3`) |
| `make data` | Rebuilds `data/items.csv` after you edit prices in `data/prices.csv` |
| `make data-check` | Checks the data files against each other (needs `python3`) |
| `make clean` | Removes the build folder |

The build needs only a C++17 compiler; the HTTP and JSON libraries are single headers in `cpp/third_party/`.

## Layout

| Path | What it holds |
| --- | --- |
| `cpp/building_blocks.hpp` | Units I–II, by hand: merge sort, randomized quicksort, binary search, recursive enumeration of combinations |
| `cpp/basketbound.cpp` | Fractional knapsack and greedy (IV), bounded-knapsack DP (III), meet in the middle (II), branch and bound (IV), integer program with simplex + branch and bound (VI), subset-sum reduction (VI), app quotes and the exact best split across apps with delivery fees (II, VI), min cut by min-cost max-flow (V) |
| `cpp/benchmark.cpp` | Running-time measurements behind the Performance step |
| `cpp/server.cpp` | Web server and JSON API (`/api/catalogue`, `/api/solve`, `/api/benchmark`, `/api/subset-sum`) |
| `cpp/build_items.cpp` | Builds `data/items.csv` from `data/prices.csv` and the IFCT 2017 table |
| `cpp/tests.cpp` | Self-checks |
| `tests/` | API smoke test and data checks |
| `web/` | The web app |
| `data/` | Items, prices with sources, Blinkit / Zepto / Instamart prices and delivery terms, IFCT 2017 nutrient table |
