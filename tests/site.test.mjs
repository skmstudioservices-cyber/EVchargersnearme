// EVchargersnearme — static site test suite.
// Runs against dist/ after `npm run build`. Zero dependencies.
// Every check maps to a row of the specification's mandatory test matrix
// that can be proven without a browser. Browser-only rows live in
// browser-verify.yml.
import { readFile, readdir, access } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");
const BASE = "https://evchargersnearme.pages.dev";
let pass = 0; const fails = [];
function ok(name, cond, detail = "") { if (cond) { pass++; } else { fails.push(name + (detail ? " — " + detail : "")); } }
async function exists(p) { try { await access(p); return true; } catch { return false; } }
async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(f)); else if (e.isFile()) out.push(f);
  }
  return out;
}
const strip = (h) => h.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");

// ---- 1. build output and preserved legacy assets -------------------------
ok("dist/ exists", await exists(DIST));
const required = ["index.html","mapapp.js","site.js","report.js","feedback.js","pwa.js","city-config.js",
  "city-directory.js","theme.css","manifest.webmanifest","sw.js","sitemap.xml","robots.txt"];
for (const r of required) ok("legacy asset preserved: " + r, await exists(path.join(DIST, r)));

const keywordManifest = JSON.parse(await readFile(path.join(ROOT, "src/data/keyword-pages.generated.json"), "utf8"));
let missingKeywordRoutes = [];
for (const page of keywordManifest.pages) {
  if (!await exists(path.join(DIST, page.slug, "index.html"))) missingKeywordRoutes.push(page.slug);
}
ok("all " + keywordManifest.pages.length + " legacy keyword routes migrated to Astro output", missingKeywordRoutes.length === 0, missingKeywordRoutes.slice(0, 8).join(","));
const sampleKeywordPath = path.join(DIST, "ev-charging-stations-near-me", "index.html");
if (await exists(sampleKeywordPath)) {
  const sampleKeywordHtml = await readFile(sampleKeywordPath, "utf8");
  ok("sample keyword route retains a semantic h1 and map interface", sampleKeywordHtml.includes("<h1") && sampleKeywordHtml.includes('id="map"'));
}
let missingNoindexTags = [];
for (const page of keywordManifest.pages.filter(p => p.noindex)) {
  const html = await readFile(path.join(DIST, page.slug, "index.html"), "utf8");
  if (!/<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html)) missingNoindexTags.push(page.slug);
}
ok("thin or duplicate keyword routes are marked noindex", missingNoindexTags.length === 0, missingNoindexTags.slice(0, 8).join(","));

const files = await walk(DIST);
const htmls = files.filter((f) => f.endsWith(".html"));
const sitemapLanding = await readFile(path.join(DIST, "sitemap", "index.html"), "utf8");
ok("Astro sitemap page has description and canonical", (sitemapLanding.includes('name="description"') || sitemapLanding.includes("name='description'")) && (sitemapLanding.includes('rel="canonical"') || sitemapLanding.includes("rel='canonical'")));

// ---- 2. every city route exists -----------------------------------------
const targets = JSON.parse(await readFile(path.join(ROOT, "data/city-targets.json"), "utf8")).cities;
const manifest = JSON.parse(await readFile(path.join(ROOT, "data/manifest.json"), "utf8"));
const counts = manifest.cities || {};
let missingCity = [];
for (const c of targets) if (!await exists(path.join(DIST, c.slug, "index.html"))) missingCity.push(c.slug);
ok("all " + targets.length + " city routes built", missingCity.length === 0, missingCity.join(","));

// ---- 3. sparse city pages are not indexable ------------------------------
let indexableSparse = [];
for (const c of targets) {
  const f = path.join(DIST, c.slug, "index.html");
  if (!await exists(f)) continue;
  const html = await readFile(f, "utf8");
  const noindex = /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html);
  const n = Number(counts[c.slug]?.n || 0);
  if (n < 5 && !noindex) indexableSparse.push(c.slug + "(" + n + ")");
}
ok("city pages with <5 stations carry noindex", indexableSparse.length === 0, indexableSparse.join(","));

