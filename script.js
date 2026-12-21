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

const card = (o) =>
  `<a class="latest-item" href="${esc(o.url)}" target="_blank" rel="noopener">
    <div class="meta-row">${chip(o)}<span>${esc(o.year)}</span></div>
    <h3>${esc(o.title)}</h3>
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
  L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", { maxZoom: 6, attribution: "© OpenStreetMap © CARTO" }).addTo(map);
  for (const c of countries) {
    if (!COORDS[c.code]) continue;
    L.circleMarker(COORDS[c.code], { radius: 5 + Math.sqrt(c.works) * 2, color: "#175642", weight: 1, fillColor: "#2f8065", fillOpacity: 0.7 })
      .addTo(map)
      .bindTooltip(`${esc(regionName(c.code))}: ${c.works} shared output${c.works > 1 ? "s" : ""}`);
  }
}
function drawNetwork(data) {
  const svg = d3.select("#network");
  const el = svg.node();
  const W = el.clientWidth || 600, H = el.clientHeight || 440;
  svg.attr("viewBox", `0 0 ${W} ${H}`);
  const self = { id: "self", name: "Matheus Gallas-Lopes", works: Math.max(...data.coauthors.map((c) => c.works)) + 4, self: true, fx: W / 2, fy: H / 2 };
  const nodes = [self, ...data.coauthors.map((c) => ({ ...c }))];
  const links = [
    ...data.coauthors.map((c) => ({ source: "self", target: c.id, works: c.works })),
    ...data.edges.map((e) => ({ ...e })),
  ];
  const r = d3.scaleSqrt().domain([1, self.works]).range([5, 26]);
  const w = d3.scaleLinear().domain([1, d3.max(links, (l) => l.works)]).range([0.5, 4]);
  const sim = d3.forceSimulation(nodes)
    .force("link", d3.forceLink(links).id((d) => d.id).distance((l) => (l.source.id === "self" || l.source === "self" ? 150 : 90)).strength(0.08))
    .force("charge", d3.forceManyBody().strength(-160))
    .force("center", d3.forceCenter(W / 2, H / 2))
    .force("collide", d3.forceCollide((d) => (d.self ? 40 : r(d.works) + 6)))
    .stop();
  for (let i = 0; i < 300; i++) sim.tick();
  const pad = 30;
  nodes.forEach((d) => { d.x = Math.max(pad, Math.min(W - pad, d.x)); d.y = Math.max(pad, Math.min(H - pad, d.y)); });
  const link = svg.append("g").selectAll("line").data(links).join("line").attr("class", "link")
    .attr("stroke-width", (l) => w(l.works)).attr("stroke-opacity", 0.45)
    .attr("x1", (l) => l.source.x).attr("y1", (l) => l.source.y).attr("x2", (l) => l.target.x).attr("y2", (l) => l.target.y);
  const node = svg.append("g").selectAll("g").data(nodes).join("g")
    .attr("class", (d) => "node" + (d.self ? " self" : ""))
    .attr("transform", (d) => `translate(${d.x},${d.y})`)
    .attr("tabindex", 0);
  node.append("circle").attr("r", (d) => (d.self ? 30 : r(d.works)));
  node.append("title").text((d) => (d.self ? d.name : `${d.name}: ${d.works} shared outputs`));
  node.append("text").attr("dy", (d) => (d.self ? 4 : r(d.works) + 11)).text((d) => (d.self ? "MGL" : d.name.split(" ").at(-1)));
  const neighbours = new Map(nodes.map((n) => [n.id, new Set([n.id])]));
  links.forEach((l) => { neighbours.get(l.source.id).add(l.target.id); neighbours.get(l.target.id).add(l.source.id); });
  const focus = (d) => {
    const nb = neighbours.get(d.id);
    node.classed("dim", (n) => !nb.has(n.id)).classed("hi", (n) => n.id === d.id && !n.self);
    link.classed("dim", (l) => l.source.id !== d.id && l.target.id !== d.id);
  };
  const clear = () => { node.classed("dim", false).classed("hi", false); link.classed("dim", false); };
  node.on("mouseenter focus", (e, d) => focus(d)).on("mouseleave blur", clear)
    .on("click", (e, d) => { e.stopPropagation(); focus(d); });
  svg.on("click", clear);
}
getJson("data/collaborations.json")
  .then((data) => {
    ranking($("#top-coauthors"), (data.coauthors || []).slice(0, 12).map((c) => ({ label: c.name, n: c.works })));
    ranking($("#country-ranking"), (data.countries || []).slice(0, 8).map((c) => ({ label: regionName(c.code), n: c.works })));
    drawMap(data.countries || []);
    if (window.d3 && data.coauthors?.length) drawNetwork(data);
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
