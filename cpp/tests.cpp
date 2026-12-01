// Self-checks: every exact solver must match brute force on small random instances.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <random>
#include <stdexcept>

#include <algorithm>

#include "basketbound.hpp"
#include "building_blocks.hpp"

using namespace bb;

static int failures = 0;
#define CHECK(cond)                                                     \
    do {                                                                \
        if (!(cond)) {                                                  \
            std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond); \
            ++failures;                                                 \
        }                                                               \
    } while (0)

static bool near(double a, double b) { return std::fabs(a - b) <= 1e-7 * std::max(1.0, std::fabs(b)); }

static std::vector<Item> random_items(std::mt19937& rng, int n) {
    std::uniform_int_distribution<int> price(5, 60), qty(1, 4);
    std::uniform_real_distribution<double> amount(0, 50);
    std::vector<Item> items;
    for (int i = 0; i < n; ++i) {
        Item it;
        it.name = "item" + std::to_string(i);
        it.price = price(rng);
        it.max_qty = qty(rng);
        for (auto& v : it.nutrients) v = amount(rng);
        it.value = item_value(it.nutrients, {1, 1, 1, 1, 1, 1});
        items.push_back(it);
    }
    return items;
}

// Best score over every quantity vector, or NaN when nothing meets the minimums.
static double brute_force(const std::vector<Item>& items, int budget, const Mins& mins) {
    double best = NAN;
    Qty qty(items.size(), 0);
    std::function<void(size_t)> go = [&](size_t i) {
        if (i == items.size()) {
            auto t = totals(items, qty);
            if (t.cost <= budget && meets(t.nutrients, mins) && (std::isnan(best) || t.score > best)) best = t.score;
            return;
        }
        for (int q = 0; q <= items[i].max_qty; ++q) qty[i] = q, go(i + 1);
        qty[i] = 0;
    };
    go(0);
    return best;
}

static double score_of(const std::vector<Item>& items, const std::optional<Qty>& qty) {
    return qty ? totals(items, *qty).score : NAN;
}

static bool same(double a, double b) { return (std::isnan(a) && std::isnan(b)) || near(a, b); }

static void exact_solvers_match_brute_force() {
    for (int seed = 0; seed < 40; ++seed) {
        std::mt19937 rng(seed);
        auto items = random_items(rng, 6);
        int budget = std::uniform_int_distribution<int>(40, 200)(rng);
        Mins mins{};
        if (seed % 3 == 1) mins[0] = 30;
        if (seed % 3 == 2) mins[0] = 60, mins[5] = 60;

        double expected = brute_force(items, budget, mins);
        CHECK(same(score_of(items, meet_in_the_middle(items, budget, mins)), expected));
        CHECK(same(score_of(items, branch_and_bound(items, budget, mins)), expected));
        CHECK(same(score_of(items, integer_program(items, budget, mins)), expected));
        // DP ignores the minimums, so it must match the unconstrained optimum.
        CHECK(near(totals(items, dynamic_programming(items, budget)).score, brute_force(items, budget, Mins{})));
    }
}

// Too big for brute force: the two exact methods (combinatorial and LP bounds) must agree.
static void exact_solvers_agree_on_larger_instances() {
    for (int seed = 100; seed < 115; ++seed) {
        std::mt19937 rng(seed);
        auto items = random_items(rng, 25);
        int budget = std::uniform_int_distribution<int>(150, 600)(rng);
        Mins mins{};
        if (seed % 2) mins[1] = 150, mins[3] = 150;
        Stats stats;
        double bnb = score_of(items, branch_and_bound(items, budget, mins, &stats));
        CHECK(stats.complete);
        CHECK(same(bnb, score_of(items, integer_program(items, budget, mins))));
    }
}

