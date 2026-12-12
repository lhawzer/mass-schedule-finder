# Mass Schedule Finder

A small web app that finds the nearest Catholic churches, shows their Mass times, puts them on a map, and opens Google Maps for directions.

## Features

- **Find churches near you** with the browser's location, or search for a city, address or ZIP code.
- **Nearest first**: churches are listed by distance, with a radius picker (2 to 50 km).
- **Mass schedule**: each church shows its *next Mass* (today, tomorrow, or later this week) and its full weekly schedule. You can filter by day and language.
- **Map**: every result is pinned on an OpenStreetMap map. Clicking a card zooms to its pin, and clicking a pin highlights its card.
- **Google Maps**: "View in Google Maps" opens the church, and "Directions" opens turn-by-turn directions from your location (the Google Maps app opens on phones).
- **Live church lookup**: churches that aren't in the seed data are pulled from OpenStreetMap, so the map works anywhere. Those have no structured Mass times; any `service_times` text OpenStreetMap has is shown as-is.
- Deep links: `?lat=8.4822&lng=124.6472` or `?q=Cagayan de Oro`.

## Getting started

Requires Node.js 22 or newer (only for the dev server and tests; the app itself is plain HTML, CSS and JavaScript with no build step).

```bash
npm start          # serves the app at http://localhost:8080
npm test           # runs the unit tests
```

There are no dependencies to install. Leaflet is loaded from the unpkg CDN with subresource integrity hashes.

Browsers only allow location access on `https://` or `http://localhost`, so test on localhost or a deployed HTTPS site.

## API keys

**None are needed.** Everything used is free and keyless:

| Service | Used for | Key? |
| --- | --- | --- |
| [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) | "View in Google Maps" and "Directions" links | No |
| [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/) + [Leaflet](https://leafletjs.com) | The map | No |
| [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) | Finding Catholic churches near a point | No |
| [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) | Address and city search | No |

The app tries three public Overpass servers in turn, because any of them can be down or refuse a client (overpass-api.de bans clients it judges to be heavy users). If all fail, the app still shows the saved churches.

The public OpenStreetMap services have fair-use limits (for example, Nominatim allows about 1 request per second and forbids heavy use). They are fine for development and a small site. For real traffic, switch to a commercial tile or geocoding provider (MapTiler, Stadia, Mapbox, or the Google Maps JavaScript and Places APIs). Those **do** need an API key, which should be restricted to your domain in the provider's console.

## Church data

Seed data lives in [`data/churches.json`](data/churches.json):

```json
{
  "id": "manila-cathedral",
  "name": "Manila Metropolitan Cathedral-Basilica",
  "address": "Cabildo St, Intramuros, Manila, Philippines",
  "lat": 14.5915,
  "lng": 120.9734,
  "phone": "",
  "website": "",
  "masses": [
    { "days": ["Sunday"], "time": "08:00", "language": "English" },
    { "days": ["Saturday"], "time": "17:30", "language": "English", "note": "Vigil" }
  ]
}
```

- `time` is 24-hour `HH:MM`, in the church's local time.
- `days` uses English day names, `Sunday` to `Saturday`.
- `language` and `note` are optional.
- `scheduleSource` (optional) records where a schedule came from: `{ "name", "url", "retrieved" }`. The app shows it as a link under the schedule.

### What's in the seed file

- **Cagayan de Oro City (30 churches)**: schedules and map pins were copied from [Mass Schedules Philippines](https://www.mass-schedules.com/catholic-churches/1716/cagayan-de-oro-city.html) on 2026-12-13. 19 of the 30 have a schedule there; the other 11 are listed with no times. That site says its data may be out of date and that it isn't connected to the churches, so confirm times with each parish. Ask the site owner before publishing their data in a public app.
- **Other cities (15 churches: Metro Manila, US, London, Sydney)**: ⚠️ **sample data**. The churches are real but coordinates are approximate and the Mass times are illustrative placeholders. These entries have no `scheduleSource`, and the app labels them "Sample schedule".

`npm test` validates the seed file (unique ids, valid coordinates, `HH:MM` times).

## Project layout

```
index.html          page shell
css/styles.css      styles (responsive: map on top on phones)
js/app.js           UI, map, geolocation, wiring
js/geo.js           pure logic: distance, sorting, next Mass, filters, Google Maps URLs
js/osm.js           OpenStreetMap lookups (Overpass, Nominatim) and merging
data/churches.json  seed churches and Mass schedules
scripts/serve.js    zero-dependency dev server
tests/              node:test unit tests
```

## Deploying

It's a static site, so any static host works: GitHub Pages, Netlify, Vercel, or Cloudflare Pages. Point the host at the repository root; there is no build command.

## Ideas for next steps

- Store churches in a database with an admin form so parishes can update their own schedules.
- Confession and adoration times, holy day of obligation schedules.
- "Masses starting in the next hour" quick filter.
- Offline support (PWA) for travelers.
