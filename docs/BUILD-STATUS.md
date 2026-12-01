# EVchargersnearme — Build Status vs Specification

**Updated:** 1 Dec 2026, 11:10 IST · **Repo HEAD at writing:** `df90843`
**Live:** https://evchargersnearme.pages.dev · **Preview (latest deploy):** see the Cloudflare Pages deployment list

Every row below was verified by a CI run, a Cloudflare API read, or a fetch of the live site. Where a row is not done, it says so.

---

## 1. Verified state

| Check | Evidence | Result |
|---|---|---|
| CI build gate (Node 22.23.4) | Actions `Astro build and SEO gate` | 🟢 passing |
| Site test suite | `tests/site.test.mjs` — 42 assertions | 🟢 42 passed / 0 failed |
| Cloudflare Pages production build | deployment `a95e9291` (commit b205cea) | 🟢 build + deploy success |
| Production content | fetched `/for-operators/`, `/`, `/delhi/` | 🟢 new pages serving |
| Astro version | `package.json` | 🟢 7.4.13 (npm `latest`, 18 Nov 2026) |
| Tailwind | `package.json` + `astro.config.mjs` + lockfile | 🟢 4.3.5 wired via `@tailwindcss/vite` |
| Station detail pages | build report | 🟢 293 pages |
| City routes | build report | 🟢 43 built (12 with data, 31 noindex) |
| Sitemap | build report | 🟢 52 indexable URLs |
| Structured data | test suite | 🟢 JSON-LD parses on home, city and station pages |

### The deployment bug that mattered
Cloudflare Pages production builds had been **failing repeatedly** while GitHub Actions stayed green, because `package-lock.json` contained no `tailwindcss` or `@tailwindcss/vite` entries. Pages runs a locked install; Actions ran a loose one. Production was stuck on an older commit as a result. Fixed by regenerating the lockfile (`71098f7`). Pages has deployed successfully on every commit since.

---

## 2. Specification coverage

| § | Requirement | State | Notes |
|---|---|---|---|
| 1 | Migrate to latest Astro 7 | 🟢 done | already 7.4.13 |
| 1 | Tailwind 4 implemented | 🟢 done | v4.3.5, vite plugin, tokens in `src/styles/tailwind.css` |
| 1 | Remove unused dependencies | 🟢 done | Astro only + Tailwind devDeps; no dead packages found |
| 3 | Component architecture | 🟡 partial | 10 components (`SiteHeader`, `SiteFooter`, `Breadcrumbs`, `FaqList`, `GuideSections`, `GuideToc`, `MapCallout`, `seo/SeoHead`, `stations/`, `forms/`). The 147 legacy pages still carry inline markup |
| 3 | No `set:html` for whole interfaces | 🟡 partial | guides + city pages migrated; legacy keyword pages not yet |
| 3 | TypeScript checks | 🔴 not done | no `tsconfig.json`, no `astro check` step |
| 3 | Linting | 🔴 not done | no ESLint config |
| 4 | Leaflet map preserved | 🟢 done | `mapapp.js` unchanged and asserted by `postbuild.mjs` |
| 4 | DIGIPIN preserved | 🟢 done | `/digipin/` + map callout |
| 4 | PWA + offline | 🟢 done | `sw.js`, manifest, asserted in tests |
| 4 | Feedback + reporting | 🟢 done | `feedback.js`, `report.js`, Supabase tables |
| 5 | India-wide database | 🟡 partial | 43 city targets, 12 with data, 329 OSM points, 293 curated stations, 197 of 329 points carry attributes |
| 5 | Operator / connector / power / price fields | 🟡 partial | extracted where OSM tags exist; blanks stay blank by design |
| 5 | Verified vs crowdsourced labelling | 🟢 done | report flow states pending → approved; pages state "not recorded" |
| 6 | Search / filters / map views | 🟢 done | existing `mapapp.js` filters, preserved |
| 6 | Station detail pages | 🟢 done | 293 pages with geo + operator where known |
| 7 | Unique titles + descriptions | 🟢 done | asserted by the test suite |
| 7 | Canonicals, sitemap, robots | 🟢 done | asserted by the test suite |
| 7 | Structured data | 🟢 done | WebPage + BreadcrumbList injected on legacy city pages at build time |
| 7 | Content pages (guides, networks, costs) | 🟡 partial | 4 guides + 40 keyword pages; operator and cost hubs still to write |
| 8 | Crowdsourcing + moderation | 🟡 partial | schema + RLS + edge function exist; **admin approval UI not built** |
| 9 | Monetization | 🟡 partial | `/for-operators/` page live with claim/enquiry path and a written sponsored-label policy; sponsored rendering + lead API not built |
| 10 | Security | 🟢 done | publishable key only in client code, no service-role key in repo, RLS on all tables, secrets in Actions |
| 11 | Performance / mobile | 🟡 partial | static output, minimal JS; Lighthouse not yet recorded |
| 12 | Automated tests | 🟡 partial | 42 static assertions cover build, routes, titles, canonicals, sitemap, schema, PWA, links, secrets, Tailwind, a11y basics. Browser-only rows (map interaction, offline, moderation) still manual |
| 13 | GitHub → Cloudflare Pages deploy | 🟢 done | Git integration, no Wrangler path |

---

## 3. Open items, in priority order

1. 🔴 **Moderation admin UI** — the schema and RLS are ready; without the approval screen, submissions cannot be published.
2. 🟠 **TypeScript + lint gate** — add `tsconfig.json`, `@astrojs/check`, ESLint, and fail CI on errors.
3. 🟠 **Browser test rows** — extend `browser-verify.yml` to cover map interaction, filters, offline and the report flow.
4. 🟠 **Legacy page migration** — 147 keyword pages still inline; migrate to the component set in batches.
5. 🟡 **Data enrichment** — 132 of 329 points still have no attributes; needs a per-city Overpass pass with the tag allow-list.
6. 🟡 **Content hubs** — operator, cost and connector guides per §7.
7. 🟡 **Sponsored rendering + lead API** — `/for-operators/` explains the policy; the paid path is not implemented.

---

## 4. What is not claimed

- No Lighthouse or Core Web Vitals score is claimed — none was measured.
- The 31 empty city pages are **noindex**, not fixed: they still have no station data.
- Moderation is not "working" in the product sense: the database is ready, the interface is not.