static void baskets_respect_budget_and_limits() {
    std::mt19937 rng(99);
    auto items = random_items(rng, 8);
    std::vector<Qty> baskets{greedy(items, 150), dynamic_programming(items, 150),
                             *meet_in_the_middle(items, 150, Mins{}), *branch_and_bound(items, 150, Mins{}),
                             *integer_program(items, 150, Mins{})};
    for (auto& qty : baskets) {
        CHECK(totals(items, qty).cost <= 150);
        for (size_t i = 0; i < items.size(); ++i) CHECK(qty[i] >= 0 && qty[i] <= items[i].max_qty);
    }
}

static void greedy_counterexample() {
    // A has the best value per rupee, but B + C together beat it within Rs 10.
    auto make = [](const char* name, int price, double protein) {
        Item it;
        it.name = name;
        it.price = price;
        it.max_qty = 1;
        it.nutrients[0] = protein * 54 * 30;
        it.value = item_value(it.nutrients, {1, 1, 1, 1, 1, 1});
        return it;
    };
    std::vector<Item> items{make("A", 6, 7), make("B", 5, 5), make("C", 5, 5)};
    CHECK(near(totals(items, greedy(items, 10)).score, 7));
    CHECK(near(totals(items, dynamic_programming(items, 10)).score, 10));
}

static void infeasible_minimums_return_nothing() {
    std::mt19937 rng(1);
    auto items = random_items(rng, 5);
    Mins mins{};
    mins[0] = 1e6;
    CHECK(!meet_in_the_middle(items, 50, mins));
    CHECK(!branch_and_bound(items, 50, mins));
    CHECK(!integer_program(items, 50, mins));
}

static void branch_and_bound_node_limit() {
    std::mt19937 rng(3);
    auto items = random_items(rng, 8);
    Stats stats;
    branch_and_bound(items, 200, Mins{}, &stats, 5);
    CHECK(stats.nodes == 5 && !stats.complete);
}

static void meet_in_the_middle_refuses_large_inputs() {
    std::vector<Item> items(30);
    for (auto& it : items) it.price = 1, it.max_qty = 10;
    bool threw = false;
    try {
        meet_in_the_middle(items, 100, Mins{});
    } catch (const std::length_error&) {
        threw = true;
    }
    CHECK(threw);
}

static void integer_program_node_limit() {
    std::mt19937 rng(3);
    auto items = random_items(rng, 8);
    Stats full;
    double best = score_of(items, integer_program(items, 200, Mins{}, &full));
    CHECK(full.complete && full.nodes > 1);
    // One node only solves the root LP, which is fractional here, so the search is cut short.
    Stats one;
    integer_program(items, 200, Mins{}, &one, 1);
    CHECK(one.nodes == 1 && !one.complete);
    // A partial run may return an incumbent: it must be a valid basket, never better than the optimum.
    Stats partial;
    auto qty = integer_program(items, 200, Mins{}, &partial, full.nodes / 2);
    CHECK(!partial.complete);
    if (qty) {
        auto t = totals(items, *qty);
        CHECK(t.cost <= 200 && t.score <= best + 1e-9);
    }
}

static void meet_in_the_middle_refuses_large_constrained_scan() {
    // Each half has 11^5 = 161,051 baskets (under the per-half limit), but checking minimums
    // would compare about 2.6e10 pairs, so it must refuse instead of running for hours.
    std::vector<Item> items(10);
    for (auto& it : items) it.price = 1, it.max_qty = 10, it.nutrients[0] = 1;
    Mins mins{};
    mins[0] = 1;
    bool threw = false;
    try {
        meet_in_the_middle(items, 1000, mins);
    } catch (const std::length_error&) {
        threw = true;
    }
    CHECK(threw);
}

