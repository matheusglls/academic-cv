// Pure data-shaping logic for the website. No network access here, so it can be
// tested locally on cached records. update-publications.mjs does the fetching.

export const SELF = /gallas/i;

// ---------- small text helpers ----------
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
export const clean = (s) =>
  String(s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m])
    .replace(/[\u2010\u2011]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
export const fold = (s) =>
  clean(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const normDoi = (d) =>
  String(d || "").toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").trim();
const titleKey = (t) => fold(t).replace(/[^a-z0-9]+/g, " ").trim();

// ---------- venues ----------
const DOI_VENUES = [
  [/^10\.17504\/protocols\.io/, "protocols.io"],
  [/^10\.22541\//, "Authorea"],
  [/^10\.(1101|64898)\//, "bioRxiv"],
  [/^10\.31222\//, "MetaArXiv"],
  [/^10\.31219\//, "OSF Preprints"],
  [/^10\.31234\//, "PsyArXiv"],
  [/^10\.21203\//, "Research Square"],
  [/^10\.2139\//, "SSRN"],
  [/^10\.5281\/zenodo/, "Zenodo"],
  [/^10\.17605\/osf\.io/, "OSF Registries"],
];
const VENUE_FIXES = [
  [/^bioRxiv\b.*/i, "bioRxiv"],
  [/^MetArXiv\b.*/i, "MetaArXiv"],
  [/^OSF Preprints\b.*/i, "OSF Preprints"],
  [/^Zenodo\b.*/i, "Zenodo"],
  [/^SSRN\b.*/i, "SSRN"],
  [/^Open (MIND|Mind)\b.*/, "OSF Registries"], // OpenAlex confuses OSF with the journal Open Mind
  [/^Open Science Framework$/i, "OSF Registries"],
  [/^Industrial crops and products\.?$/i, "Industrial Crops and Products"],
  [/^Curr Neuropharmacol$/i, "Current Neuropharmacology"],
  [/^Int J Neuropsychopharmacol$/i, "International Journal of Neuropsychopharmacology"],
  [/^R Soc Open Sci$/i, "Royal Society Open Science"],
];
export function venueFor(rec) {
  const doi = normDoi(rec.doi);
  for (const [re, name] of DOI_VENUES) if (re.test(doi)) return name;
  let v = clean(rec.venue);
  for (const [re, name] of VENUE_FIXES) if (re.test(v)) return name;
  if (!v && /osf\.io/.test(rec.url || "")) return "OSF Registries";
  return v;
}

// ---------- output types ----------
export const TYPES = ["Journal article", "Preprint", "Registration", "Lab protocol", "Data & code"];

export function classify(rec) {
  const t = fold(rec.title),
    v = fold(rec.venue),
    d = normDoi(rec.doi);
  if (rec.type === "Exclude") return "Exclude";
  // Conference supplements and poster abstracts indexed as articles.
  if (/^\s*[a-z]?\d+\.?\s+/.test(t) && /(schizo|conference|congress|meeting|poster|abstract)/.test(v))
    return "Exclude";
  if (/\b(conference|congress|meeting) abstract\b|\bposter abstract\b/.test(t)) return "Exclude";
  if (d.startsWith("10.17504/protocols.io")) return "Lab protocol";
  if (/^10\.(1101|64898|31222|31219|31234|21203|22541|2139)\//.test(d)) return "Preprint";
  if (rec.source === "osf") return "Registration";
  if (d.startsWith("10.17605/osf.io") || /open mind|open science framework/.test(v))
    return /\b(data|dataset|code)\b/.test(t) && !/registration/.test(t) ? "Data & code" : "Registration";
  if (d.startsWith("10.5281/zenodo")) return "Data & code";
  if (rec.type === "Data / code" || rec.type === "Data & code") return "Data & code";
  if (rec.type === "Preprint") return "Preprint";
  if (rec.type === "Protocol") return "Lab protocol";
  if (rec.type === "Preregistration") return "Registration";
  return "Journal article";
}

// Registrations are mostly OSF open-ended templates, so the label comes from the title.
export function registrationLabel(title) {
  const t = fold(title);
  if (/\b(data extraction|materials)\b/.test(t)) return "Materials";
  if (/risk[- ]of[- ]bias|panorama|large language model|replication study of|replicab|reproducib|translation for|which experimental factors/.test(t))
    return "Meta-research protocol";
  if (/systematic review|meta-analys|scoping review|: protocol$/.test(t)) return "Systematic review protocol";
  if (/replication attempt/.test(t)) return "Replication preregistration";
  return "Preregistration";
}

// Strip registration boilerplate from titles; the label already says it.
export function tidyTitle(title, type) {
  let t = clean(title).replace(/\s*\.\s*$/, "");
  if (type === "Registration")
    t = t
      .replace(/\s*[-–:]\s*(study|experiment)?\s*(pre)?registration( update)?\s*$/i, "")
      .replace(/\s*\((experiment )?preregistration\)\s*$/i, "")
      .replace(/\s*[-–]\s*search terms\s*$/i, " (search terms)");
  if (type === "Lab protocol") t = t.replace(/\s+v\d+$/i, "");
  return t;
}

// ---------- author names ----------
const PARTICLES = new Set(["de", "da", "do", "dos", "das", "e", "van", "von", "der", "del", "la", "le", "di"]);
const GROUP = /\b(initiative|consortium|group|network|collaboration|collaborators|team)\b/i;

// Split an author string into names. Handles "A, B, C" and "Surname AB, Surname C".
export function splitAuthors(s) {
  return clean(s)
    .replace(/\.$/, "")
    .split(/\s*[,;]\s*|\s+and\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

// Parse one name into {surname, given, initials, full}.
export function parseName(raw) {
  const name = clean(raw).replace(/\s+/g, " ");
  if (GROUP.test(name)) return { group: true, full: name, surname: name, initials: "", given: "" };
  const parts = name.split(" ");
  // "Gallas-Lopes M" / "Herrmann AP" (Europe PMC style)
  if (parts.length >= 2 && /^[A-Z]{1,4}$/.test(parts.at(-1)) && parts.at(-1) !== parts.at(-1).toLowerCase()) {
    return { surname: parts.slice(0, -1).join(" "), initials: parts.at(-1), given: "", full: name };
  }
  let tokens = parts.filter((p) => !PARTICLES.has(p.toLowerCase()));
  if (tokens.length < 2) return { surname: name, initials: "", given: "", full: name };
  const SUFFIX = /^(neto|filho|junior|júnior|jr\.?|sobrinho)$/i;
  const cut = tokens.length > 2 && SUFFIX.test(tokens.at(-1)) ? 2 : 1;
  const surname = tokens.slice(-cut).join(" ");
  const givenTokens = tokens.slice(0, -cut);
  const initials = givenTokens
    .flatMap((g) => g.split(/[.\s]+/).filter(Boolean))
    .map((g) => g.split("-").map((h) => h[0]).join(""))
    .join("")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  const first = givenTokens[0].replace(/\.$/, "");
  const given = /^[A-Za-zÀ-ÿ]{3,}$/.test(first) ? first : ""; // full first name, not an initial
  return { surname, initials, given, full: name };
}

export const citeName = (p) => (p.group ? p.full : `${p.surname} ${p.initials}`.trim());
const surnameKey = (s) =>
  fold(s).split(/[\s-]+/).filter((w) => w && !/^(neto|filho|junior|jr)$/.test(w)).at(-1) || "unknown";

// ---------- coauthor identity ----------
// Key people by last surname + first initial; split a key when two different full
// first names share it (e.g. Mariana Abreu vs Murilo de Abreu).
export function buildPeople(outputs, aliases = {}) {
  const aliasMap = new Map(Object.entries(aliases).map(([k, v]) => [fold(k), v]));
  const occurrences = []; // {outputId, parsed}
  for (const o of outputs)
    for (const raw of o.authorList || []) {
      const canonical = aliasMap.get(fold(raw)) || raw;
      const p = parseName(canonical);
      if (p.group || SELF.test(p.surname) || SELF.test(p.full)) continue;
      occurrences.push({ outputId: o.id, p, raw });
    }
  const byKey = new Map();
  for (const occ of occurrences) {
    const k = `${surnameKey(occ.p.surname)}|${(occ.p.initials[0] || "?").toLowerCase()}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(occ);
  }
  const people = new Map(); // id -> {id, name, outputs:Set, variants:Set}
  const ambiguous = [];
  for (const [k, occs] of byKey) {
    const givens = [...new Set(occs.map((o) => fold(o.p.given)).filter(Boolean))];
    const bucketOf = (o) => (givens.length > 1 ? fold(o.p.given) || null : "");
    const buckets = new Map();
    for (const o of occs) {
      let b = bucketOf(o);
      if (b === null) {
        // initials only, several candidates: attach to the most frequent, and report it
        const counts = givens.map((g) => [g, occs.filter((x) => fold(x.p.given) === g).length]);
        b = counts.sort((a, c) => c[1] - a[1])[0][0];
        ambiguous.push({ variant: o.raw, attached_to: b, key: k });
      }
      if (!buckets.has(b)) buckets.set(b, []);
      buckets.get(b).push(o);
    }
    for (const [b, list] of buckets) {
      const id = b ? `${k}|${b}` : k;
      const names = list.map((o) => o.p.full);
      // display name: longest full-name variant without initials-only form
      const display =
        names
          .filter((n) => !/^[^,]+ [A-Z]{1,4}$/.test(n))
          .sort((a, c) => c.length - a.length || c.includes("-") - a.includes("-"))[0] || names[0];
      people.set(id, {
        id,
        name: display.replace(/\s+/g, " "),
        outputs: new Set(list.map((o) => o.outputId)),
        variants: new Set(names),
      });
    }
  }
  return { people, ambiguous };
}

// ---------- main build ----------
const SOURCE_RANK = { crossref: 0, osf: 1, openalex: 2, biorxiv: 3, epmc: 4, manual: -1 };

export function buildOutputs(records, corrections = {}) {
  const fix = corrections.outputs || {};
  const aliasMap = new Map(Object.entries(corrections.aliases || {}).map(([k, v]) => [fold(k), v]));
  const fixFor = (r) => {
    const keys = [normDoi(r.doi), r.osfId && `osf.io/${r.osfId}`, r.url, r.id].filter(Boolean);
    for (const k of keys) {
      const hit = fix[k] || fix[normDoi(k)] || fix[String(k).replace(/^https?:\/\//, "").replace(/\/$/, "")];
      if (hit) return hit;
    }
    return null;
  };
  const all = [...records, ...(corrections.add || []).map((x) => ({ ...x, source: "manual" }))];

  // group records that are the same work: same DOI, or OSF registration <-> 10.17605 DOI
  const groups = new Map();
  for (const r of all) {
    const doi = normDoi(r.doi);
    const osfFromDoi = doi.match(/^10\.17605\/osf\.io\/([a-z0-9]+)/)?.[1];
    const key = r.osfId ? `osf:${r.osfId}` : osfFromDoi ? `osf:${osfFromDoi}` : doi ? `doi:${doi}` : `id:${r.id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }

  let out = [];
  for (const [key, recs] of groups) {
    recs.sort((a, b) => (SOURCE_RANK[a.source] ?? 9) - (SOURCE_RANK[b.source] ?? 9));
    const pick = (f) => recs.map((r) => r[f]).find((v) => v && String(v).trim());
    const base = recs[0];
    const r = {
      id: key,
      source: base.source,
      osfId: pick("osfId"),
      doi: normDoi(pick("doi")),
      title: pick("title"),
      date: recs.map((x) => x.date).filter(Boolean).sort()[0] || "",
      venue: "",
      type: "",
      url: "",
      authorList: [],
      oaUrl: pick("oaUrl"),
    };
    r.type = classify({ ...base, doi: r.doi, title: r.title, venue: pick("venue"), source: recs.some((x) => x.source === "osf") ? "osf" : base.source });
    r.venue = venueFor({ doi: r.doi, venue: pick("venue"), url: pick("url") });
    r.url = r.doi ? `https://doi.org/${r.doi}` : pick("url") || "";
    if (r.osfId) r.url = `https://osf.io/${r.osfId}/`;
    // authors: first source that lists more than just Matheus
    const lists = recs.map((x) => (Array.isArray(x.authors) ? x.authors : splitAuthors(x.authors))).filter((l) => l.length);
    r.authorList = (lists.find((l) => l.some((n) => !SELF.test(n))) || lists[0] || []).map((n) => aliasMap.get(fold(n)) || n);
    const c = fixFor(r);
    if (c?.hide) continue;
    if (c) {
      if (c.type) r.type = c.type;
      if (c.title) r.title = c.title;
      if (c.year) r.date = `${c.year}-01-01`;
      if (c.venue) r.venue = c.venue;
      if (c.authors) r.authorList = Array.isArray(c.authors) ? c.authors : splitAuthors(c.authors);
      if (c.label) r.label = c.label;
      if (c.url) r.url = c.url;
    }
    if (r.type === "Exclude" || !r.title) continue;
    r.year = Number(String(r.date).slice(0, 4)) || null;
    r.title = tidyTitle(r.title, r.type);
    if (r.type === "Registration") r.label ||= registrationLabel(clean(pick("title")));
    out.push(r);
  }

  // Same-title duplicates (e.g. an OSF registration and its later update, or the
  // same paper under two DOIs): keep the earliest record of each type+title.
  out.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const seen = new Set();
  out = out.filter((r) => {
    const k = `${r.type}:${titleKey(r.title)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  out.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return out;
}

// Public JSON shape for the page.
export function publicOutput(r) {
  return {
    id: r.id,
    year: r.year,
    date: r.date,
    type: r.type,
    label: r.label || null,
    title: r.title,
    authors: r.authorList.map((n) => citeName(parseName(n))),
    venue: r.venue,
    url: r.url,
    doi: r.doi || null,
  };
}

export function buildCollaborations(outputs, countriesByOutput, aliases, topN = 30) {
  const counted = outputs.filter((o) => o.type !== "Data & code");
  const { people, ambiguous } = buildPeople(counted, aliases);
  const ranked = [...people.values()].sort((a, b) => b.outputs.size - a.outputs.size || a.name.localeCompare(b.name));
  const top = ranked.slice(0, topN);
  const edges = [];
  for (let i = 0; i < top.length; i++)
    for (let j = i + 1; j < top.length; j++) {
      let w = 0;
      for (const id of top[i].outputs) if (top[j].outputs.has(id)) w++;
      if (w) edges.push({ source: top[i].id, target: top[j].id, works: w });
    }
  const countries = new Map();
  for (const o of outputs)
    for (const c of countriesByOutput.get(o.id) || []) countries.set(c, (countries.get(c) || 0) + 1);
  return {
    total_coauthors: people.size,
    coauthors: top.map((p) => ({ id: p.id, name: p.name, works: p.outputs.size })),
    edges,
    countries: [...countries].sort((a, b) => b[1] - a[1]).map(([code, works]) => ({ code, works })),
    review: {
      merged_variants: ranked
        .filter((p) => p.variants.size > 1)
        .map((p) => ({ name: p.name, works: p.outputs.size, variants: [...p.variants].sort() })),
      initials_attached_by_guess: ambiguous,
    },
  };
}

export function buildMetrics(outputs, collab, author) {
  const counts = Object.fromEntries(TYPES.map((t) => [t, outputs.filter((o) => o.type === t).length]));
  const years = [...new Set(outputs.map((o) => o.year).filter((y) => y >= 2018))].sort();
  const by_year = Object.fromEntries(
    years.map((y) => [
      y,
      {
        journals: outputs.filter((o) => o.year === y && o.type === "Journal article").length,
        preprints: outputs.filter((o) => o.year === y && o.type === "Preprint").length,
      },
    ]),
  );
  return {
    counts,
    h_index: author?.h_index ?? null,
    total_citations: author?.citations ?? null,
    coauthors: collab.total_coauthors,
    countries: collab.countries.length,
    by_year,
  };
}
