#include "basketbound.hpp"

#include "building_blocks.hpp"

#include <algorithm>
#include <cmath>
#include <deque>
#include <fstream>
#include <functional>
#include <limits>
#include <numeric>
#include <sstream>
#include <stdexcept>

namespace bb {

const std::array<const char*, K> NUTRIENT_KEYS{"protein_g", "fibre_g",  "iron_mg",
                                               "calcium_mg", "vit_a_ug", "vit_c_mg"};
const std::array<const char*, K> NUTRIENT_LABELS{"Protein", "Fibre",     "Iron",
                                                 "Calcium", "Vitamin A", "Vitamin C"};
const std::array<const char*, K> NUTRIENT_UNITS{"g", "g", "mg", "mg", "µg", "mg"};
const Nutrients RDA{54, 30, 19, 1000, 1000, 80};

namespace {

constexpr double EPS = 1e-9;
constexpr double INF = std::numeric_limits<double>::infinity();

std::string trim(const std::string& s) {
    auto start = s.find_first_not_of(" \t\r\n");
    auto end = s.find_last_not_of(" \t\r\n");
    return start == std::string::npos ? "" : s.substr(start, end - start + 1);
}

// One CSV record: commas split fields, "quoted fields" may hold commas, "" is a literal quote.
std::vector<std::string> csv_fields(const std::string& line) {
    std::vector<std::string> fields(1);
    bool quoted = false;
    for (size_t i = 0; i < line.size(); ++i) {
        char ch = line[i];
        if (quoted) {
            if (ch == '"' && i + 1 < line.size() && line[i + 1] == '"') fields.back() += '"', ++i;
            else if (ch == '"') quoted = false;
            else fields.back() += ch;
        } else if (ch == '"') {
            quoted = true;
        } else if (ch == ',') {
            fields.emplace_back();
        } else if (ch != '\r') {
            fields.back() += ch;
        }
    }
    for (auto& f : fields) f = trim(f);
    return fields;
}

}  // namespace

std::vector<std::map<std::string, std::string>> read_csv(const std::string& path) {
    std::ifstream in(path);
    if (!in) throw std::runtime_error("cannot open " + path);
    std::string line;
    std::getline(in, line);
    auto header = csv_fields(line);
    std::vector<std::map<std::string, std::string>> rows;
    while (std::getline(in, line)) {
        if (trim(line).empty()) continue;
        auto cells = csv_fields(line);
        if (cells.size() != header.size()) throw std::runtime_error("bad row in " + path + ": " + line.substr(0, 80));
        std::map<std::string, std::string> row;
        for (size_t c = 0; c < header.size(); ++c) row[header[c]] = cells[c];
        rows.push_back(std::move(row));
    }
    return rows;
}

namespace {

// Item indices sorted by key(item) / price, highest first, with our own merge sort (stable,
// Θ(n log n)), so items with equal density keep their catalogue order.
std::vector<int> by_density(const std::vector<Item>& items, const std::function<double(const Item&)>& key) {
    std::vector<int> order(items.size());
    std::iota(order.begin(), order.end(), 0);
    merge_sort(order, [&](int a, int b) { return key(items[a]) / items[a].price > key(items[b]) / items[b].price; });
    return order;
}

std::vector<int> constrained(const Mins& mins) {
    std::vector<int> keys;
    for (int k = 0; k < K; ++k)
        if (mins[k] > 0) keys.push_back(k);
    return keys;
}

}  // namespace

double item_value(const Nutrients& n, const Nutrients& weights) {
    double v = 0;
    for (int k = 0; k < K; ++k) v += weights[k] * n[k] / (RDA[k] * DAYS);
    return v;
}

Mins monthly_minimums(const Nutrients& pct_of_rda) {
    Mins m{};
    for (int k = 0; k < K; ++k) m[k] = pct_of_rda[k] > 0 ? RDA[k] * DAYS * pct_of_rda[k] / 100 : 0;
    return m;
}

std::vector<Item> load_items(const std::string& csv_path, const Nutrients& weights) {
    std::vector<Item> items;
    for (auto& row : read_csv(csv_path)) {
        Item it;
        it.name = row.at("name");
        it.unit = row.at("unit");
        it.price = std::stoi(row.at("price"));
        it.max_qty = std::stoi(row.at("max_qty"));
        for (int k = 0; k < K; ++k) it.nutrients[k] = std::stod(row.at(NUTRIENT_KEYS[k]));
        it.value = item_value(it.nutrients, weights);
        items.push_back(it);
    }
    return items;
}

Totals totals(const std::vector<Item>& items, const Qty& qty) {
    Totals t;
    for (size_t i = 0; i < items.size(); ++i) {
        t.cost += static_cast<long>(items[i].price) * qty[i];
        t.score += items[i].value * qty[i];
        for (int k = 0; k < K; ++k) t.nutrients[k] += items[i].nutrients[k] * qty[i];
    }
    return t;
}

bool meets(const Nutrients& have, const Mins& mins) {
    for (int k = 0; k < K; ++k)
        if (mins[k] > 0 && have[k] < mins[k] - EPS) return false;
    return true;
}

// --- Unit IV: greedy (fractional knapsack) ----------------------------------------------

// Take items in order of score per rupee; the last one that does not fit whole is taken
// fractionally. Exchange argument: swapping any rupee from a lower-density item to a
// higher-density one never lowers the score, so this is optimal when fractions are allowed.
// That makes its value an upper bound on every whole-unit basket (without minimums).
FractionalResult fractional_knapsack(const std::vector<Item>& items, int budget) {
    FractionalResult r;
    r.x.assign(items.size(), 0.0);
    double left = budget;
    for (int i : by_density(items, [](const Item& it) { return it.value; })) {
        if (left <= 0) break;
        double take = std::min<double>(items[i].max_qty, left / items[i].price);
        r.x[i] = take;
        r.value += take * items[i].value;
        left -= take * items[i].price;
    }
    return r;
}

// The greedy basket: the fractional knapsack's choices rounded down to whole units, with
// any money freed by rounding spent on later items in the same density order.
Qty greedy(const std::vector<Item>& items, int budget) {
    Qty qty(items.size(), 0);
    long left = budget;
    for (int i : by_density(items, [](const Item& it) { return it.value; })) {
        qty[i] = static_cast<int>(std::min<long>(items[i].max_qty, left / items[i].price));
        left -= static_cast<long>(qty[i]) * items[i].price;
    }
    return qty;
}

// --- Unit III: dynamic programming -----------------------------------------------------

// Each item with limit q becomes 0/1 bundles of 1, 2, 4, ... units, so any count 0..q is
// reachable. Recurrence over bundles j = 1..m (cost c_j, score v_j):
//     best_j[b] = max(best_{j-1}[b], best_{j-1}[b - c_j] + v_j)   for b >= c_j
// best[b] = best score spending at most b rupees; took[j][b] records whether bundle j
// improved best[b], which lets us walk back and rebuild the basket. Θ(B · m) time with
// m = Σ ⌈log₂(qᵢ + 1)⌉: pseudo-polynomial, because B is a number, not an input length.
Qty dynamic_programming(const std::vector<Item>& items, int budget) {
    std::vector<std::pair<int, int>> bundles;  // (item, units)
    for (size_t i = 0; i < items.size(); ++i)
        for (int size = 1, left = items[i].max_qty; left > 0; left -= size, size *= 2)
            bundles.emplace_back(static_cast<int>(i), std::min(size, left));

    std::vector<double> best(budget + 1, 0.0);
    std::vector<std::vector<unsigned char>> took;
    took.reserve(bundles.size());
    for (auto [i, count] : bundles) {
        int cost = items[i].price * count;
        double value = items[i].value * count;
        std::vector<unsigned char> row(budget + 1, 0);
        for (int b = budget; b >= cost; --b) {  // descending: each bundle used at most once
            if (best[b - cost] + value > best[b]) {
                best[b] = best[b - cost] + value;
                row[b] = 1;
            }
        }
        took.push_back(std::move(row));
    }

    Qty qty(items.size(), 0);
    int b = budget;
    for (size_t j = bundles.size(); j-- > 0;) {
        if (took[j][b]) {
            auto [i, count] = bundles[j];
            qty[i] += count;
            b -= items[i].price * count;
        }
    }
    return qty;
}

// --- Unit II: divide and conquer (meet in the middle) -----------------------------------

namespace {

struct Combo {
    long cost;
    double value;
    std::vector<double> sums;  // totals of the constrained nutrients
    Qty qty;
};

// Every affordable quantity vector over items [from, to), listed by recursive enumeration.
std::vector<Combo> enumerate(const std::vector<Item>& items, size_t from, size_t to, int budget,
                             const std::vector<int>& keys) {
    std::vector<int> limit;
    for (size_t i = from; i < to; ++i) limit.push_back(items[i].max_qty);
    auto cost_of = [&](const std::vector<int>& q) {
        long c = 0;
        for (size_t j = 0; j < q.size(); ++j) c += static_cast<long>(q[j]) * items[from + j].price;
        return c;
    };
    std::vector<Combo> combos;
    enumerate_choices(
        limit, [&](const std::vector<int>& prefix) { return cost_of(prefix) <= budget; },
        [&](const std::vector<int>& q) {
            Combo c{cost_of(q), 0.0, std::vector<double>(keys.size(), 0.0), q};
            for (size_t j = 0; j < q.size(); ++j) {
                c.value += q[j] * items[from + j].value;
                for (size_t s = 0; s < keys.size(); ++s) c.sums[s] += q[j] * items[from + j].nutrients[keys[s]];
            }
            combos.push_back(std::move(c));
        });
    return combos;
}

}  // namespace

std::optional<Qty> meet_in_the_middle(const std::vector<Item>& items, int budget, const Mins& mins) {
    size_t half = items.size() / 2;
    for (auto [from, to] : std::initializer_list<std::pair<size_t, size_t>>{{0, half}, {half, items.size()}}) {
        double size = 1;
        for (size_t i = from; i < to; ++i) size *= items[i].max_qty + 1;
        if (size > MITM_LIMIT) {
            std::ostringstream msg;
            msg.precision(3);
            msg << size << " combinations in one half (limit " << MITM_LIMIT << ")";
            throw std::length_error(msg.str());
        }
    }

    auto keys = constrained(mins);
    auto left = enumerate(items, 0, half, budget, keys);
    auto right = enumerate(items, half, items.size(), budget, keys);
    std::mt19937 rng(2026);  // fixed seed: same pivots, same answer, every run
    randomized_quicksort(right, [](const Combo& a, const Combo& b) { return a.cost < b.cost; }, rng);

    const Combo* best_l = nullptr;
    const Combo* best_r = nullptr;
    double best = -INF;
    if (keys.empty()) {
        // Prefix maximum over cost-sorted right half, then binary search the leftover budget.
        std::vector<const Combo*> prefix;
        for (auto& r : right) prefix.push_back(prefix.empty() || r.value > prefix.back()->value ? &r : prefix.back());
        for (auto& l : left) {
            long j = last_at_most(right, static_cast<double>(budget - l.cost), [](const Combo& c) { return static_cast<double>(c.cost); });
            const Combo* r = prefix[j];  // the cost-0 combo always exists, so j >= 0
            if (l.value + r->value > best) best = l.value + r->value, best_l = &l, best_r = r;
        }
    } else {
        // O(|L| * |R|) scan for the nutrient floors; fine for ~10 items.
        double pairs = static_cast<double>(left.size()) * static_cast<double>(right.size());
        if (pairs > MITM_PAIR_LIMIT) {
            std::ostringstream msg;
            msg.precision(3);
            msg << pairs << " basket pairs to check against the minimums (limit " << MITM_PAIR_LIMIT << ")";
            throw std::length_error(msg.str());
        }
        for (auto& l : left) {
            for (auto& r : right) {
                if (l.cost + r.cost > budget) break;
                if (l.value + r.value <= best) continue;
                bool ok = true;
                for (size_t s = 0; s < keys.size() && ok; ++s)
                    ok = l.sums[s] + r.sums[s] >= mins[keys[s]] - EPS;
                if (ok) best = l.value + r.value, best_l = &l, best_r = &r;
            }
        }
    }
    if (!best_l) return std::nullopt;
    Qty qty = best_l->qty;
    qty.insert(qty.end(), best_r->qty.begin(), best_r->qty.end());
    return qty;
}

// --- Unit IV: backtracking (branch and bound) -------------------------------------------

// Depth-first search over quantities, items ordered by value density. A branch is cut when
// a fractional fill of the remaining items cannot beat the best basket so far, or cannot
// reach some nutrient minimum. Stops after node_limit nodes (stats->complete = false).
std::optional<Qty> branch_and_bound(const std::vector<Item>& items, int budget, const Mins& mins,
                                    Stats* stats, long node_limit) {
    auto order = by_density(items, [](const Item& it) { return it.value; });
    std::vector<Item> its;
    for (int i : order) its.push_back(items[i]);
    const int n = static_cast<int>(its.size());
    auto keys = constrained(mins);

    std::vector<int> value_order(n);
    std::iota(value_order.begin(), value_order.end(), 0);
    std::vector<std::vector<int>> nutrient_orders;
    for (int k : keys) nutrient_orders.push_back(by_density(its, [k](const Item& it) { return it.nutrients[k]; }));

    // Fractional knapsack over items k.. with `left` rupees, maximising key.
    auto fractional = [&](int k, double left, const std::vector<int>& ord, const std::function<double(const Item&)>& key) {
        double total = 0;
        for (int j : ord) {
            if (j < k) continue;
            double take = std::min<double>(its[j].max_qty, left / its[j].price);
            total += take * key(its[j]);
            left -= take * its[j].price;
            if (left <= 0) break;
        }
        return total;
    };

    double best_val = -1;
    std::optional<Qty> best_qty;
    long nodes = 0;
    Qty qty(n, 0);
    std::vector<double> have(keys.size(), 0.0);

    std::function<void(int, long, double)> visit = [&](int k, long left, double val) {
        if (++nodes > node_limit) return;
        if (k == n) {
            bool ok = true;
            for (size_t s = 0; s < keys.size() && ok; ++s) ok = have[s] >= mins[keys[s]] - EPS;
            if (ok && val > best_val) best_val = val, best_qty = qty;
            return;
        }
        if (val + fractional(k, left, value_order, [](const Item& it) { return it.value; }) <= best_val) return;
        for (size_t s = 0; s < keys.size(); ++s) {
            int key = keys[s];
            double reach = fractional(k, left, nutrient_orders[s], [key](const Item& it) { return it.nutrients[key]; });
            if (have[s] + reach < mins[key] - EPS) return;
        }
        const Item& it = its[k];
        for (int q = static_cast<int>(std::min<long>(it.max_qty, left / it.price)); q >= 0; --q) {
            qty[k] = q;
            for (size_t s = 0; s < keys.size(); ++s) have[s] += q * it.nutrients[keys[s]];
            visit(k + 1, left - static_cast<long>(q) * it.price, val + q * it.value);
            for (size_t s = 0; s < keys.size(); ++s) have[s] -= q * it.nutrients[keys[s]];
        }
        qty[k] = 0;
    };
    visit(0, budget, 0.0);

    if (stats) {
        stats->nodes = std::min(nodes, node_limit);
        stats->complete = nodes <= node_limit;
    }
    if (!best_qty) return std::nullopt;
    Qty result(items.size(), 0);
    for (int pos = 0; pos < n; ++pos) result[order[pos]] = (*best_qty)[pos];
    return result;
}

// --- Linear programming: bounded-variable two-phase simplex -----------------------------

// Variables are shifted to y = x - lo, so 0 <= y <= u with u = hi - lo. Bounds are handled
// implicitly: a non-basic variable sits at 0 or at u, and the ratio test also stops when the
// entering variable reaches its own bound (a "bound flip"). So the tableau only has one row
// per real constraint, not one per variable bound. Dantzig's rule picks the entering column;
// after a run of degenerate pivots it switches to Bland's rule, which cannot cycle.
LpResult solve_lp(const LinearProgram& lp) {
    const int n = static_cast<int>(lp.c.size());
    for (int j = 0; j < n; ++j)
        if (lp.hi[j] < lp.lo[j] - EPS) return {};

    // Rows with b >= 0: "<=" rows get a slack (+1), ">=" rows a surplus (-1) and an artificial (+1).
    const int m = static_cast<int>(lp.a.size());
    std::vector<std::vector<double>> rows(m);
    std::vector<double> rhs(m);
    std::vector<char> sense(lp.sense);
    int artificials = 0;
    for (int i = 0; i < m; ++i) {
        rows[i] = lp.a[i];
        rhs[i] = lp.b[i];
        for (int j = 0; j < n; ++j) rhs[i] -= lp.a[i][j] * lp.lo[j];
        if (rhs[i] < 0) {
            for (auto& v : rows[i]) v = -v;
            rhs[i] = -rhs[i];
            sense[i] = sense[i] == '<' ? '>' : '<';
        }
        if (sense[i] == '>') ++artificials;
    }

    const int cols = n + m + artificials;  // structural, slack/surplus, artificial
    std::vector<std::vector<double>> t(m, std::vector<double>(cols, 0.0));  // B^-1 A
    std::vector<double> upper(cols, INF), xb(rhs);
    std::vector<int> basis(m);
    std::vector<char> at_upper(cols, 0), is_basic(cols, 0);
    for (int j = 0; j < n; ++j) upper[j] = lp.hi[j] - lp.lo[j];
    for (int i = 0, art = n + m; i < m; ++i) {
        std::copy(rows[i].begin(), rows[i].end(), t[i].begin());
        if (sense[i] == '<') {
            t[i][n + i] = 1;
            basis[i] = n + i;
        } else {
            t[i][n + i] = -1;
            t[i][art] = 1;
            basis[i] = art++;
        }
        is_basic[basis[i]] = 1;
    }

    auto pivot = [&](int r, int c) {
        double p = t[r][c];
        for (auto& v : t[r]) v /= p;
        for (int i = 0; i < m; ++i) {
            double f = t[i][c];
            if (i == r || std::fabs(f) < 1e-12) continue;
            for (int j = 0; j < cols; ++j) t[i][j] -= f * t[r][j];
        }
        is_basic[basis[r]] = 0;
        is_basic[c] = 1;
        basis[r] = c;
    };

    // Maximise obj. Returns false if unbounded.
    auto run = [&](const std::vector<double>& obj) {
        int degenerate = 0;
        for (int iter = 0; iter < 50000; ++iter) {
            bool bland = degenerate > 2 * (m + 1);
            int enter = -1;
            double best = 0, dir = 0;
            for (int j = 0; j < cols; ++j) {
                if (is_basic[j] || upper[j] <= EPS) continue;  // fixed variables never move
                double d = obj[j];
                for (int i = 0; i < m; ++i) d -= obj[basis[i]] * t[i][j];
                double gain = at_upper[j] ? -d : d;  // at upper bound it can only decrease
                if (gain > 1e-9 && (enter < 0 || (!bland && gain > best))) {
                    enter = j, best = gain, dir = at_upper[j] ? -1 : 1;
                    if (bland) break;
                }
            }
            if (enter < 0) return true;

            // How far can the entering variable move? Its own bound, or a basic variable's.
            double step = upper[enter];
            int leave = -1;
            bool leave_to_upper = false;
            for (int i = 0; i < m; ++i) {
                double delta = -dir * t[i][enter];  // change of xb[i] per unit step
                double limit = INF;
                bool to_upper = false;
                if (delta < -1e-12) limit = xb[i] / -delta;
                else if (delta > 1e-12 && !std::isinf(upper[basis[i]])) limit = (upper[basis[i]] - xb[i]) / delta, to_upper = true;
                if (limit < step - 1e-12 || (leave >= 0 && std::fabs(limit - step) <= 1e-12 && basis[i] < basis[leave])) {
                    step = limit, leave = i, leave_to_upper = to_upper;
                }
            }
            if (std::isinf(step)) return false;
            degenerate = step < 1e-12 ? degenerate + 1 : 0;

            for (int i = 0; i < m; ++i) xb[i] += -dir * t[i][enter] * step;
            if (leave < 0) {  // bound flip: the entering variable jumps to its other bound
                at_upper[enter] = !at_upper[enter];
                continue;
            }
            double entering_value = at_upper[enter] ? upper[enter] - step : step;
            int leaving = basis[leave];
            at_upper[leaving] = leave_to_upper;
            at_upper[enter] = 0;
            pivot(leave, enter);
            xb[leave] = entering_value;
        }
        throw std::runtime_error("simplex did not converge");
    };

    if (artificials > 0) {
        std::vector<double> phase1(cols, 0.0);
        std::fill(phase1.begin() + n + m, phase1.end(), -1.0);
        run(phase1);
        double infeasibility = 0;
        for (int i = 0; i < m; ++i)
            if (basis[i] >= n + m) infeasibility += xb[i];
        if (infeasibility > 1e-7) return {};
        for (int j = n + m; j < cols; ++j) upper[j] = 0;  // artificials stay at zero from now on
    }

    std::vector<double> phase2(cols, 0.0);
    std::copy(lp.c.begin(), lp.c.end(), phase2.begin());
    LpResult res;
    res.feasible = true;
    bool bounded = run(phase2);
    std::vector<double> y(cols, 0.0);
    for (int j = 0; j < cols; ++j)
        if (at_upper[j]) y[j] = upper[j];
    for (int i = 0; i < m; ++i) y[basis[i]] = xb[i];
    res.x.resize(n);
    for (int j = 0; j < n; ++j) res.x[j] = lp.lo[j] + y[j];
    res.value = bounded ? std::inner_product(lp.c.begin(), lp.c.end(), res.x.begin(), 0.0) : INF;
    return res;
}

// --- Unit VI: integer program (LP-based branch and bound) --------------------------------

// Solve the LP relaxation; if some x_i is fractional, branch into x_i <= floor and
// x_i >= ceil. The LP value bounds every basket below a node, so weak nodes are cut.
std::optional<Qty> integer_program(const std::vector<Item>& items, int budget, const Mins& mins,
                                   Stats* stats, long node_limit) {
    const int n = static_cast<int>(items.size());
    LinearProgram lp;
    lp.lo.assign(n, 0.0);
    for (auto& it : items) {
        lp.c.push_back(it.value);
        lp.hi.push_back(it.max_qty);
    }
    // Rows are scaled so their right-hand side is 1, which keeps the tableau well conditioned.
    std::vector<double> cost_row;
    for (auto& it : items) cost_row.push_back(static_cast<double>(it.price) / std::max(budget, 1));
    lp.a.push_back(cost_row);
    lp.b.push_back(budget > 0 ? 1.0 : 0.0);
    lp.sense.push_back('<');
    for (int k : constrained(mins)) {
        std::vector<double> row;
        for (auto& it : items) row.push_back(it.nutrients[k] / mins[k]);
        lp.a.push_back(row);
        lp.b.push_back(1.0);
        lp.sense.push_back('>');
    }

    double best = -INF;
    std::optional<Qty> best_qty;
    long nodes = 0;
    bool stopped = false;
    std::function<void(std::vector<double>&, std::vector<double>&)> node = [&](std::vector<double>& lo,
                                                                               std::vector<double>& hi) {
        if (nodes >= node_limit) {
            stopped = true;
            return;
        }
        ++nodes;
        LinearProgram sub = lp;
        sub.lo = lo;
        sub.hi = hi;
        LpResult r = solve_lp(sub);
        if (!r.feasible || r.value <= best + 1e-9) return;
        int branch = -1;
        double most = 1e-6;
        for (int j = 0; j < n; ++j) {
            double frac = std::fabs(r.x[j] - std::round(r.x[j]));
            if (frac > most) most = frac, branch = j;
        }
        if (branch < 0) {
            Qty qty(n);
            for (int j = 0; j < n; ++j) qty[j] = static_cast<int>(std::lround(r.x[j]));
            auto t = totals(items, qty);
            if (t.cost <= budget && meets(t.nutrients, mins) && t.score > best) best = t.score, best_qty = qty;
            return;
        }
        double down = std::floor(r.x[branch]), up = down + 1;
        double old_lo = lo[branch], old_hi = hi[branch];
        lo[branch] = up;  // explore the rounded-up side first: it tends to find good baskets fast
        node(lo, hi);
        lo[branch] = old_lo;
        hi[branch] = down;
        node(lo, hi);
        hi[branch] = old_hi;
    };
    auto lo = lp.lo, hi = lp.hi;
    node(lo, hi);

    if (stats) {
        stats->nodes = nodes;
        stats->complete = !stopped;
    }
    return best_qty;
}

// --- Unit VI: NP-hardness by reduction from subset sum ----------------------------------

// Subset sum (NP-complete): given positive integers w₁..wₙ and a target T, does some subset
// sum to exactly T? Reduction in O(n): item i costs wᵢ rupees, scores wᵢ, at most 1 unit;
// budget T; no minimums. Every basket's score equals its cost, which is at most T, so the
// best basket scores exactly T if and only if some subset sums to T. A polynomial-time
// BasketBound solver would therefore decide subset sum, so BasketBound is NP-hard. The DP
// used here runs in Θ(n · T): polynomial in T's value but exponential in its bit length.
std::optional<std::vector<int>> subset_sum_via_basket(const std::vector<int>& numbers, int target) {
    std::vector<Item> items;
    for (int w : numbers) {
        Item it;
        it.name = std::to_string(w);
        it.price = w;
        it.max_qty = 1;
        it.value = w;
        items.push_back(it);
    }
    Qty qty = dynamic_programming(items, target);
    if (totals(items, qty).cost != target) return std::nullopt;
    std::vector<int> chosen;
    for (size_t i = 0; i < qty.size(); ++i)
        if (qty[i]) chosen.push_back(static_cast<int>(i));
    return chosen;
}


// --- Comparing grocery apps ---------------------------------------------------------------

PlatformData load_platforms(const std::string& data_dir, const std::vector<Item>& items) {
    PlatformData d;
    if (!std::ifstream(data_dir + "/platforms.csv") || !std::ifstream(data_dir + "/platform_prices.csv")) return d;

    std::map<std::string, int> platform_index;
    for (auto& row : read_csv(data_dir + "/platforms.csv")) {
        Platform p;
        p.name = row.at("platform");
        p.delivery_fee = std::stoi(row.at("delivery_fee"));
        p.free_above = std::stoi(row.at("free_above"));
        p.min_order = std::stoi(row.at("min_order"));
        p.eta_min = std::stoi(row.at("eta_min"));
        p.max_per_item = std::stoi(row.at("max_per_item"));
        p.notes = row.count("notes") ? row.at("notes") : "";
        platform_index[p.name] = static_cast<int>(d.platforms.size());
        d.platforms.push_back(p);
    }

    std::map<std::string, double> our_grams;  // pack weight of our unit, to convert app packs
    for (auto& row : read_csv(data_dir + "/prices.csv")) our_grams[row.at("name")] = std::stod(row.at("grams"));
    std::map<std::string, int> item_index;
    for (size_t i = 0; i < items.size(); ++i) item_index[items[i].name] = static_cast<int>(i);

    const size_t P = d.platforms.size();
    d.price.assign(items.size(), std::vector<int>(P, -1));
    d.source.assign(items.size(), std::vector<std::string>(P, "unavailable"));
    d.listed.assign(items.size(), std::vector<std::string>(P, ""));
    for (auto& row : read_csv(data_dir + "/platform_prices.csv")) {
        auto i = item_index.find(row.at("item"));
        auto p = platform_index.find(row.at("platform"));
        if (i == item_index.end() || p == platform_index.end()) continue;
        const std::string& source = row.at("source");
        d.source[i->second][p->second] = source;
        if (source == "unavailable" || row.at("listed_price").empty()) continue;
        double listed_grams = std::stod(row.at("grams"));
        double ours = our_grams.count(row.at("item")) ? our_grams.at(row.at("item")) : listed_grams;
        d.price[i->second][p->second] = static_cast<int>(std::lround(std::stod(row.at("listed_price")) * ours / listed_grams));
        d.listed[i->second][p->second] = row.at("listed_product") + " (" + row.at("listed_pack") + ")";
    }
    return d;
}

namespace {

int delivery_fee(const Platform& p, long items_cost) {
    return p.free_above > 0 && items_cost >= p.free_above ? 0 : p.delivery_fee;
}

int unit_cap(const Platform& p, int units) { return p.max_per_item > 0 ? std::min(units, p.max_per_item) : units; }

}  // namespace

PlatformQuote quote_platform(const std::vector<Want>& basket, const std::vector<Platform>& platforms, int p) {
    const Platform& pl = platforms[p];
    PlatformQuote q;
    q.platform = p;
    for (auto& w : basket) {
        q.wanted += w.units;
        int can = w.price[p] < 0 ? 0 : unit_cap(pl, w.units);
        q.supplied += can;
        q.items_cost += static_cast<long>(can) * std::max(w.price[p], 0);
        if (can < w.units) q.missing.push_back({w.item, w.units - can});
    }
    q.fee = delivery_fee(pl, q.items_cost);
    q.total = q.items_cost + q.fee;
    q.meets_min_order = q.items_cost >= pl.min_order;
    return q;
}

std::vector<PlatformQuote> compare_platforms(const std::vector<Want>& basket, const std::vector<Platform>& platforms) {
    std::vector<PlatformQuote> quotes;
    for (size_t p = 0; p < platforms.size(); ++p) quotes.push_back(quote_platform(basket, platforms, static_cast<int>(p)));
    // Complete baskets first, then the cheapest: like a ride app listing fares lowest first.
    merge_sort(quotes, [](const PlatformQuote& a, const PlatformQuote& b) {
        if (a.supplied != b.supplied) return a.supplied > b.supplied;
        if (a.meets_min_order != b.meets_min_order) return a.meets_min_order;
        return a.total < b.total;
    });
    return quotes;
}

// --- Unit V: min-cost max-flow ------------------------------------------------------------

namespace {

// Residual graph in adjacency lists. Every edge has a paired reverse edge with capacity 0
// and the negated cost, so flow can later be undone.
struct FlowGraph {
    struct Edge {
        int to, cap;
        long cost;
        int rev;
        bool forward;
    };
    std::vector<std::vector<Edge>> g;

