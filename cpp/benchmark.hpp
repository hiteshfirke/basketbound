// Running-time and quality benchmarks for the report charts.
#pragma once

#include <string>
#include <vector>

#include "basketbound.hpp"

namespace bb {

struct Series {
    std::string id, name;
    std::vector<double> y;
};

struct Benchmark {
    std::vector<double> sizes;  // catalogue sizes for the items chart
    std::vector<Series> ms_by_items;
    std::vector<double> budgets;
    std::vector<Series> ms_by_budget;
    std::vector<double> greedy_pct;  // greedy score as % of the optimum, per budget
};

// Times greedy, DP, branch and bound and the integer program without nutrient minimums
// (so every exact solver finishes): against catalogue size (resampled from items, Rs 3000)
// and against budget (the real items). Each time is the median of three runs.
Benchmark run_benchmark(const std::vector<Item>& items);

}  // namespace bb
