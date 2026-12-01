#!/usr/bin/env python3
"""Merge only super-admin-approved community EV reports into city GeoJSON layers."""
from __future__ import annotations
import json, math, sys, urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/"data"
URL="https://timnrnmmmmuqmcnuaend.supabase.co/functions/v1/ev-approved-chargers"
AGENT="SKM-EV-Charger-Map/2.0 (approved community dataset refresh)"
targets=json.loads((DATA/"city-targets.json").read_text(encoding="utf-8"))["cities"]
target_by_slug={c["slug"]:c for c in targets}

def haversine_m(a,b):
    lat1,lon1=a;lat2,lon2=b
    rad=math.pi/180
    dlat=(lat2-lat1)*rad;dlon=(lon2-lon1)*rad
    x=math.sin(dlat/2)**2+math.cos(lat1*rad)*math.cos(lat2*rad)*math.sin(dlon/2)**2
    return 6371000*2*math.atan2(math.sqrt(x),math.sqrt(1-x))

def city_for(lat,lon):
    ranked=[]
    for c in targets:
        r=float(c["radius"])
        if abs(lat-float(c["lat"]))<=r and abs(lon-float(c["lon"]))<=r:
            ranked.append((haversine_m((lat,lon),(float(c["lat"]),float(c["lon"]))),c))
    return min(ranked,key=lambda x:x[0])[1] if ranked else None

def fetch():
    req=urllib.request.Request(URL,headers={"User-Agent":AGENT,"Accept":"application/geo+json"})
    with urllib.request.urlopen(req,timeout=35) as response:
        payload=json.loads(response.read().decode("utf-8"))
    if payload.get("type")!="FeatureCollection" or not isinstance(payload.get("features"),list):
        raise RuntimeError("Approved community feed did not return a FeatureCollection")
    return payload.get("features",[]),payload.get("generated_at")

try:
    approved,generated_at=fetch()
except Exception as exc:
    print("WARN: approved community feed unavailable; keep OSM-only layers: "+str(exc)[:180])
    sys.exit(0)

existing={}
for city in targets:
    file=DATA/(city["slug"]+".json")
    payload=json.loads(file.read_text(encoding="utf-8")) if file.exists() else {"type":"FeatureCollection","features":[]}
    existing[city["slug"]]=payload.get("features",[])

added=0;duplicates=0;outside=0;by_city={}
for feature in approved:
    geom=feature.get("geometry") or {}
    coords=geom.get("coordinates") or []
    if len(coords)<2:continue
    try:lon,lat=float(coords[0]),float(coords[1])
    except (TypeError,ValueError):continue
    if not (6<=lat<=38 and 68<=lon<=98):continue
    props=feature.get("properties") or {}
    slug=str(props.get("city_slug") or "")
    city=target_by_slug.get(slug)
    if city is not None:
        r=float(city["radius"])
        if abs(lat-float(city["lat"]))>r or abs(lon-float(city["lon"]))>r:
            city=None
    if city is None:
        city=city_for(lat,lon)
    if city is None:
        outside+=1;continue
    features=existing[city["slug"]]
    duplicate=False
    for old in features:
        og=old.get("geometry") or {}
        oc=og.get("coordinates") or []
        if len(oc)>=2:
            try:
                if haversine_m((lat,lon),(float(oc[1]),float(oc[0])))<35:
                    duplicate=True;break
            except (TypeError,ValueError):pass
    if duplicate:
        duplicates+=1;continue
    reported = set(str(x).upper() for x in (props.get("socket:reported") or "").split(",") if x.strip())
    socket_tags = {}
    if "CCS2" in reported: socket_tags["socket:type2_combo"] = "yes"
    if "TYPE 2" in reported or "TYPE2" in reported: socket_tags["socket:type2"] = "yes"
    if "CHADEMO" in reported: socket_tags["socket:chademo"] = "yes"
    if "GB/T DC" in reported or "GBT DC" in reported: socket_tags["socket:gbt_dc"] = "yes"
    if "GB/T AC" in reported or "GBT AC" in reported: socket_tags["socket:gbt_ac"] = "yes"
    clean={
        "type":"Feature",
        "id":"community/"+str(feature.get("id") or props.get("community_report_id") or added),
        "geometry":{"type":"Point","coordinates":[round(lon,6),round(lat,6)]},
        "properties":{
            "name":props.get("name") or "Community-reported EV charging location",
            "operator":props.get("operator"),
            "addr:full":props.get("addr:full"),
            "socket:reported":props.get("socket:reported"),
            **socket_tags,
            "maxpower":props.get("maxpower"),
            "opening_hours":props.get("opening_hours"),
            "access":props.get("access"),
            "digipin":props.get("digipin"),
            "source":"Community report, reviewed",
            "source_type":"community_approved",
            "verification_status":"approved",
            "community_report_id":props.get("community_report_id"),
            "reviewed_at":props.get("reviewed_at")
        }
    }
    features.append(clean);added+=1
    by_city[city["slug"]]=by_city.get(city["slug"],0)+1

total=0;covered=0
for city in targets:
    features=existing[city["slug"]]
    total+=len(features)
    if features:covered+=1
    (DATA/(city["slug"]+".json")).write_text(
        json.dumps({"type":"FeatureCollection","name":city["name"],"features":features},ensure_ascii=False,separators=(",",":")),
        encoding="utf-8"
    )

manifest_file=DATA/"manifest.json"
manifest=json.loads(manifest_file.read_text(encoding="utf-8"))
manifest["total_osm_features"]=int(manifest.get("total_features",0))
manifest["total_approved_community_reports"]=added
manifest["approved_community_feed_generated_at"]=generated_at
manifest["total_features"]=total
manifest["city_count_with_points"]=covered
manifest["target_city_count"]=len(targets)
city_stats=manifest.setdefault("cities",{})
for city in targets:
    slug=city["slug"]
    layer=existing[slug]
    record=city_stats.setdefault(slug,{"name":city["name"],"state":city["state"]})
    record["n"]=len(layer)
    record["approved_community_reports"]=by_city.get(slug,0)
    props=[f.get("properties") or {} for f in layer]
    record["stats"]={
        "named":sum(1 for p in props if p.get("name")),
        "operator_tagged":sum(1 for p in props if p.get("operator") or p.get("brand")),
        "connector_tagged":sum(1 for p in props if any(k.startswith("socket:") and v not in ("no","0") for k,v in p.items())),
        "power_tagged":sum(1 for p in props if p.get("maxpower") or p.get("max_power") or p.get("output:power") or p.get("charging_station:output")),
        "opening_hours_tagged":sum(1 for p in props if p.get("opening_hours"))
    }
manifest_file.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(json.dumps({"approvedFetched":len(approved),"added":added,"duplicatesSkipped":duplicates,"outsideTargets":outside,"totalFeatures":total,"citiesWithPoints":covered,"byCity":by_city}))
