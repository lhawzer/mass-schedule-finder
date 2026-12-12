// Live lookup of Catholic churches from OpenStreetMap (Overpass API) and
// address search (Nominatim). Both are free and need no API key.
// Please respect their usage policies: https://operations.osmfoundation.org/policies/

import { distanceKm } from "./geo.js";

// Public Overpass servers, tried in order. Any of them can be down, overloaded
// or refuse a client, so a failure on one moves on to the next.
export const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";

/** Builds the Overpass QL query for Catholic places of worship around a point. */
export function buildOverpassQuery({ lat, lng }, radiusMeters) {
  const around = `(around:${Math.round(radiusMeters)},${lat},${lng})`;
  return `[out:json][timeout:25];
(
  nwr["amenity"="place_of_worship"]["religion"="christian"]["denomination"~"catholic",i]${around};
);
out center tags;`;
}

/** Converts an Overpass element into the app's church shape. */
export function fromOverpassElement(el) {
  const t = el.tags || {};
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
  const address = [street, t["addr:city"], t["addr:postcode"]].filter(Boolean).join(", ");
  return {
    id: `osm-${el.type}-${el.id}`,
    name: t.name || "Catholic church (unnamed)",
    address,
    lat,
    lng,
    phone: t.phone || t["contact:phone"] || "",
    website: t.website || t["contact:website"] || "",
    // OSM sometimes has free-text service times; shown as-is, not parsed.
    serviceTimesText: t.service_times || "",
    masses: [],
    source: "osm",
  };
}

/** Parses an Overpass reply. Throws when the server answered with an error instead of data. */
export function parseOverpassResponse(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("Overpass returned a non-JSON reply (usually a server error page)");
  }
  if (!Array.isArray(json.elements)) throw new Error(json.error || json.remark || "Overpass reply has no data");
  return json.elements.map(fromOverpassElement).filter((c) => c.lat != null && c.lng != null);
}

export async function fetchNearbyFromOsm(origin, radiusKm, { signal, urls = OVERPASS_URLS } = {}) {
  const body = new URLSearchParams({ data: buildOverpassQuery(origin, radiusKm * 1000) });
  const errors = [];
  for (const url of urls) {
    try {
      const res = await fetch(url, { method: "POST", body, signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseOverpassResponse(await res.text());
    } catch (err) {
      if (err.name === "AbortError") throw err;
      errors.push(`${new URL(url).host}: ${err.message}`);
    }
  }
  throw new Error(`OpenStreetMap lookup failed on every server. ${errors.join("; ")}`);
}

/**
 * Merges seeded churches with OSM results. An OSM church within `thresholdKm`
 * of a seeded one is treated as the same building and dropped (seeded data
 * has the Mass schedule, so it wins).
 */
export function mergeChurches(seeded, osm, thresholdKm = 0.1) {
  const extra = osm.filter((o) => !seeded.some((s) => distanceKm(s, o) < thresholdKm));
  return [...seeded, ...extra];
}

/** Address / place search. Returns { lat, lng, label } or null. */
export async function geocode(query, { signal } = {}) {
  const url = `${NOMINATIM_URL}?${new URLSearchParams({ q: query, format: "json", limit: "1" })}`;
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal });
  if (!res.ok) throw new Error(`Address search failed (${res.status})`);
  const [hit] = await res.json();
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon), label: hit.display_name } : null;
}
