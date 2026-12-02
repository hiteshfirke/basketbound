// BasketBound web app. Shopper flow (Plan → Basket → Where to buy) on top of the C++ solver API,
// plus the Algorithm lab (compare algorithms, performance, syllabus map). Routes live in the URL hash.
const state = {
  catalogue: null, result: null, body: null, running: false, stale: false, error: null, goAfter: null,
  bench: null, basketFrom: "ip", selected: "ip", goal: "balanced", appsOn: [], whereTab: "best", whereBasket: "both", openNutrient: null,
  view: "one", extrasGoal: "balanced",  // basket view: one optimised basket, or essentials + extras
};
const STORAGE_KEY = "basketbound:inputs:v2";  // v2: apps replaced stores; "goal" added later, optional
const $ = (sel) => document.querySelector(sel);
const rupees = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ms = (v) => (v < 0.01 ? "<0.01" : v < 1 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v).toLocaleString("en-IN"));
const lowerFirst = (s) => s[0].toLowerCase() + s.slice(1);
const plural = (n, word) => `${n.toLocaleString("en-IN")} ${word}${n === 1 ? "" : "s"}`;

// Nutrition priorities. They set the optimiser's weights (what it favours), not guaranteed amounts.
const GOAL_PRESETS = [
  { id: "balanced", name: "Balanced", icon: "⚖️", desc: "Equal priority for all six nutrients.", spend: "a balanced mix", weights: {} },
  { id: "protein", name: "More protein", icon: "💪", desc: "Prioritises protein.", spend: "more protein", weights: { protein_g: 3 } },
  { id: "iron-calcium", name: "Iron & calcium", icon: "🦴", desc: "Prioritises iron and calcium.", spend: "more iron and calcium", weights: { iron_mg: 2, calcium_mg: 2 } },
  { id: "vitamins", name: "Vitamins", icon: "🍊", desc: "Prioritises vitamins A and C.", spend: "more vitamins A and C", weights: { vit_a_ug: 2, vit_c_mg: 2 } },
];

// Decorative only: every item is also named in text.
const ITEM_ICONS = {
  Rice: "🍚", "Wheat atta": "🌾", "Chana dal": "🫘", "Toor dal": "🫘", "Moong dal": "🫘", "Masoor dal": "🫘",
  Bajra: "🌾", Jowar: "🌾", Ragi: "🌾", Milk: "🥛", Eggs: "🥚", Banana: "🍌", Potato: "🥔", Onion: "🧅",
  Tomato: "🍅", Rajma: "🫘", "Soya bean": "🫛", Peanuts: "🥜", "Sesame seeds": "🌰", Poha: "🍚", Paneer: "🧀",
  Apple: "🍎", Orange: "🍊", Guava: "🍐", Amla: "🫒", Spinach: "🥬", "Amaranth leaves": "🥬", Carrot: "🥕",
  Cabbage: "🥬", Cauliflower: "🥦",
};
const ITEM_GROUPS = [
  { name: "Grains, dals and seeds", items: ["Rice", "Wheat atta", "Poha", "Bajra", "Jowar", "Ragi", "Chana dal", "Toor dal", "Moong dal", "Masoor dal", "Rajma", "Soya bean", "Peanuts", "Sesame seeds"] },
  { name: "Dairy and eggs", items: ["Milk", "Paneer", "Eggs"] },
  { name: "Vegetables", items: ["Potato", "Onion", "Tomato", "Spinach", "Amaranth leaves", "Carrot", "Cabbage", "Cauliflower"] },
  { name: "Fruits", items: ["Banana", "Apple", "Orange", "Guava", "Amla"] },
];
const iconFor = (name) => ITEM_ICONS[name] || esc(name[0]);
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
      ["Bounded knapsack on the leftover", "Basket 2 (extras): the money left after the essentials, within each food's remaining monthly limit"],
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
      ["Min-cost max-flow (Ford-Fulkerson with cheapest paths)", "Units of the basket routed from items to Blinkit, Zepto and Instamart; augmenting paths found by Bellman-Ford"],
      ["Bipartite matching", "Units of items matched to the apps that sell them, within each app's per-item limit"],
      ["Max-flow min-cut theorem", "The min cut names the units no combination of apps can supply"],
    ],
  },
  {
    unit: "Unit VI",
    name: "NP-completeness",
    uses: [
      ["Modelling with ILP", "The integer program below, solved by simplex + branch and bound; a min-cost covering version finds Basket 1 (the cheapest way to every target); another prices the best split across apps with exact delivery fees"],
      ["Polynomial-time reduction", "Subset sum ≤p BasketBound, so BasketBound is NP-hard (try it below)"],
      ["Class NP", "A proposed basket is verified in Θ(n): add up its cost and nutrients"],
    ],
  },
];

// --- Routing ----------------------------------------------------------------------------
// One path for every navigation: links and code set location.hash, and one hashchange
// listener renders the screen, so clicks, Back/Forward and direct links behave the same.

const ROUTES = ["plan", "basket", "where-to-buy", "lab/compare", "lab/performance", "lab/syllabus"];
const TITLES = { plan: "Plan", basket: "Your basket", "where-to-buy": "Where to buy", "lab/compare": "Compare algorithms", "lab/performance": "Performance", "lab/syllabus": "Syllabus map" };

