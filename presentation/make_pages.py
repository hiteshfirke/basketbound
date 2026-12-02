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


def shape(kind, x, y, w, h, fill=None, stroke=None, label=None, size=14, color=INK, bold=False, **extra):
    """A shape; `label` is a string or a list of lines (the first one bold when `bold`)."""
    e = {"type": "shape", "shape": kind, "x": x, "y": y, "w": w, "h": h}
    if fill:
        e["fill"] = fill
    if stroke:
        e["stroke"] = {"color": stroke, "widthPt": 1.5}
    if label:
        lines = [label] if isinstance(label, str) else label
        e["paragraphs"] = [{"align": "center", "lineSpacingPct": 100, "runs": [run(l, size, bold and i == 0, color)]} for i, l in enumerate(lines)]
    e.update(extra)
    return e


def arrow(x, y, w=32, h=24):
    return shape("rightArrow", x, y, w, h, GREEN)


def connect(x1, y1, x2, y2):
    """A line from (x1, y1) down to (x2, y2)."""
    return shape("line", min(x1, x2), y1, max(abs(x2 - x1), 1), y2 - y1, stroke=GREY, **({"flipH": True} if x2 < x1 else {}))


def problem():
    formula = [run(line, 17, color=INK, font="Courier New") for line in [
        "maximise    Σ v_i · x_i",
        "subject to  Σ c_i · x_i ≤ B",
        "            Σ n_ik · x_i ≥ m_k",
        "            0 ≤ x_i ≤ q_i, whole",
    ]]
    meters = [("Fibre", 322), ("Vitamin C", 311), ("Iron", 199), ("Protein", 159), ("Vitamin A", 101), ("Calcium", 100)]
    scale = 340 / 350  # px per % of target
    els = [title("₹2,000 a month: what should we buy?"),
           text(64, 132, 560, 132, [run("₹1,991", 72, True, GREEN)]),
           text(64, 268, 560, 60, [run("buys 54 packs that meet all 6 nutrient targets: the best basket for the budget", 18, color=GREY)]),
           card(64, 342, 560, 298),
           text(88, 358, 512, 24, [run("Each monthly target at ₹2,000 (line = 100%)", 14, True, GREEN)])]
    for i, (name, pct) in enumerate(meters):
        y = 394 + i * 39
        els += [text(88, y, 104, 22, [run(name, 14)]),
                shape("rect", 196, y + 3, 340, 16, LINE),
                shape("rect", 196, y + 3, round(pct * scale), 16, GREEN),
                text(540, y, 64, 22, [run(f"{pct}%", 14, True)], "right")]
    els += [shape("rect", 196 + round(100 * scale) - 1, 388, 2, 240, INK),
            card(664, 140, 552, 500),
            text(688, 164, 504, 30, [run("The integer program", 18, True)]),
            {"type": "text", "x": 688, "y": 214, "w": 504, "h": 200, "valign": "top",
             "paragraphs": [{"lineSpacingPct": 130, "runs": [r]} for r in formula]},
            shape("rect", 688, 430, 504, 1, LINE),
            text(688, 446, 504, 180, [run("x_i packs of food i · c_i price · B budget · q_i monthly limit · n_ik amount of nutrient k per pack · "
                                          "m_k monthly minimum for nutrient k · v_i score of one pack: its % of each RDA, weighted by the user's priority", 15, color=GREY)]),
            FOOTER, *chrome(2, "01 · The problem")]
    page(2, "₹2,000 a month: what should we buy?", "content", "left_text_right_image", els)


