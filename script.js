const TYPES = ["Journal article", "Preprint", "Registration", "Lab protocol", "Data & code"];
const PLURAL = { "Journal article": "Journal articles", Preprint: "Preprints", Registration: "Registrations", "Lab protocol": "Lab protocols", "Data & code": "Data & code", All: "All" };
const state = { outputs: [], filter: "Journal article", query: "", visible: 10 };
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c]);
const slug = (t) => t.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "");
const isSelf = (n) => /gallas/i.test(n);
const getJson = (f) => fetch(f, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));

function chip(o) {
  const text = o.type === "Registration" && o.label ? o.label : o.type;
  return `<span class="chip t-${slug(o.type)}">${esc(text)}</span>`;
}

// Long author lists: first 8, then Matheus if he is further down, then the last author.
function authorLine(list) {
  if (!Array.isArray(list)) list = String(list || "").split(/\s*,\s*/).filter(Boolean);
  const fmt = (n) => (isSelf(n) ? `<b>${esc(n)}</b>` : esc(n));
  if (list.length <= 10) return list.map(fmt).join(", ");
  const me = list.findIndex(isSelf);
  const head = list.slice(0, 8).map(fmt);
  if (me >= 8 && me < list.length - 1) head.push("…", fmt(list[me]));
  head.push("…", fmt(list.at(-1)));
  return head.join(", ");
}

// Cards: up to three names, plus Matheus if he comes later, then "et al."
function shortAuthors(list) {
  if (!Array.isArray(list)) list = String(list || "").split(/\s*,\s*/).filter(Boolean);
  const fmt = (n) => (isSelf(n) ? `<b>${esc(n)}</b>` : esc(n));
  if (list.length <= 3) return list.map(fmt).join(", ");
  const shown = list.slice(0, 3);
  const me = list.find(isSelf);
  if (me && !shown.includes(me)) shown.push(me);
  return shown.map(fmt).join(", ") + " et al.";
}

const card = (o) =>
  `<a class="latest-item" href="${esc(o.url)}" target="_blank" rel="noopener">
    <div class="meta-row">${chip(o)}<span>${esc(o.year)}</span></div>
    <h3>${esc(o.title)}</h3>
    <p class="card-authors">${shortAuthors(o.authors || [])}</p>
    <span class="venue">${esc(o.venue)} ↗</span></a>`;