function route({ focus = true } = {}) {
  let h = location.hash.slice(1);
  if (!ROUTES.includes(h)) {
    h = h.startsWith("lab") ? "lab/compare" : "plan";
    history.replaceState(null, "", "#" + h);
  }
  const [top, sub] = h.split("/");
  const screen = top === "lab" ? "lab" : h;
  document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== "screen-" + screen));
  $("#progress").hidden = top === "lab";
  const order = ["plan", "basket", "where-to-buy"];
  document.querySelectorAll("#progress a").forEach((a) => {
    const i = order.indexOf(a.dataset.screen);
    a.toggleAttribute("aria-current", a.dataset.screen === h);
    if (a.dataset.screen === h) a.setAttribute("aria-current", "step");
    a.classList.toggle("done", i < order.indexOf(h));
  });
  document.querySelectorAll("[data-tab]").forEach((a) => {
    if (a.dataset.tab === (top === "lab" ? "lab" : "plan")) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (top === "lab") {
    document.querySelectorAll(".lab-panel").forEach((p) => (p.hidden = p.id !== "lab-" + sub));
    document.querySelectorAll(".seg a").forEach((a) => {
      if (a.dataset.lab === sub) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    if (sub === "performance") loadBenchmark();
    if (sub === "compare") ensureFull();
  }
  document.title = `${TITLES[h]} · BasketBound`;
  if (focus) {
    window.scrollTo(0, 0);
    $("#main").focus({ preventScroll: true });
  }
}

const go = (hash) => {
  if (location.hash === hash) route();
  else location.hash = hash;
};

// --- Status, stale results and the API -----------------------------------------------------

function setStatus(text, isError = false) {
  const el = $("#status");
  el.textContent = text;
  el.classList.toggle("error", isError);
}

function markStale() {
  saveInputs();
  syncBudgetChips();
  showStale();
}

// Results stay on screen after an input change, but labelled "previous" so old numbers never
// look current; the shopper screens offer a Rebuild button.
function showStale() {
  if (!state.result || state.stale) return;
  state.stale = true;
  renderStaleUI();
}

function renderStaleUI() {
  document.querySelectorAll("[data-stale]").forEach((el) => (el.hidden = !state.stale));
  $("#lab-compare").classList.toggle("is-stale", state.stale);
  renderBasket();
  renderWhere();
}

// One way to call the server: JSON in and out, a time limit, and the server's own error message
// (or a plain one when the server cannot be reached or answers with something that is not JSON).
// `signal` lets a newer request cancel this one; that cancellation is rethrown as an AbortError.
async function api(path, { body, timeoutMs = 60000, signal } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const relay = () => controller.abort();
  if (signal) signal.addEventListener("abort", relay);
  try {
    const res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      // handled below
    }
    if (!res.ok || data === null)
      throw new Error((data && data.error) || `The server answered ${res.status} without a usable result.`);
    return data;
  } catch (err) {
    if (err.name === "AbortError") {
      if (signal && signal.aborted) throw err;
      throw new Error(`The server took longer than ${timeoutMs / 1000} s to answer.`);
    }
    if (err instanceof TypeError) throw new Error("Could not reach the BasketBound server. Is it still running?");
    throw err;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", relay);
  }
}

function syncBudgetChips() {
  const budget = $("#budget").value;
  document.querySelectorAll("[data-budget]").forEach((b) => b.classList.toggle("on", b.dataset.budget === budget));
  const n = Number(budget);
  $("#budget-pill").textContent = n > 0 ? `${rupees(n)} / month` : "Set budget";
}

// --- Plan inputs ------------------------------------------------------------------------

const presetWeights = (p) => state.catalogue.nutrients.map((n) => p.weights[n.key] ?? 1);
const currentWeights = () => state.catalogue.nutrients.map((_, k) => Number($("#w-" + k).value));

// The preset whose weights match exactly, or "custom".
function detectGoal(weights) {
  const p = GOAL_PRESETS.find((g) => presetWeights(g).every((w, k) => w === Number(weights[k])));
  return p ? p.id : "custom";
}

function renderGoalCards() {
  const card = (id, icon, name, desc, extra = "") =>
    `<button type="button" class="goal" role="radio" aria-checked="${state.goal === id}" data-goal="${id}" ${extra}>
      <b><span aria-hidden="true">${icon}</span>${esc(name)}<span class="tick" aria-hidden="true">✓</span></b>
      <small>${esc(desc)}</small>
    </button>`;
  $("#goal-cards").innerHTML =
    GOAL_PRESETS.map((g) => card(g.id, g.icon, g.name, g.desc)).join("") +
    (state.goal === "custom" ? card("custom", "🛠️", "Custom", "Your own weights, set in Customise.") : "");
}

function chooseGoal(id) {
  const preset = GOAL_PRESETS.find((g) => g.id === id);
  if (!preset) {
    $("#customise").open = true;
    return;
  }
  presetWeights(preset).forEach((w, k) => ($("#w-" + k).value = w));
  state.goal = id;
  renderGoalCards();
  markStale();
}

function renderGoals() {
  $("#goal-rows").innerHTML = state.catalogue.nutrients
    .map(
      (n, k) => `<tr>
        <th scope="row">${esc(n.label)}</th>
        <td>${n.rda.toLocaleString("en-IN")} ${esc(n.unit)}</td>
        <td><span class="suffix"><input type="number" id="min-${k}" min="0" max="1000" step="10" value="100" aria-label="${esc(n.label)} minimum, % of RDA">%</span></td>
        <td><span class="suffix">×<input type="number" id="w-${k}" min="0" max="100" step="0.5" value="1" aria-label="${esc(n.label)} weight"></span></td>
      </tr>`
    )
    .join("");
}

function renderItems() {
  $("#item-rows").innerHTML = state.catalogue.items
    .map(
      (it, i) => `<tr id="row-${i}" data-name="${esc(it.name.toLowerCase())}">
        <td><input type="checkbox" id="use-${i}" checked aria-label="Include ${esc(it.name)}"></td>
        <th scope="row">${esc(it.name)}</th>
        <td>${esc(it.unit)}</td>
        <td><input type="number" id="price-${i}" min="1" max="100000" value="${it.price}" aria-label="${esc(it.name)} price"></td>
        <td><input type="number" id="max-${i}" min="0" max="100" value="${it.max_qty}" aria-label="${esc(it.name)} monthly limit"></td>
        <td class="source">${esc(it.source || "")}, ${esc(it.date || "")}</td>
      </tr>`
    )
    .join("");
}

// Food chips mirror the "Include" checkboxes in the price table, which stay the source of truth.
function renderFoods() {
  const idx = Object.fromEntries(state.catalogue.items.map((it, i) => [it.name, i]));
  const grouped = new Set(ITEM_GROUPS.flatMap((g) => g.items));
  const groups = [...ITEM_GROUPS, { name: "Other", items: state.catalogue.items.map((it) => it.name).filter((n) => !grouped.has(n)) }]
    .map((g) => ({ ...g, items: g.items.filter((n) => n in idx) }))
    .filter((g) => g.items.length);
  $("#food-groups").innerHTML = groups
    .map(
      (g, gi) => `<div class="food-group">
        <div class="food-group-head"><h3 id="fg-${gi}">${esc(g.name)}</h3>
          <button type="button" class="link" data-food-group="${gi}" data-items="${g.items.map((n) => idx[n]).join(",")}"></button></div>
        <div class="chips" role="group" aria-labelledby="fg-${gi}">${g.items
          .map((n) => `<button type="button" class="chip" data-food="${idx[n]}" aria-pressed="true"><span aria-hidden="true">${iconFor(n)}</span>${esc(n)}</button>`)
          .join("")}</div>
      </div>`
    )
    .join("");
}

const isUsed = (i) => $("#use-" + i).checked;
const usedCount = () => state.catalogue.items.filter((_, i) => isUsed(i)).length;

function setFoods(indices, on) {
  if (!on && usedCount() - indices.filter(isUsed).length < 1) {
    $("#food-msg").textContent = "Keep at least one food selected, so there is something to buy.";
    $("#food-msg").hidden = false;
    return;
  }
  $("#food-msg").hidden = true;
  indices.forEach((i) => ($("#use-" + i).checked = on));
  updateItemCount();
  markStale();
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
  const total = state.catalogue.items.length;
  const on = usedCount();
  state.catalogue.items.forEach((_, i) => $("#row-" + i).classList.toggle("off", !isUsed(i)));
  document.querySelectorAll("[data-food]").forEach((b) => b.setAttribute("aria-pressed", String(isUsed(Number(b.dataset.food)))));
  document.querySelectorAll("[data-food-group]").forEach((b) => {
    const all = b.dataset.items.split(",").map(Number).every(isUsed);
    b.textContent = all ? "Remove all" : "Add all";
    b.dataset.on = all ? "1" : "0";
  });
  $("#item-count").textContent = `${on} of ${total} in use`;
  $("#food-count").textContent = `${on} of ${total} foods`;
}

function requestBody() {
  const num = (id) => Number($(id).value);
  return {
    budget: num("#budget"),
    min_pct: state.catalogue.nutrients.map((_, k) => num("#min-" + k)),
    weights: state.catalogue.nutrients.map((_, k) => num("#w-" + k)),
    items: state.catalogue.items.map((_, i) => ({ enabled: $("#use-" + i).checked, price: num("#price-" + i), max_qty: num("#max-" + i) })),
    platforms: state.catalogue.platforms.map((_, i) => ({ enabled: state.appsOn[i] !== false })),
    extras_weights: presetWeights(GOAL_PRESETS.find((g) => g.id === state.extrasGoal) || GOAL_PRESETS[0]),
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
  state.appsOn = b.platforms.map((p) => p.enabled);
  updateItemCount();
  syncBudgetChips();
}

// Inputs survive a reload; storage can be unavailable (private mode), so failures are ignored.
// Every older property is kept; "goal" is added, and saved inputs without it still load.
function saveInputs() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...requestBody(), goal: state.goal, view: state.view, extrasGoal: state.extrasGoal }));
  } catch {}
}

