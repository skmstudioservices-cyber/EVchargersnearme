# EV Chargers Near Me — Global Product Roadmap

**Product scope:** Worldwide EV charging discovery. India is the first detailed regional dataset, not the product boundary.  
**Production:** https://evchargersnearme.pages.dev/  
**Repository:** `skmstudioservices-cyber/EVchargersnearme`

## Product direction

Build a reliable, family-friendly, mobile-first directory that helps drivers find public EV charging locations across countries, compare recorded charging details, plan routes and report corrections. A country or city is described as covered only when source-backed records and page-level QA support that claim.

The brand and homepage are global. Current detailed map data remains limited to selected Indian city areas until additional country datasets have been imported and validated. The interface must state coverage limitations clearly rather than display an empty map as if the region had been fully checked.

## Normalized global data model

Every location should support:
- Stable internal ID plus provider name and provider record ID.
- Latitude/longitude, ISO 3166-1 alpha-2 country code, state/province/region, city and structured address.
- Station name, operator, brand and network as separate fields.
- EVSE/connector types, socket count, maximum kW, AC/DC, and vehicle compatibility only where source-backed.
- Access restrictions, opening hours, payment methods, accessibility and amenities where recorded.
- Tariff amount, ISO currency code, billing unit, tax/fee notes and source timestamp where licensed and available.
- Live availability only where a permitted operator/roaming feed supplies a timestamped status.
- Source URL, attribution, licence, source-updated timestamp, imported timestamp, verification status and review history.

Unknown fields remain unknown. Do not infer prices, live status, open hours, connector compatibility, accessibility or operational state.

## Global source strategy

1. **OpenStreetMap:** global baseline for mapped locations. Use bounded region/country extracts or controlled Overpass requests; attribute contributors and follow ODbL obligations.
2. **Open Charge Map:** evaluate its POI API and bulk export for worldwide coverage. Import only records whose provider licence/terms permit intended redistribution; the API supports filtering for open-data records with `opendata=true`. Respect API keys, fair-use limits and data-provider attribution.
3. **Operator / roaming feeds:** add direct partner integrations when a charge-point operator authorizes access. OCPI is a roaming/data-exchange protocol, not a public worldwide feed by itself; do not promise live availability without an active partner feed and timestamp.
4. **National and regional open-data portals:** add adapters per country only after licence, update cadence, field mapping and quality are reviewed.
5. **Community reports:** pending by default; moderator approval, evidence and audit history required before public publication.

Reference documentation:
- Open Charge Map API: https://www.openchargemap.org/develop/api
- Open Charge Map data usage: https://www.openchargemap.org/develop
- OpenStreetMap copyright and ODbL: https://www.openstreetmap.org/copyright
- OCPI / EVRoaming Foundation: https://evroaming.org/ocpi/

## International information architecture

Preserve every existing India URL. Add international routes only when regional data and useful unique content exist:
- `/countries/{country-code}/` — country overview, source and coverage date.
- `/{country-code}/{region-or-city}/` — country-scoped city pages with stable slugs.
- `/operators/{operator-slug}/` — operator coverage and supported networks, only when verified.
- `/connectors/{standard}/` and `/charging-guides/{topic}/` — global educational guides with country-specific caveats.

Use ISO country codes internally. Keep URL naming human-readable and stable. Add hreflang only when real translated equivalents exist; do not generate empty country pages or thin auto-translated pages.

## Global UX requirements

- Search by place, city, country, postal code and operator; geocoding must not imply charger coverage.
- Map and list views with result count, loading/empty/error states and clear data-coverage labels.
- Location permission is optional; manual search remains fully usable.
- Country-aware address display, local units, currency and timezone where relevant.
- Connector labels distinguish CCS1/CCS2, CHAdeMO, NACS/J3400, Type 1/Type 2 and GB/T; never treat them as interchangeable.
- Accessible typography, contrast, keyboard operation, large mobile targets, reduced-motion support and no intrusive advertising.
- Display source, last-updated date and verification status on every station detail.
- Never describe a static directory snapshot as real-time status.

## Delivery phases

### Phase A — repair and trust foundation
- Restore shared typography, card rhythm, spacing and responsive behavior across Astro and retained pages.
- Remove third-party push-notification scripts/service workers; keep the first-party PWA worker independent.
- Validate existing India records and make stale/empty/error coverage explicit.
- Add browser tests for mobile/desktop map, search, filters, report flow and PWA installation.

### Phase B — global data ingestion
- Build provider adapters and normalized ingestion pipeline.
- Pilot one country dataset outside India using permitted Open Charge Map open data and/or a vetted country OSM extract.
- Add country-level source/coverage manifests and automated refresh with last-good-data preservation.
- Deduplicate by provider ID and spatial proximity without merging unrelated EVSEs.
- Measure field completeness, duplicate rate, coordinate validity, update age and source licence.
- Add more countries only after pilot QA and rights checks.

### Phase C — country/city experience
- Implement country and region route generation from verified manifests.
- Add country-specific connector, payment and tariff help; locale-aware formatting.
- Create useful unique content from real coverage, not keyword permutations.
- Add XML sitemaps split by country and route class, canonical/hreflang only where justified.

### Phase D — trust and community
- Complete moderation dashboard, approval/rejection, duplicate review, audit log and rollback.
- Add report status, evidence capture and abuse/rate controls.
- Add operator claim/correction workflow with verification.

### Phase E — performance, SEO and analytics
- Lighthouse and field Core Web Vitals for mobile/desktop.
- Accessibility audit (keyboard, screen reader, contrast, tap targets, zoom).
- Search Console and GA4 by country, device, landing page and local day; compare equal weekday windows.
- International SEO: localized metadata, structured data, sitemaps, language/currency handling and crawl-budget controls.

### Phase F — family-safe monetization
- No push-notification ads, popunders, redirects or adult/suggestive creatives.
- Prefer clearly labelled static sponsorships or vetted contextual placements.
- Keep ad partners and creative categories behind a kill switch; review every placement before enabling.
- Ads must not block search/map controls or appear as system notifications.

## Acceptance gates

A new country is not marked live until it has: source/licence sign-off, a reproducible import, a coverage/last-updated manifest, duplicate and coordinate checks, record-level provenance, useful no-data messaging, representative mobile/desktop tests, and a clear distinction between static locations and live operational status.
