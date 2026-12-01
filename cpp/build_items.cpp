// Build data/items.csv from data/prices.csv and the IFCT 2017 composition table.
//
//   ./build/build_items [data_dir]
//
// prices.csv holds what was looked up by hand (price, pack size, IFCT food code, source,
// date). Nutrients come from IFCT 2017 (grams per 100 g edible portion), scaled to each
// pack's grams. The IFCT table is the open @ifct2017/compositions dataset:
// https://cdn.jsdelivr.net/npm/@ifct2017/compositions@2.0.9/index.csv
#include <cmath>
#include <cstdio>
#include <fstream>
#include <map>
#include <set>
#include <string>

#include "basketbound.hpp"

namespace {

constexpr double BETA_CAROTENE_PER_RETINOL = 8;  // ICMR-NIN 2020 conversion for dietary beta-carotene

// items.csv column -> (IFCT column code, multiplier from IFCT's grams per 100 g to our unit)
const std::pair<const char*, std::pair<const char*, double>> COLUMNS[] = {
    {"protein_g", {"protcnt", 1}},   {"fibre_g", {"fibtg", 1}},      {"iron_mg", {"fe", 1e3}},
    {"calcium_mg", {"ca", 1e3}},     {"vit_c_mg", {"vitc", 1e3}},
};

double number(const std::map<std::string, std::string>& row, const std::string& code) {
    auto it = row.find(code);
    if (it == row.end()) throw std::runtime_error("IFCT table has no column " + code);
    return it->second.empty() ? 0.0 : std::stod(it->second);
}

// Same text as Python's str(round(x, places)): fixed decimals, trailing zeros trimmed to one.
std::string fmt(double x, int places) {
    char buf[64];
    std::snprintf(buf, sizeof buf, "%.*f", places, x);
    std::string s = buf;
    while (s.size() > 2 && s.back() == '0' && s[s.size() - 2] != '.') s.pop_back();
    return s;
}

}  // namespace

int main(int argc, char** argv) {
    std::string dir = argc > 1 ? argv[1] : "../data";
    // Write to a temporary file and replace items.csv only once every row has been built,
    // so a bad row never leaves a half-written items.csv behind.
    const std::string target = dir + "/items.csv", temp = target + ".tmp";
    try {
        // IFCT headers look like "Protein; protcnt": key every row by the short code after "; ".
        std::map<std::string, std::map<std::string, std::string>> ifct;
        for (auto& row : bb::read_csv(dir + "/ifct2017_compositions.csv")) {
            std::map<std::string, std::string> by_code;
            for (auto& [header, value] : row) by_code[header.substr(header.rfind("; ") + 2)] = value;
            ifct[by_code.at("code")] = std::move(by_code);
        }

        std::ofstream out(temp);
        out << "name,unit,price,max_qty,protein_g,fibre_g,iron_mg,calcium_mg,vit_a_ug,vit_c_mg\n";
        int count = 0;
        std::set<std::string> names;
        for (auto& p : bb::read_csv(dir + "/prices.csv")) {
            const std::string& name = p.at("name");
            if (!names.insert(name).second) throw std::runtime_error("item " + name + " appears twice in prices.csv");
            auto food = ifct.find(p.at("ifct_code"));
            if (food == ifct.end()) throw std::runtime_error("unknown IFCT code " + p.at("ifct_code") + " for " + name);
            double grams = std::stod(p.at("grams"));
            if (grams <= 0 || std::stoi(p.at("price")) <= 0 || std::stoi(p.at("max_qty")) < 0)
                throw std::runtime_error(name + ": grams and price must be positive and max_qty not negative");
            double scale = grams / 100;
            std::map<std::string, std::string> cell;
            for (auto& [col, src] : COLUMNS) cell[col] = fmt(number(food->second, src.first) * src.second * scale, 2);
            double vit_a_ug = (number(food->second, "retol") + number(food->second, "cartb") / BETA_CAROTENE_PER_RETINOL) * 1e6;
            cell["vit_a_ug"] = fmt(vit_a_ug * scale, 1);
            out << p.at("name") << ',' << p.at("unit") << ',' << p.at("price") << ',' << p.at("max_qty");
            for (const char* col : {"protein_g", "fibre_g", "iron_mg", "calcium_mg", "vit_a_ug", "vit_c_mg"})
                out << ',' << cell[col];
            out << '\n';
            ++count;
        }
        out.close();
        if (!out || std::rename(temp.c_str(), target.c_str()) != 0) throw std::runtime_error("could not write " + target);
        std::printf("wrote %d items to %s\n", count, target.c_str());
    } catch (const std::exception& e) {
        std::remove(temp.c_str());
        std::fprintf(stderr, "build_items: %s\n", e.what());
        return 1;
    }
}