function restoreInputs() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    const cat = state.catalogue;
    if (saved && saved.items.length === cat.items.length && saved.platforms.length === cat.platforms.length && saved.min_pct.length === cat.nutrients.length) {
      applyInputs(saved);
      const detected = detectGoal(saved.weights);
      state.goal = saved.goal && (saved.goal === detected || saved.goal === "custom") ? saved.goal : detected;
      state.view = saved.view === "two" ? "two" : "one";
      if (GOAL_PRESETS.some((g) => g.id === saved.extrasGoal)) state.extrasGoal = saved.extrasGoal;
    }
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
  state.goal = "balanced";
  state.extrasGoal = "balanced";
  renderGoalCards();
  markStale();
}

// --- Solve ------------------------------------------------------------------------------
// The latest request always wins: a new solve cancels the one in flight, and a response that
// is not from the newest request is ignored.

let solveSeq = 0;
let solveCtl = null;

// The shopper screens need only the integer program (about 50 ms); the Algorithm lab also runs the
// other four algorithms, which take seconds at tight budgets, so it asks for them when opened.
// `extrasOnly` recomputes just the essentials + extras plan after a new extras priority.
async function run({ goTo = null, quiet = false, extrasOnly = false } = {}) {
  if (extrasOnly && (!state.result || state.stale || state.error)) extrasOnly = false;
  const seq = ++solveSeq;
  if (solveCtl) solveCtl.abort();
  const ctl = (solveCtl = new AbortController());
  state.running = true;
  state.error = null;
  $("#run").innerHTML = "Building your basket…";
  $("#main").setAttribute("aria-busy", "true");
  if (!quiet) setStatus("Building your basket…");
  if (!state.result) renderBasket();
  const body = requestBody();
  const full = location.hash.startsWith("#lab");
  const sent = extrasOnly ? { ...body, extras_only: true } : { ...body, algorithms: full ? "all" : "exact" };
  if (full && !quiet) setStatus("Running all five algorithms…");
  try {
    let data = await api("/api/solve", { body: sent, timeoutMs: 120000, signal: ctl.signal });
    if (seq !== solveSeq) return;
    if (extrasOnly) data = { ...state.result, two_baskets: data.two_baskets };
    state.result = data;
    state.body = body;
    // An input changed while this request was running: the answer is for the older inputs.
    state.stale = JSON.stringify(body) !== JSON.stringify(requestBody());
    if (!data.results.some((r) => r.id === state.basketFrom && r.qty)) state.basketFrom = "ip";
    if (!extrasOnly) state.openNutrient = null;
    renderCompare(data);
    renderStaleUI();
    if (!quiet) setStatus(extrasOnly ? "Basket 2 updated." : statusMessage(data));
    const target = goTo || state.goAfter;
    state.goAfter = null;
    if (target) go(target);
  } catch (err) {
    if (seq !== solveSeq || err.name === "AbortError") return;
    state.error = /[.?!]$/.test(err.message) ? err.message : err.message + ".";
    if (state.result) state.stale = true;
    setStatus(state.error, true);
    renderStaleUI();
    if (goTo && !state.result) go(goTo);
  } finally {
    if (seq === solveSeq) {
      state.running = false;
      $("#run").innerHTML = 'Build my basket <span aria-hidden="true">→</span>';
      $("#main").removeAttribute("aria-busy");
      ensureFull();
    }
  }
}

function build() {
  if (state.result && !state.stale && !state.error) return go("#basket");
  if (state.running && !state.stale && !state.error) {
    state.goAfter = "#basket";  // the solve already running is for these inputs
    return;
  }
  run({ goTo: "#basket" });
}

// --- View models: everything the shopper screens show, computed from one solve response ------

// "optimal": proven by the integer program; "best-found": it stopped at its node limit with a
// valid basket; "stopped": it stopped before finding any; "infeasible": no basket meets every target.
function resultStatus(data) {
  const ip = data.results.find((r) => r.id === "ip");
  if (data.basket) return "optimal";
  if (ip.status === "limit") return ip.qty ? "best-found" : "stopped";
  return "infeasible";
}

function statusMessage(data) {
  const s = resultStatus(data);
  if (s === "optimal") return `Basket ready: ${rupees(data.basket.cost)}, optimal for your settings.`;
  if (s === "best-found") return "Basket ready: the best found, not proven optimal.";
  return "No basket meets every target with these settings.";
}

// Bill lines for a {food: packs} map, using the prices sent with this solve.
function linesFrom(qtyMap) {
  return state.catalogue.items
    .map((it, i) => ({ name: it.name, unit: it.unit, icon: iconFor(it.name), qty: qtyMap[it.name] || 0, price: state.body.items[i].price, nutrients: it.nutrients }))
    .filter((l) => l.qty > 0)
    .map((l) => ({ ...l, total: l.qty * l.price }));
}

// Nutrient coverage of a basket made of `parts` (lists of lines), keeping each part's amount so
// the bars can show what each part adds. Targets are the monthly minimums, or the RDA if none.
function coverage(data, parts) {
  const cat = state.catalogue;
  return cat.nutrients.map((n) => {
    const amounts = parts.map((lines) => lines.reduce((s, l) => s + l.qty * l.nutrients[n.key], 0));
    const amount = amounts.reduce((a, b) => a + b, 0);
    const min = data.mins[n.key] || 0;
    const target = min > 0 ? min : n.rda * cat.days;
    const byFood = {};
    parts.flat().forEach((l) => (byFood[l.name] = (byFood[l.name] || 0) + l.qty * l.nutrients[n.key]));
    const top = Object.entries(byFood)
      .filter(([, a]) => a > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, a]) => ({ name, share: amount > 0 ? (100 * a) / amount : 0 }));
    return {
      key: n.key, label: n.label, unit: n.unit, amount, target, hasMin: min > 0,
      pct: (100 * amount) / target, parts: amounts.map((a) => (100 * a) / target), partAmounts: amounts,
      met: min <= 0 || amount + 1e-6 >= min, top,
    };
  });
}

function buildBasketView(data) {
  const ip = data.results.find((r) => r.id === "ip");
  let status = resultStatus(data);
  const other = state.basketFrom !== "ip" ? data.results.find((r) => r.id === state.basketFrom && r.qty) : null;
  if (other) status = "algorithm";
  const r = other || ((status === "optimal" || status === "best-found") && ip.qty ? ip : null);
  if (!r) return { status, budget: data.budget };
  const lines = linesFrom(r.qty);
  const nutrients = coverage(data, [lines]);
  const required = nutrients.filter((n) => n.hasMin);
  return {
    status, r, lines, nutrients, budget: data.budget,
    cost: lines.reduce((s, l) => s + l.total, 0),
    units: lines.reduce((s, l) => s + l.qty, 0),
    required: required.length,
    met: required.filter((n) => n.met).length,
  };
}

