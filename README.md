# BasketBound

Constrained basket optimisation for the DAA course project: choose how many units of each grocery item to buy in a month so that nutrition is as high as possible within a budget, per-item limits and minimum daily allowances. All algorithms are written in C++; the web app is plain HTML, CSS and JavaScript.

For a full explanation of the problem, data, every algorithm, the API, the web app, tests and results, read [PROJECT_GUIDE.md](PROJECT_GUIDE.md).

## Run the web app

```bash
cd cpp
make run
```

Open http://localhost:8080. The workflow: set goals, choose items, compare the five algorithms, view any algorithm's basket, compare what the basket costs on Blinkit, Zepto and Instamart (with the cheapest split across them), see running-time charts, and the Syllabus map step, which shows where each of the six DAA units is used and runs the subset-sum reduction live.

Other commands, all from `cpp/`:

| Command | What it does |
| --- | --- |
| `make test` | Checks every exact solver against brute force and against each other |
| `make data` | Rebuilds `data/items.csv` after you edit prices in `data/prices.csv` |
| `make clean` | Removes the build folder |

The build needs only a C++17 compiler; the HTTP and JSON libraries are single headers in `cpp/third_party/`.

## Layout

| Path | What it holds |
| --- | --- |
| `cpp/building_blocks.hpp` | Units I–II, by hand: merge sort, randomized quicksort, binary search, recursive enumeration of combinations |
| `cpp/basketbound.cpp` | Fractional knapsack and greedy (IV), bounded-knapsack DP (III), meet in the middle (II), branch and bound (IV), integer program with simplex + branch and bound (VI), subset-sum reduction (VI), app quotes and the best split across apps by min-cost max-flow with min cut (II, V) |
| `cpp/benchmark.cpp` | Running-time measurements behind the Performance step |
| `cpp/server.cpp` | Web server and JSON API (`/api/catalogue`, `/api/solve`, `/api/benchmark`, `/api/subset-sum`) |
| `cpp/build_items.cpp` | Builds `data/items.csv` from `data/prices.csv` and the IFCT 2017 table |
| `cpp/tests.cpp` | Self-checks |
| `web/` | The web app |
| `data/` | Items, prices with sources, Blinkit / Zepto / Instamart prices and delivery terms, IFCT 2017 nutrient table |
