// BasketBound web app: collects goals and item edits, calls the C++ solver API, and
// renders each workflow step from the response.
const state = { catalogue: null, result: null, body: null, running: false, stale: false, bench: null, basketFrom: "ip", selected: "ip" };
const STORAGE_KEY = "basketbound:inputs:v2";  // v2: apps replaced stores
const $ = (sel) => document.querySelector(sel);
const rupees = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ms = (v) => (v < 0.01 ? "<0.01" : v < 1 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v).toLocaleString("en-IN"));
const lowerFirst = (s) => s[0].toLowerCase() + s.slice(1);

// Fixed colour per algorithm, in categorical order (validated palette); never re-assigned.
const SERIES_COLOR = { greedy: "#2a78d6", dp: "#eb6834", bnb: "#1baf7a", ip: "#eda100" };

const ALGORITHMS = {
  greedy: {
    idea: "Fractional knapsack: rank items by score per rupee with merge sort, then buy the best first. Allowing a fraction of the last item makes this provably optimal (exchange argument); rounding down to whole units gives the greedy basket. It ignores the minimums.",
    topics: "Fractional knapsack, greedy correctness proof, merge sort",
    key: "Exchange argument: moving a rupee to a higher-density item never lowers the score",
    complexity: "Θ(n log n), from the merge sort",
    exact: "No (the fractional version is)",
  },
  dp: {
    idea: "Bounded knapsack table, like coin change: the best score for every budget from ₹0 to B. Each monthly limit is split into bundles of 1, 2, 4… units so every count can be built, then the table is walked backwards to recover the basket.",
    topics: "Dynamic programming, knapsack / coin change, table reconstruction",
    key: "best[b] = max(best[b], best[b − cⱼ] + vⱼ) for each bundle j",
    complexity: "Θ(B · Σ log qᵢ), pseudo-polynomial",
    exact: "Yes, without minimums",
  },
  mitm: {
    idea: "Divide and conquer: split the items into two halves and list every affordable basket of each half by recursive enumeration. Sort one half by cost with randomized quicksort, then pair each left basket with the best right one that fits, found by binary search.",
    topics: "Recursive enumeration of combinations, randomized quicksort, binary search",
    key: "Two lists of size √N instead of one of size N",
    complexity: "O(2^(M/2) · M) for M quantity choices",
    exact: "Yes, about 10 items at most",
  },
  bnb: {
    idea: "Backtracking over quantities, item by item, depth first, like the subset-sum backtracking algorithm. A branch is cut when even the fractional-knapsack fill of the remaining items cannot beat the best basket found, or cannot reach some minimum.",
    topics: "Backtracking, subset sum, fractional knapsack as a bound",
    key: "Prune when bound ≤ best so far, or when a minimum is out of reach",
    complexity: "Exponential worst case",
    exact: "Yes, once the search completes",
  },
  ip: {
    idea: "The problem modelled as an integer linear program. The simplex method solves its LP relaxation; any item with a fractional quantity is branched into x ≤ ⌊x⌋ and x ≥ ⌈x⌉. The LP bound already respects the minimums, so it prunes far more than plain branch and bound.",
    topics: "Modelling NP-complete problems with ILP, NP-hardness",
    key: "LP relaxation value ≥ every integer basket below the node",
    complexity: "Exponential worst case, few nodes in practice",
    exact: "Yes: the reference optimum",
  },
};

// Where each syllabus unit is used (shown on the Syllabus map step).
const SYLLABUS = [
  {
    unit: "Unit I",
    name: "Complexity analysis and basic algorithms",
    uses: [
      ["Asymptotic analysis", "Θ / O bound for every solver, shown on Compare algorithms and measured on Performance"],
      ["Searching", "Binary search over cost-sorted half-baskets in meet in the middle"],
      ["Graph traversal (BFS)", "Finds what is still reachable in the residual graph, which gives the min cut on Compare apps"],
      ["Proving correctness", "Every exact solver is checked against brute force (cpp/tests.cpp)"],
    ],
  },
  {
    unit: "Unit II",
    name: "Recursion and divide and conquer",
    uses: [
      ["Merge sort, Master theorem", "Ranks items by nutrition per rupee: T(n) = 2T(n/2) + Θ(n) = Θ(n log n)"],
      ["Randomized quicksort", "Sorts half-baskets by cost in meet in the middle, expected Θ(n log n)"],
      ["Recursive enumeration of combinations", "Lists every affordable quantity choice for each half, and every subset of apps for the best split"],
      ["Divide and conquer", "Meet in the middle splits the items into two halves and combines them"],
    ],
  },
  {
    unit: "Unit III",
    name: "Dynamic programming",
    uses: [
      ["Knapsack / coin change table", "Best score for every budget from ₹0 to B, bundles of 1, 2, 4… units"],
      ["Reconstruction", "Walks the choice table backwards to recover the basket"],
    ],
  },
  {
    unit: "Unit IV",
    name: "Greedy and backtracking",
    uses: [
      ["Fractional knapsack", "The greedy basket, and the upper bound used by branch and bound"],
      ["Greedy correctness proof", "Exchange argument: the fractional greedy is optimal"],
      ["Backtracking, subset sum", "Branch and bound searches quantities depth first and prunes"],
    ],
  },
  {
    unit: "Unit V",
    name: "Network flows",
    uses: [
      ["Min-cost max-flow (Ford-Fulkerson with cheapest paths)", "Best split of the basket across Blinkit, Zepto and Instamart; augmenting paths found by Bellman-Ford"],
      ["Bipartite matching", "Units of items matched to the apps that sell them, within each app's per-item limit"],
      ["Max-flow min-cut theorem", "The min cut names the units no combination of apps can supply"],
    ],
  },
  {
    unit: "Unit VI",
    name: "NP-completeness",
    uses: [
      ["Modelling with ILP", "The integer program below, solved by simplex + branch and bound"],
      ["Polynomial-time reduction", "Subset sum ≤p BasketBound, so BasketBound is NP-hard (try it below)"],
      ["Class NP", "A proposed basket is verified in Θ(n): add up its cost and nutrients"],
    ],
  },
];

