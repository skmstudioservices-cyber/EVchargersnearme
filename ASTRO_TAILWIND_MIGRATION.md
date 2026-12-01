# EV Chargers Near Me — Astro 7 + Tailwind 4 Component Migration

## Objective
Replace the legacy-HTML-injection approach with a real Astro component architecture styled consistently with Tailwind CSS v4. Preserve existing URLs, page-specific content, map behavior, data, accessibility, structured data, and SEO signals. Do not promote to production until the full acceptance suite passes.

## Verified baseline (1 Dec 2026)
- Repository: skmstudioservices-cyber/EVchargersnearme
- Base branch: main
- Astro dependency declared as 7.4.13; Node engine >=22.23.4.
- Astro output is static; publicDir is astro-public; outDir is dist.
- src/pages/index.astro reads root index.html and renders it via set:html. This is legacy HTML injection, not a componentized homepage.
- src/layouts/GuideLayout.astro exists, but no dedicated src/components directory was found in the audited tree.
- .github/workflows/astro-build.yml builds and uploads dist as an artifact. This file alone does not prove a Cloudflare Pages production deployment occurred.
- scripts/prepare-astro.mjs copies much of the legacy root into astro-public and generates city configuration/data assets. This legacy asset pipeline must be mapped before removal.
- STRUCTURE.md defines mandatory DOM IDs, page blocks, map engine contracts, feedback behavior, SEO files, and prediff_check.py regression requirements.

## Migration architecture
src/
  components/
    SiteHeader.astro
    SiteFooter.astro
    HeroSearch.astro
    SearchChips.astro
    MapToolbar.astro
    MapCanvas.astro
    MapLegend.astro
    ChargerCard.astro
    GuideCard.astro
    CityGrid.astro
    Breadcrumbs.astro
    FeedbackWidget.astro
    SeoHead.astro
    JsonLd.astro
  layouts/
    BaseLayout.astro
    DirectoryLayout.astro
    GuideLayout.astro
  pages/
    index.astro
    [city]/index.astro
    [slug]/index.astro
    guides/...
  styles/
    global.css

Use Astro components for shared server-rendered markup. Keep mapapp.js as the single shared map engine unless tests prove a safe refactor. Keep feedback.js and its DOM contract. Do not convert every page into a generic template: define explicit page types and preserve page-specific sections/data.

## Phase 0 — Safety and inventory
- [ ] Confirm base SHA and working tree/branch.
- [ ] Inventory all HTML routes and classify: home, city, keyword guide, guides index/detail, privacy, about, utility/error.
- [ ] Record page count, URL list, titles, canonical URLs, H1s, JSON-LD types, script/style assets, structural IDs, internal links.
- [ ] Map how prepare-astro.mjs copies legacy files and how each output URL is produced.
- [ ] Record baseline screenshots and browser behavior for representative routes.
- [ ] Record all mapapp.js, feedback.js and other JS dependencies; preserve DOM IDs from STRUCTURE.md.
- [ ] Identify generated data versus hand-maintained content. Do not edit generated GeoJSON manually.
- [ ] Confirm no secrets or private visitor data are committed.

## Phase 1 — Astro and Tailwind foundation
- [ ] Keep Astro version and lockfile aligned; use npm ci in CI, not npm install.
- [ ] Add Tailwind CSS v4 using the official @tailwindcss/vite integration compatible with the installed Astro/Vite versions.
- [ ] Add src/styles/global.css with @import "tailwindcss"; define design tokens, typography, colors, spacing, focus, and responsive defaults.
- [ ] Configure the Vite plugin in astro.config.mjs without changing static output or publicDir until deployment requirements are verified.
- [ ] Add a minimal BaseLayout and shared SeoHead; avoid duplicate head tags.
- [ ] Run clean install/build and inspect emitted CSS and HTML.

## Phase 2 — Component extraction
- [ ] Extract SiteHeader and SiteFooter first.
- [ ] Extract shared hero/search/chips and map toolbar/canvas/legend while preserving exact DOM IDs and data attributes.
- [ ] Extract repeated cards, city grid, breadcrumbs, feedback UI, and guide navigation.
- [ ] Use typed Astro props and slots; keep data separate from presentation.
- [ ] Replace duplicated CSS with Tailwind utilities and a small set of semantic component classes where needed.
- [ ] Do not remove legacy scripts/assets until route-level tests prove they are no longer referenced.
- [ ] Remove set:html injection from homepage only after the equivalent component tree passes parity checks.

