import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  distanceKm,
  nearestChurches,
  formatDistance,
  formatTime,
  nextMass,
  describeNextMass,
  filterByMass,
  scheduleByDay,
  googleMapsViewUrl,
  googleMapsDirectionsUrl,
} from "../js/geo.js";
import { mergeChurches, fromOverpassElement, buildOverpassQuery } from "../js/osm.js";

const church = {
  id: "c1",
  name: "St. Test",
  address: "1 Main St, Town",
  lat: 14.5915,
  lng: 120.9734,
  masses: [
    { days: ["Sunday"], time: "08:00", language: "English" },
    { days: ["Sunday"], time: "18:00", language: "Filipino" },
    { days: ["Wednesday"], time: "12:10", language: "English" },
  ],
};

test("distanceKm matches a known distance (Manila Cathedral to Quiapo ≈ 1.4 km)", () => {
  const d = distanceKm({ lat: 14.5915, lng: 120.9734 }, { lat: 14.5988, lng: 120.9838 });
  assert.ok(d > 1.2 && d < 1.6, `got ${d}`);
  assert.equal(distanceKm(church, church), 0);
});

test("nearestChurches sorts by distance and honours radius and limit", () => {
  const origin = { lat: 0, lng: 0 };
  const list = [
    { id: "far", lat: 0, lng: 1 },
    { id: "near", lat: 0, lng: 0.01 },
    { id: "mid", lat: 0, lng: 0.1 },
  ];
  assert.deepEqual(nearestChurches(list, origin).map((c) => c.id), ["near", "mid", "far"]);
  assert.deepEqual(nearestChurches(list, origin, { radiusKm: 20 }).map((c) => c.id), ["near", "mid"]);
  assert.deepEqual(nearestChurches(list, origin, { limit: 1 }).map((c) => c.id), ["near"]);
});

test("formatDistance and formatTime", () => {
  assert.equal(formatDistance(0.25), "250 m");
  assert.equal(formatDistance(3.456), "3.5 km");
  assert.equal(formatDistance(1.609344, "mi"), "1.0 mi");
  assert.equal(formatTime("00:05"), "12:05 AM");
  assert.equal(formatTime("12:00"), "12:00 PM");
  assert.equal(formatTime("18:30"), "6:30 PM");
});

test("nextMass finds the next Mass today, later this week, or wraps around", () => {
  // 2026-12-13 is a Sunday.
  const sunMorning = new Date(2026, 11, 13, 7, 0);
  assert.deepEqual(
    { day: nextMass(church, sunMorning).day, time: nextMass(church, sunMorning).time },
    { day: "Sunday", time: "08:00" }
  );
  const sunNight = new Date(2026, 11, 13, 19, 0);
  const n = nextMass(church, sunNight);
  assert.equal(n.day, "Wednesday");
  assert.equal(n.daysAhead, 3);
  assert.equal(describeNextMass(n), "Wednesday at 12:10 PM (English)");

  const thursday = new Date(2026, 11, 17, 9, 0);
  assert.equal(nextMass(church, thursday).day, "Sunday");
  assert.equal(describeNextMass(nextMass(church, new Date(2026, 11, 12, 20, 0))), "Tomorrow at 8:00 AM (English)");
  assert.equal(nextMass({ masses: [] }), null);
});

test("filterByMass and scheduleByDay", () => {
  const other = { id: "c2", masses: [{ days: ["Monday"], time: "07:00", language: "Spanish" }] };
  assert.deepEqual(filterByMass([church, other], { day: "Sunday" }).map((c) => c.id), ["c1"]);
  assert.deepEqual(filterByMass([church, other], { language: "Spanish" }).map((c) => c.id), ["c2"]);
  assert.deepEqual(filterByMass([church, other], { day: "Monday", language: "English" }), []);
  assert.equal(filterByMass([church, other]).length, 2);
  assert.deepEqual(scheduleByDay(church).map((d) => d.day), ["Sunday", "Wednesday"]);
});