// ---- 4. titles and descriptions: present, unique ------------------------
const titles = new Map(); let noTitle = [], noDesc = [];
for (const f of htmls) {
  const html = await readFile(f, "utf8");
  const t = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  if (!t || !t.trim()) noTitle.push(path.relative(DIST, f)); else titles.set(t.trim(), (titles.get(t.trim()) || 0) + 1);
  if (!/<meta\b[^>]*\bname=(?:"description"|'description'|description)(?:\s|>)[^>]*\bcontent=(?:"[^"]{20,}"|'[^']{20,}'|[^\s>]{20,})/i.test(html)) noDesc.push(path.relative(DIST, f));
}
ok("every page has a non-empty <title>", noTitle.length === 0, noTitle.slice(0, 5).join(","));
ok("every page has a meta description of 20+ chars", noDesc.length === 0, noDesc.slice(0, 5).join(","));
const dupes = [...titles].filter(([, n]) => n > 1).map(([t]) => t.slice(0, 50));
ok("titles are unique across indexable pages", dupes.length === 0, dupes.slice(0, 5).join(" | "));

// ---- 5. canonicals -------------------------------------------------------
let canonBad = [];
for (const f of htmls) {
  const html = await readFile(f, "utf8");
  const m = html.match(/<link\b[^>]*\brel=(?:"canonical"|'canonical'|canonical)(?:\s|>)[^>]*\bhref=(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
  const canonicalHref = m && (m[1] || m[2] || m[3]);
  if (!m) { canonBad.push("missing:" + path.relative(DIST, f)); continue; }
  if (!canonicalHref.startsWith(BASE)) { canonBad.push("relative:" + canonicalHref); continue; }
  const rel = path.relative(DIST, f).split(path.sep).join("/");
  const expect = BASE + "/" + rel.replace(/index\.html$/, "").replace(/\.html$/, "");
  if (canonicalHref !== expect && canonicalHref !== expect.replace(/\/$/, "")) canonBad.push(rel + " -> " + canonicalHref);
}
ok("canonical present and self-referential on every page", canonBad.length === 0, canonBad.slice(0, 5).join(","));

// ---- 6. robots.txt -------------------------------------------------------
const robots = await readFile(path.join(DIST, "robots.txt"), "utf8");
ok("robots.txt allows Googlebot", /User-agent:\s*Googlebot\s*\n\s*Allow:\s*\//i.test(robots));
const sitemapDirectives = robots.split(/\r?\n/).map((line) => line.trim()).filter((line) => /^Sitemap:/i.test(line));
ok("robots.txt declares exactly one canonical sitemap", sitemapDirectives.length === 1 && sitemapDirectives[0] === "Sitemap: " + BASE + "/sitemap.xml", sitemapDirectives.join(" | "));

// ---- 7. sitemap ----------------------------------------------------------
const sm = await readFile(path.join(DIST, "sitemap.xml"), "utf8");
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const locSet = new Set(locs);
ok("sitemap is well-formed XML envelope", sm.trim().startsWith("<?xml") && sm.includes("</urlset>"));
ok("sitemap uses the standard XML namespace", /<urlset\s+xmlns=["']https:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9["']/.test(sm));
ok("sitemap has no duplicate locs", locSet.size === locs.length);
ok("sitemap locs are absolute", locs.every((l) => l.startsWith(BASE + "/")));
ok("sitemap contains the homepage", locSet.has(BASE + "/"));
ok("sitemap has at least 40 URLs", locs.length >= 40, "found " + locs.length);
let smSparse = locs.filter((l) => {
  const slug = l.replace(BASE + "/", "").replace(/\/$/, "");
  const n = Number(counts[slug]?.n || -1);
  return n >= 0 && n < 5;
});
ok("sitemap excludes noindex sparse city pages", smSparse.length === 0, smSparse.join(","));
let smMissing = locs.filter((l) => {
  const rel = l.replace(BASE + "/", "").replace(/\/$/, "");
  return !files.some((f) => path.relative(DIST, f).split(path.sep).join("/") === (rel ? rel + "/index.html" : "index.html"))
      && !files.some((f) => path.relative(DIST, f).split(path.sep).join("/") === rel);
});
ok("every sitemap URL maps to a built file", smMissing.length === 0, smMissing.slice(0, 5).join(","));

// Completeness check: match the XML sitemap against every final HTML route that is
// indexable, is not redirected, and has the metadata required for search discovery.
const redirectText = await readFile(path.join(DIST, "_redirects"), "utf8").catch(() => "");
function sitemapPathForFile(rel) {
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return "/" + rel.slice(0, -10);
  return "/" + rel;
}
function isRedirectedSitemapPath(route) {
  return redirectText.split(/\r?\n/).some((line) => {
    const fields = line.trim().split(/\s+/);
    if (!fields[0] || fields[0].startsWith("#")) return false;
    return fields[0] === route || fields[0] === route.replace(/\/$/, "");
  });
}
const eligibleIndexableUrls = new Set();
const invalidIndexablePages = [];
for (const file of htmls) {
  const rel = path.relative(DIST, file).split(path.sep).join("/");
  const route = sitemapPathForFile(rel);
  if (route === "/404.html" || route === "/sitemap.xml" || isRedirectedSitemapPath(route)) continue;
  const html = await readFile(file, "utf8");
  if (/<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html)) continue;
  const hasTitle = /<title\b[^>]*>[\s\S]*?<\/title>/i.test(html);
  const hasH1 = /<h1\b/i.test(html);
  const hasDescription = /<meta\b[^>]*name=["']description["']/i.test(html);
  if (!hasTitle || !hasH1 || !hasDescription) {
    invalidIndexablePages.push(route);
    continue;
  }
  eligibleIndexableUrls.add(BASE + route);
}
const sitemapMissingEligible = [...eligibleIndexableUrls].filter((url) => !locSet.has(url));
const sitemapUnexpected = [...locSet].filter((url) => !eligibleIndexableUrls.has(url));
ok(
  "sitemap completely covers eligible indexable pages only",
  invalidIndexablePages.length === 0 && sitemapMissingEligible.length === 0 && sitemapUnexpected.length === 0,
  "invalid metadata: " + invalidIndexablePages.slice(0, 5).join(", ") +
    "; missing: " + sitemapMissingEligible.slice(0, 5).join(", ") +
    "; extra/noindex/redirected: " + sitemapUnexpected.slice(0, 5).join(", ")
);

// ---- 8. structured data --------------------------------------------------
function jsonldBlocks(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { out.push(JSON.parse(m[1])); } catch { out.push(null); }
  }
  return out;
}
const combinedMapData = JSON.parse(await readFile(path.join(DIST, "data/india-ev-chargers.geojson"), "utf8"));
const globalMapData = JSON.parse(await readFile(path.join(DIST, "data/global-ev-chargers.geojson"), "utf8"));
ok("India charger GeoJSON is a FeatureCollection", combinedMapData.type === "FeatureCollection" && Array.isArray(combinedMapData.features));
ok("global charger GeoJSON is a FeatureCollection", globalMapData.type === "FeatureCollection" && Array.isArray(globalMapData.features));
ok("global GeoJSON contains city and country attribution", globalMapData.features.every((f) => Boolean(f.properties && f.properties._city && f.properties._country_code)));
const mapSource = await readFile(path.join(DIST, "mapapp.js"), "utf8");
ok("national map requests one static global GeoJSON snapshot", mapSource.includes("/data/global-ev-chargers.geojson"));
ok("map retains per-city JSON fallback", mapSource.includes('fetch("/data/"+city+".json"'));
const home = await readFile(path.join(DIST, "index.html"), "utf8");
const homeLd = jsonldBlocks(home);
ok("homepage emits valid JSON-LD", homeLd.length > 0 && homeLd.every(Boolean));
const homeTypes = homeLd.filter(Boolean).flatMap((b) => (Array.isArray(b) ? b : [b])).map((b) => b["@type"]).flat().filter(Boolean);
ok("homepage JSON-LD includes Organization or WebSite", homeTypes.some((t) => /Organization|WebSite/.test(String(t))), homeTypes.join(","));
const dense = targets.find((c) => Number(counts[c.slug]?.n || 0) >= 5);
if (dense) {
  const cityHtml = await readFile(path.join(DIST, dense.slug, "index.html"), "utf8");
  const ld = jsonldBlocks(cityHtml);
  ok("city page JSON-LD parses", ld.length > 0 && ld.every(Boolean));
  const types = ld.filter(Boolean).flatMap((b) => (Array.isArray(b) ? b : [b])).map((b) => b["@type"]).flat().filter(Boolean).map(String);
  ok("city page JSON-LD includes BreadcrumbList", types.some((t) => t.includes("BreadcrumbList")), types.join(","));
}

// ---- 9. no template placeholders ----------------------------------------
let placeholders = [];
for (const f of htmls) {
  const html = await readFile(f, "utf8");
  if (/stations currently mapped|shows … |… charging stations|__[A-Z_]+__/.test(strip(html))) placeholders.push(path.relative(DIST, f));
}
ok("no template placeholders or '…' counts in output", placeholders.length === 0, placeholders.slice(0, 5).join(","));

// ---- 10. station detail pages -------------------------------------------
const stationFiles = files.filter((f) => {
  const rel = path.relative(DIST, f).split(path.sep).join("/");
  return rel.startsWith("stations/") && rel !== "stations/index.html" && rel.endsWith("/index.html");
});
ok("station detail pages built", stationFiles.length > 0, String(stationFiles.length));
let stationBad = [];
for (const f of stationFiles.slice(0, 40)) {
  const html = await readFile(f, "utf8");
  const ld = jsonldBlocks(html).filter(Boolean);
  const flat = ld.flatMap((b) => (Array.isArray(b) ? b : [b]));
  const hasGeo = flat.some((b) => b.geo && b.geo.latitude !== undefined && b.geo.longitude !== undefined);
  const hasName = /<h1[^>]*>[\s\S]{3,}<\/h1>/i.test(html);
  if (!hasName || !hasGeo) stationBad.push(path.basename(path.dirname(f)));
}
ok("station pages carry an h1 and geo coordinates", stationBad.length === 0, stationBad.slice(0, 5).join(","));

// ---- 11. PWA -------------------------------------------------------------
const mf = JSON.parse(await readFile(path.join(DIST, "manifest.webmanifest"), "utf8"));
ok("web manifest has name, start_url and icons", Boolean(mf.name && mf.start_url && Array.isArray(mf.icons) && mf.icons.length));
const siteConfig = await readFile(path.join(DIST, "site.js"), "utf8");
ok("all Monetag and vignette injection is disabled", /ads:\s*\{\s*enabled:\s*false/.test(siteConfig) && !/quge5\\.com|n6wxm\\.com/.test(siteConfig));
const mapJS = await readFile(path.join(DIST, "mapapp.js"), "utf8");
ok("place search is not restricted to India", !/countrycodes=in/i.test(mapJS));
const homeHtml = await readFile(path.join(DIST, "index.html"), "utf8");
ok("homepage presents worldwide discovery with explicit coverage limits", /Global EV Charger Map/.test(homeHtml) && /10 country pilots/.test(homeHtml));
ok("global search placeholder uses location-neutral wording", /placeholder="Search city, locality, charger or coordinates/.test(homeHtml) && !/placeholder="[^"]*(pincode|DIGIPIN)/i.test(homeHtml));
ok("runtime map search placeholder stays location-neutral", /inp\.placeholder="Search city, locality, charger or coordinates/.test(mapJS) && !/inp\.placeholder="[^"]*(pincode|DIGIPIN)/i.test(mapJS));
ok("homepage hero includes an accessible EV charging image", /class="hero-visual"/.test(homeHtml) && /alt="An electric car connected to a public EV charging station"/.test(homeHtml));
ok("homepage exposes clear navigation to map, city guides and charging basics", homeHtml.includes('class="home-nav"') && homeHtml.includes('href="#map"') && homeHtml.includes('href="/#block-city-guides"') && homeHtml.includes('href="/guides/"'));
const cityLandingHtml = await readFile(path.join(DIST, "delhi", "index.html"), "utf8");
ok("city landing pages reuse the responsive site header", /class="map-page home-page city-page"/.test(cityLandingHtml) && /class="home-nav"/.test(cityLandingHtml));
const stationLandingFiles = (await walk(path.join(DIST, "stations"))).filter((file) => {
  const relative = path.relative(path.join(DIST, "stations"), file);
  return relative.split(path.sep).length > 1 && relative.endsWith("index.html");
});
const stationLandingHtml = stationLandingFiles.length ? await readFile(stationLandingFiles[0], "utf8") : "";
ok("station detail pages use shared navigation back to the map", stationLandingFiles.length > 0 && stationLandingHtml.includes('class="home-nav"') && stationLandingHtml.includes('href="/#map"'));
ok("homepage makes the non-live nature of map pins explicit", /Pins are directory records, not live availability/.test(homeHtml));
ok("country directory and landing pages are built", await exists(path.join(DIST,"countries","index.html")) && await exists(path.join(DIST,"countries","united-kingdom","index.html")));
const countryCatalog = JSON.parse(await readFile(path.join(ROOT,"data/country-catalog.json"),"utf8"));
ok("all ISO countries and territories are listed", countryCatalog.countries.length === 249);
ok("country directory has a search and coverage filter", (await readFile(path.join(DIST,"countries","index.html"),"utf8")).includes('id="country-search"') && (await readFile(path.join(DIST,"countries","index.html"),"utf8")).includes('id="country-coverage"'));
ok("all country detail routes are generated", await exists(path.join(DIST,"countries","united-states","index.html")) && await exists(path.join(DIST,"countries","india","index.html")));
ok("route-planning guide is generated with its own canonical content", await exists(path.join(DIST,"guides","ev-charging-stations-on-my-route","index.html")));
ok("international city targets are included in the generated city index", (await readFile(path.join(DIST,"city-config.js"),"utf8")).includes('"london"') && (await readFile(path.join(DIST,"city-config.js"),"utf8")).includes('"singapore"'));
const prepareSource = await readFile(path.join(ROOT,"scripts","prepare-astro.mjs"),"utf8");
ok("data preparation no longer reads or rewrites legacy HTML templates", !prepareSource.includes('path.join(ROOT,"index.html")') && !prepareSource.includes("makeCityData(") && !prepareSource.includes("sitemap/index.html"));
ok("Astro owns city page country copy and source disclosure", cityLandingHtml.includes("City charging map") && cityLandingHtml.includes("Source: OpenStreetMap contributors, ODbL"));

ok("Leaflet stylesheet loads from Cloudflare cdnjs", homeHtml.includes("https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css") && homeHtml.includes("sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="));
ok("marker cluster assets are pinned to Cloudflare cdnjs", mapJS.includes("cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3") && !mapJS.includes("unpkg.com"));
ok("section motion respects reduced-motion preferences", (await readFile(path.join(DIST,"js","motion.js"),"utf8")).includes("prefers-reduced-motion") && (await readFile(path.join(DIST,"js","motion.js"),"utf8")).includes("IntersectionObserver"));
ok("homepage typography uses a larger readable body baseline", (await readFile(path.join(DIST,"theme.css"),"utf8")).includes(".home-page{font-size:18px") && (await readFile(path.join(DIST,"theme.css"),"utf8")).includes("font-size:1.04rem"));

const sw = await readFile(path.join(DIST, "sw.js"), "utf8");
ok("service worker registers a fetch or install handler", /addEventListener\(["'](install|fetch)["']/.test(sw));
ok("Monetag remote push worker is absent", !/3nbf4\.com|service-worker\.min\.js|zoneId/.test(sw));
ok("legacy advertising push subscription is removed on activation", /pushManager\.getSubscription/.test(sw) && /unsubscribe\(\)/.test(sw));
const pwaSource = await readFile(path.join(DIST, "pwa.js"), "utf8");
ok("service worker notifies existing tabs when a new version activates", sw.includes("EV_APP_UPDATED") && sw.includes("hadPreviousVersion"));
ok("PWA offers an optional reload action for the new version", pwaSource.includes("EV_APP_UPDATED") && pwaSource.includes("A newer version of EV Chargers Near Me is ready.") && pwaSource.includes("location.reload()"));
const workerVersion = (sw.match(/var VERSION="(ev-pwa-[a-z0-9-]+)"/i) || [])[1];
const clientVersion = (pwaSource.match(/var APP_VERSION="(ev-pwa-[a-z0-9-]+)"/i) || [])[1];
ok("PWA service worker and client use the same per-build version", Boolean(workerVersion && clientVersion && workerVersion === clientVersion));
ok("PWA previous-version detection supports legacy and commit-based cache keys", sw.includes("ev-pwa-(?:v\\d+|[a-f0-9]{12})") && sw.includes("hadPreviousVersion"));
ok("PWA avoids prompting tabs already running the new app version", Boolean(clientVersion) && pwaSource.includes("event.data.version===APP_VERSION"));
const buildPrep = await readFile(path.join(ROOT, "scripts/prepare-astro.mjs"), "utf8");
ok("PWA version changes automatically on each deployment build", buildPrep.includes("CF_PAGES_COMMIT_SHA") && buildPrep.includes("GITHUB_SHA") && buildPrep.includes("PWA build version"));
const themeCSS = await readFile(path.join(DIST, "theme.css"), "utf8");
ok("shared typography restores heading weight and line-height", /h1,h2,h3,h4,h5,h6/.test(themeCSS) && /font-weight:700/.test(themeCSS) && /line-height:1\.22/.test(themeCSS));
ok("hero chips retain dark-background contrast", /\.hero \.chip/.test(themeCSS));
const monetagLoader = await readFile(path.join(DIST, "js", "monetag.js"), "utf8");
ok("Monetag loader is disabled by default", /SKM_MONETAG_ADS_ENABLED !== true/.test(monetagLoader));

// ---- 12. internal links resolve -----------------------------------------
let broken = [];
for (const f of htmls.slice(0, 120)) {
  const html = await readFile(f, "utf8");
  for (const m of html.matchAll(/href=["'](\/[^"'#?]*)/g)) {
    const rel = m[1].replace(/^\//, "").replace(/\/$/, "");
    if (rel.startsWith("api/")) continue;
    const asIndex = rel ? path.join(DIST, rel, "index.html") : path.join(DIST, "index.html");
    const asFile = path.join(DIST, rel);
    if (!await exists(asIndex) && !await exists(asFile)) broken.push(path.relative(DIST, f) + " -> " + m[1]);
  }
}
const uniqBroken = [...new Set(broken)];
ok("no broken internal links in sampled pages", uniqBroken.length === 0, uniqBroken.slice(0, 5).join(","));

// ---- 13. no secrets in the built site -----------------------------------
let leaks = [];
for (const f of files.filter((x) => /\.(html|js|json)$/.test(x))) {
  const t = await readFile(f, "utf8");
  if (/service_role|sb_secret|SUPABASE_SERVICE_ROLE|CLOUDFLARE_API_TOKEN|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9/.test(t)) leaks.push(path.relative(DIST, f));
}
ok("no service-role key or token in dist", leaks.length === 0, leaks.slice(0, 5).join(","));


const freshMapCacheChecks = Boolean(workerVersion) && sw.includes('fetch(networkRequest)') && sw.includes('cache.match(request)');
ok("service worker uses versioned network-first caching with offline fallback", freshMapCacheChecks);
ok("map data fetch bypasses stale browser HTTP cache", (mapSource.match(/cache:"no-store"/g) || []).length >= 2);
const headersFile = await readFile(path.join(DIST, "_headers"), "utf8");
ok("charger snapshots have a short Cloudflare edge cache window", /\/data\/\*[\s\S]*?max-age=0, s-maxage=60, stale-while-revalidate=120/.test(headersFile));
ok("station popups offer timestamped community observations", mapSource.includes("data-ev-observation") && mapSource.includes("ev-station-observations"));
ok("open place popups refresh community observations periodically", mapSource.includes("120000") && mapSource.includes("loadObservationSummary(activeObservationPanel)"));
ok("open map refreshes newer charger snapshots automatically", mapSource.includes("window.setInterval(refreshMapData,5*60*1000)") && mapSource.includes('document.addEventListener("visibilitychange"'));
ok("initial map view opens at a global scale while keeping worldwide search", mapSource.includes("map.setView([20,55],2)") && !/countrycodes=in/i.test(mapSource));
ok("map action controls live inside the map and cannot cover search/filter bars", mapSource.includes("mapEl.appendChild(cl)") && themeCSS.includes(".cornerCluster{position:absolute") && themeCSS.includes("#map{position:relative"));
ok("mobile action cluster is not pinned over the mapbar or bottom navigation", !themeCSS.includes(".cornerCluster{bottom:78px}"));
ok("mobile map action tools start collapsed on fresh visits", mapSource.includes('window.matchMedia("(max-width:700px)")') && mapSource.includes('mobileDefault?"closed":"open"'));
ok("map tool toggle has high contrast and a compact circular size on mobile", themeCSS.includes(".cbtoggle{background:var(--ac);color:#052e2b") && themeCSS.includes(".cornerCluster .cbtoggle{width:46px;height:46px;padding:0}") && themeCSS.includes("border:2px solid #fff"));
ok("mobile search and near-me control share a compact row", themeCSS.includes("grid-template-columns:minmax(0,1fr) 104px") && themeCSS.includes(".search button{width:100%;min-width:0;min-height:48px"));
ok("mobile charger filters remain in one horizontally scrollable row", themeCSS.includes("#filters{display:flex;flex:1 1 100%;flex-wrap:nowrap") && themeCSS.includes("overflow-x:auto"));
ok("empty route-information badge does not leave a blank pill in the mapbar", themeCSS.includes("#routeinfo:empty{display:none}"));
ok("partial refresh age is visible in map status", mapSource.includes("last good") && mapSource.includes("areas stale"));
const observationFunction = await readFile(path.join(ROOT, "supabase/functions/ev-station-observations/index.ts"), "utf8");
const observationMigration = await readFile(path.join(ROOT, "supabase/migrations/20261202152043_create_ev_station_observations.sql"), "utf8");
const observationRateMigration = await readFile(path.join(ROOT, "supabase/migrations/20261202154100_add_ev_observation_ip_rate_limit_hash.sql"), "utf8");
const privacyPage = await readFile(path.join(DIST, "privacy/index.html"), "utf8");
ok("community observation API validates origin and rate-limits contributions", observationFunction.includes("allowedOrigin") && observationFunction.includes("reporterHash") && observationFunction.includes("contributorCount || 0) >= 15") && observationFunction.includes("networkCount || 0) >= 60") && observationFunction.includes("rate_limit_hash"));
ok("community observation API returns aggregates without contributor hashes", observationFunction.includes("reports_30d") && !/select\([^)]*reporter_hash/.test(observationFunction));
ok("observation storage denies public raw-table access and prevents daily duplicates", observationMigration.includes("enable row level security") && observationMigration.includes("revoke all on table public.ev_station_observations from public, anon, authenticated") && observationMigration.includes("unique (place_key, attribute, reporter_hash, report_day)"));
ok("network rate limiting uses a keyed hash and never stores raw IP addresses", observationRateMigration.includes("rate_limit_hash") && observationRateMigration.includes("create index") && observationFunction.includes('keyedHash("network|"') && observationFunction.includes("ipRateHash"));
ok("privacy policy explains optional community observations and pseudonymous abuse prevention", privacyPage.includes("Community station observations") && privacyPage.includes("raw network address and browser identifier are not stored"));
const approvedMerger = await readFile(path.join(ROOT, "scripts/merge_approved_reports.py"), "utf8");
const approvedFeed = await readFile(path.join(ROOT, "supabase/functions/ev-approved-chargers/index.ts"), "utf8");
const dataPrep = await readFile(path.join(ROOT, "scripts/prepare-astro.mjs"), "utf8");
ok("approved place corrections update a nearby existing charger instead of being discarded", approvedMerger.includes("apply_approved_correction") && approvedMerger.includes('"details_correction","location_issue","status_issue"') && approvedMerger.includes("community_original"));
ok("approved feed carries report type so the merger distinguishes new places from corrections", approvedFeed.includes("report_type") && approvedFeed.includes("r.report_type"));
ok("city pages keep OSM and approved community counts distinct", dataPrep.includes("osm_count") && dataPrep.includes("community_count"));
const overpassSource = await readFile(path.join(ROOT, "scripts/fetch_data.py"), "utf8");
ok("Overpass refresh has three independent global data providers", overpassSource.includes("https://maps.mail.ru/osm/tools/overpass/api/interpreter") && overpassSource.includes("https://overpass.private.coffee/api/interpreter") && overpassSource.includes("https://overpass-api.de/api/interpreter") && !overpassSource.includes("overpass.kumi.systems"));
ok("Overpass refresh tries all independent providers before splitting batches", overpassSource.includes("all {CHUNK_RETRIES} independent providers failed") && overpassSource.includes("5 * (2 ** attempt)"));
ok("map status keeps the snapshot date visible after view-count updates", mapSource.includes("function datasetFreshnessNote()") && mapSource.includes('total"+datasetFreshnessNote()'));
ok("Overpass refresh opens a circuit breaker and preserves last-good city data", overpassSource.includes("GLOBAL_UNAVAILABLE") && overpassSource.includes("three consecutive city failures") && overpassSource.includes("STALE FALLBACK"));

// ---- 14. Tailwind actually emitted --------------------------------------
const cssFiles = files.filter((f) => f.endsWith(".css"));
let tw = false;
for (const f of cssFiles) { const t = await readFile(f, "utf8"); if (/--tw-|\.flex\{|\.grid\{/.test(t)) { tw = true; break; } }
ok("Tailwind utility CSS is emitted", tw);

// ---- 15. basic a11y: lang and a single h1 -------------------------------
let a11y = [];
for (const f of htmls.slice(0, 80)) {
  const html = await readFile(f, "utf8");
  if (!/<html[^>]+lang=["'][a-z-]+["']/i.test(html)) a11y.push("lang:" + path.relative(DIST, f));
  const h1s = (strip(html).match(/<h1[\s>]/gi) || []).length;
  if (h1s !== 1) a11y.push("h1x" + h1s + ":" + path.relative(DIST, f));
}
ok("pages declare lang and exactly one h1", a11y.length === 0, a11y.slice(0, 5).join(","));

// ---- report --------------------------------------------------------------
console.log("\n=== EVchargersnearme site test suite ===");
console.log("passed: " + pass + "   failed: " + fails.length + "   html pages: " + htmls.length + "   files: " + files.length);
for (const f of fails) console.log("  ✗ " + f);
if (fails.length) { console.log("\nRESULT: FAIL"); process.exit(1); }
console.log("\nRESULT: PASS");
