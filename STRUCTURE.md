# Astro Site Structure & Engineering Contract

**Purpose:** keep the site component-driven, source-backed, accessible and safe to deploy. Astro owns every public page template. Do not reintroduce root-level static HTML pages.

## 1. Application architecture

| Layer | Location | Responsibility |
|---|---|---|
| Route entrypoints | `src/pages/` | Static route generation, metadata and page data |
| Global shell | `src/layouts/BaseLayout.astro` | SEO head, theme styles, consent controls, theme switch and PWA registration |
| Shared UI | `src/components/` | Header/footer, map workspace, station cards, guide cards, information cards and content sections |
| Brand system | `docs/BRAND_GUIDELINES.md`, `brand.css` | Design tokens, component rules, motion and accessibility |
| Map engine | `mapapp.js`, `map-results.js`, `site.js` | Leaflet, search, results, filters, route calculation and live location navigation |
| Data | `data/` | OpenStreetMap extracts, station records, country catalogue and freshness metadata |
| Generated page data | `src/data/` | Generated Astro topic-page content |
| Build preparation | `scripts/prepare-astro.mjs` | Copies runtime assets and generates derived data; must not read or rewrite legacy HTML |
| Build validation | `scripts/postbuild.mjs`, `tests/site.test.mjs` | Static output, canonicals, JSON-LD, sitemap, routes, map UI and regression checks |

## 2. Public route types

- **Home:** `src/pages/index.astro` — shared hero, map workspace and discovery sections.
- **City maps:** `src/pages/[city]/index.astro` through the dynamic city route / city template.
- **Topic pages:** `src/pages/[slug]/index.astro` — generated from the 126 archived structured content records in `src/data/legacy-keywords/`.
- **Countries:** `src/pages/countries/index.astro` and `[slug].astro` — all 249 ISO countries and territories. Pending country pages remain clearly labelled and noindexed until useful source-backed coverage exists.
- **Guides:** `src/pages/guides/` with `GuideLayout.astro`, composed on `BaseLayout`.
- **Operators:** `src/pages/for-operators/index.astro`, composed on `BaseLayout`.
- **Station directory/details:** `src/pages/stations/` with reusable `StationDirectory` and `StationCard` components.
- **Information pages:** About, Privacy, DIGIPIN and Sitemap use `InfoPageLayout` and `InfoCard`.

Keep canonical URLs stable. Do not change established slugs without an explicit redirect and a regression test.

## 3. Shared map contract

The desktop map workspace uses a searchable result panel beside the Leaflet map. Mobile layouts stack the list/map and keep filters reachable. Map pages reuse `MapWorkspace.astro` and the same `mapapp.js` runtime.

The map supports:
- search by place/postcode, station, coordinates and India DIGIPIN;
- filters for connector and recorded power values;
- linked selection between result cards and map markers;
- destination selection, origin entry and optional device location;
- route alternatives, polyline display, estimated distance/time and turn-by-turn steps;
- driving, cycling and walking profiles where configured;
- live location follow mode and on-page route instructions.

A routing response is an estimate, not a live traffic or charger-availability feed. The configured public FOSSGIS/OSRM service is a community service with no uptime guarantee. Keep route requests user-triggered, rate-limited and attributed. If replacing it, use the environment variables in `HomeScripts.astro`; do not hard-code private tokens into client code.

## 4. Consent and user data

- **Analytics:** non-essential analytics must remain off until an explicit opt-in. Rejecting analytics must not block search or map browsing.
- **Device location:** request only after a user starts Near me/live navigation. Explain the purpose first; the browser permission prompt is separate. Stop watching when live navigation ends.
- **Route sharing:** ask before sending origin/destination coordinates to the routing provider. Explain that the provider may log route requests.
- **Place lookup:** send the typed place/postcode query to Nominatim only when the visitor runs the search; disclose the provider and its usage policy.
- **Community submissions:** require source/reliability confirmation and explicit consent to review and potential publication. Keep unapproved reports private.
- **Secrets:** never commit API tokens, passwords, private Supabase keys, personal visitor data or internal logs.

The shared consent interface is in `ConsentManager.astro` and `consent.js`; user-facing terms must match actual network behavior.

## 5. Brand and design system

Read `docs/BRAND_GUIDELINES.md` before changing shared UI. The existing `/favicon.svg` is the only approved logo asset. Do not substitute a text glyph, emoji or newly drawn logo in the header or footer.

Use the shared navy/green palette and central component styles. Keep button, card, chip, map and footer treatments consistent across home, city, country, guide, station and information routes. Respect keyboard focus and `prefers-reduced-motion`.

## 6. Data and attribution

- `data/city-targets.json` defines target city areas and country associations.
- `data/<city>.json` contains OpenStreetMap-derived GeoJSON.
- `data/manifest.json` carries counts, snapshot date and refresh metadata.
- `data/country-catalog.json` is the 249-entry ISO country/territory catalogue.
- `data/stations.json` contains station-directory records.
- Blank connector, power, access, hours or fee fields mean **not recorded**, not unavailable.

Keep OpenStreetMap attribution visible on maps and in site footers. Respect the ODbL.

## 7. Build and release gates

Use Node.js 22.23.4. Run:

```bash
npm ci
npm run build
npm run check:js
npm test
```

The GitHub Actions workflow performs the same build, syntax and site checks for pushes and pull requests. Cloudflare Pages publishes only `dist/` from GitHub. Do not switch deployment methods or change the production branch without an explicit decision.

Before a production release:
1. Confirm the build and site test suite pass.
2. Verify the preview URL and key route families.
3. Check responsive layouts, forms, consent prompts and map routing.
4. Confirm no duplicate canonicals, off-host URLs, unreviewed community reports or missing OpenStreetMap attribution.
5. Keep `main` and production unchanged until the preview is accepted.

## 8. Dependency policy

The installed stack is intentionally small: Astro, Tailwind CSS 4 and its Vite integration. Do not add a library for a feature the existing stack already supports. Remove a dependency only after confirming it is unused in source, build scripts, tests and output.
