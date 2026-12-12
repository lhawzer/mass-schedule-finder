import {
  DAYS,
  nearestChurches,
  formatDistance,
  formatTime,
  nextMass,
  describeNextMass,
  scheduleByDay,
  languagesOf,
  filterByMass,
  googleMapsViewUrl,
  googleMapsDirectionsUrl,
} from "./geo.js";
import { fetchNearbyFromOsm, mergeChurches, geocode } from "./osm.js";

const $ = (sel) => document.querySelector(sel);
const els = {
  locateBtn: $("#locate-btn"),
  searchForm: $("#search-form"),
  searchInput: $("#search-input"),
  radius: $("#radius"),
  day: $("#day-filter"),
  language: $("#language-filter"),
  osmToggle: $("#osm-toggle"),
  status: $("#status"),
  list: $("#church-list"),
};

const state = {
  seeded: [],
  osm: [],
  origin: null, // { lat, lng, label }
  results: [],
  activeId: null,
  osmAbort: null,
};

// ---------- Map ----------
const map = L.map("map", { zoomControl: true }).setView([20, 0], 2);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(map);
const markerLayer = L.layerGroup().addTo(map);
const markers = new Map();
let originMarker = null;

const churchIcon = L.divIcon({
  className: "",
  html: '<div style="font-size:22px;line-height:22px;transform:translate(-4px,-14px)">⛪</div>',
  iconSize: [22, 22],
});

// ---------- Helpers ----------
const escapeHtml = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");

function setStatus(text, isError = false) {
  els.status.textContent = text;
  els.status.classList.toggle("error", isError);
}

function populateFilters() {
  DAYS.forEach((d) => els.day.add(new Option(d, d)));
  languagesOf(state.seeded).forEach((l) => els.language.add(new Option(l, l)));
}

// ---------- Rendering ----------
function churchCardHtml(c) {
  const next = nextMass(c);
  const schedule = scheduleByDay(c);
  const origin = state.origin;
  const website = safeUrl(c.website);
  const scheduleHtml = schedule.length
    ? `<details><summary>Full Mass schedule</summary><ul class="schedule">${schedule
        .map(
          ({ day, masses }) =>
            `<li><span class="day">${day}</span><span>${masses
              .map((m) => `${formatTime(m.time)}${m.language ? ` (${escapeHtml(m.language)})` : ""}${m.note ? ` · ${escapeHtml(m.note)}` : ""}`)
              .join(", ")}</span></li>`
        )
        .join("")}</ul></details>`
    : c.serviceTimesText
      ? `<p class="meta">Service times (from OpenStreetMap): ${escapeHtml(c.serviceTimesText)}</p>`
      : `<p class="meta">No Mass schedule on file yet. Check with the parish.</p>`;
  const src = c.scheduleSource;
  const srcUrl = safeUrl(src?.url);
  const sourceHtml =
    c.source === "osm" || !schedule.length
      ? ""
      : src
        ? `<p class="source">Schedule from ${srcUrl ? `<a href="${escapeHtml(srcUrl)}" target="_blank" rel="noopener">${escapeHtml(src.name)}</a>` : escapeHtml(src.name)}${src.retrieved ? `, retrieved ${escapeHtml(src.retrieved)}` : ""}. Confirm with the parish.</p>`
        : `<p class="source">Sample schedule for demonstration only.</p>`;

  return `
    <h2>${escapeHtml(c.name)}${c.source === "osm" ? '<span class="badge">OpenStreetMap</span>' : ""}</h2>
    <p class="meta">${escapeHtml(formatDistance(c.distanceKm))} away${c.address ? ` · ${escapeHtml(c.address)}` : ""}</p>
    ${next ? `<span class="next">Next Mass: ${escapeHtml(describeNextMass(next))}</span>` : ""}
    ${scheduleHtml}
    ${sourceHtml}
    <div class="actions">
      <a class="btn btn-primary btn-small" target="_blank" rel="noopener"
         href="${googleMapsDirectionsUrl(c, origin)}">🧭 Directions</a>
      <a class="btn btn-small" target="_blank" rel="noopener" href="${googleMapsViewUrl(c)}">View in Google Maps</a>
      ${website ? `<a class="btn btn-small" target="_blank" rel="noopener" href="${escapeHtml(website)}">Website</a>` : ""}
      ${c.phone ? `<a class="btn btn-small" href="tel:${escapeHtml(c.phone)}">Call</a>` : ""}
    </div>`;
}

function popupHtml(c) {
  const next = nextMass(c);
  return `<div class="popup-title">${escapeHtml(c.name)}</div>
    <div>${escapeHtml(formatDistance(c.distanceKm))} away</div>
    ${next ? `<div>Next Mass: ${escapeHtml(describeNextMass(next))}</div>` : ""}
    <div style="margin-top:6px">
      <a target="_blank" rel="noopener" href="${googleMapsDirectionsUrl(c, state.origin)}">Directions</a> ·
      <a target="_blank" rel="noopener" href="${googleMapsViewUrl(c)}">Google Maps</a>
    </div>`;
}