// Essentials first, then extras: both parts and their combined coverage.
function buildTwoView(data) {
  const two = data.two_baskets;
  const essentials = linesFrom(two.essentials.qty), extras = linesFrom(two.extras.qty);
  const nutrients = coverage(data, [essentials, extras]);
  const required = nutrients.filter((n) => n.hasMin);
  const sum = (lines, f) => lines.reduce((s, l) => s + f(l), 0);
  return {
    two, essentials, extras, nutrients, budget: data.budget,
    eCost: sum(essentials, (l) => l.total), xCost: sum(extras, (l) => l.total),
    cost: sum(essentials, (l) => l.total) + sum(extras, (l) => l.total),
    units: sum(essentials, (l) => l.qty) + sum(extras, (l) => l.qty),
    required: required.length,
    met: required.filter((n) => n.met).length,
    optScore: data.basket ? data.basket.score : null,
  };
}

// Which basket Where to buy prices: the one shown on the Basket screen.
function activePricing(data) {
  const two = data.two_baskets;
  if (state.view === "two" && two && two.status === "ok") {
    // Basket 1 or 2 on its own (a separate order), or both together (one order, so fewer delivery fees).
    if (state.whereBasket === "e") return { p: two.essentials.platforms, label: "Basket 1 (essentials) on its own", which: "e" };
    if (state.whereBasket === "x" && two.extras.platforms) return { p: two.extras.platforms, label: "Basket 2 (extras) on its own", which: "x" };
    return { p: two.platforms, label: "both baskets together, as one order", which: "both" };
  }
  return data.basket ? { p: data.platforms, label: "your optimised basket" } : null;
}

// Delivery fee an app charges on an order of this size (waived at or above its free-delivery amount).
function feeFor(appName, subtotal) {
  const p = state.catalogue.platforms.find((x) => x.name === appName);
  if (!p) return 0;
  return p.free_above > 0 && subtotal >= p.free_above ? 0 : p.delivery_fee;
}

// --- Basket screen -----------------------------------------------------------------------

const fmtAmount = (v, unit) => `${v >= 100 ? Math.round(v).toLocaleString("en-IN") : v.toFixed(1)} ${unit}`;

function staleBannerHTML() {
  if (state.error && state.result)
    return `<div class="stale-banner" role="alert"><span>Couldn't update: ${esc(state.error)} The result below is from your previous settings.</span><button type="button" class="btn small" data-run>Retry</button></div>`;
  if (state.stale)
    return `<div class="stale-banner"><span>Your settings changed. This result is for your previous settings.</span><button type="button" class="btn small primary" data-run>Rebuild my basket</button></div>`;
  return "";
}

function metLineHTML(v) {
  if (!v.required) return `<p class="met-line">No nutrient targets set</p>`;
  return v.met === v.required
    ? `<p class="met-line all">✓ All ${v.required} targets met</p>`
    : `<p class="met-line some">${v.met} of ${v.required} targets met</p>`;
}

// `part` picks which basket's totals the shares are of (null: the whole basket); `also` maps
// foods to the packs already in Basket 1, so Basket 2 can say "on top of".
function tilesHTML(lines, nutrients, part = null, also = {}) {
  return lines
    .map((l) => {
      const shares = nutrients
        .map((n) => {
          const amount = part === null ? n.amount : n.partAmounts[part];
          const share = l.qty * l.nutrients[n.key];
          return amount > 0 && share > 0 ? `<li><span>${esc(n.label)}</span><b>${Math.round((100 * share) / amount)}%</b></li>` : "";
        })
        .join("");
      const pack = also[l.name] ? `${esc(l.unit)} · on top of ${also[l.name]} in Basket 1` : esc(l.unit);
      return `<details class="tile">
        <summary>
          <span class="icon" aria-hidden="true">${l.icon}</span>
          <span class="name">${esc(l.name)}</span>
          <span class="pack">${pack}</span>
          <span class="line"><span class="qty">× ${l.qty}</span><b>${rupees(l.total)}</b></span>
        </summary>
        <div class="tile-more">${rupees(l.price)} per pack. Share of this basket's nutrients:<ul>${shares || "<li>None of the tracked nutrients</li>"}</ul></div>
      </details>`;
    })
    .join("");
}

// One row per nutrient: a bar against the target, split into one segment per basket part. All bars
// share one scale (at least 150%, at most 400%) with a mark at 100%, so amounts above target show.
function rowsHTML(nutrients) {
  const scale = Math.min(400, Math.max(150, ...nutrients.map((n) => n.pct)));
  const at = (pct) => (100 * pct) / scale;
  return nutrients
    .map((n) => {
      const open = state.openNutrient === n.key;
      const label = n.hasMin ? "target" : "RDA (no target set)";
      const contrib = open
        ? `<div class="contrib" id="contrib-${n.key}"><b>Where ${esc(lowerFirst(n.label))} comes from</b><ol>${n.top
            .map((t) => `<li>${esc(t.name)}: ${Math.round(t.share)}%</li>`)
            .join("") || "<li>No food in this basket supplies it</li>"}</ol></div>`
        : "";
      let left = 0;
      const segments = n.parts
        .map((p, i) => {
          const w = Math.max(0, Math.min(100 - left, at(p)));
          const seg = `<i class="${i ? "x" : ""}" style="left:${left}%;width:${w}%"></i>`;
          left += w;
          return seg;
        })
        .join("");
      return `<li class="nutri-row">
        <button type="button" data-nutrient="${n.key}" aria-expanded="${open}" aria-controls="contrib-${n.key}">
          <span class="n-name">${esc(n.label)}</span>
          <span class="n-pct">${Math.round(n.pct)}%</span>
          <span class="meter ${n.met ? "met" : ""}" role="meter" aria-valuemin="0" aria-valuemax="${Math.round(scale)}" aria-valuenow="${Math.round(n.pct)}" aria-label="${esc(n.label)}: ${Math.round(n.pct)}% of ${label}">${segments}<b style="left:${at(100)}%"></b></span>
          ${n.parts.length > 1 ? `<span class="n-split"><span><i class="sw e"></i>Basket 1 ${Math.round(n.parts[0])}%</span><span><i class="sw x"></i>Basket 2 +${Math.round(n.parts[1])}%</span></span>` : ""}
          <span class="n-amt">${fmtAmount(n.amount, n.unit)} of ${fmtAmount(n.target, n.unit)} ${label} · <span class="n-state ${n.met ? "met" : "short"}">${n.hasMin ? (n.met ? "Met ✓" : "Below target") : ""}</span></span>
        </button>
        ${contrib}
      </li>`;
    })
    .join("");
}

function viewSwitchHTML() {
  const tab = (id, text) => `<button type="button" role="tab" aria-selected="${state.view === id}" data-view="${id}">${text}</button>`;
  return `<div class="tabs view-switch" role="tablist" aria-label="Basket view">${tab("one", "One basket")}${tab("two", "Essentials + extras")}</div>`;
}

function whereButtonHTML(canPrice) {
  return `<a class="btn primary" href="#where-to-buy" ${canPrice ? "" : 'aria-disabled="true" tabindex="-1"'}>Where to buy <span aria-hidden="true">→</span></a>`;
}

