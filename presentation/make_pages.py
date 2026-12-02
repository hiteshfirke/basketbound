"""Writes the 10-slide deck's page specs (pages/01.json … 10.json).

    python3 presentation/make_pages.py

Pages are written here with shared helpers
so section labels, titles, cards, footers and the progress bar line up across the deck. The
bar sits in the same place on every slide, so morph transitions (polish.py) animate it.
"""
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).parent
PAGES = HERE / "pages"
LOOP = "5aa52aa"  # the story loop's last commit (14-slide plan, slides 1-9)


def loop_page(nn):
    """A page as the story loop wrote it, so this script can be rerun safely."""
    return subprocess.run(["git", "show", f"{LOOP}:presentation/pages/{nn}.json"], cwd=HERE, capture_output=True, text=True, check=True).stdout
GREEN, TINT, INK, GREY, LINE, PAGE, WHITE, AMBER = "#087A33", "#E7F5EC", "#111827", "#4B5563", "#E5E7EB", "#F5F6F8", "#FFFFFF", "#F59E0B"


def run(text, size=16, bold=False, color=INK, font="Inter"):
    return {"text": text, "sizePt": size, "bold": bold, "color": color, "font": font}


def text(x, y, w, h, paragraphs, align="left"):
    return {"type": "text", "x": x, "y": y, "w": w, "h": h, "valign": "top",
            "paragraphs": [{"align": align, "lineSpacingPct": 110, "spaceAfterPt": 4, "runs": p if isinstance(p, list) else [p]}
                           for p in paragraphs]}


def bullets(x, y, w, h, items, size=16, color=INK, gap=8):
    return {"type": "text", "x": x, "y": y, "w": w, "h": h, "valign": "top",
            "paragraphs": [{"bullet": True, "lineSpacingPct": 110, "spaceAfterPt": gap, "runs": [run(i, size, color=color)]} for i in items]}


def card(x, y, w, h, fill=WHITE):
    return {"type": "shape", "shape": "roundRect", "x": x, "y": y, "w": w, "h": h, "fill": fill, "stroke": {"color": LINE, "widthPt": 1}}


def title(t):
    return text(64, 46, 1152, 64, [run(t, 36, True)])


FOOTER = text(64, 680, 600, 24, [run("BasketBound · DAA project", 12, color=GREY)])
TOTAL = 10


