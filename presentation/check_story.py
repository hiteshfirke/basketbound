"""Check command for the fleet-hq story loop (one slide page per story).

    python3 presentation/check_story.py presentation/prd.json

The story being verified is the lowest-priority story still marked passes: false (the
runner flips it only after this exits 0). Its page file must exist, and every page written
so far must pass `genoffice slides check` (no errors, no audit findings, no off-palette
colours) and check_facts.py (every figure listed in facts.md).
"""
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
PAGES = HERE / "pages"


def current_story(prd_path):
    stories = json.loads(Path(prd_path).read_text())["userStories"]
    todo = [s for s in stories if not s.get("passes")]
    return min(todo, key=lambda s: s.get("priority", 0)) if todo else None


def page_problems(path):
    run = subprocess.run(["genoffice", "slides", "check", str(path), "--json"], capture_output=True, text=True)
    try:
        out = json.loads(run.stdout)
    except ValueError:
        return [f"{path.name}: genoffice gave no JSON: {run.stderr.strip()[:300]}"]
    detail = out.get("detail", {})
    problems = []
    if out.get("status") == "error":
        problems.append(f"{path.name}: {out.get('message')}")
    problems += [f"{path.name}: audit {a}" for a in detail.get("audit", [])]
    problems += [f"{path.name}: {f['message']}" for f in detail.get("outline", {}).get("findings", []) if f.get("level") == "error"]
    problems += [f"{path.name}: colour {c} is not in style.md" for c in detail.get("style", {}).get("offPalette", [])]
    problems += [f"{path.name}: image failed {i}" for i in detail.get("imageFailures", [])]
    return problems


def main():
    story = current_story(sys.argv[1] if len(sys.argv) > 1 else HERE / "prd.json")
    problems = []
    if story and not (PAGES / f"{story['page']}.json").exists():
        problems.append(f"{story['id']}: presentation/pages/{story['page']}.json was not written")
    for path in sorted(PAGES.glob("[0-9][0-9].json")):
        problems += page_problems(path)
    facts = subprocess.run([sys.executable, str(HERE / "check_facts.py"), str(PAGES)], capture_output=True, text=True)
    if facts.returncode != 0:
        problems += facts.stdout.strip().splitlines()
    for p in problems:
        print(p)
    if problems:
        sys.exit(f"{len(problems)} problem(s)")
    print(f"ok: {len(list(PAGES.glob('[0-9][0-9].json')))} page(s) pass")


if __name__ == "__main__":
    main()