def solution():
    steps = [("1", "Plan", "Pick a monthly budget, a nutrition priority (balanced, protein, iron and calcium, or vitamins) and the foods you eat"),
             ("2", "Basket", "An exact integer program chooses how many packs of each food: the most nutrition, every target met, within budget"),
             ("3", "Where to buy", "The basket priced on Blinkit, Zepto and Instamart with delivery fees, and the cheapest way to split the order")]
    els = [title("Our solution: plan, basket, where to buy")]
    for i, (num, name, body) in enumerate(steps):
        x = 64 + i * 400
        els += [card(x, 128, 352, 320), text(x + 24, 150, 304, 80, [run(num, 48, True, GREEN)]),
                text(x + 24, 236, 304, 40, [run(name, 22, True)]), text(x + 24, 284, 304, 130, [run(body, 16, color=GREY)])]
        if i < 2:
            els.append(arrow(x + 360, 274, 32, 28))
    els += [card(64, 472, 1152, 140, TINT),
            text(88, 492, 1104, 116, [[run("Result: ", 16, True, GREEN), run("₹1,991 of ₹2,000 buys a basket that meets all 6 targets, in about 50 ms; the best split costs ₹2,240 delivered", 16)],
                                      [run("Real data: ", 16, True, GREEN), run("30 foods priced from DoCA and JioMart, IFCT 2017 nutrients, ICMR-NIN 2020 targets, 86 of 90 app prices read from the apps", 16)]]),
            FOOTER, *chrome(3, "02 · Our solution")]
    page(3, "Our solution: plan, basket, where to buy", "content", "three_column_cards", els)


def algo_card(x, y, tag, name, diagram, stat):
    return [card(x, y, 560, 228),
            text(x + 24, y + 14, 512, 64, [[run(tag, 14, True, GREEN)], [run(name, 22, True)]]),
            *diagram,
            text(x + 24, y + 186, 512, 30, [run(stat, 16, True, GREEN)])]


def greedy_diagram(x0, y0):
    """Budget ₹10 at 40 px per rupee: greedy takes the best ratio first and strands ₹4."""
    return [text(x0, y0 + 6, 96, 22, [run("Greedy: 7", 14, True)]),
            shape("rect", x0 + 104, y0, 236, 32, GREEN, label="₹6 · score 7", color=WHITE, bold=True),
            shape("rect", x0 + 344, y0, 156, 32, LINE, label="unused", color=GREY),
            text(x0, y0 + 50, 96, 22, [run("Best: 10", 14, True)]),
            shape("rect", x0 + 104, y0 + 44, 196, 32, TINT, GREEN, label="₹5 · score 5", color=GREEN, bold=True),
            shape("rect", x0 + 304, y0 + 44, 196, 32, TINT, GREEN, label="₹5 · score 5", color=GREEN, bold=True)]


def dp_diagram(x0, y0):
    cells = ["₹0", "…", "b − c", "…", "b", "B"]
    els = [text(x0, y0, 512, 22, [run("best[b] = max(best[b], best[b − c] + v)", 15, font="Courier New")])]
    for i, c in enumerate(cells):
        fill, color = {2: (TINT, GREEN), 4: (GREEN, WHITE)}.get(i, (WHITE, GREY))
        els.append(shape("rect", x0 + i * 86, y0 + 50, 80, 36, fill, LINE if fill == WHITE else GREEN, label=c, color=color, bold=True))
    els.append(shape("lineArrow", x0 + 2 * 86 + 40, y0 + 38, 2 * 86, 1, stroke=GREEN))
    return els


def mitm_diagram(x0, y0):
    return [shape("rect", x0, y0, 204, 36, TINT, GREEN, label="Half A: all baskets", color=GREEN, bold=True),
            shape("rect", x0, y0 + 48, 204, 36, TINT, GREEN, label="Half B: sorted by cost", color=GREEN, bold=True),
            arrow(x0 + 212, y0 + 6), arrow(x0 + 212, y0 + 54),
            shape("rect", x0 + 252, y0, 260, 84, GREEN, label=["Binary-search each", "basket's best partner"], color=WHITE, bold=True)]


def bnb_diagram(x0, y0):
    """A search tree: grey nodes are cut by a bound before they are explored."""
    nodes = [(256, 12, TINT), (136, 46, LINE), (376, 46, TINT), (316, 80, LINE), (436, 80, GREEN)]
    edges = [(0, 1), (0, 2), (2, 3), (2, 4)]
    els = [connect(x0 + nodes[a][0], y0 + nodes[a][1] + 12, x0 + nodes[b][0], y0 + nodes[b][1] - 12) for a, b in edges]
    els += [shape("ellipse", x0 + cx - 12, y0 + cy - 12, 24, 24, fill, GREEN if fill != LINE else GREY) for cx, cy, fill in nodes]
    els.append(text(x0, y0 + 64, 220, 22, [run("grey: cut by a bound", 14, color=GREY)]))
    return els