def chrome(n, section, dark=False):
    """Section label above the title, slide number, and the progress bar along the bottom."""
    ink = WHITE if dark else GREEN
    els = [{"type": "shape", "shape": "rect", "x": 0, "y": 714, "w": 1280, "h": 6, "fill": GREEN if dark else LINE},
           {"type": "shape", "shape": "rect", "x": 0, "y": 714, "w": 1280 * n // TOTAL, "h": 6, "fill": ink}]
    if section:
        els += [text(64, 18, 600, 24, [run(section.upper(), 12, True, ink)]),
                text(1096, 680, 120, 24, [run(f"{n} / {TOTAL}", 12, color=GREY)], "right")]
    return els


def page(n, title_, type_, layout, elements, background=PAGE):
    spec = {"title": title_, "type": type_, "layout": layout, "background": background, "elements": elements}
    (PAGES / f"{n:02d}.json").write_text(json.dumps(spec, indent=1, ensure_ascii=False) + "\n")


# Pixel sizes of the 2x screenshots (Playwright, page zoomed to 200%), for their aspect ratios.
SHOTS = {"hi-compare.png": (2144, 1310), "hi-subset.png": (1053, 768), "hi-nutrition.png": (845, 1692), "hi-split.png": (1232, 876)}


def screenshot(name, x, y, w):
    sw, sh = SHOTS[name]
    h = w * sh // sw
    return [card(x - 12, y - 12, w + 24, h + 24), {"type": "image", "url": f"../assets/{name}", "x": x, "y": y, "w": w, "h": h}]


def cover():
    old = json.loads(loop_page("01"))["elements"][:4]  # green block, basket mark, "DAA course project"
    page(1, "BasketBound: Constrained Basket Optimization", "cover", "cover_split_color", old + [
        text(576, 64, 640, 230, [run("BasketBound: Constrained Basket Optimization", 40, True)]),
        text(576, 306, 640, 36, [run("Most nutrition from a monthly grocery budget", 18, color=GREY)]),
        {"type": "shape", "shape": "rect", "x": 576, "y": 354, "w": 96, "h": 4, "fill": GREEN},
        text(576, 378, 640, 120, [[run("Team · Division E", 17, True, GREEN)],
                                  [run("20 – Hitesh Firke   ·   68 – Laxmikant Kadam", 17)],
                                  [run("73 – Aayush Kore   ·   75 – Rajat Kumar", 17)]]),
        text(576, 512, 640, 100, [[run("Guide: ", 17, color=GREY), run("Prof. Vijayendra Gaikwad", 17, True)],
                                  [run("Vishwakarma Institute of Technology", 17, True)],
                                  [run("Design and Analysis of Algorithms · December 2026", 15, color=GREY)]]),
        *chrome(1, None),
    ])


def problem():
    formula = [run(line, 17, color=INK, font="Courier New") for line in [
        "maximise    Σ v_i · x_i",
        "subject to  Σ c_i · x_i ≤ B",
        "            Σ n_ik · x_i ≥ m_k",
        "            0 ≤ x_i ≤ q_i, whole",
    ]]
    page(2, "₹2,000 a month: what should we buy?", "content", "left_text_right_image", [
        title("₹2,000 a month: what should we buy?"),
        text(64, 132, 560, 132, [run("₹1,991", 72, True, GREEN)]),
        text(64, 270, 560, 60, [run("buys 54 packs that meet all 6 nutrient targets: the best basket for the budget", 18, color=GREY)]),
        bullets(64, 346, 560, 290, [
            "Households buy by habit, not by nutrition per rupee",
            "30 Indian foods; 6 nutrients: protein, fibre, iron, calcium, vitamin A, vitamin C",
            "Monthly targets = ICMR-NIN 2020 RDA × 30 days",
            "A bounded knapsack with covering constraints: NP-hard",
        ]),
        card(664, 140, 552, 500),
        text(688, 164, 504, 30, [run("The integer program", 18, True)]),
        {"type": "text", "x": 688, "y": 214, "w": 504, "h": 200, "valign": "top",
         "paragraphs": [{"lineSpacingPct": 130, "runs": [r]} for r in formula]},
        {"type": "shape", "shape": "rect", "x": 688, "y": 430, "w": 504, "h": 1, "fill": LINE},
        text(688, 446, 504, 180, [run("x_i packs of food i · c_i price · B budget · q_i monthly limit · n_ik amount of nutrient k per pack · "
                                      "m_k monthly minimum for nutrient k · v_i score of one pack: its % of each RDA, weighted by the user's priority", 15, color=GREY)]),
        FOOTER, *chrome(2, "01 · The problem"),
    ])


def solution():
    steps = [("1", "Plan", "Pick a monthly budget, a nutrition priority (balanced, protein, iron and calcium, or vitamins) and the foods you eat"),
             ("2", "Basket", "An exact integer program chooses how many packs of each food: the most nutrition, every target met, within budget"),
             ("3", "Where to buy", "The basket priced on Blinkit, Zepto and Instamart with delivery fees, and the cheapest way to split the order")]
    els = [title("Our solution: plan, basket, where to buy")]
    for i, (num, name, body) in enumerate(steps):
        x = 64 + i * 392
        els += [card(x, 128, 368, 300), text(x + 24, 150, 320, 80, [run(num, 48, True, GREEN)]),
                text(x + 24, 236, 320, 40, [run(name, 22, True)]), text(x + 24, 284, 320, 130, [run(body, 16, color=GREY)])]
    els += [card(64, 456, 1152, 140, TINT),
            text(88, 476, 1104, 116, [[run("Result: ", 16, True, GREEN), run("₹1,991 of ₹2,000 buys a basket that meets all 6 targets, in about 50 ms; the best split costs ₹2,240 delivered", 16)],
                                      [run("Real data: ", 16, True, GREEN), run("30 foods priced from DoCA and JioMart, IFCT 2017 nutrients, ICMR-NIN 2020 targets, 86 of 90 app prices read from the apps", 16)]]),
            FOOTER, *chrome(3, "02 · Our solution")]
    page(3, "Our solution: plan, basket, where to buy", "content", "three_column_cards", els)


def algorithms():
    cells = [
        ("Unit IV · Greedy", "Greedy", ["Ranks foods by score per rupee (merge sort)", "Fractional version is optimal (exchange argument)", "Θ(n log n), but not optimal in whole packs"],
         "₹6, ₹5, ₹5 at ₹10: greedy 7, best 10"),
        ("Unit III · Dynamic programming", "Bounded-knapsack DP", ["Best score for every budget up to B", "Limits split into 1, 2, 4 … pack bundles", "best[b] = max(best[b], best[b − c] + v)"],
         "Θ(B·m): pseudo-polynomial"),
        ("Unit II · Divide and conquer", "Meet in the middle", ["List every basket of each half of the foods", "Randomized quicksort one half by cost", "Binary-search the best partner"],
         "542 billion per half: skipped on 30 foods"),
        ("Unit IV · Backtracking", "Branch and bound", ["Depth-first over the quantity of each food", "Cut by a fractional-knapsack score bound", "and by a nutrient-feasibility bound"],
         "13.4 million nodes at ₹2,000"),
    ]
    els = [title("Four algorithms, one basket problem")]
    for i, (tag, name, lines, stat) in enumerate(cells):
        x, y = 64 + (i % 2) * 592, 128 + (i // 2) * 256
        els += [card(x, y, 560, 236),
                text(x + 24, y + 16, 512, 26, [run(tag, 14, True, GREEN)]),
                text(x + 24, y + 46, 512, 40, [run(name, 22, True)]),
                bullets(x + 24, y + 90, 512, 100, lines, 15, GREY, gap=3),
                text(x + 24, y + 196, 512, 34, [run(stat, 18, True, GREEN)])]
    els += [text(64, 644, 1152, 26, [run("Greedy and DP ignore the nutrient minimums; meet in the middle and branch and bound enforce them.", 15, color=GREY)]),
            FOOTER, *chrome(4, "03 · Algorithms")]
    page(4, "Four algorithms, one basket problem", "data", "two_by_two_grid", els)


def info_card(x, y, w, h, tag, name, lines, stat):
    return [card(x, y, w, h),
            text(x + 24, y + 16, w - 48, 26, [run(tag, 14, True, GREEN)]),
            text(x + 24, y + 46, w - 48, 40, [run(name, 22, True)]),
            bullets(x + 24, y + 90, w - 48, 100, lines, 15, GREY, gap=3),
            text(x + 24, y + h - 42, w - 48, 34, [run(stat, 18, True, GREEN)])]


def integer_program():
    page(5, "The exact reference and why it is hard", "content", "left_text_right_image", [
        title("The exact reference and why it is hard"),
        *info_card(64, 128, 600, 236, "Unit VI · Integer program", "Own simplex + branch and bound",
                   ["Two-phase bounded simplex (Dantzig, Bland fallback)", "Branch on the most fractional pack count", "The LP bound already includes the minimums"],
                   "₹2,000 proven optimal in 1,951 nodes"),
        *info_card(64, 384, 600, 236, "Unit VI · NP-hardness", "Subset sum reduces to BasketBound",
                   ["Each number becomes a food: price = score = number", "Best score = target exactly when a subset exists", "Built in O(n); the DP's Θ(n·T) is pseudo-polynomial"],
                   "NP-hard, and a basket is checked in Θ(n)"),
        *screenshot("hi-subset.png", 716, 152, 488),
        text(704, 540, 512, 60, [run("Live in the Algorithm lab: 3, 34, 4, 12, 5, 2 with target 9 gives 4 + 5 = 9.", 15, color=GREY)]),
        FOOTER, *chrome(5, "04 · Exact answer + NP-hardness"),
    ])


def results():
    page(6, "Results: one optimum, and who gets close", "data", "chart_with_insight", [
        title("Results: one optimum, and who gets close"),
        *screenshot("hi-compare.png", 76, 140, 680),
        text(64, 580, 720, 30, [run("Five algorithms on the same ₹2,000 problem, in the Algorithm lab", 15, color=GREY)]),
        card(800, 128, 416, 520, TINT),
        text(824, 148, 368, 26, [run("Optimum at ₹2,000", 14, True, GREEN)]),
        text(824, 176, 368, 104, [run("₹1,991", 56, True, GREEN)]),
        text(824, 284, 368, 32, [run("score 11.921 · all 6 targets met", 16, True)]),
        bullets(824, 330, 368, 300, [
            "Binding: calcium 100%, vitamin A 101%",
            "Greedy 107.2%, DP 107.8%: higher only by breaking minimums",
            "Branch and bound matches, after 13,434,600 nodes vs 1,951",
            "At ₹5,000 every algorithm agrees",
        ], 15, gap=4),
        FOOTER, *chrome(6, "05 · Results"),
    ])


def two_baskets():
    page(7, "Essentials first, then extras", "content", "hero_big_number", [
        title("Essentials first, then extras"),
        text(64, 132, 640, 132, [run("₹1,415", 72, True, GREEN)]),
        text(64, 270, 640, 60, [run("the least money that reaches every nutrient target: Basket 1", 18, color=GREY)]),
        bullets(64, 340, 780, 300, [
            "Basket 1: a min-cost covering integer program (Unit VI)",
            "Basket 2: the ₹585 left, spent on a second priority by the DP (Unit III): ₹583 spent, ₹1,998 in total",
            "Shown only when money is left: from ₹1,415 to ₹1,420 nothing more fits, so there is one basket",
            "Honest trade-off: the single optimised basket gives 8.3% more nutrition at ₹2,000 and 0.8% more at ₹5,000",
        ]),
        *screenshot("hi-nutrition.png", 944, 136, 256),
        FOOTER, *chrome(7, "06 · Our extension"),
    ])


def where_to_buy():
    apps = [("Zepto", "₹2,115", "short of amla"), ("Instamart", "₹1,982", "short of soya bean and amla"), ("Blinkit", "₹2,397", "short of amaranth leaves")]
    els = [title("Where to buy: Blinkit, Zepto, Instamart")]
    for i, (name, total, note) in enumerate(apps):
        x = 64 + i * 288
        els += [card(x, 128, 264, 200), text(x + 20, 146, 224, 30, [run(name, 20, True)]),
                text(x + 20, 184, 224, 74, [run(total, 40, True)]), text(x + 20, 262, 224, 56, [run(note, 15, color=GREY)])]
    els += [card(928, 128, 288, 200, TINT), text(948, 146, 248, 30, [run("Best split", 20, True, GREEN)]),
            text(948, 184, 248, 74, [run("₹2,240", 40, True, GREEN)]), text(948, 262, 248, 56, [run("every pack, on all three apps", 15)]),
            bullets(64, 368, 680, 280, [
                "The same ₹2,000 basket priced on each app, delivery included (free above ₹99); prices from October 2026, Mumbai",
                "No single app has every food, so a single-app total is a smaller order",
                "Best split: every combination of apps (Unit II) × an integer program with free-delivery flags (Unit VI); ₹15 cheaper than adding fees afterwards",
                "The min cut of a min-cost max-flow (Unit V) names what no app can supply",
            ], 15),
            *screenshot("hi-split.png", 820, 372, 384), FOOTER, *chrome(8, "07 · Where to buy")]
    page(8, "Where to buy: Blinkit, Zepto, Instamart", "data", "kpi_cards_row", els)


def syllabus_and_tests():
    units = [("Unit I", "Complexity · binary search · BFS for the min cut"), ("Unit II", "Merge sort · randomized quicksort · meet in the middle · app subsets"),
             ("Unit III", "Bounded-knapsack DP · the extras basket"), ("Unit IV", "Fractional greedy · branch and bound"),
             ("Unit V", "Min-cost max-flow and min cut across grocery apps"), ("Unit VI", "Own simplex + integer programs · subset sum reduces to BasketBound (NP-hard)")]
    els = [title("All six DAA units, tested end to end")]
    for i, (unit, uses) in enumerate(units):
        x, y = 64 + (i % 3) * 392, 128 + (i // 3) * 196
        els += [card(x, y, 368, 176), text(x + 20, y + 18, 328, 30, [run(unit, 20, True, GREEN)]), text(x + 20, y + 56, 328, 110, [run(uses, 16)])]
    els += [card(64, 532, 1152, 116, TINT),
            text(88, 548, 1104, 90, [[run("Tested: ", 16, True, GREEN), run("21 automated test groups against brute force · 13 bad-input API checks · a cross-file data check", 16)],
                                     [run("Web app: ", 16, True, GREEN), run("Plan → Basket → Where to buy for shoppers, an Algorithm lab for the DAA side; about 50 ms per basket", 16)]]),
            FOOTER, *chrome(9, "08 · Syllabus and quality")]
    page(9, "All six DAA units, tested end to end", "content", "three_column_cards", els)


def thank_you():
    # One text box per line, so polish.py can put a link on the GitHub and demo lines alone.
    page(10, "Thank you. Questions?", "closing", "closing_thank_you", [
        text(64, 136, 1152, 122, [run("Thank you", 66, True, WHITE)], "center"),
        text(64, 266, 1152, 56, [run("Questions?", 30, color=WHITE)], "center"),
        {"type": "shape", "shape": "rect", "x": 592, "y": 340, "w": 96, "h": 4, "fill": WHITE},
        text(64, 372, 1152, 40, [run("github.com/hiteshfirke/basketbound", 20, True, WHITE)], "center"),
        text(64, 416, 1152, 36, [run("Live demo: make run, then open localhost:8080", 18, color=WHITE)], "center"),
        text(64, 470, 1152, 80, [[run("Hitesh Firke · Laxmikant Kadam · Aayush Kore · Rajat Kumar · Division E", 18, color=WHITE)],
                                 [run("Guide: Prof. Vijayendra Gaikwad · Vishwakarma Institute of Technology", 18, color=WHITE)]], "center"),
        *chrome(10, None, dark=True),
    ], background=GREEN)


if __name__ == "__main__":
    cover()
    problem()
    solution()
    algorithms()
    integer_program()
    results()
    two_baskets()
    where_to_buy()
    syllabus_and_tests()
    thank_you()
    print("wrote pages 01-10")
