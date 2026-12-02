// BasketBound web server: serves the web app and runs the C++ solvers behind a JSON API.
//
//   ./build/server [--port 8080] [--data ../data] [--web ../web]
//
//   GET  /api/catalogue  items (with their app prices), grocery apps and nutrient metadata
//   POST /api/solve      {budget, min_pct[6], weights[6], items[{price,max_qty,enabled}],
//                         platforms[{enabled}]} -> every solver's result + the optimal basket
//                         priced on each app, and the cheapest split across apps
//   GET  /api/benchmark  solver running times by catalogue size and budget (computed once)
//   POST /api/subset-sum {numbers[], target} -> subset sum decided via the BasketBound reduction
#include <chrono>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <functional>
#include <map>
#include <sstream>
#include <stdexcept>
#include <string>

#include <mutex>

#include "basketbound.hpp"
#include "benchmark.hpp"
#include "httplib.h"
#include "json.hpp"

using json = nlohmann::json;
using namespace bb;

namespace {

struct Catalogue {
    std::vector<Item> items;
    PlatformData apps;
    std::map<std::string, std::pair<std::string, std::string>> price_source;  // name -> (source, date)
};

Catalogue load_catalogue(const std::string& data_dir) {
    Catalogue c;
    c.items = load_items(data_dir + "/items.csv", {1, 1, 1, 1, 1, 1});
    c.apps = load_platforms(data_dir, c.items);
    for (auto& row : read_csv(data_dir + "/prices.csv")) c.price_source[row.at("name")] = {row.at("source"), row.at("date")};
    return c;
}

json shortfall_json(const std::vector<Shortfall>& missing) {
    json out = json::array();
    for (auto& m : missing) out.push_back({{"item", m.item}, {"units", m.units}});
    return out;
}

json series_json(const std::vector<Series>& all) {
    json out = json::array();
    for (auto& s : all) out.push_back({{"id", s.id}, {"name", s.name}, {"y", s.y}});
    return out;
}

json nutrients_json(const Nutrients& n) {
    json out = json::object();
    for (int k = 0; k < K; ++k) out[NUTRIENT_KEYS[k]] = n[k];
    return out;
}

json catalogue_json(const Catalogue& c) {
    json nutrients = json::array();
    for (int k = 0; k < K; ++k)
        nutrients.push_back({{"key", NUTRIENT_KEYS[k]}, {"label", NUTRIENT_LABELS[k]},
                             {"unit", NUTRIENT_UNITS[k]}, {"rda", RDA[k]}});
    json items = json::array();
    for (size_t i = 0; i < c.items.size(); ++i) {
        const Item& it = c.items[i];
        json j = {{"name", it.name}, {"unit", it.unit}, {"price", it.price}, {"max_qty", it.max_qty},
                  {"nutrients", nutrients_json(it.nutrients)}};
        if (auto s = c.price_source.find(it.name); s != c.price_source.end())
            j["source"] = s->second.first, j["date"] = s->second.second;
        json app_prices = json::array();
        for (size_t p = 0; p < c.apps.platforms.size(); ++p) {
            int price = c.apps.price[i][p];
            app_prices.push_back({{"price", price < 0 ? json(nullptr) : json(price)},
                                  {"source", c.apps.source[i][p]},
                                  {"listed", c.apps.listed[i][p]}});
        }
        j["apps"] = app_prices;
        items.push_back(j);
    }
    json platforms = json::array();
    for (auto& p : c.apps.platforms)
        platforms.push_back({{"name", p.name}, {"delivery_fee", p.delivery_fee}, {"free_above", p.free_above},
                             {"min_order", p.min_order}, {"eta_min", p.eta_min}, {"max_per_item", p.max_per_item},
                             {"notes", p.notes}});
    return {{"nutrients", nutrients}, {"items", items}, {"platforms", platforms}, {"days", DAYS}};
}

// Reads a number field and rejects anything outside [lo, hi].
double bounded(const json& j, const char* field, double lo, double hi) {
    if (!j.contains(field) || !j[field].is_number()) throw std::invalid_argument(std::string(field) + " must be a number");
    double v = j[field].get<double>();
    if (v < lo || v > hi)
        throw std::invalid_argument(std::string(field) + " must be between " + std::to_string((long)lo) + " and " +
                                    std::to_string((long)hi));
    return v;
}

// Like bounded, but the value must be a whole number: 2000.5 is rejected, not truncated.
int whole(const json& j, const char* field, int lo, int hi) {
    double v = bounded(j, field, lo, hi);
    if (v != std::floor(v)) throw std::invalid_argument(std::string(field) + " must be a whole number");
    return static_cast<int>(v);
}

// Reads an optional true/false "enabled" flag from one entry of an items or platforms list.
bool enabled(const json& entry, const char* list) {
    if (!entry.is_object()) throw std::invalid_argument(std::string(list) + " entries must be objects");
    if (!entry.contains("enabled")) return true;
    if (!entry["enabled"].is_boolean()) throw std::invalid_argument(std::string(list) + " enabled must be true or false");
    return entry["enabled"].get<bool>();
}

Nutrients six_numbers(const json& body, const char* field, double lo, double hi, double fallback) {
    Nutrients out;
    out.fill(fallback);
    if (!body.contains(field)) return out;
    const json& arr = body[field];
    if (!arr.is_array() || arr.size() != K) throw std::invalid_argument(std::string(field) + " must list 6 numbers");
    for (int k = 0; k < K; ++k) {
        if (!arr[k].is_number()) throw std::invalid_argument(std::string(field) + " must list 6 numbers");
        out[k] = arr[k].get<double>();
        if (out[k] < lo || out[k] > hi)
            throw std::invalid_argument(std::string(field) + " values must be between " + std::to_string((long)lo) +
                                        " and " + std::to_string((long)hi));
    }
    return out;
}

// Runs one API handler: bad input becomes a 400 with its message, anything else a generic 500
// (the details go to stderr, not to the browser).
void respond(httplib::Response& res, const std::function<json()>& handler) {
    auto fail = [&](int status, const std::string& message) {
        res.status = status;
        res.set_content(json{{"error", message}}.dump(), "application/json");
    };
    try {
        res.set_content(handler().dump(), "application/json");
    } catch (const json::parse_error&) {
        fail(400, "request body must be valid JSON");
    } catch (const json::type_error&) {
        fail(400, "request fields have the wrong type");
    } catch (const std::invalid_argument& e) {
        fail(400, e.what());
    } catch (const std::exception& e) {
        std::fprintf(stderr, "internal error: %s\n", e.what());
        fail(500, "internal error");
    }
}

// Prices the optimal basket on each enabled app (ride-app style) and finds the cheapest split
// across them. `apps` lists the enabled apps as indices into cat.apps.platforms.
json compare_apps(const Catalogue& cat, const std::vector<Item>& items, const std::vector<size_t>& catalogue_index,
                  const Qty& qty, const std::vector<int>& apps) {
    if (cat.apps.platforms.empty()) return nullptr;
    if (apps.empty()) return {{"error", "Turn on at least one app to compare."}};

    std::vector<Platform> platforms;
    for (int a : apps) platforms.push_back(cat.apps.platforms[a]);
    std::vector<Want> basket;
    json lines = json::array();
    for (size_t i = 0; i < items.size(); ++i) {
        if (!qty[i]) continue;
        size_t ci = catalogue_index[i];
        Want w{items[i].name, qty[i], {}};
        json prices = json::array();
        for (int a : apps) {
            int price = cat.apps.price[ci][a];
            w.price.push_back(price);
            prices.push_back({{"price", price < 0 ? json(nullptr) : json(price)}, {"source", cat.apps.source[ci][a]},
                              {"listed", cat.apps.listed[ci][a]}});
        }
        basket.push_back(w);
        lines.push_back({{"item", items[i].name}, {"unit", items[i].unit}, {"units", qty[i]}, {"prices", prices}});
    }

    json quotes = json::array();
    const PlatformQuote* cheapest = nullptr;
    auto ranked = compare_platforms(basket, platforms);
    for (auto& q : ranked) {
        const Platform& p = platforms[q.platform];
        int estimated = 0;
        for (auto& line : lines)
            if (line["prices"][q.platform]["source"] == "estimate") ++estimated;
        quotes.push_back({{"app", apps[q.platform]}, {"name", p.name}, {"items_cost", q.items_cost}, {"fee", q.fee},
                          {"total", q.total}, {"eta_min", p.eta_min}, {"supplied", q.supplied}, {"wanted", q.wanted},
                          {"meets_min_order", q.meets_min_order}, {"min_order", p.min_order},
                          {"free_above", p.free_above}, {"missing", shortfall_json(q.missing)},
                          {"estimated_lines", estimated}});
        if (!cheapest && q.supplied == q.wanted && q.meets_min_order) cheapest = &q;
    }

    SplitPlan s = best_split(basket, platforms);
    json used = json::array();
    for (int p : s.used) used.push_back(platforms[p].name);
    json split = {{"found", s.found}, {"apps", used}, {"plan", s.plan}, {"subtotal", s.subtotal},
                  {"items_cost", s.items_cost}, {"fees", s.fees}, {"total", s.total}, {"supplied", s.supplied},
                  {"wanted", s.wanted}, {"missing", shortfall_json(s.missing)}, {"cut", s.cut},
                  {"subsets_tried", s.subsets_tried}, {"proven", s.proven}};
    if (cheapest && s.found && s.supplied == s.wanted) split["saving"] = cheapest->total - s.total;

    json app_list = json::array();
    for (int a : apps) app_list.push_back({{"app", a}, {"name", cat.apps.platforms[a].name}});
    return {{"apps", app_list}, {"quotes", quotes}, {"split", split}, {"lines", lines}};
}

json solve(const Catalogue& cat, const json& body) {
    if (!body.is_object()) throw std::invalid_argument("request body must be a JSON object");
    int budget = whole(body, "budget", 1, 50000);
    Nutrients pct = six_numbers(body, "min_pct", 0, 1000, 0);
    Nutrients weights = six_numbers(body, "weights", 0, 100, 1);
    // Priority for the extras basket; defaults to the main priority.
    Nutrients extras_weights = body.contains("extras_weights") ? six_numbers(body, "extras_weights", 0, 100, 1) : weights;
    // "algorithms": "exact" runs only the integer program (fast, for the shopper screens);
    // "all" (the default) also runs the four other algorithms for the Algorithm lab.
    std::string algorithms = body.value("algorithms", std::string("all"));
    if (algorithms != "all" && algorithms != "exact") throw std::invalid_argument("algorithms must be \"all\" or \"exact\"");
    // "extras_only": true recomputes just the essentials + extras plan (a new extras priority).
    if (body.contains("extras_only") && !body["extras_only"].is_boolean()) throw std::invalid_argument("extras_only must be true or false");
    const bool extras_only = body.value("extras_only", false);
    Mins mins = monthly_minimums(pct);

    // Apply the user's edits to the catalogue and keep only the enabled items.
    std::vector<Item> items;
    std::vector<size_t> catalogue_index;  // items[i] is catalogue item catalogue_index[i]
    const json overrides = body.value("items", json::array());
    if (!overrides.is_array() || (!overrides.empty() && overrides.size() != cat.items.size()))
        throw std::invalid_argument("items must list every catalogue item");
    for (size_t i = 0; i < cat.items.size(); ++i) {
        Item it = cat.items[i];
        if (!overrides.empty()) {
            const json& o = overrides[i];
            if (!enabled(o, "items")) continue;
            it.price = whole(o, "price", 1, 100000);
            it.max_qty = whole(o, "max_qty", 0, 100);
        }
        if (it.max_qty == 0) continue;
        it.value = item_value(it.nutrients, weights);
        items.push_back(it);
        catalogue_index.push_back(i);
    }
    if (items.empty()) throw std::invalid_argument("enable at least one item");

    // Which grocery apps to compare (all by default).
    std::vector<int> apps;  // indices into cat.apps.platforms
    const json app_edits = body.value("platforms", json::array());
    if (!app_edits.is_array() || app_edits.size() > cat.apps.platforms.size())
        throw std::invalid_argument("platforms must list at most one entry per app");
    for (size_t p = 0; p < cat.apps.platforms.size(); ++p)
        if (p >= app_edits.size() || enabled(app_edits[p], "platforms")) apps.push_back(static_cast<int>(p));

    struct Run {
        const char* id;
        const char* name;
        const char* unit;
        std::function<std::optional<Qty>(Stats&)> solve;
    };
    std::vector<Run> runs{
        {"greedy", "Greedy", "Unit IV", [&](Stats&) { return std::optional<Qty>(greedy(items, budget)); }},
        {"dp", "Dynamic programming", "Unit III",
         [&](Stats&) { return std::optional<Qty>(dynamic_programming(items, budget)); }},
        {"mitm", "Meet in the middle", "Unit II", [&](Stats&) { return meet_in_the_middle(items, budget, mins); }},
        {"bnb", "Branch and bound", "Unit IV", [&](Stats& s) { return branch_and_bound(items, budget, mins, &s); }},
        {"ip", "Integer program (LP + B&B)", "Unit VI", [&](Stats& s) { return integer_program(items, budget, mins, &s); }},
    };

    // Essentials first (cheapest basket meeting every minimum), then extras from what is left.
    json two = {{"status", "infeasible"}};
    {
        Stats es;
        auto essentials = essentials_basket(items, budget, mins, &es);
        if (essentials && es.complete) {
            int spent = totals(items, *essentials).cost;
            Qty extras = extras_basket(items, budget - spent, *essentials, extras_weights);
            Qty combined(items.size());
            for (size_t i = 0; i < items.size(); ++i) combined[i] = (*essentials)[i] + extras[i];
            auto part = [&](const Qty& q) {
                auto t = totals(items, q);
                json names = json::object();
                for (size_t i = 0; i < items.size(); ++i)
                    if (q[i]) names[items[i].name] = q[i];
                json pct = json::object();
                for (int k = 0; k < K; ++k) pct[NUTRIENT_KEYS[k]] = 100 * t.nutrients[k] / (RDA[k] * DAYS);
                return json{{"qty", names}, {"cost", t.cost}, {"score", t.score}, {"rda_pct", pct},
                            {"nutrients", nutrients_json(t.nutrients)}, {"mins_met", meets(t.nutrients, mins)}};
            };
            json e = part(*essentials), x = part(extras), c = part(combined);
            // Each basket priced on its own too, for shoppers who order them separately.
            e["platforms"] = compare_apps(cat, items, catalogue_index, *essentials, apps);
            bool any_extras = false;
            for (int q : extras) any_extras |= q > 0;
            if (any_extras) x["platforms"] = compare_apps(cat, items, catalogue_index, extras, apps);
            two = {{"status", "ok"}, {"essentials", e}, {"extras", x}, {"combined", c},
                   {"extras_budget", budget - spent}, {"leftover", budget - c["cost"].get<int>()},
                   {"platforms", compare_apps(cat, items, catalogue_index, combined, apps)}};
        } else if (essentials || !es.complete) {
            two = {{"status", "limit"}};
        }
    }

    if (extras_only) return {{"two_baskets", two}};

    json results = json::array();
    std::optional<Qty> exact;
    for (auto& run : runs) {
        if (algorithms == "exact" && std::string(run.id) != "ip") continue;
        Stats stats;
        json r = {{"id", run.id}, {"name", run.name}, {"unit", run.unit}};
        auto start = std::chrono::steady_clock::now();
        std::optional<Qty> qty;
        try {
            qty = run.solve(stats);
            r["status"] = qty ? (stats.complete ? "ok" : "limit") : "infeasible";
        } catch (const std::length_error& e) {
            r["status"] = "skipped";
            r["note"] = e.what();
        }
        r["ms"] = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
        if (std::string(run.id) == "bnb" || std::string(run.id) == "ip") r["nodes"] = stats.nodes;
        if (qty) {
            auto t = totals(items, *qty);
            r["cost"] = t.cost;
            r["score"] = t.score;
            r["mins_met"] = meets(t.nutrients, mins);
            json pct_rda = json::object();
            for (int k = 0; k < K; ++k) pct_rda[NUTRIENT_KEYS[k]] = 100 * t.nutrients[k] / (RDA[k] * DAYS);
            r["rda_pct"] = pct_rda;
            json q = json::object();
            for (size_t i = 0; i < items.size(); ++i)
                if ((*qty)[i]) q[items[i].name] = (*qty)[i];
            r["qty"] = q;
        }
        // Only a finished search is the exact reference; a node-limited incumbent is shown in its row only.
        if (std::string(run.id) == "ip" && stats.complete) exact = qty;
        results.push_back(r);
    }

    // Unit IV: the fractional knapsack value bounds every whole-unit basket (ignoring minimums).
    json out = {{"budget", budget}, {"mins", nutrients_json(mins)}, {"results", results},
                {"fractional_bound", fractional_knapsack(items, budget).value}, {"two_baskets", two},
                {"algorithms", algorithms}};
    if (!exact) {
        out["basket"] = nullptr;
        return out;
    }
    auto t = totals(items, *exact);
    for (auto& r : out["results"])
        if (r.contains("score") && t.score > 0) r["pct_of_exact"] = 100 * r["score"].get<double>() / t.score;

    json lines = json::array();
    for (size_t i = 0; i < items.size(); ++i)
        if ((*exact)[i])
            lines.push_back({{"name", items[i].name}, {"unit", items[i].unit}, {"qty", (*exact)[i]},
                             {"cost", static_cast<long>((*exact)[i]) * items[i].price}});
    json rda_pct = json::object();
    for (int k = 0; k < K; ++k) rda_pct[NUTRIENT_KEYS[k]] = 100 * t.nutrients[k] / (RDA[k] * DAYS);

    out["basket"] = {{"items", lines}, {"cost", t.cost}, {"score", t.score},
                     {"nutrients", nutrients_json(t.nutrients)}, {"rda_pct", rda_pct}};
    out["platforms"] = compare_apps(cat, items, catalogue_index, *exact, apps);
    return out;
}

}  // namespace