// Essentials: the cheapest basket meeting every minimum, and the most nutritious at that cost.
// Extras: the leftover money, within the limits the essentials left, matches the brute-force best.
static void essentials_then_extras_match_brute_force() {
    for (int seed = 0; seed < 40; ++seed) {
        std::mt19937 rng(500 + seed);
        auto items = random_items(rng, 6);
        int budget = std::uniform_int_distribution<int>(60, 250)(rng);
        Mins mins{};
        mins[0] = 40, mins[2] = seed % 2 ? 50 : 0, mins[5] = 30;

        // Brute force: least cost meeting the minimums, then the best score at that cost.
        long min_cost = -1;
        double best_at_min = 0;
        Qty q(items.size(), 0);
        std::function<void(size_t)> go = [&](size_t i) {
            if (i == items.size()) {
                auto t = totals(items, q);
                if (t.cost > budget || !meets(t.nutrients, mins)) return;
                if (min_cost < 0 || t.cost < min_cost) min_cost = t.cost, best_at_min = t.score;
                else if (t.cost == min_cost && t.score > best_at_min) best_at_min = t.score;
                return;
            }
            for (int k = 0; k <= items[i].max_qty; ++k) q[i] = k, go(i + 1);
            q[i] = 0;
        };
        go(0);

        Stats stats;
        auto essentials = essentials_basket(items, budget, mins, &stats);
        CHECK(stats.complete);
        CHECK(essentials.has_value() == (min_cost >= 0));
        if (!essentials) continue;
        auto e = totals(items, *essentials);
        CHECK(e.cost == min_cost && near(e.score, best_at_min) && meets(e.nutrients, mins));

        // Extras with a different priority must equal brute force over what is left.
        Nutrients w{3, 1, 1, 1, 1, 1};
        int left = budget - static_cast<int>(e.cost);
        Qty extras = extras_basket(items, left, *essentials, w);
        std::vector<Item> rest = items;
        for (size_t i = 0; i < rest.size(); ++i) rest[i].max_qty -= (*essentials)[i], rest[i].value = item_value(rest[i].nutrients, w);
        auto x = totals(rest, extras);
        CHECK(x.cost <= left && near(x.score, brute_force(rest, left, Mins{})));
        for (size_t i = 0; i < items.size(); ++i) CHECK((*essentials)[i] + extras[i] <= items[i].max_qty);
    }
}

static void simplex_known_answer() {
    // max 3x + 2y  s.t.  x + y <= 4,  x + 3y >= 6,  0 <= x <= 3,  y >= 0  ->  x = 3, y = 1, value 11.
    LinearProgram lp{{3, 2}, {{1, 1}, {1, 3}}, {4, 6}, {'<', '>'}, {0, 0}, {3, INFINITY}};
    auto r = solve_lp(lp);
    CHECK(r.feasible && near(r.value, 11) && near(r.x[0], 3) && near(r.x[1], 1));
    lp.b = {1, 6};  // x + y <= 1 and x + 3y >= 6 cannot both hold
    CHECK(!solve_lp(lp).feasible);
}

static Platform app(const char* name, int fee, int free_above, int min_order, int cap) {
    Platform p;
    p.name = name, p.delivery_fee = fee, p.free_above = free_above, p.min_order = min_order, p.max_per_item = cap;
    return p;
}

// Unit V: with no delivery fees, the min-cost max-flow split equals the brute-force best
// assignment (most units bought, then the lowest cost) on small random instances.
static void min_cost_split_matches_brute_force() {
    for (int seed = 0; seed < 40; ++seed) {
        std::mt19937 rng(seed);
        auto num = [&](int lo, int hi) { return std::uniform_int_distribution<int>(lo, hi)(rng); };
        std::vector<Platform> apps;
        for (int p = 0; p < 3; ++p) apps.push_back(app("app", 0, 0, 0, num(0, 3)));
        std::vector<Want> basket;
        for (int w = 0; w < 3; ++w) {
            Want x{"item" + std::to_string(w), num(1, 4), {}};
            for (int p = 0; p < 3; ++p) x.price.push_back(num(0, 4) == 0 ? -1 : num(5, 60));
            basket.push_back(x);
        }

        int best_units = -1;
        long best_cost = 0;
        std::function<void(int, int, long)> go = [&](int w, int units, long cost) {
            if (w == static_cast<int>(basket.size())) {
                if (units > best_units || (units == best_units && cost < best_cost)) best_units = units, best_cost = cost;
                return;
            }
            std::function<void(int, int, int, long)> split = [&](int p, int left, int got, long c) {
                if (p == 3) return go(w + 1, units + got, cost + c);
                int cap = basket[w].price[p] < 0 ? 0 : (apps[p].max_per_item > 0 ? apps[p].max_per_item : left);
                for (int k = 0; k <= std::min(cap, left); ++k)
                    split(p + 1, left - k, got + k, c + static_cast<long>(k) * std::max(basket[w].price[p], 0));
            };
            split(0, basket[w].units, 0, 0);
        };
        go(0, 0, 0);

        auto plan = best_split(basket, apps);
        CHECK(plan.found && plan.supplied == best_units && plan.items_cost == best_cost);
    }
}