test("Google Maps URLs", () => {
  assert.equal(
    googleMapsViewUrl(church),
    "https://www.google.com/maps/search/?api=1&query=St.%20Test%2C%201%20Main%20St%2C%20Town"
  );
  assert.equal(
    googleMapsDirectionsUrl(church, { lat: 14.6, lng: 121 }),
    "https://www.google.com/maps/dir/?api=1&destination=14.5915%2C120.9734&travelmode=driving&origin=14.6%2C121"
  );
  assert.ok(!googleMapsDirectionsUrl(church, null).includes("origin"));
});

test("OSM helpers: element mapping, query and merge de-duplication", () => {
  const el = {
    type: "way", id: 42, center: { lat: 14.5916, lon: 120.9735 },
    tags: { name: "Dup Church", "addr:street": "Cabildo St", "addr:city": "Manila", service_times: "Su 08:00" },
  };
  const mapped = fromOverpassElement(el);
  assert.equal(mapped.id, "osm-way-42");
  assert.equal(mapped.address, "Cabildo St, Manila");
  assert.equal(mapped.serviceTimesText, "Su 08:00");
  const far = { ...mapped, id: "osm-far", lat: 14.7, lng: 121.1 };
  assert.deepEqual(mergeChurches([church], [mapped, far]).map((c) => c.id), ["c1", "osm-far"]);
  assert.match(buildOverpassQuery({ lat: 1, lng: 2 }, 5000), /around:5000,1,2/);
});

test("seed data is well formed", () => {
  const { churches } = JSON.parse(readFileSync(new URL("../data/churches.json", import.meta.url)));
  const ids = new Set();
  for (const c of churches) {
    assert.ok(c.id && !ids.has(c.id), `duplicate or missing id: ${c.id}`);
    ids.add(c.id);
    assert.ok(c.name, `${c.id} needs a name`);
    assert.ok(Math.abs(c.lat) <= 90 && Math.abs(c.lng) <= 180, `${c.id} bad coordinates`);
    for (const m of c.masses) {
      assert.match(m.time, /^([01]\d|2[0-3]):[0-5]\d$/, `${c.id} bad time ${m.time}`);
      assert.ok(m.days.length > 0, `${c.id} Mass without days`);
    }
  }
});

test("describeNextMass includes the note", () => {
  const c = { masses: [{ days: ["Friday"], time: "18:00", note: "First Friday only" }] };
  const thursday = new Date(2026, 11, 17, 9, 0);
  assert.equal(describeNextMass(nextMass(c, thursday)), "Tomorrow at 6:00 PM (First Friday only)");
});

test("sourced schedules carry a source URL", () => {
  const { churches } = JSON.parse(readFileSync(new URL("../data/churches.json", import.meta.url)));
  for (const c of churches.filter((c) => c.scheduleSource)) {
    assert.match(c.scheduleSource.url, /^https:\/\//, `${c.id} source url`);
    assert.ok(c.scheduleSource.name && c.scheduleSource.retrieved, `${c.id} source fields`);
  }
  assert.ok(churches.filter((c) => c.id.startsWith("cdo-")).length >= 30);
});

test("Overpass replies: data, error JSON, HTML error page, and server fallback", async () => {
  const { parseOverpassResponse, fetchNearbyFromOsm } = await import("../js/osm.js");
  assert.equal(parseOverpassResponse('{"elements":[{"type":"node","id":1,"lat":1,"lon":2,"tags":{}}]}').length, 1);
  assert.throws(() => parseOverpassResponse('{"error":"banned"}'), /banned/);
  assert.throws(() => parseOverpassResponse("<?xml version='1.0'?><html>runtime error</html>"), /non-JSON/);

  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (url.includes("bad")) return new Response('{"error":"banned"}', { status: 200 });
    return new Response('{"elements":[{"type":"node","id":7,"lat":8.48,"lon":124.64,"tags":{"name":"X"}}]}');
  };
  try {
    const got = await fetchNearbyFromOsm({ lat: 8.48, lng: 124.64 }, 5, { urls: ["https://bad.example/api", "https://good.example/api"] });
    assert.deepEqual(got.map((c) => c.name), ["X"]);
    assert.equal(calls.length, 2);
    globalThis.fetch = async () => new Response("<html>oops</html>");
    await assert.rejects(fetchNearbyFromOsm({ lat: 0, lng: 0 }, 1, { urls: ["https://a.example/x"] }), /every server/);
  } finally {
    globalThis.fetch = realFetch;
  }
});
