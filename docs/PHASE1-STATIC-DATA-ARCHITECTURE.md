# Phase 1: reusable Astro homepage and static map delivery

## Public map read path

1. GitHub stores the source city GeoJSON/JSON snapshots.
2. The Astro build validates per-city files and emits `data/india-ev-chargers.geojson`.
3. Cloudflare Pages serves that combined file through its static asset/CDN path.
4. `mapapp.js` requests the combined GeoJSON once. If it is unavailable, it falls back to the existing per-city JSON files.
5. Report and feedback submissions continue to use the existing Supabase write path and moderation workflow.

**Do not add D1 reads to the public map, city pages, search, filters or station cards.** Public discovery must remain independent of the account-wide D1 read quota.

## Caching

The `/data/*` static assets use a short browser freshness period and a longer shared-cache period with stale-while-revalidate. Data updates are published with the next GitHub/Pages deployment; the browser does not query a database to render the map.

## Search Console interpretation

For clicks and impressions, compare equal-length windows and like-for-like weekdays. GSC data is daily and uses the Search Console reporting date boundary (Pacific Time); the current OpenSEO connection does not expose hour-of-day. GA4 is reported separately using the property's configured timezone. Do not infer hourly patterns from daily GSC totals or compare partial months as though they were complete months.