static void quotes_apply_fees_min_order_and_limits() {
    std::vector<Platform> apps{app("Cheap", 30, 200, 100, 2)};
    std::vector<Want> basket{{"Dal", 1, {150}}};
    auto q = quote_platform(basket, apps, 0);
    CHECK(q.items_cost == 150 && q.fee == 30 && q.total == 180 && q.meets_min_order);
    basket[0].units = 3;  // only 2 per order allowed: 300, free delivery, 1 unit missing
    q = quote_platform(basket, apps, 0);
    CHECK(q.items_cost == 300 && q.fee == 0 && q.supplied == 2 && q.missing.size() == 1 && q.missing[0].units == 1);
    std::vector<Want> small{{"Salt", 1, {50}}, {"Ghee", 2, {-1}}};
    q = quote_platform(small, apps, 0);
    CHECK(!q.meets_min_order && q.supplied == 1 && q.wanted == 3 && q.missing[0].item == "Ghee");
}

// Each app is cheap for a different item: splitting wins when delivery is cheap and loses
// when every extra app adds a big fee.
static void split_weighs_prices_against_fees() {
    std::vector<Want> basket{{"A", 1, {10, 100}}, {"B", 1, {100, 10}}};
    auto cheap_fees = best_split(basket, {app("X", 20, 0, 0, 0), app("Y", 20, 0, 0, 0)});
    CHECK(cheap_fees.used.size() == 2 && cheap_fees.total == 10 + 10 + 40);
    auto big_fees = best_split(basket, {app("X", 200, 0, 0, 0), app("Y", 200, 0, 0, 0)});
    CHECK(big_fees.used.size() == 1 && big_fees.total == 110 + 200);
    CHECK(big_fees.subsets_tried == 3);  // {X}, {Y}, {X, Y}

    auto ranked = compare_platforms(basket, {app("X", 20, 0, 0, 0), app("Y", 30, 0, 0, 0)});
    CHECK(ranked[0].platform == 0 && ranked[0].total == 130 && ranked[1].total == 140);
}

static void split_reports_items_no_app_sells() {
    std::vector<Want> basket{{"A", 2, {10, 12}}, {"C", 3, {-1, -1}}};
    auto plan = best_split(basket, {app("X", 0, 0, 0, 0), app("Y", 0, 0, 0, 0)});
    CHECK(plan.supplied == 2 && plan.wanted == 5);
    CHECK(plan.missing.size() == 1 && plan.missing[0].item == "C" && plan.missing[0].units == 3);
    // Max-flow min-cut: the only saturated edge out of the source's side is source -> A (2 units).
    CHECK(plan.cut.size() == 1 && plan.cut[0] == "source -> A");
}

// The cheapest items leave Y under its free-delivery threshold; buying A on Y instead costs
// Rs 12 more in items but saves the Rs 30 fee, so the true best total is 112, not 130.
static void split_crosses_free_delivery_threshold() {
    std::vector<Want> basket{{"A", 1, {50, 62}}, {"C", 1, {-1, 40}}, {"D", 1, {10, -1}}};
    auto plan = best_split(basket, {app("X", 0, 0, 0, 0), app("Y", 30, 100, 0, 0)});
    CHECK(plan.found && plan.supplied == 3 && plan.total == 112 && plan.fees == 0);
    CHECK(plan.plan["Y"]["A"] == 1 && plan.subtotal["Y"] == 102);
}

