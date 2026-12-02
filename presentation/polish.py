"""Adds the interactive layer to the built deck: transitions, animations, links, card
shadows, tighter corners and speaker notes.

    python3 presentation/polish.py presentation/deck.pptx presentation/BasketBound.pptx

Element order in the built deck matches each page spec (pages/NN.json), so roles come from
the spec: cards (roundRect), the title, the section label, footer and progress bar (chrome),
big numbers, bullet lists and screenshots.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).parent
KEY_NUMBERS = {"₹1,991", "₹1,415", "₹2,240"}  # pulse once everything has appeared
LINKS = {"github.com/hiteshfirke/basketbound": "https://github.com/hiteshfirke/basketbound",
         "Live demo: make run, then open localhost:8080": "http://localhost:8080"}
NOTES = [
    "Introduce the team and the question: with a fixed monthly grocery budget, which foods and how many packs give the most nutrition while meeting every nutrient target?",
    "₹1,991 is the best basket at ₹2,000: 54 packs that meet all six targets. The formula on the right is the integer program every exact method solves. It is a bounded knapsack with covering constraints, which makes it NP-hard.",
    "Our solution in three steps. Plan: the shopper sets a budget, a priority and the foods they eat. Basket: an exact integer program picks the packs, with every target met. Where to buy: the basket is priced on three apps and split the cheapest way. It all runs on real, traceable data.",
    "Four algorithms from the syllabus. Greedy and DP are fast but ignore the minimums. Meet in the middle and branch and bound respect them, but one refuses 30 foods (542 billion combinations per half) and the other needs 13.4 million nodes.",
    "The exact reference: our own simplex inside branch and bound proves the optimum in 1,951 nodes. Then NP-hardness: subset sum reduces to BasketBound in linear time, and the demo in the app shows it live.",
    "Every exact method agrees on ₹1,991. Greedy and DP look better than 100% only because they break calcium and vitamin A. Branch and bound gets there too, but with millions of nodes against 1,951.",
    "Our extension: first the cheapest basket that reaches every target, ₹1,415, then the money left goes on a second priority. We show the trade-off honestly: the single optimised basket gives 8.3% more nutrition.",
    "Where to buy: no single app sells everything in the amounts needed, so a single-app total is a smaller order. The best split buys every pack for ₹2,240, using an integer program over app combinations with free-delivery flags.",
    "All six DAA units do real work in the project, and the work is tested: 21 test groups, with every exact solver checked against brute force, API checks for bad input, and a data check. The web app answers in about 50 milliseconds.",
    "Thank you. The code is on GitHub, and the live demo runs with make run. We are happy to take questions.",
]


def genoffice(*args):
    run = subprocess.run(["genoffice", *args, "--json"], capture_output=True, text=True)
    out = json.loads(run.stdout)
    if out.get("status") == "error":
        sys.exit(f"genoffice {args[0]} {args[1]}: {out.get('message')}")
    return out


def inside(inner, outer):
    return (outer["x"] <= inner["x"] and outer["y"] <= inner["y"]
            and inner["x"] + inner["w"] <= outer["x"] + outer["w"] and inner["y"] + inner["h"] <= outer["y"] + outer["h"])


def is_chrome(e):
    """Section label, footer, slide number, progress bar: they stay put so morph can move them."""
    return e["y"] < 40 or e["y"] >= 676


def first_size(e):
    runs = [r for p in e.get("paragraphs", []) for r in p["runs"]]
    return runs[0].get("sizePt", 0) if runs else 0


def plain(e):
    return "".join(r["text"] for p in e.get("paragraphs", []) for r in p["runs"])


def slide_ops(n, spec, ids):
    ops = [{"op": "setTransition", "target": {"slide": n}, "kind": "fade" if n == 0 else "morph"},
           {"op": "setNotes", "target": {"slide": n}, "text": NOTES[n]}]
    els = spec["elements"]
    for e, el in zip(els, ids):
        if e.get("shape") == "roundRect":
            ops += [{"op": "setShapeAdjust", "target": {"slide": n, "el": el}, "adjust": {"adj": 6000}},
                    {"op": "setEffects", "target": {"slide": n, "el": el},
                     "effects": {"shadow": {"color": "#11182722", "blurRad": 101600, "dist": 25400, "dirDeg": 90}}}]
        if e["type"] == "text" and plain(e) in LINKS:
            ops.append({"op": "setLink", "target": {"slide": n, "el": el}, "link": {"kind": "url", "url": LINKS[plain(e)]}})

    # Animation groups in reading order: a card moves with everything inside it.
    title_seen = False
    groups, owned = [], set()
    for i, e in enumerate(els):
        if is_chrome(e) or i in owned:
            continue
        if e["type"] == "text" and not title_seen and n > 0 and first_size(e) >= 32:
            title_seen = True  # the title is there when the slide arrives
            continue
        if n == 0 and e["type"] == "shape" and e["x"] < 512:
            continue  # the cover's green block and basket mark
        members = [i]
        if e.get("shape") == "roundRect":
            members += [j for j, f in enumerate(els) if j != i and j not in owned and not is_chrome(f) and inside(f, e)]
        owned.update(members)
        groups.append((e["y"], e["x"], members))
    groups.sort()

    pulse = []
    for k, (_, _, members) in enumerate(groups):
        lead = els[members[0]]
        loose_bullets = len(members) == 1 and lead["type"] == "text" and lead["paragraphs"][0].get("bullet")
        if loose_bullets:  # one point per click, so the speaker sets the pace
            for p in range(len(lead["paragraphs"])):
                ops.append({"op": "addAnimation", "target": {"slide": n, "el": ids[members[0]]}, "effect": "fade",
                            "trigger": "onClick", "duration": 400, "paragraph": p})
            continue
        effect = "zoom" if lead["type"] == "text" and first_size(lead) >= 56 else "fade"
        for m_i, m in enumerate(members):
            ops.append({"op": "addAnimation", "target": {"slide": n, "el": ids[m]}, "effect": effect if m_i == 0 else "fade",
                        "trigger": "afterPrev" if m_i == 0 else "withPrev", "duration": 450, "delay": 80 if m_i == 0 and k else 0})
            if els[m]["type"] == "text" and plain(els[m]) in KEY_NUMBERS:
                pulse.append(ids[m])
    for el in pulse:
        ops.append({"op": "addAnimation", "target": {"slide": n, "el": el}, "effect": "pulse", "trigger": "afterPrev", "duration": 600})
    return ops


def main():
    src, out = sys.argv[1], sys.argv[2]
    deck = genoffice("slides", "read", src)["detail"]["pages"]
    ops = []
    for n, page in enumerate(deck):
        spec = json.loads((HERE / "pages" / f"{n + 1:02d}.json").read_text())
        ids = [e["id"] for e in page["elements"]]
        if len(ids) != len(spec["elements"]):
            sys.exit(f"slide {n + 1}: {len(ids)} elements in the deck, {len(spec['elements'])} in the spec")
        ops += slide_ops(n, spec, ids)
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(ops, f)
    result = genoffice("slides", "apply", src, "--ops", f.name, "--out", out, "--force")
    print(f"{len(ops)} ops applied -> {out}: {result.get('summary')}")


if __name__ == "__main__":
    main()
