#!/usr/bin/env python3
"""Refresh global pilot city EV charging point data from OpenStreetMap via Overpass.

Only OSM-tagged charging_station objects are published. Missing tags remain
unknown; this script never infers live status, connector, power or opening hours.
"""
from __future__ import annotations

import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
TARGETS_FILE = DATA_DIR / "city-targets.json"
MANIFEST_FILE = DATA_DIR / "manifest.json"

# Three independent operators. kumi.systems was the former hostname
# for Private.coffee, so listing both names would not add real redundancy.
ENDPOINTS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass-api.de/api/interpreter",
]
CHUNK_SIZE = 4
CHUNK_RETRIES = 3
OVERPASS_TIMEOUT = 60
REQUEST_TIMEOUT = 75
MIN_TOTAL = 200
MIN_PREVIOUS_RATIO = 0.65
USER_AGENT = "SKM-EV-Charger-Map/2.0 (https://evchargersnearme.pages.dev/; OpenStreetMap data refresh)"
FAILED_CITIES: set[str] = set()
GLOBAL_FAILURE_STREAK = 0
GLOBAL_UNAVAILABLE = False

# Keep core directory fields and all connector/payment/authentication tags.
KEEP_EXACT = {
    "amenity", "name", "operator", "brand", "network", "ref",
    "description", "note", "source",
    "opening_hours", "access", "fee", "charge", "maxstay",
    "capacity", "maxpower", "max_power", "output:power",
    "charging_station:output", "amperage", "voltage",
    "website", "contact:website", "phone", "contact:phone",
    "email", "contact:email",
    "addr:housenumber", "addr:street", "addr:suburb",
    "addr:neighbourhood", "addr:city", "addr:district",
    "addr:state", "addr:postcode",
    "operator:type", "brand:wikidata", "network:wikidata",
    "parking", "motorcar",
}

def load_targets() -> list[dict]:
    payload = json.loads(TARGETS_FILE.read_text(encoding="utf-8"))
    cities = payload.get("cities") or []
    if len(cities) < 43:
        raise RuntimeError(f"Expected at least 43 city targets, found {len(cities)}")
    seen = set()
    for city in cities:
        required = ("slug", "name", "state", "country", "country_slug", "country_code", "lat", "lon", "radius")
        if any(k not in city for k in required):
            raise RuntimeError(f"Incomplete city target: {city}")
        if city["slug"] in seen:
            raise RuntimeError(f"Duplicate city slug: {city['slug']}")
        seen.add(city["slug"])
        if not (-85 <= float(city["lat"]) <= 85 and -180 <= float(city["lon"]) <= 180):
            raise RuntimeError(f"Invalid global city centre: {city['slug']}")
        if not (0.10 <= float(city["radius"]) <= 0.45):
            raise RuntimeError(f"Unexpected radius for {city['slug']}")
    return cities

def bbox(city: dict) -> tuple[float, float, float, float]:
    lat, lon, radius = float(city["lat"]), float(city["lon"]), float(city["radius"])
    return lat - radius, lon - radius, lat + radius, lon + radius

def build_query(cities: list[dict]) -> str:
    parts = []
    for city in cities:
        south, west, north, east = bbox(city)
        box = f"({south:.5f},{west:.5f},{north:.5f},{east:.5f})"
        # Charging stations are mapped as nodes, areas/ways, and occasionally relations.
        for object_type in ("node", "way", "relation"):
            parts.append(f'{object_type}["amenity"="charging_station"]{box};')
    return f'[out:json][timeout:{OVERPASS_TIMEOUT}];(' + "".join(parts) + ");out center tags;"

