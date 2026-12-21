// Fetches research outputs from OpenAlex, Crossref, bioRxiv, Europe PMC and OSF,
// then shapes them with build-data.mjs and writes the JSON files the site reads.
// Runs daily in GitHub Actions (.github/workflows/refresh.yml).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  buildOutputs,
  publicOutput,
  buildCollaborations,
  buildMetrics,
  normDoi,
  clean,
} from "./build-data.mjs";

const AUTHOR = "A5058545919",
  ORCID = "0000-0001-5375-2335",
  OSF_USER = "5k9yv",
  MAILTO = "matheusgallasl@gmail.com",
  apiKey = process.env.OPENALEX_API_KEY;

// Confirmed identity fix: this OpenAlex author profile carries the wrong display name.
const AUTHOR_ID_OVERRIDES = new Map([["https://openalex.org/A5083759916", "Daniela Varisco Müller"]]);

const corrections = JSON.parse(await readFile("corrections.json", "utf8").catch(() => "{}"));

async function getJson(url, label) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": `academic-cv (mailto:${MAILTO})` } });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
      console.warn(`${label}: HTTP ${r.status} (attempt ${attempt})`);
    } catch (e) {
      console.warn(`${label}: ${e.message} (attempt ${attempt})`);
    }
    await new Promise((res) => setTimeout(res, 1500 * attempt));
  }
  return null;
}

// ---------- OpenAlex ----------
const OPENALEX_TYPES = { article: "Journal article", review: "Journal article", preprint: "Preprint", dataset: "Data & code", software: "Data & code" };
async function openAlex() {
  const works = [];
  let cursor = "*";
  while (cursor) {
    const u = new URL("https://api.openalex.org/works");
    u.searchParams.set("filter", `author.id:${AUTHOR}`);
    u.searchParams.set("per_page", "200");
    u.searchParams.set("cursor", cursor);
    u.searchParams.set("select", "id,title,publication_date,publication_year,type,authorships,primary_location,doi");
    if (apiKey) u.searchParams.set("api_key", apiKey);
    else u.searchParams.set("mailto", MAILTO);
    const j = await getJson(u, "OpenAlex works");
    if (!j) break;
    works.push(...j.results);
    cursor = j.meta?.next_cursor || "";
  }
  const records = works.map((w) => ({
    source: "openalex",
    id: w.id,
    date: w.publication_date || `${w.publication_year}-01-01`,
    type: OPENALEX_TYPES[w.type] || "Exclude",
    title: w.title || "",
    authors: (w.authorships || [])
      .map((a) => AUTHOR_ID_OVERRIDES.get(a.author?.id) || a.author?.display_name)
      .filter(Boolean),
    venue: w.primary_location?.source?.display_name || "",
    url: w.doi || w.primary_location?.landing_page_url || w.id,
    doi: normDoi(w.doi),
    countries: [...new Set((w.authorships || []).flatMap((a) => (a.institutions || []).map((i) => i.country_code)).filter(Boolean))],
  }));
  return records;
}

async function openAlexAuthor() {
  const u = new URL(`https://api.openalex.org/authors/${AUTHOR}`);
  if (apiKey) u.searchParams.set("api_key", apiKey);
  const a = await getJson(u, "OpenAlex author");
  return a ? { h_index: a.summary_stats?.h_index ?? null, citations: a.cited_by_count ?? null } : null;
}

// ---------- Crossref ----------
async function crossref() {
  const out = [];
  let cursor = "*";
  for (let page = 0; page < 10; page++) {
    const u = new URL("https://api.crossref.org/works");
    u.searchParams.set("filter", `orcid:${ORCID}`);
    u.searchParams.set("rows", "1000");
    u.searchParams.set("cursor", cursor);
    u.searchParams.set("mailto", MAILTO);
    const j = await getJson(u, "Crossref");
    if (!j) break;
    for (const x of j.message?.items || []) {
      const parts = x.published?.["date-parts"]?.[0] || x.created?.["date-parts"]?.[0] || [];
      out.push({
        source: "crossref",
        id: `crossref:${x.DOI}`,
        date: [parts[0] || 0, String(parts[1] || 1).padStart(2, "0"), String(parts[2] || 1).padStart(2, "0")].join("-"),
        type:
          x.type === "proceedings-article"
            ? "Exclude"
            : x.type === "dataset"
              ? "Data & code"
              : x.type === "posted-content"
                ? "Preprint"
                : "Journal article",
        title: (x.title || [])[0] || "",
        authors: (x.author || []).map((a) => a.name || [a.given, a.family].filter(Boolean).join(" ")).filter(Boolean),
        venue: (x["container-title"] || [])[0] || "",
        url: `https://doi.org/${x.DOI}`,
        doi: normDoi(x.DOI),
      });
    }
    const next = j.message?.["next-cursor"];
    if (!next || next === cursor || !(j.message?.items || []).length) break;
    cursor = next;
  }
  return out;
}

