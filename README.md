# EV Chargers Near Me

A searchable EV charging directory with in-site Leaflet maps, route planning and plain-English guides.

**Live site:** https://evchargersnearme.pages.dev  
**Stack:** Astro 7.4.14 · Tailwind CSS 4.3.5 · Leaflet · Cloudflare Pages  
**Brand:** SKM Studio Network · existing bolt logo and navy/green identity

## Current coverage snapshot

As of 3 December 2026, the directory targets **52 city areas across 10 countries**. The current OpenStreetMap snapshot contains **6,947 mapped charging records in 39 city areas**; 13 target areas have no points in this snapshot. This is an evolving pilot, not a complete inventory of public chargers.

The countries index lists all **249 ISO 3166-1 countries and territories**. Countries with no detailed city dataset are marked **Coverage pending**. A pending area does not mean there are no chargers there.

## What the site does

- Browse source-backed EV charging locations on a Leaflet map.
- Search by station, locality, operator, coordinates and India DIGIPIN.
- Filter recorded connector and power details.
- Select a station and draw an in-site route with alternatives, distance, estimated time and turn-by-turn steps.
- Use driving, cycling or walking route profiles where the configured routing provider supports them.
- Submit missing stations and corrections for human review.
- Read charging, connector, cost and route-planning guides.
- Browse country and city coverage without implying that an empty map proves no chargers exist.

**Important:** map pins are directory records, not live charger availability. Route estimates are not live-traffic predictions. Verify compatibility, access, tariffs and current status with the charging operator.

## Privacy and consent

- Non-essential analytics are opt-in.
- Device location is requested only after a user chooses a location-based feature; browser permission is separate.
- Route start/destination coordinates are sent to the configured routing service only after route-sharing consent.
- Place/postcode lookup is submitted to OpenStreetMap Nominatim when the visitor runs a search.
- Contribution forms require explicit consent before a report can be submitted for review and possible publication.

See [/privacy/](https://evchargersnearme.pages.dev/privacy/) for providers, data handling and controls.

## Development

Requires Node.js **22.23.4** (see `.nvmrc`).

```bash
npm ci
npm run build
npm run check:js
npm test
```

Cloudflare Pages builds from the GitHub `main` branch with `npm run build` and publishes `dist/`. Preview deployments are enabled for feature branches.

## Architecture

- `src/pages/` — Astro routes for home, cities, topics, countries, guides, station directory/details and information pages.
- `src/layouts/BaseLayout.astro` — shared SEO head, brand styles, consent controls, theme and PWA loading.
- `src/components/` — shared navigation, map workspace, station cards, content cards, country and guide sections.
- `src/data/legacy-keywords/` — preserved structured content for 126 migrated topic routes; the source of truth is now JSON, not legacy HTML.
- `data/` — city targets, OpenStreetMap extracts, manifest, national metrics, station records and ISO country catalogue.
- `scripts/prepare-astro.mjs` — prepares public data/assets and generates topic-page data.
- `scripts/postbuild.mjs` — checks route output, sitemap, canonicals, structured data, maps, station records and JavaScript.
- `theme.css` and `brand.css` — compatibility styles and shared brand/component layer.
- `mapapp.js` — shared Leaflet map, filters, geocoding, routes, route steps and location navigation.

The former root-level static HTML page templates have been removed. Astro owns all public page templates; the existing map, PWA, report and data assets remain because they are still used by the application.

## Brand and data attribution

Read [docs/BRAND_GUIDELINES.md](docs/BRAND_GUIDELINES.md) before adding or restyling shared UI. Always reuse the original `/favicon.svg` logo.

Map and charging-location data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