int main(int argc, char** argv) {
    int port = 8080;
    std::string data_dir = "../data", web_dir = "../web";
    for (int i = 1; i + 1 < argc; i += 2) {
        std::string flag = argv[i];
        if (flag == "--port") port = std::stoi(argv[i + 1]);
        else if (flag == "--data") data_dir = argv[i + 1];
        else if (flag == "--web") web_dir = argv[i + 1];
    }

    Catalogue cat = load_catalogue(data_dir);
    const std::string catalogue = catalogue_json(cat).dump();

    httplib::Server svr;
    svr.set_payload_max_length(1 << 20);
    if (!svr.set_mount_point("/", web_dir)) {
        std::fprintf(stderr, "web folder not found: %s\n", web_dir.c_str());
        return 1;
    }
    svr.Get("/api/catalogue", [&](const httplib::Request&, httplib::Response& res) {
        res.set_content(catalogue, "application/json");
    });
    svr.Post("/api/solve", [&](const httplib::Request& req, httplib::Response& res) {
        respond(res, [&] { return solve(cat, json::parse(req.body)); });
    });

    // Benchmarks take a few seconds, so run them once on first request and reuse the result.
    std::once_flag bench_once;
    json bench;
    // Unit VI: decide subset sum through the reduction to BasketBound.
    svr.Post("/api/subset-sum", [&](const httplib::Request& req, httplib::Response& res) {
        respond(res, [&] {
            json body = json::parse(req.body);
            if (!body.is_object()) throw std::invalid_argument("request body must be a JSON object");
            int target = whole(body, "target", 0, 100000);
            if (!body.contains("numbers") || !body["numbers"].is_array() || body["numbers"].empty() || body["numbers"].size() > 40)
                throw std::invalid_argument("numbers must list 1 to 40 positive whole numbers");
            std::vector<int> numbers;
            for (auto& v : body["numbers"]) {
                if (!v.is_number_integer() || v.get<long>() < 1 || v.get<long>() > 100000)
                    throw std::invalid_argument("numbers must be whole numbers from 1 to 100000");
                numbers.push_back(v.get<int>());
            }
            auto start = std::chrono::steady_clock::now();
            auto subset = subset_sum_via_basket(numbers, target);
            double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
            json out = {{"found", subset.has_value()}, {"ms", ms}, {"subset", json::array()}};
            if (subset)
                for (int i : *subset) out["subset"].push_back(numbers[i]);
            return out;
        });
    });

    svr.Get("/api/benchmark", [&](const httplib::Request&, httplib::Response& res) {
        respond(res, [&] {
            std::call_once(bench_once, [&] {
                Benchmark b = run_benchmark(cat.items);
                bench = json{{"sizes", b.sizes}, {"by_items", series_json(b.ms_by_items)}, {"budgets", b.budgets},
                             {"by_budget", series_json(b.ms_by_budget)}, {"greedy_pct", b.greedy_pct}};
            });
            return bench;
        });
    });

    std::printf("BasketBound running at http://localhost:%d\n", port);
    std::fflush(stdout);
    if (!svr.listen("127.0.0.1", port)) {
        std::fprintf(stderr, "could not listen on port %d\n", port);
        return 1;
    }
}
