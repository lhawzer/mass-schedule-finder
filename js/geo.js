// Pure helpers: distance, sorting, schedule logic and Google Maps links.
// No DOM access here, so everything can be unit tested with `node --test`.

const EARTH_RADIUS_KM = 6371;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const toRad = (deg) => (deg * Math.PI) / 180;

/** Great-circle distance in kilometres between two {lat, lng} points. */
export function distanceKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Returns churches with a `distanceKm` field, nearest first, optionally within a radius. */
export function nearestChurches(churches, origin, { radiusKm = Infinity, limit = Infinity } = {}) {
  return churches
    .map((c) => ({ ...c, distanceKm: distanceKm(origin, c) }))
    .filter((c) => c.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

export function formatDistance(km, unit = "km") {
  if (unit === "mi") {
    const mi = km * 0.621371;
    return mi < 0.1 ? `${Math.round(mi * 5280)} ft` : `${mi.toFixed(1)} mi`;
  }
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

/** "HH:MM" -> minutes after midnight. */
export function toMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** "18:30" -> "6:30 PM" */
export function formatTime(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Masses on a given weekday name, sorted by time. */
export function massesOnDay(church, dayName) {
  return (church.masses || [])
    .filter((m) => m.days.includes(dayName))
    .sort((a, b) => toMinutes(a.time) - toMinutes(b.time));
}

/**
 * Next Mass at or after `now` (searches up to 7 days ahead).
 * Returns { day, time, language, daysAhead } or null when no schedule is known.
 */
export function nextMass(church, now = new Date()) {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  for (let offset = 0; offset < 7; offset++) {
    const dayName = DAYS[(now.getDay() + offset) % 7];
    const upcoming = massesOnDay(church, dayName).find(
      (m) => offset > 0 || toMinutes(m.time) >= nowMinutes
    );
    if (upcoming) return { ...upcoming, day: dayName, daysAhead: offset };
  }
  return null;
}

export function describeNextMass(next) {
  if (!next) return "Schedule not available";
  const when = next.daysAhead === 0 ? "Today" : next.daysAhead === 1 ? "Tomorrow" : next.day;
  const extras = [next.language, next.note].filter(Boolean).join(", ");
  return `${when} at ${formatTime(next.time)}${extras ? ` (${extras})` : ""}`;
}

/** Group a church's masses by day for display: [{ day, masses: [...] }] in Sunday..Saturday order. */
export function scheduleByDay(church) {
  return DAYS.map((day) => ({ day, masses: massesOnDay(church, day) })).filter(
    (d) => d.masses.length > 0
  );
}

/** All languages used in a list of churches, for the filter dropdown. */
export function languagesOf(churches) {
  const set = new Set();
  churches.forEach((c) => (c.masses || []).forEach((m) => m.language && set.add(m.language)));
  return [...set].sort();
}

/** Keep churches that have at least one Mass matching the filters. Empty filter = keep all. */
export function filterByMass(churches, { day = "", language = "" } = {}) {
  if (!day && !language) return churches;
  return churches.filter((c) =>
    (c.masses || []).some(
      (m) => (!day || m.days.includes(day)) && (!language || m.language === language)
    )
  );
}

// --- Google Maps URLs (https://developers.google.com/maps/documentation/urls) ---
// These need no API key and open the Google Maps app on phones.

export function googleMapsViewUrl(church) {
  const query = church.address ? `${church.name}, ${church.address}` : `${church.lat},${church.lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function googleMapsDirectionsUrl(church, origin, travelmode = "driving") {
  const params = new URLSearchParams({
    api: "1",
    destination: `${church.lat},${church.lng}`,
    travelmode,
  });
  if (origin) params.set("origin", `${origin.lat},${origin.lng}`);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export { DAYS };
