import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const TABLE = "ev_station_observations";
const FRESHNESS_HOURS: Record<string, number> = {
  charger_status: 2, availability: 1, access: 24, cleanliness: 24,
  soap: 24, drinking_water: 24, restroom: 24, lighting: 72, security: 72,
};
const ALLOWED: Record<string, string[]> = {
  charger_status: ["working", "not_working", "partially_working"],
  availability: ["available", "occupied", "queue"],
  access: ["open", "restricted", "closed"],
  cleanliness: ["clean", "average", "dirty"],
  soap: ["available", "unavailable"],
  drinking_water: ["available", "unavailable"],
  restroom: ["available", "unavailable"],
  lighting: ["good", "poor"],
  security: ["feels_safe", "concern"],
};
const db = SUPABASE_URL && SERVICE_KEY
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

function allowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  try {
    const u = new URL(origin);
    return u.protocol === "https:" &&
      (u.hostname === "evchargersnearme.pages.dev" ||
       /^[a-z0-9-]+\.evchargersnearme\.pages\.dev$/i.test(u.hostname));
  } catch { return false; }
}
function headers(origin: string | null): HeadersInit {
  return {
    "Access-Control-Allow-Origin": origin || "https://evchargersnearme.pages.dev",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
}
function response(origin: string | null, payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: headers(origin) });
}
function validPlaceKey(value: unknown): value is string {
  return typeof value === "string" &&
    (/^(node|way|relation)\/[1-9][0-9]{0,19}$/.test(value) ||
     /^community\/[0-9a-fA-F-]{36}$/.test(value));
}
async function keyedHash(value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(SERVICE_KEY),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(sig)).map(x => x.toString(16).padStart(2, "0")).join("");
}
async function reporterHash(ip: string, clientId: string): Promise<string> {
  return keyedHash("contributor|" + ip + "|" + clientId + "|" + new Date().toISOString().slice(0, 10));
}
async function ipRateHash(ip: string): Promise<string> {
  return keyedHash("network|" + ip + "|" + new Date().toISOString().slice(0, 10));
}
function getClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip") || "";
  const forwarded = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  const ip = cf || forwarded || req.headers.get("x-real-ip") || "";
  if (!ip || ip.length > 100 || /[\r\n]/.test(ip)) return "";
  return ip;
}
function validAttributeValue(attribute: unknown, value: unknown): boolean {
  return typeof attribute === "string" && typeof value === "string" &&
    (ALLOWED[attribute] || []).includes(value);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (!allowedOrigin(origin)) return response(null, { error: "Origin not allowed" }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers: headers(origin) });
  if (req.method !== "GET" && req.method !== "POST") return response(origin, { error: "Method not allowed" }, 405);
  if (!db) return response(origin, { error: "Observation service is not configured" }, 503);

  try {
    if (req.method === "GET") {
      const placeKey = new URL(req.url).searchParams.get("place_key");
      if (!validPlaceKey(placeKey)) return response(origin, { error: "A valid place_key is required" }, 400);
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await db.from(TABLE).select("place_name,city_slug,attribute,value,created_at")
        .eq("place_key", placeKey).gte("created_at", since)
        .order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      const rows = data || [];
      const attributes: Record<string, unknown> = {};
      for (const [attribute, freshnessHours] of Object.entries(FRESHNESS_HOURS)) {
        const matches = rows.filter(r => r.attribute === attribute);
        if (!matches.length) continue;
        const latest = matches[0];
        const counts: Record<string, number> = {};
        for (const row of matches) counts[row.value] = (counts[row.value] || 0) + 1;
        const ageMs = Math.max(0, Date.now() - new Date(latest.created_at).getTime());
        attributes[attribute] = {
          reports_30d: matches.length, latest_value: latest.value, values: counts,
          last_reported_at: latest.created_at,
          fresh: ageMs <= freshnessHours * 60 * 60 * 1000,
          freshness_hours: freshnessHours,
        };
      }
      return response(origin, {
        place_key: placeKey, place_name: rows[0]?.place_name || null,
        city_slug: rows[0]?.city_slug || null, total_reports_30d: rows.length,
        last_reported_at: rows[0]?.created_at || null, attributes,
        interpretation: "Community observations only. Not operator-confirmed or officially verified.",
      });
    }

    const contentLength = Number(req.headers.get("content-length") || "0");
    if (contentLength > 2048) return response(origin, { error: "Request is too large" }, 413);
    const rawBody = await req.text();
    if (rawBody.length > 2048) return response(origin, { error: "Request is too large" }, 413);
    let body: Record<string, unknown> | null = null;
    try { body = JSON.parse(rawBody); } catch { body = null; }
    if (!body || typeof body !== "object" || Array.isArray(body)) return response(origin, { error: "Invalid JSON body" }, 400);
    const placeKey = body.place_key;
    const placeName = typeof body.place_name === "string" ? body.place_name.trim() : "";
    const citySlug = typeof body.city_slug === "string" ? body.city_slug : null;
    const attribute = body.attribute, value = body.value;
    const clientId = typeof body.client_id === "string" ? body.client_id : "";
    if (!validPlaceKey(placeKey)) return response(origin, { error: "Invalid place_key" }, 400);
    if (placeName.length < 2 || placeName.length > 120) return response(origin, { error: "Invalid place name" }, 400);
    if (citySlug !== null && !/^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/.test(citySlug)) return response(origin, { error: "Invalid city slug" }, 400);
    if (!validAttributeValue(attribute, value)) return response(origin, { error: "Invalid observation value" }, 400);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clientId)) {
      return response(origin, { error: "A valid anonymous client ID is required" }, 400);
    }
    const ip = getClientIp(req);
    if (!ip) return response(origin, { error: "Could not establish a privacy-safe rate-limit key. Try again later." }, 400);
    const hash = await reporterHash(ip, clientId);
    const networkHash = await ipRateHash(ip);
    const sinceHour = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count: contributorCount, error: contributorError } = await db.from(TABLE)
      .select("id", { count: "exact", head: true })
      .eq("reporter_hash", hash).gte("created_at", sinceHour);
    if (contributorError) throw contributorError;
    if ((contributorCount || 0) >= 15) return response(origin, { error: "Your contribution rate limit has been reached. Please try again later." }, 429);
    const { count: networkCount, error: networkError } = await db.from(TABLE)
      .select("id", { count: "exact", head: true })
      .eq("rate_limit_hash", networkHash).gte("created_at", sinceHour);
    if (networkError) throw networkError;
    if ((networkCount || 0) >= 60) return response(origin, { error: "This network has sent many updates recently. Please try again later." }, 429);

    const { data, error } = await db.from(TABLE).insert({
      place_key: placeKey, place_name: placeName, city_slug: citySlug,
      attribute, value, reporter_hash: hash, rate_limit_hash: networkHash,
    }).select("id,created_at").single();
    if (error) {
      if (error.code === "23505") return response(origin, { error: "You have already updated this place and detail today." }, 409);
      throw error;
    }
    return response(origin, { accepted: true, id: data.id, created_at: data.created_at,
      message: "Community update received. It is shown as a recent observation, not an official verification." }, 201);
  } catch (_error) {
    return response(origin, { error: "Observation service is temporarily unavailable." }, 503);
  }
});