function render() {
  const radiusKm = Number(els.radius.value);
  const pool = els.osmToggle.checked ? mergeChurches(state.seeded, state.osm) : state.seeded;
  const filtered = filterByMass(pool, { day: els.day.value, language: els.language.value });
  state.results = state.origin ? nearestChurches(filtered, state.origin, { radiusKm, limit: 50 }) : [];

  els.list.innerHTML = "";
  markerLayer.clearLayers();
  markers.clear();

  if (!state.origin) return;

  if (state.results.length === 0) {
    setStatus(
      `No churches found within ${radiusKm} km${els.day.value || els.language.value ? " matching your filters" : ""}. Try a larger radius.`
    );
    return;
  }

  const where = state.origin.label ? ` near ${state.origin.label}` : " near you";
  setStatus(`${state.results.length} church${state.results.length === 1 ? "" : "es"} within ${radiusKm} km${where}.`);

  for (const c of state.results) {
    const li = document.createElement("li");
    li.className = "church";
    li.dataset.id = c.id;
    li.innerHTML = churchCardHtml(c);
    li.addEventListener("click", (e) => {
      if (e.target.closest("a, summary")) return;
      focusChurch(c.id, { pan: true });
    });
    els.list.appendChild(li);

    const marker = L.marker([c.lat, c.lng], { icon: churchIcon, title: c.name })
      .bindPopup(popupHtml(c))
      .on("click", () => focusChurch(c.id, { scroll: true }));
    marker.addTo(markerLayer);
    markers.set(c.id, marker);
  }

  const bounds = L.latLngBounds(state.results.map((c) => [c.lat, c.lng]));
  bounds.extend([state.origin.lat, state.origin.lng]);
  map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
}

function focusChurch(id, { pan = false, scroll = false } = {}) {
  state.activeId = id;
  els.list.querySelectorAll(".church").forEach((li) => li.classList.toggle("active", li.dataset.id === id));
  const marker = markers.get(id);
  if (marker && pan) {
    map.setView(marker.getLatLng(), Math.max(map.getZoom(), 15));
    marker.openPopup();
  }
  if (scroll) els.list.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ---------- Data flow ----------
async function setOrigin(origin) {
  state.origin = origin;
  if (originMarker) originMarker.remove();
  originMarker = L.circleMarker([origin.lat, origin.lng], {
    radius: 8, color: "#1a73e8", fillColor: "#1a73e8", fillOpacity: 0.9, weight: 2,
  })
    .bindTooltip(origin.label ? origin.label : "You are here")
    .addTo(map);
  state.osm = [];
  render();
  await loadOsm();
}

async function loadOsm() {
  if (!els.osmToggle.checked || !state.origin) return;
  state.osmAbort?.abort();
  const controller = new AbortController();
  state.osmAbort = controller;
  const radiusKm = Number(els.radius.value);
  setStatus("Looking up churches nearby on OpenStreetMap…");
  try {
    state.osm = await fetchNearbyFromOsm(state.origin, radiusKm, { signal: controller.signal });
    render();
  } catch (err) {
    if (err.name === "AbortError") return;
    console.error(err);
    render();
    setStatus(`${els.status.textContent} (OpenStreetMap lookup failed; showing saved churches only.)`, true);
  }
}

function useMyLocation() {
  if (!("geolocation" in navigator)) {
    setStatus("Your browser can't share location. Search for a place instead.", true);
    return;
  }
  setStatus("Finding your location…");
  els.locateBtn.disabled = true;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      els.locateBtn.disabled = false;
      setOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: "" });
    },
    (err) => {
      els.locateBtn.disabled = false;
      const msg =
        err.code === err.PERMISSION_DENIED
          ? "Location permission was denied. Search for a city or address instead."
          : "Couldn't get your location. Search for a city or address instead.";
      setStatus(msg, true);
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
  );
}

async function searchPlace(query) {
  if (!query.trim()) return;
  setStatus(`Searching for “${query}”…`);
  try {
    const hit = await geocode(query);
    if (!hit) return setStatus(`Couldn't find “${query}”. Try a city name or full address.`, true);
    await setOrigin({ lat: hit.lat, lng: hit.lng, label: hit.label.split(",").slice(0, 2).join(",") });
  } catch (err) {
    console.error(err);
    setStatus("Address search is unavailable right now. Try “Use my location”.", true);
  }
}

// ---------- Events ----------
els.locateBtn.addEventListener("click", useMyLocation);
els.searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  searchPlace(els.searchInput.value);
});
els.radius.addEventListener("change", () => (els.osmToggle.checked ? loadOsm() : render()));
els.osmToggle.addEventListener("change", () => (els.osmToggle.checked && !state.osm.length ? loadOsm() : render()));
els.day.addEventListener("change", render);
els.language.addEventListener("change", render);

// ---------- Donate ----------
const donateDialog = $("#donate-dialog");
function openDonate(e) {
  e?.preventDefault();
  if (typeof donateDialog.showModal === "function") donateDialog.showModal();
  else donateDialog.setAttribute("open", "");
}
$("#donate-btn").addEventListener("click", openDonate);
$("#donate-link").addEventListener("click", openDonate);
donateDialog.addEventListener("click", (e) => {
  if (e.target === donateDialog) donateDialog.close(); // click on the backdrop
});

// ---------- Boot ----------
async function init() {
  try {
    const res = await fetch("data/churches.json");
    const json = await res.json();
    state.seeded = json.churches.map((c) => ({ ...c, source: "seed" }));
  } catch (err) {
    console.error(err);
    setStatus("Couldn't load church data.", true);
  }
  populateFilters();

  // Allow deep links like ?lat=40.75&lng=-73.98 or ?q=Manila
  const params = new URLSearchParams(location.search);
  if (params.has("lat") && params.has("lng")) {
    setOrigin({ lat: Number(params.get("lat")), lng: Number(params.get("lng")), label: "" });
  } else if (params.get("q")) {
    els.searchInput.value = params.get("q");
    searchPlace(params.get("q"));
  }
}

init();