const row = (o) =>
  `<li class="pub"><span class="year">${esc(o.year)}</span><div>
    ${chip(o)}
    <h3>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.title)}</a>` : esc(o.title)}</h3>
    <p class="authors">${authorLine(o.authors || [])}</p>
    <p class="where">${o.venue ? `<em>${esc(o.venue)}</em>` : ""}${o.doi ? ` · doi:${esc(o.doi)}` : ""}</p>
  </div></li>`;

// Latest: newest output of each main type first, then fill with the newest overall.
function latest() {
  const picked = [];
  for (const t of ["Journal article", "Preprint", "Registration"]) {
    const o = state.outputs.find((x) => x.type === t);
    if (o) picked.push(o);
  }
  for (const o of state.outputs) if (picked.length < 4 && !picked.includes(o) && o.type !== "Data & code") picked.push(o);
  return picked.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

function renderList() {
  const q = state.query.trim().toLowerCase();
  const inType = state.filter === "All" ? state.outputs : state.outputs.filter((o) => o.type === state.filter);
  const shown = q
    ? inType.filter((o) => [o.title, o.venue, o.label, (o.authors || []).join(" "), o.year].join(" ").toLowerCase().includes(q))
    : inType;
  const visible = shown.slice(0, state.visible);
  $("#pub-list").innerHTML =
    (visible.map(row).join("") || `<li class="empty">No outputs match “${esc(state.query)}”.</li>`) +
    (shown.length > visible.length
      ? `<li><button class="show-more" id="show-more">Show more (${shown.length - visible.length} remaining)</button></li>`
      : "");
  $("#show-more")?.addEventListener("click", () => {
    state.visible += 10;
    renderList();
  });
}

function renderFilters() {
  const counts = Object.fromEntries(TYPES.map((t) => [t, state.outputs.filter((o) => o.type === t).length]));
  const types = [...TYPES.filter((t) => counts[t]), "All"];
  $("#filters").innerHTML = types
    .map((t) => `<button class="${t === state.filter ? "active" : ""}" data-type="${esc(t)}" aria-pressed="${t === state.filter}">${esc(PLURAL[t])}<span>${t === "All" ? state.outputs.length : counts[t]}</span></button>`)
    .join("");
  document.querySelectorAll("[data-type]").forEach((b) =>
    b.addEventListener("click", () => {
      state.filter = b.dataset.type;
      state.visible = 10;
      renderFilters();
      renderList();
    }),
  );
}

getJson("data/publications.json")
  .then((data) => {
    state.outputs = data.outputs || [];
    $("#latest").innerHTML = latest().map(card).join("");
    renderFilters();
    renderList();
    if (data.generated_at) $("#updated").textContent = `Research outputs updated ${new Date(data.generated_at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`;
  })
  .catch(() => {
    $("#latest").innerHTML = $("#pub-list").innerHTML = "<p class='empty'>Research outputs are temporarily unavailable.</p>";
  });
let searchTimer;
$("#search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = e.target.value;
    state.visible = 10;
    renderList();
  }, 120);
});

// ---------- metrics ----------
function drawYears(byYear) {
  const entries = Object.entries(byYear);
  const max = Math.max(1, ...entries.flatMap(([, v]) => [v.journals, v.preprints]));
  const bar = (cls, n, label) =>
    `<span class="bar ${cls}" style="height:${(n / max) * 82}%" title="${n} ${label}">${n ? `<b>${n}</b>` : ""}</span>`;
  $("#year-chart").innerHTML = entries
    .map(([y, v]) => `<div class="yc"><div class="bars">${bar("journal", v.journals, "journal articles")}${bar("preprint", v.preprints, "preprints")}</div><span>${y}</span></div>`)
    .join("");
  $("#year-chart").setAttribute("aria-label", "Per year: " + entries.map(([y, v]) => `${y}: ${v.journals} articles, ${v.preprints} preprints`).join("; "));
}
getJson("data/metrics.json")
  .then((m) => {
    const set = (id, v) => ($(id).textContent = v ?? "—");
    const c = m.counts || {};
    set("#s-articles", c["Journal article"]);
    set("#s-preprints", c.Preprint);
    set("#s-registrations", c.Registration);
    set("#s-citations", Number.isFinite(m.total_citations) ? m.total_citations.toLocaleString("en-US") : "—");
    set("#s-h", m.h_index);
    set("#s-countries", m.countries);
    set("#m-registrations", c.Registration);
    set("#m-protocols", c["Lab protocol"]);
    set("#m-data", c["Data & code"]);
    set("#m-coauthors", m.coauthors);
    drawYears(m.by_year || {});
  })
  .catch(() => {});

// ---------- collaborations ----------
const COORDS = { AR: [-38.4, -63.6], AT: [47.5, 14.6], AU: [-25.3, 133.8], AZ: [40.1, 47.6], BE: [50.5, 4.5], BR: [-14.2, -51.9], CA: [56.1, -106.3], CH: [46.8, 8.2], CL: [-35.7, -71.5], CN: [35.9, 104.2], CO: [4.6, -74.3], CZ: [49.8, 15.5], DE: [51.2, 10.4], DK: [56.3, 9.5], ES: [40.5, -3.7], FI: [61.9, 25.7], FR: [46.2, 2.2], GB: [55.4, -3.4], GR: [39.1, 21.8], IE: [53.1, -8.2], IL: [31.0, 34.9], IN: [20.6, 79.0], IT: [41.9, 12.6], JP: [36.2, 138.3], KR: [35.9, 127.8], LU: [49.8, 6.1], MX: [23.6, -102.6], NL: [52.1, 5.3], NO: [60.5, 8.5], NZ: [-40.9, 174.9], PL: [51.9, 19.1], PT: [39.4, -8.2], RU: [61.5, 105.3], SE: [60.1, 18.6], TR: [38.9, 35.2], US: [37.1, -95.7], UY: [-32.5, -55.8], ZA: [-30.6, 22.9] };
const regionName = (code) => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code); } catch { return code; }
};
function ranking(el, rows) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  el.innerHTML = rows.map((r) => `<div class="rank-row"><div><span>${esc(r.label)}</span><strong>${r.n}</strong></div><i><b style="width:${(r.n / max) * 100}%"></b></i></div>`).join("");
}
function drawMap(countries) {
  if (!window.L) return;
  const map = L.map("world-map", { scrollWheelZoom: false, worldCopyJump: true }).setView([20, -10], 1);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 6, attribution: "© OpenStreetMap contributors" }).addTo(map);
  for (const c of countries) {
    if (!COORDS[c.code]) continue;
    L.circleMarker(COORDS[c.code], { radius: 5 + Math.sqrt(c.works) * 2, color: "#175642", weight: 1, fillColor: "#2f8065", fillOpacity: 0.7 })
      .addTo(map)
      .bindTooltip(`${esc(regionName(c.code))}: ${c.works} shared output${c.works > 1 ? "s" : ""}`);
  }
}
// Radial network: Matheus in the centre, coauthors on a ring with readable names.
function drawNetwork(data) {
  const svgEl = $("#network");
  const W = svgEl.clientWidth || 640;
  const narrow = W < 560;
  const people = data.coauthors.slice(0, narrow ? 12 : 24);
  const H = narrow ? 380 : 520;
  const cx = W / 2, cy = H / 2;
  const RX = narrow ? W / 2 - 88 : W / 2 - 150, RY = H / 2 - 40;
  const short = (n) => {
    const p = n.split(" ");
    if (p.length < 2) return n;
    return narrow ? `${p[0][0]}. ${p.at(-1)}` : `${p[0]} ${p.at(-1)}`;
  };
  const maxW = people[0]?.works || 1;
  const size = (w) => 5 + 13 * Math.sqrt(w / maxW);
  const ids = new Set(people.map((p) => p.id));
  const pos = new Map();
  people.forEach((p, i) => {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / people.length;
    pos.set(p.id, { x: cx + RX * Math.cos(ang), y: cy + RY * Math.sin(ang), ang });
  });
  const ns = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, parent) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  svgEl.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svgEl.style.height = H + "px";
  svgEl.innerHTML = "";
  const gLinks = el("g", {}, svgEl), gSpokes = el("g", {}, svgEl), gNodes = el("g", {}, svgEl);
  const maxE = Math.max(1, ...data.edges.map((e) => e.works));
  const edges = data.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  const edgeEls = edges.map((e) => {
    const a = pos.get(e.source), b = pos.get(e.target);
    const qx = cx + ((a.x + b.x) / 2 - cx) * 0.25, qy = cy + ((a.y + b.y) / 2 - cy) * 0.25;
    const path = el("path", { d: `M${a.x},${a.y} Q${qx},${qy} ${b.x},${b.y}`, class: "link", fill: "none", "stroke-width": 0.4 + 2.2 * (e.works / maxE) }, gLinks);
    return { e, path };
  });
  const spokes = people.map((p) => {
    const q = pos.get(p.id);
    return el("line", { x1: cx, y1: cy, x2: q.x, y2: q.y, class: "spoke", "stroke-width": 0.6 + 4 * (p.works / maxW) }, gSpokes);
  });
  const nodes = people.map((p) => {
    const q = pos.get(p.id);
    const g = el("g", { class: "node", tabindex: 0, transform: `translate(${q.x},${q.y})` }, gNodes);
    el("circle", { r: size(p.works) }, g);
    const c = Math.cos(q.ang), sn = Math.sin(q.ang);
    const off = size(p.works) + 6;
    const t = Math.abs(c) < 0.2
      ? el("text", { x: 0, y: sn < 0 ? -off - 2 : off + 10, "text-anchor": "middle" }, g)
      : el("text", { x: c > 0 ? off : -off, y: 4, "text-anchor": c > 0 ? "start" : "end" }, g);
    t.textContent = short(p.name);
    el("title", {}, g).textContent = `${p.name}: ${p.works} shared outputs`;
    return { p, g };
  });
  const self = el("g", { class: "node self", transform: `translate(${cx},${cy})` }, gNodes);
  el("circle", { r: 26 }, self);
  el("text", { y: 4, "text-anchor": "middle" }, self).textContent = "MGL";
  const info = $("#network-info");
  const focus = (p) => {
    const linked = new Set([p.id]);
    edgeEls.forEach(({ e, path }) => {
      const on = e.source === p.id || e.target === p.id;
      if (on) linked.add(e.source === p.id ? e.target : e.source);
      path.classList.toggle("on", on);
      path.classList.toggle("dim", !on);
    });
    nodes.forEach(({ p: q, g }) => { g.classList.toggle("dim", !linked.has(q.id)); g.classList.toggle("hi", q.id === p.id); });
    spokes.forEach((s, i) => s.classList.toggle("dim", people[i].id !== p.id));
    info.textContent = `${p.name}: ${p.works} shared outputs, ${linked.size - 1} of these coauthors in common`;
  };
  const clear = () => {
    edgeEls.forEach(({ path }) => path.classList.remove("on", "dim"));
    nodes.forEach(({ g }) => g.classList.remove("dim", "hi"));
    spokes.forEach((s) => s.classList.remove("dim"));
    info.textContent = "Hover or tap a name to see their connections.";
  };
  nodes.forEach(({ p, g }) => {
    g.addEventListener("mouseenter", () => focus(p));
    g.addEventListener("focus", () => focus(p));
    g.addEventListener("click", (ev) => { ev.stopPropagation(); focus(p); });
    g.addEventListener("mouseleave", clear);
    g.addEventListener("blur", clear);
  });
  svgEl.addEventListener("click", clear);
  clear();
  $("#network-note").textContent = `The ${people.length} most frequent of ${data.total_coauthors} coauthors. Circle and line size show the number of shared outputs.`;
}
getJson("data/collaborations.json")
  .then((data) => {
    ranking($("#top-coauthors"), (data.coauthors || []).slice(0, 12).map((c) => ({ label: c.name, n: c.works })));
    ranking($("#country-ranking"), (data.countries || []).slice(0, 8).map((c) => ({ label: regionName(c.code), n: c.works })));
    drawMap(data.countries || []);
    if (data.coauthors?.length) drawNetwork(data);
  })
  .catch(() => {});

// ---------- mobile menu ----------
const menu = $("#menu"), nav = $("#nav");
menu.addEventListener("click", () => {
  const open = menu.getAttribute("aria-expanded") === "true";
  menu.setAttribute("aria-expanded", String(!open));
  nav.classList.toggle("open", !open);
});
nav.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => {
  nav.classList.remove("open");
  menu.setAttribute("aria-expanded", "false");
}));