def algorithms():
    els = [title("Four algorithms, one basket problem"),
           *algo_card(64, 128, "Unit IV · Greedy", "Greedy", greedy_diagram(88, 220), "Budget ₹10: greedy 7, best 10 · Θ(n log n)"),
           *algo_card(656, 128, "Unit III · Dynamic programming", "Bounded-knapsack DP", dp_diagram(680, 214), "Θ(B · N), N = pack bundles: pseudo-polynomial"),
           *algo_card(64, 372, "Unit II · Divide and conquer", "Meet in the middle", mitm_diagram(88, 462), "542 billion per half: skipped on 30 foods"),
           *algo_card(656, 372, "Unit IV · Backtracking", "Branch and bound", bnb_diagram(680, 456), "13.4 million nodes at ₹2,000"),
           text(64, 614, 1152, 26, [run("Greedy and DP ignore the nutrient minimums; meet in the middle and branch and bound enforce them.", 15, color=GREY)]),
           FOOTER, *chrome(4, "03 · Algorithms")]
    page(4, "Four algorithms, one basket problem", "data", "two_by_two_grid", els)


def integer_program():
    x, y = 64, 128
    steps = ["LP relaxation", "Branch on a fractional x_i", "Bound and prune", "Proven optimum"]
    flow = [shape("chevron", x + 24 + i * 138, y + 92, 144, 64, GREEN if i == 3 else TINT, label=s, color=WHITE if i == 3 else INK, bold=i == 3)
            for i, s in enumerate(steps)]
    x2, y2 = 64, 384
    boxes = [(["Subset sum", "3, 34, 4, 12, 5, 2", "target 9"], TINT, INK), (["BasketBound", "price = score", "budget = 9"], TINT, INK),
             (["Best score = 9", "4 + 5 = 9: yes"], GREEN, WHITE)]
    reduction = []
    for i, (label, fill, color) in enumerate(boxes):
        reduction.append(shape("rect", x2 + 24 + i * 196, y2 + 84, 160, 96, fill, GREEN, label=label, color=color, bold=True))
        if i < 2:
            reduction.append(arrow(x2 + 190 + i * 196, y2 + 120, 28, 24))
    page(5, "The exact reference and why it is hard", "content", "left_text_right_image", [
        title("The exact reference and why it is hard"),
        card(x, y, 600, 236), text(x + 24, y + 14, 552, 64, [[run("Unit VI · Integer program", 14, True, GREEN)], [run("Own simplex + branch and bound", 22, True)]]),
        *flow,
        text(x + 24, y + 194, 552, 30, [run("Optimum at ₹2,000 proven in 1,951 nodes", 16, True, GREEN)]),
        card(x2, y2, 600, 236), text(x2 + 24, y2 + 14, 552, 64, [[run("Unit VI · NP-hardness", 14, True, GREEN)], [run("Subset sum reduces to BasketBound", 22, True)]]),
        *reduction,
        text(x2 + 24, y2 + 194, 552, 30, [run("Built in O(n), so BasketBound is NP-hard", 16, True, GREEN)]),
        *screenshot("hi-subset.png", 716, 152, 488),
        text(704, 540, 512, 30, [run("The same reduction, live in the Algorithm lab", 15, color=GREY)]),
        FOOTER, *chrome(5, "04 · Exact answer + NP-hardness"),
    ])