function renderBasket() {
  const el = $("#basket-view");
  if (!state.catalogue) return;
  if (!state.result) {
    if (state.running) {
      el.innerHTML = `<p class="hint">Building your basket…</p><div class="skeleton" aria-hidden="true">${"<i></i>".repeat(8)}</div>`;
    } else if (state.error) {
      el.innerHTML = `<div class="card empty" role="alert"><div class="big-icon" aria-hidden="true">⚠️</div><h2>We couldn't build your basket</h2><p>${esc(state.error)}</p><button type="button" class="btn primary" data-run>Try again</button></div>`;
    } else {
      el.innerHTML = `<div class="card empty"><div class="big-icon" aria-hidden="true">🧺</div><h2>Build your basket first</h2><p>Set your budget and priority on the Plan screen.</p><a class="btn primary" href="#plan">Go to Plan</a></div>`;
    }
    return;
  }

  const data = state.result;
  const v = buildBasketView(data);
  const banner = staleBannerHTML();
  el.classList.toggle("is-stale", state.stale);
  const fresh = !state.stale && !state.error;

  if (!v.lines) {
    const b = state.body;
    const fixes = [
      `<button type="button" class="chip" data-fix="budget">Raise budget to ${rupees(b.budget + 500)}</button>`,
      b.min_pct.some((p) => p > 90) ? `<button type="button" class="chip" data-fix="mins">Lower targets to 90%</button>` : "",
      b.items.some((it) => !it.enabled) ? `<button type="button" class="chip" data-fix="foods">Include all foods</button>` : "",
      `<button type="button" class="chip" data-fix="customise">Open Customise</button>`,
    ].join("");
    const title =
      v.status === "stopped"
        ? "The search stopped before it found a basket"
        : `No basket meets every target within ${rupees(v.budget)}`;
    const why =
      v.status === "stopped"
        ? "The integer program reached its safety limit without finding a basket that fits. Fewer foods or a different budget usually helps."
        : "Reaching all your nutrient targets costs more than this budget with the foods selected. Try one of these:";
    el.innerHTML = `${banner}<div class="card empty"><div class="big-icon" aria-hidden="true">🧺</div><h2>${esc(title)}</h2><p>${esc(why)}</p><div class="chips">${fixes}</div></div>`;
    return;
  }

  const prev = state.stale ? '<span class="prev-label">Previous result</span>' : "";
  const showSwitch = v.status !== "algorithm";

  // Essentials first, then extras. Basket 2 appears only when money is left after every target is
  // met and something more fits; with no targets set there is nothing for Basket 1 to reach.
  if (showSwitch && state.view === "two") {
    const two = data.two_baskets;
    if (!two || two.status !== "ok") {
      el.innerHTML = `${banner}${viewSwitchHTML()}<div class="card empty"><div class="big-icon" aria-hidden="true">🔎</div><h2>Essentials + extras isn't available here</h2><p>The search for the cheapest basket that meets every target stopped at its safety limit. The single optimised basket is still available.</p><button type="button" class="btn" data-view="one">Show the optimised basket</button></div>`;
      return;
    }
    const t = buildTwoView(data);
    const goal = GOAL_PRESETS.find((g) => g.id === state.extrasGoal) || GOAL_PRESETS[0];
    const noTargets = t.required === 0;
    const hasExtras = t.extras.length > 0;
    let compare = "";
    if (t.optScore && hasExtras && !noTargets) {
      const more = (100 * (t.optScore - t.two.combined.score)) / t.two.combined.score;
      compare = more > 0.05
        ? ` The single optimised basket gives ${more.toFixed(1)}% more nutrition overall, because it chooses everything at once.`
        : " It matches the single optimised basket's nutrition.";
    }
    const chips = GOAL_PRESETS.map(
      (g) => `<button type="button" class="chip" data-extras-goal="${g.id}" aria-pressed="${g.id === goal.id}"><span aria-hidden="true">${g.icon}</span>${esc(g.name)}</button>`
    ).join("");
    // What one basket contributes on its own, as % of each target.
    const strip = (part, plus) =>
      `<ul class="hit-strip" aria-label="Nutrition from this basket">${t.nutrients
        .filter((n) => n.parts[part] >= 0.5)
        .map((n) => `<li><span>${esc(n.label)}</span><b>${plus ? "+" : ""}${Math.round(n.parts[part])}%</b></li>`)
        .join("")}</ul>`;
    const essentialsQty = Object.fromEntries(t.essentials.map((l) => [l.name, l.qty]));

    let why, cards, badge;
    if (noTargets) {
      badge = `<span class="badge off">No targets set</span>`;
      why = `No nutrient targets are set, so there is nothing for Basket 1 to reach. The whole budget goes on ${goal.spend}, in one basket.`;
      cards = `<div class="card">
          <div class="card-head"><h2>Your basket</h2><span class="hint">${rupees(t.xCost)} of ${rupees(t.budget)}</span></div>
          <p class="hint">Spend it on:</p><div class="chips" role="group" aria-label="Priority">${chips}</div>
          ${strip(1, false)}
          <div class="tiles">${tilesHTML(t.extras, t.nutrients, 1)}</div>
        </div>`;
    } else {
      badge = `<span class="badge ok">✓ Cheapest way to every target</span>`;
      const basket1 = `<div class="card">
          <div class="card-head"><h2>${hasExtras ? "Basket 1 · Essentials" : "Your basket · Essentials"}</h2><span class="hint">Every target reached for ${rupees(t.eCost)}</span></div>
          <p class="hint">What this basket alone reaches (% of each target):</p>
          ${strip(0, false)}
          <div class="tiles">${tilesHTML(t.essentials, t.nutrients, 0)}</div>
        </div>`;
      if (hasExtras) {
        why = `Basket 1 reaches every target for ${rupees(t.eCost)}, the least it can cost. Basket 2 spends the ${rupees(t.two.extras_budget)} left on ${goal.spend}.${compare}`;
        cards = `${basket1}<div class="card">
            <div class="card-head"><h2>Basket 2 · Extras</h2><span class="hint">${rupees(t.xCost)} of the ${rupees(t.two.extras_budget)} left</span></div>
            <p class="hint">Spend the leftover on:</p>
            <div class="chips" role="group" aria-label="Priority for the extras">${chips}</div>
            <p class="hint">What this basket adds on top of Basket 1 (% of each target):</p>
            ${strip(1, true)}
            <div class="tiles">${tilesHTML(t.extras, t.nutrients, 1, essentialsQty)}</div>
          </div>`;
      } else {
        const left = t.budget - t.eCost;
        why = left > 0
          ? `Reaching every target takes ${rupees(t.eCost)} of your ${rupees(t.budget)}. The ${rupees(left)} left can't buy any more food within the monthly limits, so there is just one basket.`
          : `Reaching every target takes your whole budget of ${rupees(t.budget)}, so there is just one basket.`;
        cards = basket1;
      }
    }
    const canPrice = t.two.platforms && fresh;
    el.innerHTML = `${banner}${viewSwitchHTML()}
      <div class="result-head">
        <div>
          <p class="eyebrow">${prev}Essentials + extras ${badge}</p>
          <p class="total">${rupees(t.cost)} <small>of ${rupees(t.budget)} · items only</small></p>
          <p class="why">${esc(why)}</p>
        </div>
        ${metLineHTML(t)}
      </div>
      <div class="basket-layout">
        <div>${cards}</div>
        <div class="card nutri-card">
          <h2>Monthly nutrition</h2>
          <p class="hint">The 30-day amount against your target (the dark line is 100%). Tap a nutrient to see which foods supply it.</p>
          ${hasExtras && !noTargets ? `<p class="hint legend-two"><span class="sw e"></span>Basket 1, essentials<span class="sw x"></span>Basket 2, extras</p>` : ""}
          <ul class="nutri-rows">${rowsHTML(hasExtras && !noTargets ? t.nutrients : coverage(data, [noTargets ? t.extras : t.essentials]))}</ul>
        </div>
      </div>
      <div class="sticky-bar">
        <div class="sum"><b>${rupees(t.cost)} · ${plural(t.units, "pack")}</b><span>${hasExtras && !noTargets ? "Both baskets, reference prices" : "Reference prices"}</span></div>
        ${whereButtonHTML(canPrice)}
      </div>`;
    return;
  }

  const badge = {
    optimal: `<span class="badge ok">✓ Optimal</span>`,
    "best-found": `<span class="badge warn">Best found · not proven optimal</span>`,
    algorithm: `<span class="badge off">From ${esc(v.r.name)}</span>`,
  }[v.status];
  const why = {
    optimal: "The highest-scoring basket for your priority that meets every nutrient target within your budget, proven by the integer program.",
    "best-found": "The search stopped at its safety limit before it could prove this is the best basket. It is a valid basket that fits your budget and targets.",
    algorithm: `This is the ${v.r.name} algorithm's basket from the Algorithm lab${v.r.pct_of_exact !== undefined ? `, scoring ${v.r.pct_of_exact.toFixed(1)}% of the optimum` : ""}.`,
  }[v.status];
  const canPrice = v.status === "optimal" && data.platforms && fresh;
  const next =
    v.status === "algorithm"
      ? `<button type="button" class="btn primary" data-basket="ip">Back to the optimal basket</button>`
      : whereButtonHTML(canPrice);

  el.innerHTML = `${banner}${showSwitch ? viewSwitchHTML() : ""}
    <div class="result-head">
      <div>
        <p class="eyebrow">${prev}Your basket ${badge}</p>
        <p class="total">${rupees(v.cost)} <small>of ${rupees(v.budget)} · items only</small></p>
        <p class="why">${esc(why)}</p>
      </div>
      ${metLineHTML(v)}
    </div>
    <div class="basket-layout">
      <div class="card">
        <div class="card-head"><h2>${plural(v.lines.length, "food")}, ${plural(v.units, "pack")}</h2><span class="hint">Tap a food for details</span></div>
        <div class="tiles">${tilesHTML(v.lines, v.nutrients)}</div>
      </div>
      <div class="card nutri-card">
        <h2>Monthly nutrition</h2>
        <p class="hint">This basket's 30-day amount against your target (the dark line is 100%). Tap a nutrient to see which foods supply it.</p>
        <ul class="nutri-rows">${rowsHTML(v.nutrients)}</ul>
      </div>
    </div>
    <div class="sticky-bar">
      <div class="sum"><b>${rupees(v.cost)} · ${plural(v.units, "pack")}</b><span>Reference prices; app prices on the next screen</span></div>
      ${next}
    </div>`;
}