    explicit FlowGraph(int n) : g(n) {}

    // Returns the edge's position in g[u], to read its flow afterwards.
    int add(int u, int v, int cap, long cost) {
        g[u].push_back({v, cap, cost, static_cast<int>(g[v].size()), true});
        g[v].push_back({u, 0, -cost, static_cast<int>(g[u].size()) - 1, false});
        return static_cast<int>(g[u].size()) - 1;
    }

    int flow_on(int u, int idx) const {
        const Edge& e = g[u][idx];
        return g[e.to][e.rev].cap;  // the reverse edge's capacity is the flow sent
    }

    // Successive shortest paths: repeatedly find the cheapest augmenting path from s to t
    // and push as much as it allows. Paths are found with Bellman-Ford, a dynamic-programming
    // relaxation that copes with the negative costs on reverse edges. Each search is
    // O(V · E); each augmentation adds at least one unit, so at most (units wanted) searches.
    std::pair<int, long> min_cost_max_flow(int s, int t) {
        const int n = static_cast<int>(g.size());
        const long unreached = std::numeric_limits<long>::max() / 4;
        int flow = 0;
        long cost = 0;
        while (true) {
            std::vector<long> dist(n, unreached);
            std::vector<int> prev_node(n, -1), prev_edge(n, -1);
            dist[s] = 0;
            for (int round = 0; round < n - 1; ++round) {
                bool changed = false;
                for (int u = 0; u < n; ++u) {
                    if (dist[u] == unreached) continue;
                    for (int k = 0; k < static_cast<int>(g[u].size()); ++k) {
                        const Edge& e = g[u][k];
                        if (e.cap > 0 && dist[u] + e.cost < dist[e.to]) {
                            dist[e.to] = dist[u] + e.cost;
                            prev_node[e.to] = u, prev_edge[e.to] = k;
                            changed = true;
                        }
                    }
                }
                if (!changed) break;
            }
            if (dist[t] == unreached) break;
            int push = std::numeric_limits<int>::max();
            for (int v = t; v != s; v = prev_node[v]) push = std::min(push, g[prev_node[v]][prev_edge[v]].cap);
            for (int v = t; v != s; v = prev_node[v]) {
                Edge& e = g[prev_node[v]][prev_edge[v]];
                e.cap -= push;
                g[v][e.rev].cap += push;
            }
            flow += push;
            cost += push * dist[t];
        }
        return {flow, cost};
    }