def fetch_chunk(cities: list[dict], chunk_no: int) -> list[dict]:
    global GLOBAL_FAILURE_STREAK, GLOBAL_UNAVAILABLE
    if GLOBAL_UNAVAILABLE:
        for city in cities:
            FAILED_CITIES.add(str(city["slug"]))
        print("CIRCUIT OPEN: preserving last-good data for " + ", ".join(c["slug"] for c in cities))
        return []
    query = build_query(cities)
    last_error = None
    for attempt in range(CHUNK_RETRIES):
        endpoint = ENDPOINTS[(chunk_no + attempt) % len(ENDPOINTS)]
        try:
            body = urllib.parse.urlencode({"data": query}).encode("utf-8")
            req = urllib.request.Request(
                endpoint,
                data=body,
                headers={
                    "User-Agent": USER_AGENT,
                    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                    "Accept": "application/json",
                },
            )
            with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as response:
                payload = json.loads(response.read().decode("utf-8"))
            elements = payload.get("elements")
            if not isinstance(elements, list):
                raise RuntimeError("Overpass response did not contain an elements array")
            print(f"chunk {chunk_no + 1}: {len(elements)} elements from {endpoint}")
            GLOBAL_FAILURE_STREAK = 0
            return elements
        except Exception as exc:
            last_error = exc
            print(
                f"chunk {chunk_no + 1}, attempt {attempt + 1}/{CHUNK_RETRIES} "
                f"failed at {endpoint}: {str(exc)[:180]}"
            )
            # Try each independent operator before splitting a large batch.
            # Back off between providers to avoid hammering a busy public service.
            if attempt + 1 < CHUNK_RETRIES:
                time.sleep(5 * (2 ** attempt))
    # Large multi-city queries can time out even when smaller city queries work.
    # Split only after every independent endpoint has been tried.
    if len(cities) > 1:
        print(f"chunk {chunk_no + 1}: all {CHUNK_RETRIES} independent providers failed; splitting query")
        midpoint = len(cities) // 2
        left, right = cities[:midpoint], cities[midpoint:]
        print(
            f"chunk {chunk_no + 1}: retrying as smaller batches "
            f"({len(left)} + {len(right)} city regions)"
        )
        return fetch_chunk(left, chunk_no * 2) + fetch_chunk(right, chunk_no * 2 + 1)
    if len(cities) == 1:
        slug = str(cities[0]["slug"])
        FAILED_CITIES.add(slug)
        GLOBAL_FAILURE_STREAK += 1
        print(f"STALE FALLBACK: {slug} could not be refreshed; retaining last-good data.")
        if GLOBAL_FAILURE_STREAK >= 3:
            GLOBAL_UNAVAILABLE = True
            print("CIRCUIT OPEN: three consecutive city failures; remaining cities will use last-good snapshots.")
        return []
    raise RuntimeError(f"Overpass chunk {chunk_no + 1} failed after retries: {last_error}")

def distance(lat: float, lon: float, city: dict) -> float:
    # Equirectangular approximation is sufficient for choosing a city search tile.
    return math.hypot(lat - float(city["lat"]), (lon - float(city["lon"])) * max(0.12, math.cos(math.radians(float(city["lat"])))))

def locate_city(lat: float, lon: float, cities: list[dict]) -> dict | None:
    candidates = []
    for city in cities:
        south, west, north, east = bbox(city)
        if south <= lat <= north and west <= lon <= east:
            candidates.append(city)
    if not candidates:
        return None
    return min(candidates, key=lambda c: distance(lat, lon, c))

def keep_tags(tags: dict) -> dict:
    return {
        key: value for key, value in tags.items()
        if key in KEEP_EXACT
        or key.startswith("socket:")
        or key.startswith("payment:")
        or key.startswith("authentication:")
    }

def coords_for(element: dict) -> tuple[float, float] | None:
    lat, lon = element.get("lat"), element.get("lon")
    if lat is None or lon is None:
        center = element.get("center") or {}
        lat, lon = center.get("lat"), center.get("lon")
    if lat is None or lon is None:
        return None
    try:
        return float(lat), float(lon)
    except (TypeError, ValueError):
        return None

def feature_stats(features: list[dict]) -> dict:
    props = [feature["properties"] for feature in features]
    return {
        "named": sum(bool(p.get("name")) for p in props),
        "operator_tagged": sum(bool(p.get("operator") or p.get("brand")) for p in props),
        "connector_tagged": sum(any(k.startswith("socket:") and v not in ("no", "0") for k, v in p.items()) for p in props),
        "power_tagged": sum(bool(p.get("maxpower") or p.get("max_power") or p.get("output:power") or p.get("charging_station:output")) for p in props),
        "opening_hours_tagged": sum(bool(p.get("opening_hours")) for p in props),
        "fee_tagged": sum(bool(p.get("fee") or p.get("charge")) for p in props),
    }

def previous_total() -> int:
    if not MANIFEST_FILE.exists():
        return 0
    try:
        old = json.loads(MANIFEST_FILE.read_text(encoding="utf-8"))
        if old.get("total_osm_features") is not None:
            return int(old["total_osm_features"])
        if old.get("total_features") is not None:
            return int(old["total_features"])
        return sum(int(v.get("n", 0)) for v in (old.get("cities") or {}).values())
    except Exception:
        return 0