// --- Where to buy -------------------------------------------------------------------------

function renderWhere() {
  const el = $("#where-view");
  if (!state.catalogue) return;
  const data = state.result;
  const empty = (icon, title, text, action) =>
    `<div class="card empty"><div class="big-icon" aria-hidden="true">${icon}</div><h2>${esc(title)}</h2><p>${esc(text)}</p>${action}</div>`;
  if (!data) {
    el.innerHTML = empty("🛍️", "Build your basket first", "Where to buy prices the basket on Blinkit, Zepto and Instamart.", `<a class="btn primary" href="#plan">Go to Plan</a>`);
    return;
  }
  const status = resultStatus(data);
  const pricing = activePricing(data);
  if (!pricing) {
    el.innerHTML =
      staleBannerHTML() +
      (status === "best-found"
        ? empty("🔎", "Prices are shown for proven baskets", "This basket was not proven optimal, so it is not priced on the apps. Fewer foods or a different budget usually lets the search finish.", `<a class="btn" href="#basket">Back to basket</a>`)
        : empty("🧺", "There's no basket to price yet", "No basket meets every target with these settings.", `<a class="btn primary" href="#basket">See suggestions</a>`));
    return;
  }
  const p = pricing.p;
  if (!p) {
    el.innerHTML = empty("🛍️", "App prices aren't loaded", "Add data/platforms.csv and data/platform_prices.csv, then restart the server.", "");
    return;
  }

  const toggles = `<div class="app-toggles" role="group" aria-label="Compare these apps"><span class="hint">Compare these apps:</span>${state.catalogue.platforms
    .map((x, i) => `<label><input type="checkbox" data-app="${i}" ${state.appsOn[i] !== false ? "checked" : ""}> ${esc(x.name)}</label>`)
    .join("")}<span class="hint">Your basket stays the same; only the prices change.</span></div>`;
  const two = state.view === "two" && pricing.which ? state.result.two_baskets : null;
  const pick = (id, text, sub) =>
    `<button type="button" role="tab" aria-selected="${pricing.which === id}" data-where-basket="${id}">${text}<small>${sub}</small></button>`;
  const basketSwitch = two
    ? `<div class="tabs basket-switch" role="tablist" aria-label="Which basket to price">${pick("both", "Both baskets", `${rupees(two.combined.cost)} reference`)}${pick("e", "Basket 1 · essentials", `${rupees(two.essentials.cost)} reference`)}${
        two.extras.platforms ? pick("x", "Basket 2 · extras", `${rupees(two.extras.cost)} reference`) : ""
      }</div>`
    : "";
  // In "both" mode, say which basket each food's packs belong to.
  const basketTag = (item) => {
    if (!two || pricing.which !== "both") return "";
    const e = two.essentials.qty[item] || 0, x = two.extras.qty[item] || 0;
    if (e && x) return ` <span class="badge off">B1 ${e} + B2 ${x}</span>`;
    return x ? ` <span class="badge x">Basket 2</span>` : ` <span class="badge ok">Basket 1</span>`;
  };
  const intro = `${basketSwitch}<p class="lead">Pricing ${pricing.label}. Prices collected from Blinkit, Zepto and Instamart for Mumbai in October 2026. Your budget covered items at reference prices; app prices differ, and delivery is added when an order is under the app's free-delivery amount.</p>`;

  if (p.error) {
    el.innerHTML = staleBannerHTML() + intro + toggles + `<div class="card"><p>${esc(p.error)}</p></div>`;
    return;
  }

  const split = p.split, quotes = p.quotes;
  const complete = quotes.filter((q) => q.supplied === q.wanted && q.meets_min_order);
  const tab = state.whereTab;
  const tabs = `<div class="tabs" role="tablist" aria-label="Ways to buy">
      <button type="button" role="tab" id="tab-best" aria-selected="${tab === "best"}" aria-controls="where-panel" data-where-tab="best">Best split</button>
      <button type="button" role="tab" id="tab-single" aria-selected="${tab === "single"}" aria-controls="where-panel" data-where-tab="single">Single app</button>
    </div>`;

  let panel = "";
  if (tab === "best") {
    if (!split.found) {
      panel = `<div class="card"><p>No combination of these apps can take this basket's orders.</p></div>`;
    } else {
      const appIndex = (name) => state.catalogue.platforms.findIndex((x) => x.name === name);
      const rows = split.apps
        .map((name) => {
          const items = split.plan[name] || {};
          const sub = split.subtotal[name] || 0;
          const fee = feeFor(name, sub);
          const plat = state.catalogue.platforms[appIndex(name)] || {};
          const packs = Object.values(items).reduce((s, u) => s + u, 0);
          return `<li class="app-row"><span class="avatar a${appIndex(name)}" aria-hidden="true">${esc(name[0])}</span>
            <span><b>${esc(name)}</b><br><span class="sub">~${plat.eta_min} min · ${plural(Object.keys(items).length, "food")}, ${plural(packs, "pack")}</span></span>
            <span class="price">${rupees(sub)}<br><span class="sub">${fee ? `+ ${rupees(fee)} delivery` : "free delivery"}</span></span></li>`;
        })
        .join("");
      let compareLine;
      if (split.saving > 0 && complete.length)
        compareLine = `<p class="save-line">✓ ${rupees(split.saving)} less than the cheapest single app with everything (${esc(complete[0].name)}, ${rupees(complete[0].total)})</p>`;
      else if (split.apps.length === 1)
        compareLine = `<p class="best-sub">One app has everything at the lowest total.</p>`;
      else if (!complete.length)
        compareLine = `<p class="best-sub">No single app has every item in the amounts you need, so this split is the cheapest way to get them all.</p>`;
      else compareLine = "";
      const missing = split.missing.length
        ? `<p class="inline-msg">Not available on any app you picked: ${esc(split.missing.map((m) => `${m.item} (${m.units})`).join(", "))}.</p>`
        : "";
      const list = split.apps
        .map((name) => {
          const items = Object.entries(split.plan[name] || {});
          return `<h3><span>${esc(name)}</span><span class="hint">${rupees(split.subtotal[name] || 0)}</span></h3><ul>${items
            .map(([item, units]) => {
              const it = state.catalogue.items.find((x) => x.name === item);
              return `<li><label><input type="checkbox"><span>${units} × ${esc(item)} <span class="pack-sm">${esc(it ? it.unit : "")}</span>${basketTag(item)}</span></label></li>`;
            })
            .join("")}</ul>`;
        })
        .join("");
      panel = `<div class="where-layout">
          <div class="card">
            <p class="eyebrow hint">Best way to buy ${split.supplied === split.wanted ? "everything" : "the most"}</p>
            <p class="best-total">${rupees(split.total)}</p>
            <p class="best-sub">${split.supplied === split.wanted ? `All ${plural(split.wanted, "pack")}` : `${split.supplied} of ${plural(split.wanted, "pack")}`} · items ${rupees(split.items_cost)} + delivery ${rupees(split.fees)} · ${plural(split.apps.length, "app")}</p>
            ${compareLine}
            <ul class="app-rows">${rows}</ul>
            ${missing}
          </div>
          <div class="card shop-list">
            <div class="card-head"><h2>Shopping list</h2><button type="button" class="btn small" id="copy-list">Copy list</button></div>
            ${list}
          </div>
        </div>`;
    }
  } else {
    const fastest = quotes.reduce((a, q) => (q.eta_min < a.eta_min ? q : a), quotes[0]);
    panel =
      `<p class="hint" style="margin-bottom:12px">Totals for apps that are short of some items are for a smaller order.</p>` +
      quotes
        .map((q) => {
          const tags = [
            q === complete[0] ? `<span class="badge ok">Cheapest with everything</span>` : "",
            q === fastest ? `<span class="badge off">Fastest, ~${q.eta_min} min</span>` : "",
            q.supplied < q.wanted ? `<span class="badge warn">${q.supplied} of ${q.wanted} packs</span>` : `<span class="badge ok">All ${q.wanted} packs</span>`,
            !q.meets_min_order ? `<span class="badge bad">Below ${rupees(q.min_order)} minimum order</span>` : "",
            q.estimated_lines ? `<span class="badge off">${plural(q.estimated_lines, "price")} estimated</span>` : "",
          ].join("");
          const fee = q.fee ? `delivery ${rupees(q.fee)}` : "free delivery";
          return `<article class="ride ${q === complete[0] ? "best" : ""}">
            <div class="ride-head">
              <span class="avatar a${q.app}" aria-hidden="true">${esc(q.name[0])}</span>
              <div><h3>${esc(q.name)}</h3><p>~${q.eta_min} min${q.free_above ? `, free delivery above ${rupees(q.free_above)}` : ""}</p></div>
              <div class="fare"><b>${rupees(q.total)}</b><span>items ${rupees(q.items_cost)} + ${fee}</span></div>
            </div>
            <div class="ride-tags">${tags}</div>
            ${q.missing.length ? `<p class="hint">Short: ${esc(q.missing.map((m) => `${m.item} (${m.units})`).join(", "))}</p>` : ""}
          </article>`;
        })
        .join("");
  }

  // Every price: basket items × apps, cheapest per row highlighted, split units marked.
  const apps = p.apps;
  const head = `<thead><tr><th scope="col">Food</th><th scope="col" class="num">Packs</th>${apps.map((a) => `<th scope="col" class="num">${esc(a.name)}</th>`).join("")}</tr></thead>`;
  const body = p.lines
    .map((line) => {
      const prices = line.prices.map((x) => x.price).filter((x) => x !== null);
      const cheapest = prices.length ? Math.min(...prices) : null;
      const cells = line.prices
        .map((x, k) => {
          const units = (split.plan[apps[k].name] || {})[line.item];
          if (x.price === null) return `<td class="num muted" title="Not sold on ${esc(apps[k].name)}">–</td>`;
          return `<td class="num ${x.price === cheapest ? "cheap" : ""}" title="${esc(x.listed)}">${rupees(x.price)}${x.source === "estimate" ? ` <span class="badge off">est.</span>` : ""}${units ? `<small class="took">Buy ${units} here</small>` : ""}</td>`;
        })
        .join("");
      return `<tr><th scope="row">${esc(line.item)} <span class="pack-sm">${esc(line.unit)}</span></th><td class="num">${line.units}</td>${cells}</tr>`;
    })
    .join("");
  const all = state.catalogue.items.flatMap((it) => it.apps.map((a) => a.source));
  const count = (s) => all.filter((x) => x === s).length;

  el.classList.toggle("is-stale", state.stale);
  el.innerHTML = `${staleBannerHTML()}${intro}${toggles}${tabs}
    <div id="where-panel" role="tabpanel" aria-labelledby="tab-${tab}" class="where-body">${panel}</div>
    <details class="card">
      <summary class="plain">Compare every price</summary>
      <p class="hint" style="margin:8px 0">Price per pack on each app. Green is the cheapest for that food; "Buy N here" is what the best split takes from that app; a dash means the app doesn't sell it.</p>
      <div class="scroll"><table class="grid matrix">${head}<tbody>${body}</tbody></table></div>
      <p class="hint data-note">Price data: ${count("site")} prices taken from the apps, ${count("estimate")} estimated, ${count("unavailable")} not sold, across all ${state.catalogue.items.length} foods.</p>
    </details>`;
}