    // Vertices reachable from s through edges with spare capacity (BFS on the residual graph).
    std::vector<bool> reachable(int s) const {
        std::vector<bool> seen(g.size(), false);
        seen[s] = true;
        std::deque<int> queue{s};
        while (!queue.empty()) {
            int u = queue.front();
            queue.pop_front();
            for (auto& e : g[u])
                if (e.cap > 0 && !seen[e.to]) seen[e.to] = true, queue.push_back(e.to);
        }
        return seen;
    }
};

}  // namespace

namespace {

// Branch and bound over solve_lp for a small integer program: every variable must end whole.
// Maximises lp.c; the objective is a whole number at every whole point, so a node whose LP value
// cannot reach best + 1 is cut. Returns the best whole solution, or feasible = false.
LpResult solve_whole(const LinearProgram& lp, long node_limit, bool& complete) {
    LpResult best;
    best.value = -INF;
    long nodes = 0;
    std::function<void(std::vector<double>&, std::vector<double>&)> node = [&](std::vector<double>& lo,
                                                                               std::vector<double>& hi) {
        if (nodes >= node_limit) {
            complete = false;
            return;
        }
        ++nodes;
        LinearProgram sub = lp;
        sub.lo = lo;
        sub.hi = hi;
        LpResult r = solve_lp(sub);
        if (!r.feasible || std::floor(r.value + 1e-6) <= best.value) return;
        int branch = -1;
        double most = 1e-6;
        for (size_t j = 0; j < r.x.size(); ++j) {
            double frac = std::fabs(r.x[j] - std::round(r.x[j]));
            if (frac > most) most = frac, branch = static_cast<int>(j);
        }
        if (branch < 0) {
            for (auto& v : r.x) v = std::round(v);
            r.value = std::round(r.value);
            best = r;
            return;
        }
        double down = std::floor(r.x[branch]), up = down + 1;
        double old_lo = lo[branch], old_hi = hi[branch];
        lo[branch] = up;
        node(lo, hi);
        lo[branch] = old_lo;
        hi[branch] = down;
        node(lo, hi);
        hi[branch] = old_hi;
    };
    complete = true;
    auto lo = lp.lo, hi = lp.hi;
    node(lo, hi);
    return best;
}

}  // namespace

SplitPlan best_split(const std::vector<Want>& basket, const std::vector<Platform>& platforms) {
    const int W = static_cast<int>(basket.size()), P = static_cast<int>(platforms.size());
    int wanted = 0;
    for (auto& w : basket) wanted += w.units;

    SplitPlan best;
    best.wanted = wanted;
    if (wanted == 0) {
        best.found = true;
        return best;
    }
    int tried = 0;
    std::vector<int> best_pick;
    // Every non-empty subset of apps, by recursive enumeration of 0/1 choices (Unit II). A subset
    // is the exact set of apps that get an order, so each must receive at least one unit.
    enumerate_choices(
        std::vector<int>(P, 1), [](const std::vector<int>&) { return true; },
        [&](const std::vector<int>& pick) {
            std::vector<int> apps;
            for (int p = 0; p < P; ++p)
                if (pick[p]) apps.push_back(p);
            if (apps.empty()) return;
            ++tried;

            // Variables: y = units of item w bought on app p, then one 0/1 "free delivery" flag per
            // app whose fee is waived above a threshold. Fixed charges like this break the flow
            // model, so the subset is solved as a small integer program instead.
            struct Var { int w, p; };
            std::vector<Var> ys;
            for (int w = 0; w < W; ++w)
                for (int p : apps)
                    if (basket[w].price[p] >= 0 && unit_cap(platforms[p], basket[w].units) > 0) ys.push_back({w, p});
            std::vector<int> free_flag(P, -1);
            int n = static_cast<int>(ys.size());
            for (int p : apps)
                if (platforms[p].free_above > 0 && platforms[p].delivery_fee > 0) free_flag[p] = n++;

            LinearProgram lp;
            lp.lo.assign(n, 0.0);
            lp.hi.assign(n, 1.0);
            for (size_t v = 0; v < ys.size(); ++v) lp.hi[v] = unit_cap(platforms[ys[v].p], basket[ys[v].w].units);
            auto row = [&](char sense, double rhs, const std::function<double(int)>& coef) {
                std::vector<double> a(n, 0.0);
                for (int v = 0; v < n; ++v) a[v] = coef(v);
                lp.a.push_back(a), lp.b.push_back(rhs), lp.sense.push_back(sense);
            };
            auto is_y = [&](int v) { return v < static_cast<int>(ys.size()); };
            for (int w = 0; w < W; ++w)  // never more than wanted
                row('<', basket[w].units, [&](int v) { return is_y(v) && ys[v].w == w ? 1.0 : 0.0; });
            for (int p : apps) {
                auto units_here = [&](int v) { return is_y(v) && ys[v].p == p ? 1.0 : 0.0; };
                auto cost_here = [&](int v) { return is_y(v) && ys[v].p == p ? double(basket[ys[v].w].price[p]) : 0.0; };
                row('>', 1, units_here);  // this app is in the subset, so it gets an order
                if (platforms[p].min_order > 0) row('>', platforms[p].min_order, cost_here);
                if (free_flag[p] >= 0)  // free delivery only once the subtotal reaches the threshold
                    row('>', 0, [&](int v) { return v == free_flag[p] ? -double(platforms[p].free_above) : cost_here(v); });
            }

            // Phase 1: the most units this subset can buy.
            bool done1 = true, done2 = true;
            lp.c.assign(n, 0.0);
            for (size_t v = 0; v < ys.size(); ++v) lp.c[v] = 1;
            LpResult units = solve_whole(lp, SPLIT_NODE_LIMIT, done1);
            if (!units.feasible) return;
            int supplied = static_cast<int>(units.value);
            if (best.found && supplied < best.supplied) return;

            // Phase 2: keep that many units and pay the least for items plus delivery.
            row('>', supplied, [&](int v) { return is_y(v) ? 1.0 : 0.0; });
            for (int v = 0; v < n; ++v) lp.c[v] = 0;
            for (size_t v = 0; v < ys.size(); ++v) lp.c[v] = -basket[ys[v].w].price[ys[v].p];
            for (int p : apps)
                if (free_flag[p] >= 0) lp.c[free_flag[p]] = platforms[p].delivery_fee;
            LpResult cheapest = solve_whole(lp, SPLIT_NODE_LIMIT, done2);
            if (!cheapest.feasible) return;

            SplitPlan cand;
            cand.wanted = wanted;
            cand.supplied = supplied;
            std::vector<int> got(W, 0);
            for (size_t v = 0; v < ys.size(); ++v) {
                int k = static_cast<int>(cheapest.x[v]);
                if (k <= 0) continue;
                auto [w, p] = ys[v];
                got[w] += k;
                cand.plan[platforms[p].name][basket[w].item] = k;
                cand.subtotal[platforms[p].name] += static_cast<long>(k) * basket[w].price[p];
                cand.items_cost += static_cast<long>(k) * basket[w].price[p];
            }
            for (int p : apps) {
                cand.used.push_back(p);
                cand.fees += delivery_fee(platforms[p], cand.subtotal[platforms[p].name]);
            }
            cand.total = cand.items_cost + cand.fees;
            cand.proven = done1 && done2;
            if (best.found && supplied == best.supplied && cand.total >= best.total) return;
            for (int w = 0; w < W; ++w)
                if (got[w] < basket[w].units) cand.missing.push_back({basket[w].item, basket[w].units - got[w]});
            cand.found = true;
            best = std::move(cand);
            best_pick = pick;
        });
    best.subsets_tried = tried;
    if (!best.found) return best;

    // Unit V: max-flow min-cut over the chosen apps names what no assignment can supply.
    // A min-cost max-flow (successive shortest paths by Bellman-Ford) on the same network.
    const int src = 0, sink = W + P + 1;
    FlowGraph fg(W + P + 2);
    for (int w = 0; w < W; ++w) {
        fg.add(src, 1 + w, basket[w].units, 0);
        for (int p = 0; p < P; ++p)
            if (best_pick[p] && basket[w].price[p] >= 0)
                fg.add(1 + w, 1 + W + p, unit_cap(platforms[p], basket[w].units), basket[w].price[p]);
    }
    for (int p = 0; p < P; ++p)
        if (best_pick[p]) fg.add(1 + W + p, sink, wanted, 0);
    fg.min_cost_max_flow(src, sink);
    std::vector<std::string> names{"source"};
    for (auto& w : basket) names.push_back(w.item);
    for (auto& p : platforms) names.push_back(p.name);
    names.push_back("sink");
    auto reach = fg.reachable(src);
    for (int u = 0; u < static_cast<int>(fg.g.size()); ++u)
        for (auto& e : fg.g[u])
            if (e.forward && reach[u] && !reach[e.to]) best.cut.push_back(names[u] + " -> " + names[e.to]);
    return best;
}

// --- Essentials first, then extras ----------------------------------------------------------

// Unit VI: a min-cost covering integer program. First the least money that reaches every
// nutrient minimum (prices are whole rupees, so the objective is a whole number), then the
// existing integer program picks the most nutritious basket at exactly that cost.
std::optional<Qty> essentials_basket(const std::vector<Item>& items, int budget, const Mins& mins, Stats* stats) {
    const int n = static_cast<int>(items.size());
    LinearProgram lp;
    lp.lo.assign(n, 0.0);
    for (auto& it : items) {
        lp.c.push_back(-it.price);  // maximise -cost = minimise cost
        lp.hi.push_back(it.max_qty);
    }
    std::vector<double> cost_row;
    for (auto& it : items) cost_row.push_back(static_cast<double>(it.price) / std::max(budget, 1));
    lp.a.push_back(cost_row);
    lp.b.push_back(budget > 0 ? 1.0 : 0.0);
    lp.sense.push_back('<');
    for (int k : constrained(mins)) {
        std::vector<double> row;
        for (auto& it : items) row.push_back(it.nutrients[k] / mins[k]);
        lp.a.push_back(row);
        lp.b.push_back(1.0);
        lp.sense.push_back('>');
    }
    bool cheapest_done = true;
    LpResult cheapest = solve_whole(lp, IP_NODE_LIMIT, cheapest_done);
    if (!cheapest.feasible) {
        if (stats) stats->complete = cheapest_done;
        return std::nullopt;
    }
    int min_cost = static_cast<int>(std::lround(-cheapest.value));
    Stats best;
    auto qty = integer_program(items, min_cost, mins, &best);
    if (stats) {
        stats->nodes = best.nodes;
        stats->complete = cheapest_done && best.complete;
    }
    return qty;
}

// Unit III: the money left after the essentials buys the most nutrition by `weights`, within
// each item's monthly limit minus what the essentials already took (bounded-knapsack DP).
Qty extras_basket(const std::vector<Item>& items, int leftover, const Qty& used, const Nutrients& weights) {
    std::vector<Item> rest = items;
    for (size_t i = 0; i < rest.size(); ++i) {
        rest[i].max_qty = std::max(0, rest[i].max_qty - used[i]);
        rest[i].value = item_value(rest[i].nutrients, weights);
    }
    return dynamic_programming(rest, std::max(leftover, 0));
}

}  // namespace bb
