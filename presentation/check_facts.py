"""Fails when a slide shows a figure that presentation/facts.md does not list.

    python3 presentation/check_facts.py presentation/pages

A figure is a rupee amount (₹2,240), a percentage (8.3%), a decimal (11.921) or a whole
number of three or more digits (1,951 or 2026). The same pattern reads the allowed figures
out of facts.md, so a figure is allowed exactly when facts.md spells it the same way.
"""
import json
import re
import sys
from pathlib import Path

FIGURE = re.compile(r"₹[\d,]+|\d+(?:\.\d+)?%|\d+\.\d+|(?<![\d.,])\d{1,3}(?:,\d{3})+(?!\d|[.,]\d)|(?<![\d.,])\d{3,}(?![\d.,])")
FACTS = Path(__file__).with_name("facts.md")


def figures(text):
    return {m.rstrip(",") for m in FIGURE.findall(text)}


def page_text(node):
    """Every "text" string anywhere in a page spec."""
    if isinstance(node, dict):
        return " ".join(page_text(v) if k != "text" else str(v) for k, v in node.items())
    if isinstance(node, list):
        return " ".join(page_text(v) for v in node)
    return ""


def main():
    pages = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).with_name("pages"))
    allowed = figures(FACTS.read_text())
    problems = []
    for path in sorted(pages.glob("*.json")):
        for fig in sorted(figures(page_text(json.loads(path.read_text()))) - allowed):
            problems.append(f'{path.name}: "{fig}" not in facts.md')
    for p in problems:
        print(p)
    if problems:
        sys.exit(f"{len(problems)} figure(s) not in facts.md")
    print("figures OK")


if __name__ == "__main__":
    main()