// With random fees, free-delivery thresholds, minimum orders and caps, the split equals the
// brute-force best over every assignment: most units, then the lowest items + delivery total.
static void fee_aware_split_matches_brute_force() {
    for (int seed = 0; seed < 60; ++seed) {
        std::mt19937 rng(100 + seed);
        auto num = [&](int lo, int hi) { return std::uniform_int_distribution<int>(lo, hi)(rng); };
        std::vector<Platform> apps;
        for (int p = 0; p < 3; ++p)
            apps.push_back(app("app", num(0, 40), num(0, 1) ? num(20, 150) : 0, num(0, 2) ? 0 : num(10, 60), num(0, 3)));
        for (int p = 0; p < 3; ++p) apps[p].name = "app" + std::to_string(p);
        std::vector<Want> basket;
        for (int w = 0; w < 3; ++w) {
            Want x{"item" + std::to_string(w), num(1, 3), {}};
            for (int p = 0; p < 3; ++p) x.price.push_back(num(0, 4) == 0 ? -1 : num(5, 60));
            basket.push_back(x);
        }

        int best_units = -1;
        long best_total = 0;
        std::vector<std::vector<int>> take(3, std::vector<int>(3, 0));
        std::function<void(int, int)> go = [&](int w, int p) {
            if (w == 3) {
                int units = 0;
                long total = 0;
                for (int q = 0; q < 3; ++q) {
                    long sub = 0;
                    int got = 0;
                    for (int i = 0; i < 3; ++i) sub += static_cast<long>(take[i][q]) * basket[i].price[q], got += take[i][q];
                    if (!got) continue;
                    if (sub < apps[q].min_order) return;  // this app would refuse the order
                    total += sub + (apps[q].free_above > 0 && sub >= apps[q].free_above ? 0 : apps[q].delivery_fee);
                }
                for (auto& row : take)
                    for (int k : row) units += k;
                if (units > best_units || (units == best_units && total < best_total)) best_units = units, best_total = total;
                return;
            }
            if (p == 3) return go(w + 1, 0);
            int left = basket[w].units;
            for (int q = 0; q < p; ++q) left -= take[w][q];
            int cap = basket[w].price[p] < 0 ? 0 : (apps[p].max_per_item > 0 ? apps[p].max_per_item : left);
            for (int k = 0; k <= std::min(cap, left); ++k) take[w][p] = k, go(w, p + 1);
            take[w][p] = 0;
        };
        go(0, 0);

        auto plan = best_split(basket, apps);
        if (best_units <= 0) {
            CHECK(!plan.found || plan.supplied == 0);
            continue;
        }
        CHECK(plan.found && plan.proven && plan.supplied == best_units && plan.total == best_total);
    }
}

// Units I and II: our sorts and search agree with the standard library.
static void building_blocks_match_standard_library() {
    std::mt19937 rng(5);
    for (int n : {0, 1, 2, 7, 100, 1000}) {
        std::vector<std::pair<int, int>> a;  // (key, original position) to check stability
        std::uniform_int_distribution<int> key(0, 20);
        for (int i = 0; i < n; ++i) a.push_back({key(rng), i});
        auto by_key = [](const std::pair<int, int>& x, const std::pair<int, int>& y) { return x.first < y.first; };

        auto expected = a;
        std::stable_sort(expected.begin(), expected.end(), by_key);
        auto merged = a;
        merge_sort(merged, by_key);
        CHECK(merged == expected);  // same order, ties included: merge sort is stable

        auto quick = a;
        randomized_quicksort(quick, by_key, rng);
        CHECK(std::is_sorted(quick.begin(), quick.end(), by_key));
        CHECK(std::is_permutation(quick.begin(), quick.end(), a.begin()));

        for (int x = -1; x <= 21; ++x) {
            long got = last_at_most(expected, x, [](const std::pair<int, int>& p) { return p.first; });
            long want = std::upper_bound(expected.begin(), expected.end(), std::make_pair(x, n + 1)) - expected.begin() - 1;
            CHECK(got == want);
        }
    }
    int leaves = 0;
    enumerate_choices({2, 3, 1}, [](const std::vector<int>&) { return true; }, [&](const std::vector<int>&) { ++leaves; });
    CHECK(leaves == 3 * 4 * 2);
}

