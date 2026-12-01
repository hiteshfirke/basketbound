"""HTTP smoke test for the BasketBound server.

Starts cpp/build/server on a free local port, checks each endpoint's JSON contract
(including bad input), then stops the server. Run it with `make -C cpp api-test`.
"""
import json
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVER = ROOT / "cpp" / "build" / "server"
failures = []


def check(name, condition):
    print(("ok   " if condition else "FAIL ") + name)
    if not condition:
        failures.append(name)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def call(base, path, body=None):
    """Returns (status, content type, parsed JSON). body may be a dict or a raw string."""
    data = None
    if body is not None:
        data = (body if isinstance(body, str) else json.dumps(body)).encode()
    req = urllib.request.Request(base + path, data=data, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.headers.get("Content-Type", ""), json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Content-Type", ""), json.loads(e.read())


def rejected(base, name, path, body):
    status, ctype, out = call(base, path, body)
    check(f"{name} -> 400 with an error message", status == 400 and "json" in ctype and bool(out.get("error")))


def run(base):
    status, ctype, cat = call(base, "/api/catalogue")
    check("catalogue returns JSON", status == 200 and "json" in ctype)
    check("catalogue has 30 items, 6 nutrients, 3 apps",
          len(cat["items"]) == 30 and len(cat["nutrients"]) == 6 and len(cat["platforms"]) == 3)

    status, ctype, out = call(base, "/api/solve", {"budget": 2000})
    check("default solve returns JSON", status == 200 and "json" in ctype)
    check("default solve runs all five algorithms",
          [r["id"] for r in out["results"]] == ["greedy", "dp", "mitm", "bnb", "ip"])
    check("default solve returns a basket within budget", out["basket"] is not None and out["basket"]["cost"] <= 2000)
    out_full_cost = [None]
    check("default solve prices the basket on 3 apps", len(out["platforms"]["quotes"]) == 3)

    # Whole numbers must stay whole: these used to be truncated silently.
    items = [{"enabled": True, "price": it["price"], "max_qty": it["max_qty"]} for it in cat["items"]]
    bad_price = [dict(items[0], price=47.2)] + items[1:]
    bad_qty = [dict(items[0], max_qty=2.5)] + items[1:]
    rejected(base, "budget 2000.5", "/api/solve", {"budget": 2000.5})
    rejected(base, "item price 47.2", "/api/solve", {"budget": 2000, "items": bad_price})
    rejected(base, "item max_qty 2.5", "/api/solve", {"budget": 2000, "items": bad_qty})
    rejected(base, "items list of the wrong length", "/api/solve", {"budget": 2000, "items": items[:5]})
    rejected(base, "platform enabled given as text", "/api/solve", {"budget": 2000, "platforms": [{"enabled": "yes"}]})
    rejected(base, "platform entry that is not an object", "/api/solve", {"budget": 2000, "platforms": [1]})
    rejected(base, "more platform entries than apps", "/api/solve", {"budget": 2000, "platforms": [{}] * 4})
    rejected(base, "body that is not an object", "/api/solve", [2000])
    rejected(base, "body that is not JSON", "/api/solve", "{budget:")

    status, _, out = call(base, "/api/solve", {"budget": 2000, "min_pct": [100] * 6, "extras_weights": [3, 1, 1, 1, 1, 1]})
    out_full_cost[0] = out["basket"]["cost"]
    two = out["two_baskets"]
    check("two baskets: essentials meet every target and the total stays in budget",
          status == 200 and two["status"] == "ok" and two["essentials"]["mins_met"]
          and two["combined"]["cost"] <= 2000 and two["leftover"] >= 0)
    rejected(base, "extras_weights with 5 numbers", "/api/solve", {"budget": 2000, "extras_weights": [1] * 5})
    rejected(base, "algorithms other than all/exact", "/api/solve", {"budget": 2000, "algorithms": "some"})

    status, _, fast = call(base, "/api/solve", {"budget": 2000, "min_pct": [100] * 6, "algorithms": "exact"})
    check("algorithms=exact runs only the integer program, same basket",
          status == 200 and [r["id"] for r in fast["results"]] == ["ip"] and fast["basket"]["cost"] == out_full_cost[0])
    status, _, only = call(base, "/api/solve", {"budget": 2000, "min_pct": [100] * 6, "extras_only": True, "extras_weights": [1, 1, 1, 1, 2, 2]})
    check("extras_only returns just the two-basket plan", status == 200 and list(only) == ["two_baskets"] and only["two_baskets"]["status"] == "ok")

    status, _, out = call(base, "/api/solve", {"budget": 100, "min_pct": [100] * 6})
    ip = next(r for r in out["results"] if r["id"] == "ip")
    check("impossible minimums give no basket, not an error",
          status == 200 and out["basket"] is None and ip["status"] == "infeasible"
          and out["two_baskets"]["status"] == "infeasible")

    status, ctype, out = call(base, "/api/subset-sum", {"numbers": [3, 34, 4, 12, 5, 2], "target": 9})
    check("subset sum finds a subset adding to 9",
          status == 200 and "json" in ctype and out["found"] and sum(out["subset"]) == 9)
    rejected(base, "subset-sum target 9.5", "/api/subset-sum", {"numbers": [3, 4], "target": 9.5})
    rejected(base, "subset-sum number 2.5", "/api/subset-sum", {"numbers": [2.5], "target": 5})


def main():
    if not SERVER.exists():
        sys.exit(f"{SERVER} not found; run `make -C cpp` first")
    port = free_port()
    base = f"http://127.0.0.1:{port}"
    server = subprocess.Popen([str(SERVER), "--port", str(port), "--data", str(ROOT / "data"),
                               "--web", str(ROOT / "web")], stdout=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(base + "/api/catalogue", timeout=1)
                break
            except OSError:
                if server.poll() is not None:
                    sys.exit("server exited during start-up")
                time.sleep(0.1)
        else:
            sys.exit("server did not start within 10 s")
        run(base)
    finally:
        server.terminate()
        server.wait(timeout=10)
    if failures:
        sys.exit(f"{len(failures)} API check(s) failed")
    print("all API checks passed")


if __name__ == "__main__":
    main()
