// BasketBound: pick monthly grocery quantities that maximise nutrition within a budget.
//
// Bounded knapsack with optional minimum-nutrient constraints, solved five ways:
// greedy, dynamic programming, meet-in-the-middle, branch and bound, and an exact
// integer program (own simplex + branch and bound). The chosen basket is then priced on
// grocery apps, ride-app style, and split across them with min-cost max-flow.
#pragma once

#include <array>
#include <map>
#include <optional>
#include <set>
#include <string>
#include <vector>

namespace bb {

constexpr int K = 6;  // number of tracked nutrients
constexpr int DAYS = 30;
constexpr long MITM_LIMIT = 200'000;      // max quantity combinations per half
constexpr long BNB_NODE_LIMIT = 20'000'000;  // branch and bound stops proving optimality here
constexpr long IP_NODE_LIMIT = 200'000;      // the integer program stops proving optimality here
constexpr long SPLIT_NODE_LIMIT = 100'000;   // per app subset, in the fee-aware split
constexpr double MITM_PAIR_LIMIT = 1e9;      // max left x right pairs scanned when there are minimums

using Nutrients = std::array<double, K>;
using Qty = std::vector<int>;

extern const std::array<const char*, K> NUTRIENT_KEYS;    // "protein_g", ...
extern const std::array<const char*, K> NUTRIENT_LABELS;  // "Protein", ...
extern const std::array<const char*, K> NUTRIENT_UNITS;   // "g", "mg", ...
extern const Nutrients RDA;  // approximate ICMR-NIN 2020 daily allowance for an adult

struct Item {
    std::string name, unit;
    int price = 0;
    int max_qty = 0;
    Nutrients nutrients{};
    double value = 0;  // weighted share of a month's RDA that one unit provides
};

// Monthly minimum per nutrient; 0 means no minimum.
using Mins = Nutrients;

double item_value(const Nutrients& n, const Nutrients& weights);
Mins monthly_minimums(const Nutrients& pct_of_rda);

// CSV with a header row -> one map per row keyed by column name (quoted fields supported).
std::vector<std::map<std::string, std::string>> read_csv(const std::string& path);

std::vector<Item> load_items(const std::string& csv_path, const Nutrients& weights);

struct Totals {
    long cost = 0;
    double score = 0;
    Nutrients nutrients{};
};
Totals totals(const std::vector<Item>& items, const Qty& qty);
bool meets(const Nutrients& have, const Mins& mins);

struct Stats {
    long nodes = 0;
    bool complete = true;
};

// Unit IV, greedy: the fractional knapsack (optimal when fractions of a unit are allowed, so
// its value bounds every whole-unit basket), and the greedy basket rounded down from it.
// Both ignore mins.
struct FractionalResult {
    double value = 0;
    std::vector<double> x;  // units of each item, possibly fractional
};
FractionalResult fractional_knapsack(const std::vector<Item>& items, int budget);
Qty greedy(const std::vector<Item>& items, int budget);

// Unit III, dynamic programming: bounded knapsack with binary splitting. Ignores mins.
Qty dynamic_programming(const std::vector<Item>& items, int budget);

// Unit II, meet in the middle. Throws std::length_error when a half is too large, or when the
// nutrient-minimum scan would compare more than MITM_PAIR_LIMIT pairs.
std::optional<Qty> meet_in_the_middle(const std::vector<Item>& items, int budget, const Mins& mins);

// Unit IV, backtracking: branch and bound with fractional-knapsack bounds.
std::optional<Qty> branch_and_bound(const std::vector<Item>& items, int budget, const Mins& mins,
                                    Stats* stats = nullptr, long node_limit = BNB_NODE_LIMIT);

// Unit VI, integer linear programming: LP relaxation (simplex) inside branch and bound.
// Stops after node_limit nodes (stats->complete = false); the best basket found so far is then
// returned but is not proven optimal.
std::optional<Qty> integer_program(const std::vector<Item>& items, int budget, const Mins& mins,
                                   Stats* stats = nullptr, long node_limit = IP_NODE_LIMIT);

// Essentials first: the cheapest basket that meets every minimum (the most nutritious one at that
// cost), or nothing if no basket within budget does. stats->complete is false if a node limit hit.
std::optional<Qty> essentials_basket(const std::vector<Item>& items, int budget, const Mins& mins,
                                     Stats* stats = nullptr);

// Then extras: the leftover money buys the most nutrition by `weights` (item scores are recomputed),
// within each item's limit minus `used`. Ignores minimums, which the essentials already meet.
Qty extras_basket(const std::vector<Item>& items, int leftover, const Qty& used, const Nutrients& weights);

// Unit VI, NP-hardness: decides subset sum by reducing it to BasketBound. Returns the
// indices of numbers that sum exactly to target, or nothing if no subset does.
std::optional<std::vector<int>> subset_sum_via_basket(const std::vector<int>& numbers, int target);

// Linear program: maximise c.x subject to rows (A x <= b or >= b) and lo <= x <= hi.
struct LinearProgram {
    std::vector<double> c;
    std::vector<std::vector<double>> a;
    std::vector<double> b;
    std::vector<char> sense;  // '<' for <=, '>' for >=
    std::vector<double> lo, hi;
};
struct LpResult {
    bool feasible = false;
    double value = 0;
    std::vector<double> x;
};
LpResult solve_lp(const LinearProgram& lp);

// --- Comparing grocery apps (like comparing ride fares) ---------------------------------

struct Platform {
    std::string name;
    int delivery_fee = 0;  // rupees, charged when the order is below free_above
    int free_above = 0;    // items cost at which delivery becomes free
    int min_order = 0;     // smallest items cost the app accepts
    int eta_min = 0;       // typical delivery time in minutes
    int max_per_item = 0;  // most units of one item per order (0 = no limit)
    std::string notes;
};

// Every item's price on every app, for our pack size (whole rupees), as loaded from
// data/platforms.csv and data/platform_prices.csv. price[i][p] < 0 means app p does not
// sell item i. source[i][p] is "site", "estimate" or "unavailable".
struct PlatformData {
    std::vector<Platform> platforms;
    std::vector<std::vector<int>> price;
    std::vector<std::vector<std::string>> source;
    std::vector<std::vector<std::string>> listed;  // product and pack as the app lists it
};

// Loads the app data for the given items (in catalogue order). Pack sizes are converted
// with data/prices.csv's grams column. Returns no platforms if the files are missing.
PlatformData load_platforms(const std::string& data_dir, const std::vector<Item>& items);

// One line of the basket to price: the item, how many units, and its price on each app.
struct Want {
    std::string item;
    int units = 0;
    std::vector<int> price;  // per platform, < 0 = not sold there
};

struct Shortfall {
    std::string item;
    int units = 0;  // units that could not be bought
};

// The whole basket bought on one app.
struct PlatformQuote {
    int platform = 0;  // index into the platforms passed in
    long items_cost = 0;
    int fee = 0;       // delivery fee, 0 when items_cost >= free_above
    long total = 0;
    int supplied = 0, wanted = 0;
    bool meets_min_order = true;
    std::vector<Shortfall> missing;
};
PlatformQuote quote_platform(const std::vector<Want>& basket, const std::vector<Platform>& platforms, int p);

// Quotes for every app, cheapest complete basket first (sorted with our merge sort).
std::vector<PlatformQuote> compare_platforms(const std::vector<Want>& basket, const std::vector<Platform>& platforms);

// The cheapest way to buy the basket across several apps.
struct SplitPlan {
    bool found = false;
    std::vector<int> used;                                   // platform indices with an order
    std::map<std::string, std::map<std::string, int>> plan;  // platform -> item -> units
    std::map<std::string, long> subtotal;                    // platform -> items cost
    long items_cost = 0;
    long fees = 0;
    long total = 0;
    int supplied = 0, wanted = 0;
    std::vector<Shortfall> missing;  // units no allowed app can supply
    std::vector<std::string> cut;    // min-cut edges, "from -> to"
    int subsets_tried = 0;
    bool proven = true;  // false if a subset's integer program hit SPLIT_NODE_LIMIT
};

// Unit II + Unit V + Unit VI: tries every non-empty subset of apps (recursive enumeration) as
// the exact set of apps that get an order. For each, a small integer program (our simplex inside
// branch and bound) first buys as many units as possible, then pays the least for items plus
// delivery, with a 0/1 flag per app for clearing its free-delivery threshold and its minimum
// order enforced. Keeps the subset that buys the most units, then the lowest total. The min cut
// of a min-cost max-flow over the chosen apps names the units no assignment can supply.
SplitPlan best_split(const std::vector<Want>& basket, const std::vector<Platform>& platforms);

}  // namespace bb