async function copyShoppingList() {
  const split = activePricing(state.result).p.split;
  const text = [
    `BasketBound shopping list: ${rupees(split.total)} (items ${rupees(split.items_cost)} + delivery ${rupees(split.fees)})`,
    ...split.apps.map((name) => {
      const sub = split.subtotal[name] || 0;
      const fee = feeFor(name, sub);
      const lines = Object.entries(split.plan[name] || {}).map(([item, units]) => {
        const it = state.catalogue.items.find((x) => x.name === item);
        return `- ${units} × ${item}${it ? ` (${it.unit})` : ""}`;
      });
      return [`\n${name}: ${rupees(sub)}${fee ? ` + ${rupees(fee)} delivery` : ", free delivery"}`, ...lines].join("\n");
    }),
  ].join("\n");
  try {
    await navigator.clipboard.writeText(text);
    setStatus("Shopping list copied.");
  } catch {
    setStatus("Couldn't copy automatically. Select the list and copy it by hand.", true);
  }
}

// Suggestions on the "no basket" screen.
function applyFix(kind) {
  if (kind === "customise") {
    go("#plan");
    $("#customise").open = true;
    $("#customise").scrollIntoView({ block: "start" });
    return;
  }
  if (kind === "budget") $("#budget").value = Number($("#budget").value) + 500;
  if (kind === "mins") state.catalogue.nutrients.forEach((_, k) => ($("#min-" + k).value = Math.min(Number($("#min-" + k).value), 90)));
  if (kind === "foods") {
    state.catalogue.items.forEach((_, i) => ($("#use-" + i).checked = true));
    updateItemCount();
  }
  markStale();
  run({ goTo: "#basket" });
}

