"""Checks the BasketBound data files against each other.

    python3 tests/data_check.py [data_dir] [--build-items cpp/build/build_items]

Checks headers, numbers, unique names, IFCT codes, that items.csv matches prices.csv, and that
platform_prices.csv has exactly one row per item and app. With --build-items it also regenerates
items.csv in a temporary folder and reports any drift from the committed file.
Run it with `make -C cpp data-check`.
"""
import csv
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HEADERS = {
    "prices.csv": ["name", "unit", "grams", "price", "max_qty", "ifct_code", "source", "date"],
    "items.csv": ["name", "unit", "price", "max_qty", "protein_g", "fibre_g", "iron_mg", "calcium_mg",
                  "vit_a_ug", "vit_c_mg"],
    "platforms.csv": ["platform", "delivery_fee", "free_above", "min_order", "eta_min", "max_per_item", "notes"],
    "platform_prices.csv": ["item", "platform", "listed_product", "listed_pack", "listed_price", "grams",
                            "source", "date"],
}
SOURCES = {"site", "estimate", "unavailable"}


class Report:
    def __init__(self):
        self.problems = []

    def add(self, file, line, message):
        self.problems.append(f"{file}:{line}: {message}")


def read(data, name, report):
    path = data / name
    if not path.exists():
        report.add(name, 0, "file is missing")
        return []
    with open(path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != HEADERS[name]:
            report.add(name, 1, f"header is {reader.fieldnames}, expected {HEADERS[name]}")
            return []
        return [(n, row) for n, row in enumerate(reader, start=2)]


def number(report, file, line, row, field, lo=None, whole=False, blank_ok=False):
    text = row[field]
    if blank_ok and text == "":
        return None
    try:
        value = float(text)
    except ValueError:
        report.add(file, line, f"{field} '{text}' is not a number")
        return None
    if whole and value != int(value):
        report.add(file, line, f"{field} {text} must be a whole number")
    if lo is not None and value < lo:
        report.add(file, line, f"{field} {text} must be at least {lo}")
    return value


def check(data):
    report = Report()
    with open(data / "ifct2017_compositions.csv", newline="", encoding="utf-8") as f:
        ifct_codes = {row["Food Code; code"] for row in csv.DictReader(f)}

    prices = read(data, "prices.csv", report)
    names = []
    for line, row in prices:
        if row["name"] in names:
            report.add("prices.csv", line, f"item '{row['name']}' appears twice")
        names.append(row["name"])
        number(report, "prices.csv", line, row, "grams", lo=1)
        number(report, "prices.csv", line, row, "price", lo=1, whole=True)
        number(report, "prices.csv", line, row, "max_qty", lo=0, whole=True)
        if row["ifct_code"] not in ifct_codes:
            report.add("prices.csv", line, f"IFCT code '{row['ifct_code']}' is not in ifct2017_compositions.csv")

    items = read(data, "items.csv", report)
    if [r["name"] for _, r in items] != names:
        report.add("items.csv", 1, "items are not the same names, in the same order, as prices.csv; run `make -C cpp data`")
    by_name = {r["name"]: r for _, r in prices}
    for line, row in items:
        src = by_name.get(row["name"])
        if src and (row["unit"], row["price"], row["max_qty"]) != (src["unit"], src["price"], src["max_qty"]):
            report.add("items.csv", line, f"'{row['name']}' unit/price/max_qty differ from prices.csv; run `make -C cpp data`")
        for field in HEADERS["items.csv"][4:]:
            number(report, "items.csv", line, row, field, lo=0)

    platforms = read(data, "platforms.csv", report)
    apps = []
    for line, row in platforms:
        if row["platform"] in apps:
            report.add("platforms.csv", line, f"app '{row['platform']}' appears twice")
        apps.append(row["platform"])
        for field in ("delivery_fee", "free_above", "min_order", "eta_min", "max_per_item"):
            number(report, "platforms.csv", line, row, field, lo=0, whole=True)

    seen = {}
    for line, row in read(data, "platform_prices.csv", report):
        item, app = row["item"], row["platform"]
        if item not in by_name:
            report.add("platform_prices.csv", line, f"unknown item '{item}'")
        if app not in apps:
            report.add("platform_prices.csv", line, f"unknown app '{app}'")
        if (item, app) in seen:
            report.add("platform_prices.csv", line, f"'{item}' on {app} also appears on line {seen[(item, app)]}")
        seen[(item, app)] = line
        if row["source"] not in SOURCES:
            report.add("platform_prices.csv", line, f"source '{row['source']}' must be one of {sorted(SOURCES)}")
        number(report, "platform_prices.csv", line, row, "grams", lo=1)
        if row["source"] == "unavailable":
            if row["listed_price"]:
                report.add("platform_prices.csv", line, "an unavailable row must have no listed_price")
        else:
            number(report, "platform_prices.csv", line, row, "listed_price", lo=1)
    for item in names:
        for app in apps:
            if (item, app) not in seen:
                report.add("platform_prices.csv", 0, f"no row for '{item}' on {app}")
    return report


def drift(data, build_items, report):
    """Regenerates items.csv from a copy of the data and compares it with the committed file."""
    with tempfile.TemporaryDirectory() as tmp:
        for name in ("prices.csv", "ifct2017_compositions.csv"):
            shutil.copy(data / name, tmp)
        run = subprocess.run([build_items, tmp], capture_output=True, text=True)
        if run.returncode != 0:
            report.add("items.csv", 0, f"build_items failed: {run.stderr.strip()}")
            return
        if (Path(tmp) / "items.csv").read_text() != (data / "items.csv").read_text():
            report.add("items.csv", 0, "differs from what build_items generates now; run `make -C cpp data`")


def main():
    args = sys.argv[1:]
    build_items = None
    if "--build-items" in args:
        i = args.index("--build-items")
        build_items = args[i + 1]
        del args[i:i + 2]
    data = Path(args[0] if args else Path(__file__).resolve().parent.parent / "data")
    report = check(data)
    if build_items and not report.problems:
        drift(data, build_items, report)
    for problem in report.problems:
        print(problem)
    if report.problems:
        sys.exit(f"{len(report.problems)} data problem(s) found")
    print(f"data OK: {data}")


if __name__ == "__main__":
    main()