def results():
    rows = [("Greedy", 107.2, AMBER), ("DP", 107.8, AMBER), ("Branch and bound", 100, GREEN), ("Integer program", 100, GREEN)]
    els = [title("Results: one optimum, and who gets close"),
           *screenshot("hi-compare.png", 76, 140, 680),
           text(64, 580, 720, 30, [run("Four algorithms plus the integer program, on the same ₹2,000 problem", 15, color=GREY)]),
           card(800, 128, 416, 520, TINT),
           text(824, 144, 368, 26, [run("Optimum at ₹2,000", 14, True, GREEN)]),
           text(824, 174, 368, 100, [run("₹1,991", 56, True, GREEN)]),
           text(824, 278, 368, 28, [run("score 11.921 · all 6 targets met", 16, True)]),
           text(824, 320, 368, 22, [run("Score against the optimum", 14, True, GREEN)])]
    for i, (name, pct, fill) in enumerate(rows):
        y = 350 + i * 34
        els += [text(824, y, 176, 22, [run(name, 14)]),
                shape("rect", 1004, y + 2, round(pct * 1.1), 18, fill),
                text(1124, y, 72, 22, [run(f"{pct:g}%", 14, True)], "right")]
    els += [text(824, 488, 368, 24, [run("amber: breaks a nutrient minimum", 14, color=GREY)]),
            text(824, 524, 368, 50, [[run("Nodes searched: ", 14, True), run("branch and bound 13,434,600, integer program 1,951", 14)]]),
            text(824, 584, 368, 50, [run("Binding: calcium 100%, vitamin A 101% · at ₹5,000 greedy is within 0.002%", 14, color=GREY)]),
            FOOTER, *chrome(6, "05 · Results")]
    page(6, "Results: one optimum, and who gets close", "data", "chart_with_insight", els)


def two_baskets():
    px = 752 / 2000  # bar width per rupee
    page(7, "Essentials first, then extras", "content", "hero_big_number", [
        title("Essentials first, then extras"),
        text(64, 128, 780, 132, [run("₹1,415", 72, True, GREEN)]),
        text(64, 262, 780, 32, [run("the least money that reaches every nutrient target: Basket 1", 18, color=GREY)]),
        card(64, 312, 800, 336),
        text(88, 328, 360, 22, [run("Budget ₹2,000", 14, True, GREEN)]),
        text(480, 328, 360, 22, [run("₹1,998 spent in total", 14, True)], "right"),
        shape("rect", 88, 358, round(1415 * px), 48, GREEN, label="Basket 1 · ₹1,415", color=WHITE, bold=True),
        shape("rect", 88 + round(1415 * px), 358, round(583 * px), 48, TINT, GREEN, label="Basket 2 · ₹583", color=GREEN, bold=True),
        shape("rect", 88, 432, 220, 96, TINT, GREEN, label=["Cheapest basket that meets every target", "integer program, Unit VI"], color=INK, bold=True),
        arrow(314, 468),
        shape("diamond", 352, 432, 156, 96, AMBER, label="Money left?", color=INK, bold=True),
        text(512, 444, 40, 20, [run("yes", 14, True, GREEN)], "center"),
        arrow(514, 468),
        shape("rect", 552, 432, 288, 96, TINT, GREEN, label=["Spend it on a second priority", "DP, Unit III"], color=INK, bold=True),
        text(280, 534, 300, 22, [run("no: one basket (₹1,415 to ₹1,420)", 14, color=GREY)], "center"),
        text(88, 574, 752, 50, [run("Trade-off: one optimised basket gives 8.3% more nutrition at ₹2,000 and 0.8% more at ₹5,000", 15)]),
        *screenshot("hi-nutrition.png", 944, 136, 256),
        FOOTER, *chrome(7, "06 · Our extension"),
    ])