// Unit IV: the fractional knapsack is an upper bound on every whole-unit basket.
static void fractional_knapsack_bounds_whole_baskets() {
    for (int seed = 0; seed < 20; ++seed) {
        std::mt19937 rng(seed);
        auto items = random_items(rng, 7);
        int budget = std::uniform_int_distribution<int>(30, 250)(rng);
        auto frac = fractional_knapsack(items, budget);
        double cost = 0;
        for (size_t i = 0; i < items.size(); ++i) cost += frac.x[i] * items[i].price;
        CHECK(cost <= budget + 1e-9);
        CHECK(frac.value + 1e-9 >= brute_force(items, budget, Mins{}));
        CHECK(frac.value + 1e-9 >= totals(items, greedy(items, budget)).score);
    }
}

// Unit VI: deciding subset sum through the BasketBound reduction matches brute force.
static void subset_sum_reduction_matches_brute_force() {
    for (int seed = 0; seed < 60; ++seed) {
        std::mt19937 rng(seed);
        int n = std::uniform_int_distribution<int>(1, 10)(rng);
        std::vector<int> nums;
        for (int i = 0; i < n; ++i) nums.push_back(std::uniform_int_distribution<int>(1, 40)(rng));
        int target = std::uniform_int_distribution<int>(0, 120)(rng);

        bool exists = false;
        for (int mask = 0; mask < (1 << n) && !exists; ++mask) {
            int sum = 0;
            for (int i = 0; i < n; ++i)
                if (mask >> i & 1) sum += nums[i];
            exists = sum == target;
        }
        auto subset = subset_sum_via_basket(nums, target);
        CHECK(subset.has_value() == exists);
        if (subset) {
            int sum = 0;
            for (int i : *subset) sum += nums[i];
            CHECK(sum == target);
        }
    }
}

static void dataset_loads() {
    auto items = load_items(BASKETBOUND_DATA "/items.csv", {1, 1, 1, 1, 1, 1});
    CHECK(items.size() == 30);
    auto apps = load_platforms(BASKETBOUND_DATA, items);
    CHECK(apps.platforms.size() == 3 && apps.price.size() == items.size());  // 30 items x 3 apps
    for (auto& row : apps.price) CHECK(row.size() == apps.platforms.size());
    // Full catalogue at Rs 3,000 with every nutrient at 100% RDA: B&B and the IP agree.
    auto mins = monthly_minimums({100, 100, 100, 100, 100, 100});
    double ip = score_of(items, integer_program(items, 3000, mins));
    CHECK(near(score_of(items, branch_and_bound(items, 3000, mins)), ip));
}

int main() {
    exact_solvers_match_brute_force();
    exact_solvers_agree_on_larger_instances();
    baskets_respect_budget_and_limits();
    greedy_counterexample();
    infeasible_minimums_return_nothing();
    branch_and_bound_node_limit();
    meet_in_the_middle_refuses_large_inputs();
    integer_program_node_limit();
    meet_in_the_middle_refuses_large_constrained_scan();
    essentials_then_extras_match_brute_force();
    simplex_known_answer();
    min_cost_split_matches_brute_force();
    quotes_apply_fees_min_order_and_limits();
    split_weighs_prices_against_fees();
    split_reports_items_no_app_sells();
    split_crosses_free_delivery_threshold();
    fee_aware_split_matches_brute_force();
    building_blocks_match_standard_library();
    fractional_knapsack_bounds_whole_baskets();
    subset_sum_reduction_matches_brute_force();
    dataset_loads();
    if (failures) {
        std::printf("%d check(s) failed\n", failures);
        return 1;
    }
    std::printf("all checks passed\n");
    return 0;
}