## Phase 3 — Page migration
- [ ] Homepage first; compare every required block in STRUCTURE.md.
- [ ] City template second; verify startCity and city-specific data/config.
- [ ] Keyword guide template; preserve quick answer, sections, map embed, FAQ, related links, city grid, freshness line, FAQPage and BreadcrumbList JSON-LD.
- [ ] Guides index and guide detail pages; preserve Article/FAQ/Breadcrumb schema where applicable.
- [ ] Privacy and About pages; preserve policy/about content.
- [ ] Migrate remaining route types in batches with route manifest checks.
- [ ] Every route must retain unique title, description, canonical, H1 and substantive body content.

## Phase 4 — SEO and accessibility acceptance
- [ ] Initial HTML includes indexable content; no essential text depends on client JS.
- [ ] Validate title, description, canonical, robots, Open Graph, Twitter metadata, hreflang if applicable.
- [ ] Validate JSON-LD syntax and page/schema consistency.
- [ ] Validate sitemap.xml, robots.txt, llms.txt, redirects, headers and 404.
- [ ] Check heading hierarchy, landmarks, alt text, labels, keyboard navigation, focus visibility and contrast.
- [ ] Check internal links and ensure no preview URL is canonicalized or indexed.
- [ ] Confirm OSM attribution and relevant data/license notes remain visible.

## Phase 5 — Functional and visual regression
- [ ] Run scripts/prediff_check.py old.html new.html for changed HTML structures; no unexpected removals.
- [ ] Run node --check for changed JavaScript.
- [ ] Test homepage, at least 3 city pages (including empty-data city), keyword guide, guide detail, privacy, About, 404.
- [ ] Test search, filters, map initialization, clustering, popups, city selection, route/directions, location permission denial, feedback flow and mobile navigation.
- [ ] Verify all mandatory IDs in STRUCTURE.md remain present where required.
- [ ] Test desktop, tablet and mobile widths; check console/network errors.
- [ ] Compare screenshots and content against baseline; document intentional design changes.
- [ ] Verify page load, CSS/JS asset loading, no broken links/images, and no duplicate IDs.

## Phase 6 — Deployment verification
- [ ] Inspect all workflows that can deploy or mutate Pages; confirm exact branch triggers, project name, build command, root directory and output directory.
- [ ] Preview build must be isolated from production and must not overwrite production data.
- [ ] Verify GitHub Actions status and deployed commit SHA.
- [ ] Verify preview HTTP status and actual served HTML for homepage and deep routes.
- [ ] Compare preview and production before promotion.
- [ ] Promote only after all acceptance checks pass; then verify production serves the intended SHA.
- [ ] Keep a known-good rollback SHA and document cache behavior.
- [ ] Do not claim deployment success based on an uploaded GitHub artifact alone.

## Phase 7 — Reusable network checklist
Apply this checklist independently to every other site upgraded to Astro today:
- [ ] Identify its own legacy framework, page types, routes, data sources and DOM contracts.
- [ ] Confirm Astro and Tailwind versions, lockfile, adapters, build mode and deployment target.
- [ ] Create shared components appropriate to that site; reuse a network design system only where UI is genuinely shared.
- [ ] Preserve unique functionality, content, SEO, structured data and route behavior.
- [ ] Run that site's own functional, visual, SEO and deployment acceptance suite.
- [ ] Record evidence, commit SHA, workflow run, preview URL, pass/fail and rollback point.

## Stop conditions
Stop and fix before production if: build fails; a route disappears; meaningful page content becomes thin/duplicated; mandatory DOM IDs disappear; map/feedback behavior breaks; canonical/schema is wrong; essential content is client-only; unexpected prediff removals occur; or the live deployment SHA cannot be verified.

## Current status
- Baseline inspection: partial, confirmed findings above.
- Migration plan: documented.
- Component implementation: not yet completed.
- Automated/browser acceptance: not yet run.
- Production deployment: not performed.
