// Live lookup of Catholic churches from OpenStreetMap (Overpass API) and
// address search (Nominatim). Both are free and need no API key.
// Please respect their usage policies: https://operations.osmfoundation.org/policies/

import { distanceKm } from "./geo.js";

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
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

export async function fetchNearbyFromOsm(origin, radiusKm, { signal } = {}) {
  const res = await fetch(OVERPASS_URL, {
    method: "POST",
    body: new URLSearchParams({ data: buildOverpassQuery(origin, radiusKm * 1000) }),
    signal,
  });
  if (!res.ok) throw new Error(`OpenStreetMap lookup failed (${res.status})`);
  const json = await res.json();
  return json.elements.map(fromOverpassElement).filter((c) => c.lat != null && c.lng != null);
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
