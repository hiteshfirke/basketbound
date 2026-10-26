#include "benchmark.hpp"

#include "building_blocks.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <functional>
#include <random>

namespace bb {

namespace {

using Solver = std::function<void(const std::vector<Item>&, int)>;

const std::vector<std::pair<std::pair<const char*, const char*>, Solver>> SOLVERS{
    {{"greedy", "Greedy"}, [](auto& items, int b) { greedy(items, b); }},
    {{"dp", "Dynamic programming"}, [](auto& items, int b) { dynamic_programming(items, b); }},
    {{"bnb", "Branch and bound"}, [](auto& items, int b) { branch_and_bound(items, b, Mins{}); }},
    {{"ip", "Integer program"}, [](auto& items, int b) { integer_program(items, b, Mins{}); }},
};

double median_ms(const Solver& solve, const std::vector<Item>& items, int budget) {
    std::vector<double> runs;
    for (int r = 0; r < 3; ++r) {
        auto start = std::chrono::steady_clock::now();
        solve(items, budget);
        runs.push_back(std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count());
    }
    merge_sort(runs, [](double a, double b) { return a < b; });
    return runs[1];
}

// A catalogue of n items drawn from the real ones, prices jittered by up to 20%.
std::vector<Item> resample(const std::vector<Item>& items, int n, std::mt19937& rng) {
    std::uniform_int_distribution<size_t> pick(0, items.size() - 1);
    std::uniform_real_distribution<double> jitter(0.8, 1.2);
    std::vector<Item> out;
    for (int j = 0; j < n; ++j) {
        Item it = items[pick(rng)];
        it.name += " #" + std::to_string(j);
        it.price = std::max(5, static_cast<int>(std::lround(it.price * jitter(rng))));
        out.push_back(it);
    }
    return out;
}

}  // namespace

Benchmark run_benchmark(const std::vector<Item>& items) {
    Benchmark b;
    std::mt19937 rng(7);
    b.sizes = {10, 20, 40, 80, 160};
    std::vector<std::vector<Item>> catalogues;
    for (double n : b.sizes) catalogues.push_back(resample(items, static_cast<int>(n), rng));
    for (int budget = 1000; budget <= 10000; budget += 1000) b.budgets.push_back(budget);

    for (auto& [id_name, solve] : SOLVERS) {
        Series by_items{id_name.first, id_name.second, {}}, by_budget{id_name.first, id_name.second, {}};
        for (auto& cat : catalogues) by_items.y.push_back(median_ms(solve, cat, 3000));
        for (double budget : b.budgets) by_budget.y.push_back(median_ms(solve, items, static_cast<int>(budget)));
        b.ms_by_items.push_back(by_items);
        b.ms_by_budget.push_back(by_budget);
    }
    for (double budget : b.budgets) {
        int B = static_cast<int>(budget);
        b.greedy_pct.push_back(100 * totals(items, greedy(items, B)).score / totals(items, dynamic_programming(items, B)).score);
    }
    return b;
}

}  // namespace bb