// --- Algorithm lab: compare -------------------------------------------------------------------
// On the Algorithm lab's compare section, fetch all five algorithms if the current result has
// only the integer program (the shopper screens ask for that alone, because it is fast).
function ensureFull() {
  if (location.hash === "#lab/compare" && state.result && state.result.algorithms !== "all" && !state.running && !state.stale && !state.error)
    run({ quiet: true });
}

function renderCompare(data) {
  if (data.algorithms !== "all") {
    $("#compare-rows").innerHTML = "";
    $("#algo-detail").innerHTML = `<p class="hint">Details appear here once the comparison has run.</p>`;
    $("#compare-lead").textContent = "Running all five algorithms for your current inputs… Branch and bound can take a few seconds at tight budgets.";
    return;
  }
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
      : exact.status === "limit"
        ? `<strong>The integer program stopped at its node limit</strong> after ${exact.nodes.toLocaleString("en-IN")} nodes, so no basket is proven optimal. Its best basket so far is shown in its row.`
        : `<strong>No basket within ${rupees(data.budget)} meets every minimum.</strong> Raise the budget or lower a target on the Plan screen.`;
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
       <button type="button" class="btn" data-basket="${r.id}">View this basket on the Basket screen</button>`
    : `<p class="hint">${r.status === "skipped" ? "Too many combinations to list for this catalogue. Use “First 10 only” under Plan → Customise → Edit prices and monthly limits to see it run." : "No basket was found."}</p>`;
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
// --- Performance charts -----------------------------------------------------------------

async function loadBenchmark() {
  if (state.bench) return;
  state.bench = "loading";
  $("#perf-charts").innerHTML = `<p class="hint">Measuring running times…</p>`;
  try {
    state.bench = await api("/api/benchmark", { timeoutMs: 120000 });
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
  const button = e.target.querySelector("button[type=submit], button:not([type])");
  if (button) button.disabled = true;
  out.setAttribute("aria-busy", "true");
  try {
    const data = await api("/api/subset-sum", { body: { numbers, target }, timeoutMs: 30000 });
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
  } finally {
    if (button) button.disabled = false;
    out.removeAttribute("aria-busy");
  }
}

// --- Wiring -----------------------------------------------------------------------------

async function init() {
  try {
    state.catalogue = await api("/api/catalogue", { timeoutMs: 15000 });
  } catch {
    setStatus("Could not reach the BasketBound server. Start it with make run in the cpp folder, then reload.", true);
    return;
  }
  state.appsOn = state.catalogue.platforms.map(() => true);
  renderGoals();
  renderItems();
  renderFoods();
  renderSyllabus();
  restoreInputs();
  renderGoalCards();
  updateItemCount();
  syncBudgetChips();
  renderBasket();
  renderWhere();

  window.addEventListener("hashchange", () => route());
  route({ focus: false });

  $("#quick").addEventListener("submit", (e) => {
    e.preventDefault();
    build();
  });
  $("#reduction").addEventListener("submit", decideSubsetSum);

  document.addEventListener("click", (e) => {
    const row = e.target.closest("#compare-rows tr");
    if (row) selectAlgorithm(row.dataset.algo);
    const t = e.target.closest("button, a");
    if (!t) return;
    const d = t.dataset;
    if (d.budget) {
      $("#budget").value = d.budget;
      markStale();
    }
    if (d.goal) chooseGoal(d.goal);
    if (d.food !== undefined) setFoods([Number(d.food)], !isUsed(Number(d.food)));
    if (d.foodGroup !== undefined) setFoods(d.items.split(",").map(Number), d.on !== "1");
    if (d.nutrient) {
      state.openNutrient = state.openNutrient === d.nutrient ? null : d.nutrient;
      renderBasket();
      document.querySelector(`[data-nutrient="${d.nutrient}"]`).focus();
    }
    if (d.whereBasket) {
      state.whereBasket = d.whereBasket;
      renderWhere();
      document.querySelector(`[data-where-basket="${d.whereBasket}"]`).focus();
    }
    if (d.whereTab) {
      state.whereTab = d.whereTab;
      renderWhere();
      $("#tab-" + d.whereTab).focus();
    }
    if (d.fix) applyFix(d.fix);
    if (d.view) {
      state.view = d.view;
      saveInputs();
      renderBasket();
      renderWhere();
    }
    if (d.extrasGoal) {
      state.extrasGoal = d.extrasGoal;
      saveInputs();
      run({ extrasOnly: true });  // only Basket 2 changes; Basket 1 stays the cheapest way to every target
    }
    if (d.basket) {
      state.basketFrom = d.basket;
      renderBasket();
      go("#basket");
    }
    if (t.id === "copy-list") copyShoppingList();
    if ("run" in d) run();
  });

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "item-search") return filterItems();
    if (!t.closest("#quick")) return;  // only Plan inputs change the basket
    if (t.matches("#item-rows input[type=checkbox]")) {
      if (!t.checked && usedCount() === 0) {
        t.checked = true;
        $("#food-msg").textContent = "Keep at least one food selected, so there is something to buy.";
        $("#food-msg").hidden = false;
        return;
      }
      updateItemCount();
    }
    if (t.id && t.id.startsWith("w-")) {
      state.goal = detectGoal(currentWeights());
      renderGoalCards();
    }
    markStale();
  });

  // Turning an app on or off re-prices the same basket; the basket does not depend on apps.
  $("#where-view").addEventListener("change", (e) => {
    const i = e.target.dataset.app;
    if (i === undefined) return;
    state.appsOn[Number(i)] = e.target.checked;
    saveInputs();
    run();
  });

  $("#all-items").addEventListener("click", () => selectItems(Infinity));
  $("#ten-items").addEventListener("click", () => selectItems(10));
  $("#reset").addEventListener("click", resetInputs);
  $("#perf-charts").addEventListener("pointermove", showTip);
  $("#perf-charts").addEventListener("pointerleave", () => ($("#tip").hidden = true));

  run({ quiet: true });  // solve the starting inputs in the background, so Build is instant when nothing changed
}

init();