def where_to_buy():
    apps = [("Blinkit", "₹2,397", "short of amaranth leaves"), ("Zepto", "₹2,115", "short of amla"), ("Instamart", "₹1,982", "short of soya bean and amla")]
    els = [title("Where to buy: Blinkit, Zepto, Instamart")]
    for i, (name, total, note) in enumerate(apps):
        x = 64 + i * 288
        els += [card(x, 128, 264, 184), text(x + 20, 144, 224, 30, [run(name, 20, True)]),
                text(x + 20, 180, 224, 70, [run(total, 40, True)]), text(x + 20, 254, 224, 50, [run(note, 15, color=GREY)])]
    els += [card(928, 128, 288, 184, TINT), text(948, 144, 248, 30, [run("Best split", 20, True, GREEN)]),
            text(948, 180, 248, 70, [run("₹2,240", 40, True, GREEN)]), text(948, 254, 248, 50, [run("every pack, on all three apps", 15)])]
    px = 1104 / 2240
    split = [("Blinkit ₹1,333", 1333, GREEN, WHITE), ("Zepto ₹234", 234, AMBER, INK), ("Instamart ₹673", 673, TINT, GREEN)]
    els += [card(64, 336, 1152, 312), text(88, 352, 1104, 22, [run("The best split: what each app delivers", 14, True, GREEN)])]
    x = 88
    for label, amount, fill, color in split:
        w = round(amount * px)
        els.append(shape("rect", x, 382, w, 44, fill, GREEN if fill == TINT else None, label=label, color=color, bold=True))
        x += w
    method = [["Every combination of apps", "Unit II"], ["Integer program, free-delivery flags", "Unit VI · ₹15 less than adding fees later"],
              ["Min cut of a min-cost max-flow", "Unit V · names what no app can supply"]]
    for i, label in enumerate(method):
        els.append(shape("rect", 88 + i * 384, 446, 336, 100, TINT, GREEN, label=label, color=INK, bold=True))
        if i < 2:
            els.append(arrow(430 + i * 384, 484, 36, 24))
    els += [text(88, 566, 1104, 60, [run("Delivery included (free above ₹99) · prices from October 2026, Mumbai · no single app has every food, so a single-app total is a smaller order", 14, color=GREY)]),
            FOOTER, *chrome(8, "07 · Where to buy")]
    page(8, "Where to buy: Blinkit, Zepto, Instamart", "data", "kpi_cards_row", els)


def syllabus_and_tests():
    units = [("Unit I", "Complexity · binary search · BFS for the min cut"), ("Unit II", "Merge sort · randomized quicksort · meet in the middle · app subsets"),
             ("Unit III", "Bounded-knapsack DP · the extras basket"), ("Unit IV", "Fractional greedy · branch and bound"),
             ("Unit V", "Min-cost max-flow and min cut across grocery apps"), ("Unit VI", "Own simplex + integer programs · subset sum reduces to BasketBound (NP-hard)")]
    els = [title("All six DAA units, tested end to end")]
    for i, (unit, uses) in enumerate(units):
        x, y = 64 + (i % 3) * 392, 128 + (i // 3) * 172
        els += [card(x, y, 368, 156), text(x + 20, y + 16, 328, 30, [run(unit, 20, True, GREEN)]), text(x + 20, y + 52, 328, 96, [run(uses, 16)])]
    stats = [("21", "test groups; exact solvers vs brute force"), ("13", "bad-input checks on the web API"), ("50 ms", "per basket in the web app (integer program)")]
    for i, (num, label) in enumerate(stats):
        x = 64 + i * 392
        els += [card(x, 484, 368, 156, TINT), text(x + 20, 500, 328, 70, [run(num, 40, True, GREEN)]), text(x + 20, 574, 328, 56, [run(label, 15)])]
    els += [FOOTER, *chrome(9, "08 · Syllabus and quality")]
    page(9, "All six DAA units, tested end to end", "content", "three_column_cards", els)


def thank_you():
    # One text box per line, so polish.py can put a link on the GitHub and demo lines alone.
    page(10, "Thank you. Questions?", "closing", "closing_thank_you", [
        text(64, 136, 1152, 122, [run("Thank you", 66, True, WHITE)], "center"),
        text(64, 266, 1152, 56, [run("Questions?", 30, color=WHITE)], "center"),
        {"type": "shape", "shape": "rect", "x": 592, "y": 340, "w": 96, "h": 4, "fill": WHITE},
        text(64, 372, 1152, 40, [run("github.com/hiteshfirke/basketbound", 20, True, WHITE)], "center"),
        text(64, 416, 1152, 36, [run("Live demo: make run, then open localhost:8080", 18, color=WHITE)], "center"),
        text(64, 470, 1152, 80, [[run("20 – Hitesh Firke · 68 – Laxmikant Kadam · 73 – Aayush Kore · 75 – Rajat Kumar · Division E", 18, color=WHITE)],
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
