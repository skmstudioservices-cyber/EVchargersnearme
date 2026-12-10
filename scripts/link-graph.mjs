// Internal link graph gate for the built site.
//
// Why: Ahrefs reported 26 "orphan pages" on evchargersnearme — indexable pages
// that no other page links to. A canonical page with zero inbound internal
// links is only discoverable through the sitemap, which Google treats as a
// hint, not a discovery path.
//
// Runs against dist/ AFTER `npm run build`, so it measures exactly what ships.
// Report mode by default; pass --fail to make orphans a build failure.
//
// Usage: node scripts/link-graph.mjs [--fail] [--json]
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");
const ORIGIN = "https://evchargersnearme.pages.dev";
const FAIL = process.argv.includes("--fail");
const FAIL_REDIRECTS = process.argv.includes("--fail-redirects");
const JSON_OUT = process.argv.includes("--json");

async function walk(dir) {
  const out = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const f = path.join(dir, item.name);
    if (item.isDirectory()) out.push(...(await walk(f)));
    else if (item.isFile()) out.push(f);
  }
  return out;
}

function urlPath(rel) {
  const p = rel.split(path.sep).join("/");
  if (p === "index.html") return "/";
  if (p.endsWith("/index.html")) return "/" + p.slice(0, -10);
  return "/" + p;
}

function normalise(href) {
  let h = String(href).trim();
  if (!h) return null;
  if (/^(mailto:|tel:|javascript:|data:)/i.test(h)) return null;
  if (/^https?:\/\//i.test(h)) {
    if (!h.startsWith(ORIGIN)) return null;
    h = h.slice(ORIGIN.length) || "/";
  }
  if (!h.startsWith("/")) return null;
  h = h.split("#")[0].split("?")[0];
  if (!h) h = "/";
  if (!h.endsWith("/") && !/\.[a-z0-9]{2,5}$/i.test(h)) h += "/";
  return h;
}

const files = await walk(DIST);
const htmlFiles = files.filter((f) => f.toLowerCase().endsWith(".html"));

// Page set = every HTML file in the build (the crawlable surface).
const pages = new Map(); // url -> file
for (const file of htmlFiles) {
  pages.set(urlPath(path.relative(DIST, file)), file);
}

// Indexable set = the sitemap that postbuild.mjs generated.
let sitemapUrls = [];
try {
  const sm = await readFile(path.join(DIST, "sitemap.xml"), "utf8");
  sitemapUrls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) =>
    normalise(m[1].replace(ORIGIN, ""))
  );
} catch {
  sitemapUrls = [];
}

const inbound = new Map();
for (const url of pages.keys()) inbound.set(url, new Set());

// Ahrefs counts a page as orphaned when no INDEXABLE page links to it. The
// noindex /sitemap/ page links every URL on this site, which is exactly how
// 26 pages looked linked in the build but orphaned to a crawler.
const indexableSet = new Set(sitemapUrls);

// Any internal link that points at a _redirects source is a defect: the
// crawler burns a hop and the sitemap and the link disagree about the URL.
const redirectSources = new Set();
try {
  const redirects = await readFile(path.join(DIST, "_redirects"), "utf8");
  for (const line of redirects.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const p = t.split(/\s+/)[0];
    if (p) redirectSources.add(p.endsWith("/") ? p : p + "/");
  }
} catch {}
const linksToRedirects = [];
const inboundIndexable = new Map();
for (const url of pages.keys()) inboundIndexable.set(url, new Set());

for (const [sourceUrl, file] of pages) {
  const html = await readFile(file, "utf8");
  const body = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "");
  const seen = new Set();
  for (const m of body.matchAll(/href\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
    const target = normalise(m[2] ?? m[3] ?? "");
    if (!target || target === sourceUrl) continue;
    if (!pages.has(target)) continue;
    if (seen.has(target)) continue;
    seen.add(target);
    inbound.get(target).add(sourceUrl);
    if (indexableSet.has(sourceUrl)) inboundIndexable.get(target).add(sourceUrl);
    if (redirectSources.has(target)) linksToRedirects.push(sourceUrl + " -> " + target);
  }
}

const indexable = sitemapUrls.filter((u) => pages.has(u));
const orphans = indexable.filter((u) => inboundIndexable.get(u).size === 0);
const thin = indexable
  .map((u) => ({ url: u, n: inboundIndexable.get(u).size }))
  .filter((r) => r.n > 0 && r.n < 3)
  .sort((a, b) => a.n - b.n);
const counts = indexable.map((u) => inboundIndexable.get(u).size);
const min = counts.length ? Math.min(...counts) : 0;

const report = {
  htmlPages: pages.size,
  sitemapUrls: sitemapUrls.length,
  indexablePages: indexable.length,
  orphanCount: orphans.length,
  orphans: orphans.sort(),
  underThreeInbound: thin.slice(0, 40),
  minInbound: min,
  linksToRedirects: linksToRedirects.length,
  redirectLinkSamples: [...new Set(linksToRedirects)].slice(0, 15),
  allPageInboundMin: indexable.length ? Math.min(...indexable.map((u) => inbound.get(u).size)) : 0,
  zeroInboundNotIndexable: [...pages.keys()].filter(
    (u) => inbound.get(u).size === 0 && !indexable.includes(u)
  ).length,
};

if (JSON_OUT) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(
    `link-graph: ${report.indexablePages} indexable of ${report.htmlPages} html pages | orphan ${report.orphanCount} | min inbound (indexable sources) ${report.minInbound} | under-3 ${thin.length}`
  );
  if (report.orphans.length) {
    console.log("ORPHANS (no inbound link from an indexable page):");
    for (const u of report.orphans) console.log("  " + u);
  }
  if (thin.length) {
    console.log("UNDER 3 INBOUND:");
    for (const r of thin) console.log(`  ${r.n}  ${r.url}`);
  }
  if (report.linksToRedirects) {
    console.log(`LINKS TO REDIRECTS: ${report.linksToRedirects}`);
    for (const s of report.redirectLinkSamples) console.log("  " + s);
  }
}

if (FAIL_REDIRECTS && report.linksToRedirects > 0) {
  console.error(`::error::${report.linksToRedirects} internal links point at a redirect`);
  process.exit(1);
}

if (FAIL && report.orphanCount > 0) {
  console.error(`::error::${report.orphanCount} indexable pages have no inbound link from an indexable page`);
  process.exit(1);
}