// --- Step navigation and status ---------------------------------------------------------

function showStep(id) {
  document.querySelectorAll(".panel").forEach((p) => (p.hidden = p.id !== id));
  const buttons = [...document.querySelectorAll(".steps button")];
  buttons.forEach((b, i) => {
    if (b.dataset.step === id) {
      b.setAttribute("aria-current", "step");
      b.scrollIntoView({ block: "nearest", inline: "nearest" });  // keep it visible in the scrolling step bar on phones
      $("#step-pill").textContent = `Step ${i + 1}`;
    } else b.removeAttribute("aria-current");
  });
  $("#page-title").textContent = document.getElementById(id).dataset.title;
  if (id === "performance") loadBenchmark();
}

const currentStep = () => document.querySelector(".steps [aria-current]").dataset.step;

function setStatus(text, isError = false) {
  const el = $("#status");
  el.textContent = text;
  el.classList.toggle("error", isError);
}

function markStale() {
  saveInputs();
  syncBudgetChips();
  if (!state.result || state.stale) return;
  state.stale = true;
  document.querySelectorAll(".results").forEach((p) => p.classList.add("stale"));
  $("#summary").classList.add("stale");
  $("#stale-note").hidden = false;
}

function syncBudgetChips() {
  const budget = $("#budget").value;
  document.querySelectorAll(".chips button").forEach((b) => b.classList.toggle("on", b.dataset.budget === budget));
}

// --- Inputs -----------------------------------------------------------------------------

function renderGoals() {
  $("#goal-rows").innerHTML = state.catalogue.nutrients
    .map(
      (n, k) => `<tr>
        <th scope="row">${esc(n.label)}</th>
        <td>${n.rda.toLocaleString("en-IN")} ${esc(n.unit)}</td>
        <td><span class="suffix"><input type="number" id="min-${k}" min="0" max="1000" step="10" value="100" aria-label="${esc(n.label)} minimum, % of RDA">%</span></td>
        <td><span class="suffix">×<input type="number" id="w-${k}" min="0" max="100" step="0.5" value="1" aria-label="${esc(n.label)} score weight"></span></td>
      </tr>`
    )
    .join("");
}

function renderItems() {
  $("#item-rows").innerHTML = state.catalogue.items
    .map(
      (it, i) => `<tr id="row-${i}" data-name="${esc(it.name.toLowerCase())}">
        <td><input type="checkbox" id="use-${i}" checked aria-label="Use ${esc(it.name)}"></td>
        <th scope="row">${esc(it.name)}</th>
        <td>${esc(it.unit)}</td>
        <td><input type="number" id="price-${i}" min="1" max="100000" value="${it.price}" aria-label="${esc(it.name)} price"></td>
        <td><input type="number" id="max-${i}" min="0" max="100" value="${it.max_qty}" aria-label="${esc(it.name)} monthly limit"></td>
        <td class="num">${it.nutrients.protein_g.toFixed(0)}</td>
        <td class="num">${Math.round(it.nutrients.calcium_mg).toLocaleString("en-IN")}</td>
        <td class="source">${esc(it.source || "")}, ${esc(it.date || "")}</td>
      </tr>`
    )
    .join("");
}

function filterItems() {
  const q = $("#item-search").value.trim().toLowerCase();
  state.catalogue.items.forEach((_, i) => {
    const row = $("#row-" + i);
    row.hidden = q !== "" && !row.dataset.name.includes(q);
  });
}

function selectItems(count) {
  state.catalogue.items.forEach((_, i) => ($("#use-" + i).checked = i < count));
  updateItemCount();
  markStale();
}

function updateItemCount() {
  let on = 0;
  state.catalogue.items.forEach((_, i) => {
    const used = $("#use-" + i).checked;
    $("#row-" + i).classList.toggle("off", !used);
    on += used;
  });
  $("#item-count").textContent = `${on} of ${state.catalogue.items.length} in use`;
}

function renderAppToggles() {
  $("#app-toggles").innerHTML = state.catalogue.platforms
    .map((p, i) => `<label class="app-chip"><input type="checkbox" id="app-on-${i}" checked> ${esc(p.name)}</label>`)
    .join("");
}

function requestBody() {
  const num = (id) => Number($(id).value);
  return {
    budget: num("#budget"),
    min_pct: state.catalogue.nutrients.map((_, k) => num("#min-" + k)),
    weights: state.catalogue.nutrients.map((_, k) => num("#w-" + k)),
    items: state.catalogue.items.map((_, i) => ({ enabled: $("#use-" + i).checked, price: num("#price-" + i), max_qty: num("#max-" + i) })),
    platforms: state.catalogue.platforms.map((_, i) => ({ enabled: $("#app-on-" + i).checked })),
  };
}

function applyInputs(b) {
  $("#budget").value = b.budget;
  b.min_pct.forEach((v, k) => ($("#min-" + k).value = v));
  b.weights.forEach((v, k) => ($("#w-" + k).value = v));
  b.items.forEach((it, i) => {
    $("#use-" + i).checked = it.enabled;
    $("#price-" + i).value = it.price;
    $("#max-" + i).value = it.max_qty;
  });
  b.platforms.forEach((p, i) => ($("#app-on-" + i).checked = p.enabled));
  updateItemCount();
  syncBudgetChips();
}

