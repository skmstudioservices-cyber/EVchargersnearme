# EV Chargers Near Me — Verified Build Status

**Last verified:** 1 December 2026  
**Repository:** `skmstudioservices-cyber/EVchargersnearme`  
**Latest feature commit:** `9f03d5d`  
**Production:** https://evchargersnearme.pages.dev/  
**Cloudflare Pages:** GitHub `main` → Pages, static Astro build

## Phase 1 — reusable Astro migration and static JSON delivery

| Area | Verified state | Evidence |
|---|---|---|
| Astro | 7.4.13 | `package.json` / Pages project |
| Tailwind | 4.3.5 | `@tailwindcss/vite` / theme tokens |
| Homepage | Migrated to reusable Astro components | `src/pages/index.astro`, `BaseLayout`, home component set |
| City routes | 43 routes generated through Astro | `src/pages/[slug]/index.astro` + `CityPage.astro` |
| Legacy keyword routes | 126 routes migrated to one reusable Astro template | `KeywordPage.astro` + generated page data |
| SEO | Unique title/description, canonical and JSON-LD emitted by page templates | SEO gate and postbuild |
| Thin/duplicate pages | Marked `noindex`; not forced into the sitemap | keyword and city page generation |
| Map data source | Static JSON/GeoJSON only | `data/india-ev-chargers.geojson` generated at build |
| Map requests | One combined GeoJSON request, per-city JSON fallback retained | `mapapp.js` |
| Static caching | 5-minute browser TTL, 1-hour shared-cache TTL, stale-while-revalidate | `_headers` |
| D1 | No public D1 read path | Pages `uses_functions: false`; static map assets |

The homepage no longer reads and injects the whole legacy `index.html`. It is composed from Astro components for the site header, search hero, map panel, content sections, city directory, national statistics, popular guides and footer.

City and keyword landing pages retain their existing URL slugs. The keyword-page generator extracts the original title, description, H1, lead, content sections, FAQs and valid internal links into structured data, then renders them through a shared Astro page template. Exact content duplicates and very thin pages are kept out of the indexable set.

### Static map architecture

The build combines the 43 city GeoJSON files into one `/data/india-ev-chargers.geojson` asset. The homepage and keyword maps request that single static asset. If it is unavailable, `mapapp.js` falls back to the existing per-city JSON files.

Public discovery does not query D1. Supabase remains the existing write path for user reports and feedback; it is not used to render the public map.

## Build and deployment verification

| Check | Result |
|---|---:|
| GitHub Astro build + SEO gate | Pass |
| Static site test suite | 49 passed / 0 failed |
| HTML pages in build | 472 |
| City target routes | 43 |
| Cities with mapped points | 12 |
| OpenStreetMap map points | 329 |
| Map JavaScript / PWA syntax checks | Pass |
| Sitemap URLs | 52 |
| Cloudflare Pages production build/deploy | Success |
| Pages Functions enabled | No |

The 52 sitemap URLs are the pages that passed the current indexability, content and canonical filters; this is not the same as the total generated route count.

**Not claimed:** Lighthouse/Core Web Vitals scores and full interactive browser QA have not yet been measured. The static build checks prove route output and structural assertions, not every real-device map interaction.

## Search Console and OpenSEO

A separate OpenSEO project named **Toilets Near Me** was created and connected to its existing Google Search Console site property and GA4 property. The EV Chargers Near Me project remains separate. Both now carry shared reporting guardrails.

The currently available finalized GSC date rows cover **25 September–27 November 2026** (64 daily rows per site):

| Property | Clicks | Impressions |
|---|---:|---:|
| EV Chargers Near Me | 19 | 16,887 |
| Toilets Near Me | 116 | 62,101 |

Query-dimension totals can be lower because Google omits some anonymized queries. Do not sum visible query rows and treat that as the property total.

Reporting rules:
- Compare equal 28-day windows with identical weekday composition.
- Show clicks, impressions, CTR, average position, date range and sample size together.
- Normalize partial months by observed days; do not compare a partial month with a complete month.
- Show weekday averages and the number of observations per weekday; low-volume clicks are noisy.
- GSC in the current connector is daily, not hourly. Do not infer time-of-day patterns from GSC.
- GA4 organic traffic is reported separately in the property's configured timezone; the connected OpenSEO GA4 reports currently provide daily/weekly, not hour-of-day, breakdowns.

## Global scope update

The product is now global by design. India remains the first detailed dataset; the current 43 target city areas and 329 OSM points are not worldwide coverage. The homepage is being shifted to a global discovery proposition while retaining explicit current-coverage disclosures. International data ingestion must use source/licence-aware adapters, a normalized country-aware schema and last-good-data preservation.

See [GLOBAL-ROADMAP.md](./GLOBAL-ROADMAP.md) for the global data model, source strategy, international route plan, UX, acceptance gates and delivery phases.

## Remaining work — in the agreed order

1. **Global data enrichment:** retain India as launch coverage and pilot a second country using licensed Open Charge Map open data and/or a vetted OSM extract; add regions only with proven source quality and coverage.
2. **Moderation dashboard:** build the admin approval/rejection interface and audit trail; submissions must remain pending until approved.
3. **City and charging-guide content:** expand useful coverage, informed by GSC query/page demand; avoid thin or doorway pages.
4. **TypeScript, linting and browser automation:** add strict checks and test map, filters, report submission and PWA behaviour.
5. **Lighthouse and production QA:** measure mobile/desktop performance, Core Web Vitals, accessibility and deployed-page behaviour.
6. **Family-safe monetization last:** avoid push notification ads, popunders and redirects; prefer labelled, vetted static sponsorships after moderation and global discovery are reliable.

The five utility/directory pages (`about`, `privacy`, `digipin`, `sitemap`, and the station directory) remain separate legacy/static implementations and should be assessed individually before replacing their specialised behaviour.