// ---------- bioRxiv ----------
async function biorxiv() {
  const j = await getJson(`https://api.biorxiv.org/details/orcid/${ORCID}/0`, "bioRxiv");
  return (j?.collection || []).map((x) => ({
    source: "biorxiv",
    id: `biorxiv:${x.doi}`,
    date: x.date,
    type: "Preprint",
    title: x.title,
    authors: String(x.authors || "")
      .split(";")
      .map((n) => n.trim())
      .filter(Boolean)
      .map((n) => (n.includes(",") ? n.split(",").reverse().join(" ").trim() : n)),
    venue: "bioRxiv",
    url: `https://doi.org/${x.doi}`,
    doi: normDoi(x.doi),
  }));
}

// ---------- Europe PMC ----------
async function europePmc() {
  const out = [];
  for (let page = 1; page <= 5; page++) {
    const u = new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
    u.searchParams.set("query", `AUTHORID:${ORCID} OR AUTH:"Gallas-Lopes M"`);
    u.searchParams.set("format", "json");
    u.searchParams.set("pageSize", "1000");
    u.searchParams.set("page", String(page));
    const j = await getJson(u, "Europe PMC");
    if (!j) break;
    for (const x of j.resultList?.result || []) {
      const doi = normDoi(x.doi);
      out.push({
        source: "epmc",
        id: `epmc:${x.id}`,
        date: x.firstPublicationDate || `${x.pubYear}-01-01`,
        type: x.pubTypeList?.pubType?.includes?.("preprint") ? "Preprint" : "Journal article",
        title: x.title || "",
        authors: x.authorString || "",
        venue: x.journalTitle || "",
        url: doi ? `https://doi.org/${doi}` : `https://europepmc.org/article/${x.source}/${x.id}`,
        doi,
      });
    }
    if ((j.hitCount || 0) <= page * 1000) break;
  }
  return out;
}

// ---------- OSF registrations, with their real contributors ----------
async function osfContributors(id) {
  const names = [];
  let next = `https://api.osf.io/v2/registrations/${id}/contributors/?page[size]=100&embed=users`;
  while (next) {
    const j = await getJson(next, `OSF contributors ${id}`);
    if (!j) break;
    for (const c of j.data || []) {
      if (c.attributes?.bibliographic === false) continue;
      const u = c.embeds?.users?.data?.attributes;
      const name = u?.full_name || c.attributes?.unregistered_contributor;
      if (name) names.push(clean(name));
    }
    next = j.links?.next || "";
  }
  return names;
}

async function osfRegistrations() {
  const regs = [];
  let next = `https://api.osf.io/v2/users/${OSF_USER}/registrations/?page[size]=100`;
  while (next) {
    const j = await getJson(next, "OSF registrations");
    if (!j) break;
    regs.push(...(j.data || []));
    next = j.links?.next || "";
  }
  const out = [];
  for (const x of regs) {
    const a = x.attributes || {};
    if (a.withdrawn || a.public === false) continue;
    // Component registrations repeat their parent project; keep top-level ones only.
    const rootHref = x.relationships?.root?.links?.related?.href || "";
    if (rootHref && !rootHref.includes(`/${x.id}/`)) continue;
    const date = a.date_registered || a.date_created || "";
    out.push({
      source: "osf",
      id: `osf:${x.id}`,
      osfId: x.id,
      date,
      type: "Registration",
      title: a.title || "",
      authors: await osfContributors(x.id),
      venue: "OSF Registries",
      url: `https://osf.io/${x.id}/`,
      doi: `10.17605/osf.io/${x.id}`,
    });
  }
  return out;
}

// ---------- run ----------
const [oa, cr, bx, ep, osf, author] = await Promise.all([
  openAlex(),
  crossref(),
  biorxiv(),
  europePmc(),
  osfRegistrations(),
  openAlexAuthor(),
]);
console.log(`Fetched: OpenAlex ${oa.length}, Crossref ${cr.length}, bioRxiv ${bx.length}, Europe PMC ${ep.length}, OSF ${osf.length}`);

const outputs = buildOutputs([...cr, ...osf, ...oa, ...bx, ...ep], corrections);

// Refuse to overwrite good data with a much smaller set (an API outage, say).
const previous = JSON.parse(await readFile("data/publications.json", "utf8").catch(() => '{"outputs":[]}'));
if (outputs.length < 10 || outputs.length < 0.6 * (previous.outputs?.length || 0))
  throw new Error(`Only ${outputs.length} outputs retrieved (previously ${previous.outputs?.length}); keeping the current data.`);

// Countries come from OpenAlex affiliations, matched to the final outputs by DOI.
const countriesByDoi = new Map(oa.filter((w) => w.doi).map((w) => [w.doi, w.countries]));
const countriesByOutput = new Map(outputs.map((o) => [o.id, countriesByDoi.get(o.doi) || []]));

const collab = buildCollaborations(outputs, countriesByOutput, corrections.aliases || {});
const metrics = buildMetrics(outputs, collab, author);
const now = new Date().toISOString();

await mkdir("data", { recursive: true });
const write = (f, obj) => writeFile(`data/${f}`, JSON.stringify({ generated_at: now, ...obj }, null, 2) + "\n");
await write("publications.json", { outputs: outputs.map(publicOutput) });
const { review, ...collabPublic } = collab;
await write("collaborations.json", collabPublic);
await write("coauthor-review.json", review);
await write("metrics.json", metrics);
console.log(`Wrote ${outputs.length} outputs, ${collab.total_coauthors} coauthors, ${collab.countries.length} countries`);