// Inputs survive a reload; storage can be unavailable (private mode), so failures are ignored.
function saveInputs() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(requestBody()));
  } catch {}
}

function restoreInputs() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    const cat = state.catalogue;
    if (saved && saved.items.length === cat.items.length && saved.platforms.length === cat.platforms.length && saved.min_pct.length === cat.nutrients.length)
      applyInputs(saved);
  } catch {}
}

function resetInputs() {
  const cat = state.catalogue;
  applyInputs({
    budget: 2000,
    min_pct: cat.nutrients.map(() => 100),
    weights: cat.nutrients.map(() => 1),
    items: cat.items.map((it) => ({ enabled: true, price: it.price, max_qty: it.max_qty })),
    platforms: cat.platforms.map(() => ({ enabled: true })),
  });
  markStale();
}

// --- Solve ------------------------------------------------------------------------------

async function run({ navigate = true } = {}) {
  if (state.running) return;
  state.running = true;
  const runBtn = $("#run");
  document.querySelectorAll(".primary").forEach((b) => (b.disabled = true));
  runBtn.textContent = "Solving…";
  $("#main").setAttribute("aria-busy", "true");
  setStatus("Running all five algorithms…");
  try {
    const body = requestBody();
    const res = await fetch("/api/solve", { method: "POST", body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "The server could not solve this request.");
    state.result = data;
    state.body = body;
    state.stale = false;
    if (!data.results.some((r) => r.id === state.basketFrom && r.qty)) state.basketFrom = "ip";
    renderSummary(data);
    renderCompare(data);
    renderBasket();
    renderApps(data);
    document.querySelectorAll(".steps button:disabled").forEach((b) => (b.disabled = false));
    document.querySelectorAll(".stale").forEach((el) => el.classList.remove("stale"));
    $("#stale-note").hidden = true;
    setStatus("");
    if (navigate && !["compare", "basket", "apps"].includes(currentStep())) showStep("compare");
  } catch (err) {
    setStatus(err.message + " Check the inputs and try again.", true);
  } finally {
    state.running = false;
    document.querySelectorAll(".primary").forEach((b) => (b.disabled = false));
    runBtn.textContent = "Find best basket";
    $("#main").removeAttribute("aria-busy");
  }
}

function renderSummary(data) {
  const exact = data.results.find((r) => r.id === "ip");
  const required = Object.values(data.mins).filter((v) => v > 0).length;
  $("#summary").hidden = false;
  $("#sum-time").innerHTML = `${ms(exact.ms)} <small>ms</small>`;
  $("#sum-time-sub").textContent = `Integer program, ${exact.nodes.toLocaleString("en-IN")} nodes searched`;
  if (!data.basket) {
    $("#sum-cost").textContent = "None";
    $("#sum-cost-bar").style.width = "0";
    $("#sum-cost-sub").textContent = `No basket within ${rupees(data.budget)} meets every minimum`;
    $("#sum-units").textContent = "–";
    $("#sum-units-sub").textContent = "Raise the budget or lower a minimum";
    $("#sum-mins").textContent = "Not met";
    $("#sum-mins").className = "big bad";
    $("#sum-mins-sub").textContent = `${required} minimums cannot all be reached`;
    return;
  }
  const b = data.basket;
  $("#sum-cost").innerHTML = `${rupees(b.cost)} <small>of ${rupees(data.budget)}</small>`;
  $("#sum-cost-bar").style.width = `${Math.min(100, (100 * b.cost) / data.budget)}%`;
  $("#sum-cost-sub").textContent = `${((100 * b.cost) / data.budget).toFixed(1)}% of budget used, ${rupees(data.budget - b.cost)} left`;
  $("#sum-units").textContent = b.items.reduce((s, it) => s + it.qty, 0);
  $("#sum-units-sub").textContent = `Across ${b.items.length} different items`;
  $("#sum-mins").textContent = required ? `All ${required} met` : "None set";
  $("#sum-mins").className = "big good";
  const lowest = state.catalogue.nutrients.reduce((a, n) => (b.rda_pct[n.key] < b.rda_pct[a.key] ? n : a));
  $("#sum-mins-sub").textContent = `Tightest: ${lowerFirst(lowest.label)} at ${b.rda_pct[lowest.key].toFixed(0)}% of RDA`;
}

function renderCompare(data) {
  const exact = data.results.find((r) => r.id === "ip");
  if (!data.results.some((r) => r.id === state.selected)) state.selected = "ip";
  $("#compare-rows").innerHTML = data.results
    .map((r) => {
      const pct = r.pct_of_exact;
      let score = "–";
      if (r.status === "skipped") score = `<span class="badge off" title="Too many combinations: ${esc(r.note || "")}">Skipped, too many items</span>`;
      else if (r.status === "infeasible") score = `<span class="badge bad">No basket found</span>`;
      else if (pct !== undefined)
        score = `<div class="score ${pct > 100.05 ? "over" : ""}"><i><b style="width:${Math.min(pct, 100)}%"></b></i><span>${pct.toFixed(1)}%</span></div>`;
      const mins = r.mins_met === undefined ? "–" : r.mins_met ? `<span class="badge ok">Met</span>` : `<span class="badge bad">Broken</span>`;
      const limit = r.status === "limit" ? ` <span class="badge warn">Stopped at node limit</span>` : "";
      return `<tr data-algo="${r.id}" class="${r.id === state.selected ? "selected" : ""} ${r.status === "skipped" ? "dim" : ""}">
        <td><button type="button" class="algo-name" data-algo="${r.id}" aria-pressed="${r.id === state.selected}">${esc(r.name)}</button>
          <span class="algo-meta">${esc(r.unit)}${r.id === "ip" ? ` <span class="ref">Exact reference</span>` : ""}${limit}</span></td>
        <td class="num">${r.cost !== undefined ? r.cost.toLocaleString("en-IN") : "–"}</td>
        <td>${score}</td>
        <td>${mins}</td>
        <td class="num">${ms(r.ms)}</td>
        <td class="num">${r.nodes !== undefined ? r.nodes.toLocaleString("en-IN") : "–"}</td>
      </tr>`;
    })
    .join("");

  let lead =
    exact.status === "ok"
      ? `<strong>At ${rupees(data.budget)}, the integer program proved the best basket</strong> after searching ${exact.nodes.toLocaleString("en-IN")} nodes.`
      : `<strong>No basket within ${rupees(data.budget)} meets every minimum.</strong> Raise the budget or lower a minimum on the Goals step.`;
  const broken = data.results.filter((r) => r.mins_met === false).map((r) => r.name.toLowerCase());
  if (broken.length) {
    const names = broken.join(" and ");
    lead += ` ${names[0].toUpperCase() + names.slice(1)} ${broken.length > 1 ? "score higher only by breaking" : "scores higher only by breaking"} the minimums.`;
  }
  $("#compare-lead").innerHTML = lead;
  renderDetail();
}

function renderDetail() {
  const r = state.result.results.find((x) => x.id === state.selected);
  const about = ALGORITHMS[r.id];
  const nutrients = state.catalogue.nutrients;
  const chips = r.rda_pct
    ? `<h4>This algorithm's basket, daily share of RDA</h4>
       <ul class="nutri">${nutrients
         .map((n, k) => {
           const short = state.body.min_pct[k] > 0 && r.rda_pct[n.key] + 1e-6 < state.body.min_pct[k];
           return `<li class="${short ? "short" : ""}">${esc(n.label)} <b>${r.rda_pct[n.key].toFixed(0)}%</b></li>`;
         })
         .join("")}</ul>
       <button type="button" class="secondary" data-basket="${r.id}">View this basket</button>`
    : `<p class="hint">${r.status === "skipped" ? "Too many combinations to list for this catalogue. Use only the first 10 items on the Items step to see it run." : "No basket was found."}</p>`;
  const exact = state.result.results.find((x) => x.id === "ip");
  const bound =
    r.id === "greedy"
      ? `<div class="wide"><dt>Fractional knapsack bound</dt><dd>${state.result.fractional_bound.toFixed(3)}${
          exact.score ? ` (${((100 * state.result.fractional_bound) / exact.score).toFixed(1)}% of the optimum)` : ""
        }</dd></div>`
      : "";
  $("#algo-detail").innerHTML = `
    <h3>${esc(r.name)}</h3>
    <p class="unit">${esc(r.unit)}: ${esc(about.topics)}</p>
    <p class="idea">${esc(about.idea)}</p>
    <p class="key"><span>Key idea</span>${esc(about.key)}</p>
    <dl class="facts">
      <div><dt>Time complexity</dt><dd>${esc(about.complexity)}</dd></div>
      <div><dt>Optimal?</dt><dd>${esc(about.exact)}</dd></div>
      <div><dt>Ran in</dt><dd>${ms(r.ms)} ms</dd></div>
      <div><dt>Nodes searched</dt><dd>${r.nodes !== undefined ? r.nodes.toLocaleString("en-IN") : "Not a search"}</dd></div>
      ${bound}
    </dl>
    ${chips}`;
}

function selectAlgorithm(id) {
  state.selected = id;
  document.querySelectorAll("#compare-rows tr").forEach((tr) => {
    const on = tr.dataset.algo === id;
    tr.classList.toggle("selected", on);
    tr.querySelector(".algo-name").setAttribute("aria-pressed", String(on));
  });
  renderDetail();
}

function renderBasket() {
  const data = state.result;
  const withBasket = data.results.filter((r) => r.qty);
  $("#basket-from").innerHTML = withBasket
    .map((r) => `<option value="${r.id}" ${r.id === state.basketFrom ? "selected" : ""}>${esc(r.name)}${r.id === "ip" ? " (optimum)" : ""}</option>`)
    .join("");
  const r = withBasket.find((x) => x.id === state.basketFrom);
  if (!r) {
    $("#basket-lead").textContent = `No basket within ${rupees(data.budget)} meets every minimum. Raise the budget or lower a minimum on the Goals step.`;
    $("#bill").innerHTML = "";
    $("#bars").innerHTML = "";
    return;
  }

  const nutrients = state.catalogue.nutrients;
  const short = nutrients.filter((n, k) => state.body.min_pct[k] > 0 && r.rda_pct[n.key] + 1e-6 < state.body.min_pct[k]);
  const shortNames = short.map((n) => lowerFirst(n.label)).join(" and ");
  $("#basket-lead").textContent =
    r.id === "ip"
      ? "The exact optimum: the highest nutrition score that meets every minimum within the budget."
      : `${r.name} scores ${r.pct_of_exact !== undefined ? r.pct_of_exact.toFixed(1) + "% of the optimum" : "this basket"}` +
        (short.length ? `, but falls short on ${shortNames}.` : " and meets every minimum.");

  // Bill lines use the prices that were sent with this solve.
  const lines = state.catalogue.items
    .map((it, i) => ({ it, q: r.qty[it.name] || 0, price: state.body.items[i].price }))
    .filter((l) => l.q > 0);
  const today = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  $("#bill").innerHTML = `
    <h3>BasketBound</h3>
    <p class="meta">${esc(r.name)}<br>${today}</p>
    <table>
      ${lines
        .map((l) => `<tr><td class="q">${l.q}</td><td>${esc(l.it.name)} <span class="pack">${esc(l.it.unit)}</span></td><td>${(l.q * l.price).toLocaleString("en-IN")}</td></tr>`)
        .join("")}
      <tr class="rule"><td></td><td>Units</td><td>${lines.reduce((s, l) => s + l.q, 0)}</td></tr>
      <tr class="total"><td></td><td>Total</td><td>${rupees(r.cost)}</td></tr>
      <tr><td></td><td>Budget left</td><td>${rupees(data.budget - r.cost)}</td></tr>
    </table>
    <p class="foot">Nutrition score ${r.score.toFixed(3)}</p>
    ${short.length ? `<p class="warn-line">Below minimum: ${esc(short.map((n) => n.label).join(", "))}</p>` : ""}`;

  // Biggest single source of each nutrient within this basket.
  $("#sources").innerHTML = nutrients
    .map((n) => {
      const total = lines.reduce((s, l) => s + l.q * l.it.nutrients[n.key], 0);
      const best = lines.reduce((a, l) => (l.q * l.it.nutrients[n.key] > a.q * a.it.nutrients[n.key] ? l : a), lines[0]);
      const share = total > 0 ? (100 * best.q * best.it.nutrients[n.key]) / total : 0;
      return `<li><span>${esc(n.label)}</span><b>${total > 0 ? esc(best.it.name) : "–"}</b><span class="share">${total > 0 ? share.toFixed(0) + "%" : ""}</span></li>`;
    })
    .join("");

  const top = Math.max(150, ...nutrients.map((n) => Math.min(r.rda_pct[n.key], 400)));
  const x = (p) => (Math.min(p, top) / top) * 100;
  $("#bars").innerHTML = nutrients
    .map((n, k) => {
      const pct = r.rda_pct[n.key];
      const minPct = state.body.min_pct[k];
      const below = short.includes(n);
      return `<li>
        <span class="name">${esc(n.label)}</span>
        <span class="track" role="img" aria-label="${esc(n.label)} ${pct.toFixed(0)} percent of RDA${below ? ", below your minimum" : ""}">
          <span class="fill ${below ? "short" : ""}" style="width:${x(pct)}%"></span>
          <span class="full" style="left:${x(100)}%"></span>
          ${minPct > 0 ? `<span class="min" style="left:calc(${x(minPct)}% - 2px)"></span>` : ""}
        </span>
        <span class="pct">${pct.toFixed(0)}%</span>
      </li>`;
    })
    .join("");
}

// Step 5: the optimal basket priced on each app, like comparing ride fares for one trip.
function renderApps(data) {
  const p = data.platforms;
  const showBody = (on) => {
    $("#apps-body").hidden = !on;
    $("#matrix-card").hidden = !on;
  };
  if (!data.basket) {
    $("#apps-lead").textContent = "No basket meets every minimum, so there is nothing to price yet. Change the goals or budget first.";
    return showBody(false);
  }
  if (!p) {
    $("#apps-lead").textContent = "App prices have not been loaded. Add data/platforms.csv and data/platform_prices.csv, then restart the server.";
    return showBody(false);
  }
  showBody(true);
  if (p.error) {
    $("#apps-lead").textContent = p.error;
    $("#split-card").hidden = true;
    $("#quote-cards").innerHTML = "";
    $("#matrix-card").hidden = true;
    return;
  }

  const quotes = p.quotes, split = p.split;
  const complete = quotes.filter((q) => q.supplied === q.wanted && q.meets_min_order);
  const fastest = quotes.reduce((a, q) => (q.eta_min < a.eta_min ? q : a), quotes[0]);
  const splitWins = split.found && split.apps.length > 1 && (!complete.length || split.total < complete[0].total);

  if (complete.length) {
    const lo = complete[0], hi = complete[complete.length - 1];
    $("#apps-lead").innerHTML =
      `<strong>Your basket costs from ${rupees(lo.total)} on ${esc(lo.name)}</strong>` +
      (complete.length > 1 ? ` to ${rupees(hi.total)} on ${esc(hi.name)}` : "") +
      `, delivery included.` +
      (splitWins && split.saving > 0
        ? ` Splitting it across ${esc(split.apps.slice(0, -1).join(", ") + (split.apps.length > 1 ? " and " : "") + split.apps[split.apps.length - 1])} saves ${rupees(split.saving)} more.`
        : "");
  } else {
    $("#apps-lead").innerHTML =
      `<strong>No single app can deliver the whole basket:</strong> per-item order limits and items an app does not sell leave units short. ` +
      (split.found ? `The best split buys ${split.supplied} of ${split.wanted} units for ${rupees(split.total)}.` : "");
  }

  // Best split card.
  const card = $("#split-card");
  card.hidden = !split.found;
  if (split.found) {
    const where = Object.entries(split.plan)
      .map(([app, picks]) => `<li><strong>${esc(app)}</strong> (${rupees(split.subtotal[app])}): ${Object.entries(picks).map(([it, u]) => `${u} ${esc(it)}`).join(", ")}</li>`)
      .join("");
    const best = !complete.length
      ? `<span class="badge ok">Buys the most units</span>`
      : splitWins
        ? `<span class="badge ok">Cheapest overall</span>`
        : `<span class="badge off">One app is enough</span>`;
    const tags = [
      best,
      split.supplied < split.wanted ? `<span class="badge warn">${split.supplied} of ${split.wanted} units</span>` : `<span class="badge ok">All ${split.wanted} units</span>`,
      splitWins && split.saving > 0 ? `<span class="badge ok">Saves ${rupees(split.saving)}</span>` : "",
    ].join("");
    card.innerHTML = `
      <div class="ride-head">
        <span class="avatar split-av" aria-hidden="true">⇄</span>
        <div class="ride-name"><h3>Best split</h3><p>${esc(split.apps.join(" + "))}, ${split.subsets_tried} app combinations tried</p></div>
        <div class="fare"><b>${rupees(split.total)}</b><span>items ${rupees(split.items_cost)} + delivery ${rupees(split.fees)}</span></div>
      </div>
      <div class="ride-tags">${tags}</div>
      <details><summary>What to buy where</summary><ul class="where">${where}</ul></details>
      ${split.missing.length ? `<p class="cut">Can't be bought on any app (minimum cut): ${esc(split.missing.map((m) => `${m.item} (${m.units})`).join(", "))}. Every app's per-item limit or range stops these units.</p>` : ""}`;
  }

  // One card per app, cheapest complete basket first.
  $("#quote-cards").innerHTML = quotes
    .map((q) => {
      const tags = [
        q === complete[0] ? `<span class="badge ok">Cheapest single app</span>` : "",
        q === fastest ? `<span class="badge off">Fastest, ~${q.eta_min} min</span>` : "",
        q.supplied < q.wanted ? `<span class="badge warn">${q.supplied} of ${q.wanted} units</span>` : "",
        !q.meets_min_order ? `<span class="badge bad">Below ${rupees(q.min_order)} minimum order</span>` : "",
        q.estimated_lines ? `<span class="badge off">${q.estimated_lines} price${q.estimated_lines > 1 ? "s" : ""} estimated</span>` : "",
      ].join("");
      const fee = q.fee ? `delivery ${rupees(q.fee)}` : "free delivery";
      return `<article class="ride ${q === complete[0] ? "best" : ""}">
        <div class="ride-head">
          <span class="avatar" aria-hidden="true">${esc(q.name[0])}</span>
          <div class="ride-name"><h3>${esc(q.name)}</h3><p>~${q.eta_min} min${q.free_above ? `, free delivery above ${rupees(q.free_above)}` : ""}</p></div>
          <div class="fare"><b>${rupees(q.total)}</b><span>items ${rupees(q.items_cost)} + ${fee}</span></div>
        </div>
        <div class="ride-tags">${tags}</div>
        ${q.missing.length ? `<p class="hint">Short: ${esc(q.missing.map((m) => `${m.item} (${m.units})`).join(", "))}</p>` : ""}
      </article>`;
    })
    .join("");

  // Price matrix: basket items × apps, cheapest per row highlighted, split units marked.
  const apps = p.apps;
  const head = `<thead><tr><th scope="col">Item</th><th scope="col" class="num">Units</th>${apps
    .map((a) => `<th scope="col" class="num">${esc(a.name)}</th>`)
    .join("")}</tr></thead>`;
  const rows = p.lines
    .map((line) => {
      const prices = line.prices.map((x) => x.price).filter((x) => x !== null);
      const cheapest = prices.length ? Math.min(...prices) : null;
      const cells = line.prices
        .map((x, k) => {
          const units = (split.plan[apps[k].name] || {})[line.item];
          if (x.price === null) return `<td class="num muted" title="Not sold on ${esc(apps[k].name)}">–</td>`;
          return `<td class="num ${x.price === cheapest ? "cheap" : ""}" title="${esc(x.listed)}">${rupees(x.price)}${
            x.source === "estimate" ? ` <span class="badge off">est.</span>` : ""
          }${units ? `<small class="took">Split: ${units}</small>` : ""}</td>`;
        })
        .join("");
      return `<tr><th scope="row">${esc(line.item)} <span class="pack-sm">${esc(line.unit)}</span></th><td class="num">${line.units}</td>${cells}</tr>`;
    })
    .join("");
  $("#matrix").innerHTML = head + `<tbody>${rows}</tbody>`;

  const all = state.catalogue.items.flatMap((it) => it.apps.map((a) => a.source));
  const count = (s) => all.filter((x) => x === s).length;
  $("#apps-data-note").textContent = `Price data: ${count("site")} prices taken from the apps, ${count("estimate")} estimated, ${count("unavailable")} not sold, across all ${state.catalogue.items.length} items.`;
}

// --- Performance charts -----------------------------------------------------------------

async function loadBenchmark() {
  if (state.bench) return;
  state.bench = "loading";
  $("#perf-charts").innerHTML = `<p class="hint">Measuring running times…</p>`;
  try {
    const res = await fetch("/api/benchmark");
    if (!res.ok) throw new Error();
    state.bench = await res.json();
    renderPerformance(state.bench);
  } catch {
    state.bench = null;
    $("#perf-charts").innerHTML = `<p class="status error">Could not measure running times. Check the server is running, then open this step again.</p>`;
  }
}

function renderPerformance(b) {
  const at = (series, id) => series.find((s) => s.id === id).y;
  const dpB = at(b.by_budget, "dp"), ipN = at(b.by_items, "ip");
  const worst = Math.min(...b.greedy_pct);
  $("#perf-charts").innerHTML = [
    chart({
      id: "c-items",
      title: "Running time vs number of items",
      sub: `₹3,000 budget; catalogues resampled from the 30 real items. The integer program grows fastest: ${ms(ipN[0])} ms at ${b.sizes[0]} items, ${ms(ipN[ipN.length - 1])} ms at ${b.sizes[b.sizes.length - 1]}.`,
      xs: b.sizes, series: b.by_items, xLog: true, yLog: true,
      xFmt: (v) => String(v), yFmt: (v) => ms(v) + " ms", xName: "Items", yName: "Time (ms, log scale)",
    }),
    chart({
      id: "c-budget",
      title: "Running time vs monthly budget",
      sub: `The 30 real items. Dynamic programming grows in step with the budget, from ${ms(dpB[0])} ms to ${ms(dpB[dpB.length - 1])} ms: its O(B · Σ log qᵢ) bound in practice.`,
      xs: b.budgets, series: b.by_budget, yLog: true,
      xFmt: (v) => rupees(v), yFmt: (v) => ms(v) + " ms", xName: "Budget", yName: "Time (ms, log scale)",
    }),
    chart({
      id: "c-greedy",
      title: "Greedy score as a share of the optimum",
      sub: `The 30 real items, no minimums. Greedy stays within ${(100 - worst).toFixed(2)}% of the optimum; its gap is largest at small budgets, where whole units matter most.`,
      xs: b.budgets, series: [{ id: "greedy", name: "Greedy", y: b.greedy_pct }], refY: 100,
      xFmt: (v) => rupees(v), yFmt: (v) => v.toFixed(2) + "%", xName: "Budget", yName: "% of optimal score",
    }),
  ].join("");
}

// Hand-rolled SVG line chart: one y-axis, 2px lines, 8px markers, direct end labels,
// legend for 2+ series, hover tooltips, and a table of the numbers.
function chart({ id, title, sub, xs, series, xLog = false, yLog = false, refY, xFmt, yFmt, xName, yName }) {
  const W = 760, H = 300, L = 70, R = 150, T = 12, B = 44;
  const floor = 0.001;
  const all = series.flatMap((s) => s.y).map((v) => (yLog ? Math.max(v, floor) : v));
  let y0, y1, yTicks;
  if (yLog) {
    y0 = Math.floor(Math.log10(Math.min(...all)));
    y1 = Math.ceil(Math.log10(Math.max(...all)));
    if (y1 === y0) y1 += 1;
    yTicks = Array.from({ length: y1 - y0 + 1 }, (_, i) => 10 ** (y0 + i));
  } else {
    const lo = Math.min(...all, refY ?? Infinity), hi = Math.max(...all, refY ?? -Infinity);
    const step = (hi - lo) / 4 > 0.25 ? 0.5 : 0.25;
    y0 = Math.floor(lo / step) * step - step;
    y1 = Math.ceil(hi / step) * step + step / 2;
    yTicks = [];
    for (let v = y0; v <= y1 + 1e-9; v += step) yTicks.push(+v.toFixed(2));
  }
  const fx = (v) => {
    const a = xLog ? Math.log(xs[0]) : xs[0], b = xLog ? Math.log(xs[xs.length - 1]) : xs[xs.length - 1];
    return L + (((xLog ? Math.log(v) : v) - a) / (b - a)) * (W - L - R);
  };
  const fy = (v) => {
    const t = yLog ? (Math.log10(Math.max(v, floor)) - y0) / (y1 - y0) : (v - y0) / (y1 - y0);
    return T + (1 - t) * (H - T - B);
  };

  const tickText = (v) =>
    yLog ? (v >= 1 ? v.toLocaleString("en-IN") : String(+v.toPrecision(1))) : v.toFixed(Number.isInteger(v) ? 0 : Number.isInteger(v * 2) ? 1 : 2);
  // Budget axes get every other label so they never crowd.
  const showX = (i) => xs.length <= 6 || i % 2 === 0 || i === xs.length - 1;
  let svg = "";
  yTicks.forEach((v) => {
    svg += `<line x1="${L}" x2="${W - R}" y1="${fy(v)}" y2="${fy(v)}" stroke="#e3e8e3"/>`;
    svg += `<text x="${L - 10}" y="${fy(v) + 4}" text-anchor="end" font-size="12" fill="#5a645e">${esc(tickText(v))}</text>`;
  });
  xs.forEach((v, i) => {
    if (showX(i)) svg += `<text x="${fx(v)}" y="${H - B + 22}" text-anchor="middle" font-size="12" fill="#5a645e">${esc(xFmt(v))}</text>`;
  });
  svg += `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" font-size="12" fill="#5a645e">${esc(xName)}</text>`;
  svg += `<text transform="translate(14 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" font-size="12" fill="#5a645e">${esc(yName)}</text>`;
  if (refY !== undefined) svg += `<line x1="${L}" x2="${W - R}" y1="${fy(refY)}" y2="${fy(refY)}" stroke="#19211d" stroke-dasharray="4 4"/>`;

  series.forEach((s) => {
    const color = SERIES_COLOR[s.id];
    svg += `<polyline fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" points="${s.y.map((v, i) => `${fx(xs[i])},${fy(v)}`).join(" ")}"/>`;
    s.y.forEach((v, i) => {
      svg += `<circle cx="${fx(xs[i])}" cy="${fy(v)}" r="4" fill="${color}" stroke="#fff" stroke-width="2"/>`;
      svg += `<circle class="hit" cx="${fx(xs[i])}" cy="${fy(v)}" r="12" fill="transparent" data-tip="${esc(s.name)}|${esc(xName)} ${esc(xFmt(xs[i]))}|${esc(yFmt(v))}"/>`;
    });
  });
  // Direct labels at the line ends, nudged apart so they never collide.
  const ends = series.map((s) => ({ name: s.name, y: fy(s.y[s.y.length - 1]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 15);
  ends.forEach((e) => (svg += `<text x="${W - R + 10}" y="${e.y + 4}" font-size="13" fill="#19211d">${esc(e.name)}</text>`));

  const legend =
    series.length > 1
      ? `<ul class="legend">${series.map((s) => `<li><i style="background:${SERIES_COLOR[s.id]}"></i>${esc(s.name)}</li>`).join("")}</ul>`
      : "";
  const table = `<details><summary>Show the numbers</summary><div class="scroll"><table class="grid">
      <thead><tr><th scope="col">${esc(xName)}</th>${series.map((s) => `<th scope="col" class="num">${esc(s.name)}</th>`).join("")}</tr></thead>
      <tbody>${xs.map((x, i) => `<tr><th scope="row">${esc(xFmt(x))}</th>${series.map((s) => `<td class="num">${esc(yFmt(s.y[i]))}</td>`).join("")}</tr>`).join("")}</tbody>
    </table></div></details>`;
  return `<figure class="card chart" id="${id}">
    <h3>${esc(title)}</h3>
    <p class="sub">${esc(sub)}</p>
    ${legend}
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">${svg}</svg>
    ${table}
  </figure>`;
}

function showTip(e) {
  const hit = e.target.closest(".hit");
  const tip = $("#tip");
  if (!hit) {
    tip.hidden = true;
    return;
  }
  const [name, x, y] = hit.dataset.tip.split("|");
  tip.innerHTML = `<b>${esc(name)}</b>${esc(x)}: ${esc(y)}`;
  tip.hidden = false;
  tip.style.left = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8) + "px";
  tip.style.top = e.clientY + 14 + "px";
}

// --- Syllabus map and the subset-sum reduction ------------------------------------------

function renderSyllabus() {
  $("#units").innerHTML = SYLLABUS.map(
    (u) => `<article class="card unit-card">
      <p class="unit-tag">${esc(u.unit)}</p>
      <h3>${esc(u.name)}</h3>
      <dl>${u.uses.map(([topic, where]) => `<div><dt>${esc(topic)}</dt><dd>${esc(where)}</dd></div>`).join("")}</dl>
    </article>`
  ).join("");
}

async function decideSubsetSum(e) {
  e.preventDefault();
  const out = $("#red-result");
  const numbers = $("#red-numbers").value.split(/[\s,]+/).filter(Boolean).map(Number);
  const target = Number($("#red-target").value);
  if (!numbers.length || numbers.some((n) => !Number.isInteger(n) || n < 1)) {
    out.className = "red-result bad";
    out.textContent = "Enter whole numbers of 1 or more, separated by commas.";
    return;
  }
  try {
    const res = await fetch("/api/subset-sum", { method: "POST", body: JSON.stringify({ numbers, target }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    const built = `Built ${numbers.length} items (price = score = the number, at most 1 each) with a budget of ₹${target.toLocaleString("en-IN")}.`;
    out.className = "red-result " + (data.found ? "good" : "bad");
    out.innerHTML = data.found
      ? `<strong>Yes.</strong> ${esc(built)} The best basket scores exactly ${target.toLocaleString("en-IN")}, so a subset exists: ${
          data.subset.length ? esc(data.subset.join(" + ")) + " = " + target.toLocaleString("en-IN") : "the empty subset"
        }. <span class="hint">Solved in ${ms(data.ms)} ms.</span>`
      : `<strong>No.</strong> ${esc(built)} The best basket scores less than ${target.toLocaleString("en-IN")}, so no subset sums to the target. <span class="hint">Solved in ${ms(data.ms)} ms.</span>`;
  } catch (err) {
    out.className = "red-result bad";
    out.textContent = err.message || "Could not reach the server.";
  }
}

// --- Wiring -----------------------------------------------------------------------------

async function init() {
  try {
    const res = await fetch("/api/catalogue");
    state.catalogue = await res.json();
  } catch {
    setStatus("Could not reach the BasketBound server. Start it with make run in the cpp folder, then reload.", true);
    return;
  }
  renderGoals();
  renderItems();
  renderAppToggles();
  renderSyllabus();
  $("#reduction").addEventListener("submit", decideSubsetSum);
  restoreInputs();
  updateItemCount();
  syncBudgetChips();

  $("#quick").addEventListener("submit", (e) => {
    e.preventDefault();
    run();
  });
  document.addEventListener("click", (e) => {
    const row = e.target.closest("#compare-rows tr");
    if (row) selectAlgorithm(row.dataset.algo);
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.step) showStep(t.dataset.step);
    if (t.dataset.go) showStep(t.dataset.go);
    if (t.dataset.budget) {
      $("#budget").value = t.dataset.budget;
      markStale();
    }
    if (t.dataset.basket) {
      state.basketFrom = t.dataset.basket;
      renderBasket();
      showStep("basket");
    }
    if ("run" in t.dataset) run();
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "item-search") return filterItems();
    if (e.target.closest("#reduction")) return;  // the reduction demo is not a basket input
    if (e.target.matches("#main input, #budget")) {
      if (e.target.matches("#item-rows input[type=checkbox]")) updateItemCount();
      markStale();
    }
  });
  $("#basket-from").addEventListener("change", (e) => {
    state.basketFrom = e.target.value;
    renderBasket();
  });
  $("#all-items").addEventListener("click", () => selectItems(Infinity));
  $("#ten-items").addEventListener("click", () => selectItems(10));
  $("#reset").addEventListener("click", resetInputs);
  $("#app-toggles").addEventListener("change", () => run({ navigate: false }));  // re-price like a ride app
  $("#perf-charts").addEventListener("pointermove", showTip);
  $("#perf-charts").addEventListener("pointerleave", () => ($("#tip").hidden = true));

  run({ navigate: false });  // show results straight away for the starting inputs
}

init();