def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    cities = load_targets()
    unique_elements: dict[tuple[str, str], dict] = {}

    chunks = [cities[i:i + CHUNK_SIZE] for i in range(0, len(cities), CHUNK_SIZE)]
    print(f"Refreshing {len(cities)} city regions in {len(chunks)} Overpass batches...")
    for i, chunk in enumerate(chunks):
        for element in fetch_chunk(chunk, i):
            object_type = str(element.get("type") or "")
            object_id = str(element.get("id") or "")
            if object_type and object_id:
                unique_elements[(object_type, object_id)] = element
        if i < len(chunks) - 1:
            time.sleep(4)

    by_city: dict[str, list[dict]] = {city["slug"]: [] for city in cities}
    for (object_type, object_id), element in unique_elements.items():
        coords = coords_for(element)
        if coords is None:
            continue
        lat, lon = coords
        if not (-85 <= lat <= 85 and -180 <= lon <= 180):
            continue
        city = locate_city(lat, lon, cities)
        if city is None:
            continue
        tags = element.get("tags") or {}
        if tags.get("amenity") != "charging_station":
            continue
        props = keep_tags(tags)
        props.update({
            "osm_type": object_type,
            "osm_id": object_id,
            "source": "OpenStreetMap",
        })
        by_city[city["slug"]].append({
            "type": "Feature",
            "id": f"{object_type}/{object_id}",
            "geometry": {
                "type": "Point",
                "coordinates": [round(lon, 6), round(lat, 6)],
            },
            "properties": props,
        })

    # Preserve last-good snapshots for failed or implausibly small city responses.
    old_manifest = {}
    try:
        old_manifest = json.loads(MANIFEST_FILE.read_text(encoding="utf-8"))
    except Exception:
        old_manifest = {}
    old_city_manifest = old_manifest.get("cities") or {}
    stale_cities: dict[str, str] = {}
    successful_cities: set[str] = set()
    for city in cities:
        slug = city["slug"]
        old_file = DATA_DIR / f"{slug}.json"
        old_features = []
        if old_file.exists():
            try:
                old_features = json.loads(old_file.read_text(encoding="utf-8")).get("features") or []
            except Exception:
                old_features = []
        fresh_features = by_city[slug]
        old_count = len(old_features)
        if old_count >= 10:
            city_safety_floor = max(3, int(old_count * MIN_PREVIOUS_RATIO))
        else:
            # Small city layers must not reject a legitimate increase merely
            # because the old absolute floor of 3 exceeded their prior count.
            city_safety_floor = max(1, math.ceil(old_count * 0.5))
        too_small = bool(old_features) and len(fresh_features) < city_safety_floor
        if slug in FAILED_CITIES or too_small:
            if old_features:
                by_city[slug] = old_features
                stale_cities[slug] = "overpass_failed" if slug in FAILED_CITIES else "below_city_safety_floor"
                print(f"PRESERVED {slug}: {len(old_features)} last-good points ({stale_cities[slug]}).")
            elif slug in FAILED_CITIES:
                stale_cities[slug] = "overpass_failed_no_previous_data"
                print(f"NO DATA for {slug}: refresh failed and no previous snapshot exists.")
        else:
            successful_cities.add(slug)

    if not successful_cities:
        print("SAFETY STOP: no city refreshed successfully; leaving all data and manifest untouched.")
        sys.exit(1)

    total = sum(len(items) for items in by_city.values())
    old_total = previous_total()
    required_total = max(MIN_TOTAL, int(old_total * MIN_PREVIOUS_RATIO)) if old_total else MIN_TOTAL
    print(f"Unique mapped charging stations: {total}; previous: {old_total}; safety floor: {required_total}")
    if total < required_total:
        print("SAFETY STOP: refresh is too small; existing data files are left untouched.")
        sys.exit(1)

    generated = date.today().isoformat()
    generated_at = datetime.now(timezone.utc).isoformat()
    manifest_cities = {}
    for city in cities:
        slug = city["slug"]
        features = by_city[slug]
        stats = feature_stats(features)
        city_payload = {
            "type": "FeatureCollection",
            "name": city["name"],
            "features": features,
        }
        (DATA_DIR / f"{slug}.json").write_text(
            json.dumps(city_payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        previous_city = old_city_manifest.get(slug) or {}
        is_stale = slug in stale_cities
        manifest_cities[slug] = {
            "name": city["name"],
            "state": city["state"],
            "country": city["country"],
            "country_slug": city["country_slug"],
            "country_code": city["country_code"],
            "lat": city["lat"],
            "lon": city["lon"],
            "radius": city["radius"],
            "n": len(features),
            "stats": stats,
            "refresh_status": "stale_last_good" if is_stale else "fresh",
            "last_successful_refresh": (
                previous_city.get("last_successful_refresh")
                or old_manifest.get("generated_at")
                or old_manifest.get("generated")
            ) if is_stale else generated_at,
        }
        if is_stale:
            manifest_cities[slug]["stale_reason"] = stale_cities[slug]
        print(f"{slug}: {len(features)} points")

    manifest = {
        "version": 2,
        "generated": generated,
        "generated_at": generated_at,
        "refresh_status": "partial" if stale_cities else "complete",
        "stale_city_count": len(stale_cities),
        "stale_cities": stale_cities,
        "source": "OpenStreetMap",
        "license": "ODbL-1.0",
        "target_city_count": len(cities),
        "country_count": len({city["country_slug"] for city in cities}),
        "countries": sorted({city["country"] for city in cities}),
        "city_count_with_points": sum(1 for v in manifest_cities.values() if v["n"] > 0),
        "total_features": total,
        "data_note": "Directory snapshot, not live charger availability. Missing tags mean unknown, not no.",
        "cities": manifest_cities,
    }
    MANIFEST_FILE.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(
        f"REFRESH COMPLETE: {total} OSM features across "
        f"{manifest['city_count_with_points']}/{len(cities)} target cities."
    )

if __name__ == "__main__":
    main()
