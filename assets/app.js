"use strict";

const Core = window.SportsCore;
const API = "https://site.api.espn.com/apis/site/v2/sports";

/*
 * Each sport maps to one or more ESPN scoreboard paths.
 * Cricket has no single league id, so it uses the scorepanel feed,
 * which lists the series currently in play.
 */
const SPORTS = [
  { name: "American Football", paths: ["football/nfl", "football/college-football"] },
  { name: "Baseball", paths: ["baseball/mlb"] },
  { name: "Basketball", paths: ["basketball/nba", "basketball/wnba"] },
  { name: "Cricket", paths: [], cricket: true },
  { name: "Football", paths: ["soccer/all"] },
  { name: "Formula 1", paths: ["racing/f1"] },
  { name: "Golf", paths: ["golf/pga"] },
  { name: "Ice Hockey", paths: ["hockey/nhl"] },
  { name: "MMA", paths: ["mma/ufc"] },
  { name: "Rugby", paths: ["rugby/164205"] },
  { name: "Tennis", paths: ["tennis/atp", "tennis/wta"] },
];

// A shared link can carry the date, sport, status and search term.
const initial = Core.parseStateParams(window.location.search, Core.dhakaDateKey(new Date()));
if (initial.sport !== "All" && !SPORTS.some((sport) => sport.name === initial.sport)) {
  initial.sport = "All";
}

const state = {
  dateKey: initial.dateKey,
  sport: initial.sport,
  status: initial.status,
  query: initial.query,
  events: [],
  failures: [],
  loading: true,
  requestId: 0,
};

const els = {
  heading: document.getElementById("dateHeading"),
  dateInput: document.getElementById("dateInput"),
  prev: document.getElementById("prevDay"),
  next: document.getElementById("nextDay"),
  today: document.getElementById("todayBtn"),
  refresh: document.getElementById("refreshBtn"),
  search: document.getElementById("searchInput"),
  sportFilter: document.getElementById("sportFilter"),
  summary: document.getElementById("summary"),
  notice: document.getElementById("notice"),
  results: document.getElementById("results"),
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function fetchJson(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/*
 * ESPN groups fixtures by its own calendar day, so a Dhaka day spans two
 * ESPN dates. Fetch both and keep only events that fall on the Dhaka date.
 */
async function fetchScoreboard(sport, path, dateKey) {
  const dates = [Core.addDays(dateKey, -1), dateKey];
  const payloads = await Promise.all(
    dates.map((d) => fetchJson(`${API}/${path}/scoreboard?dates=${Core.espnDateParam(d)}&limit=200`))
  );
  const items = [];
  for (const payload of payloads) {
    const leagueName = payload?.leagues?.[0]?.name || "";
    for (const event of payload?.events || []) {
      // soccer/all mixes leagues; the season slug names each one.
      const league = path === "soccer/all" ? "" : leagueName;
      items.push(Core.normalizeEvent(event, sport, league));
    }
  }
  return items;
}

async function fetchCricket(dateKey) {
  const payload = await fetchJson(`${API}/cricket/scorepanel`);
  const items = [];
  for (const score of payload?.scores || []) {
    const leagueName = score?.leagues?.[0]?.name || "Cricket";
    for (const event of score?.events || []) {
      items.push(Core.normalizeEvent(event, "Cricket", leagueName));
    }
  }
  // The scorepanel is a rolling window around today; the date filter in
  // load() keeps only the selected day (plus live multi-day matches).
  void dateKey;
  return items;
}

async function load({ silent = false } = {}) {
  const requestId = ++state.requestId;
  if (!silent) {
    state.loading = true;
    render();
  }

  const jobs = [];
  for (const sport of SPORTS) {
    if (sport.cricket) {
      jobs.push({ sport: sport.name, run: () => fetchCricket(state.dateKey) });
    } else {
      for (const path of sport.paths) {
        jobs.push({ sport: sport.name, run: () => fetchScoreboard(sport.name, path, state.dateKey) });
      }
    }
  }

  const settled = await Promise.allSettled(jobs.map((job) => job.run()));
  if (requestId !== state.requestId) return; // a newer date was picked

  const events = [];
  const failures = [];
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") events.push(...result.value);
    else failures.push(jobs[index].sport);
  });

  state.events = Core.dedupeEvents(events).filter((item) =>
    Core.isOnDhakaDate(item, state.dateKey)
  );
  state.failures = [...new Set(failures)];
  state.loading = false;
  render();
}

function sportCounts() {
  const counts = new Map();
  for (const item of state.events) counts.set(item.sport, (counts.get(item.sport) || 0) + 1);
  return counts;
}

function renderSportFilter() {
  const counts = sportCounts();
  const names = ["All", ...SPORTS.map((s) => s.name).sort((a, b) => a.localeCompare(b))];
  els.sportFilter.innerHTML = names
    .map((name) => {
      const count = name === "All" ? state.events.length : counts.get(name) || 0;
      const active = state.sport === name ? " chip-active" : "";
      return `<button type="button" class="chip${active}" data-sport="${escapeHtml(name)}" aria-pressed="${state.sport === name}">${escapeHtml(name)}<span class="count">${count}</span></button>`;
    })
    .join("");
}

function badgeHtml(item) {
  if (item.status === "live") return `<span class="badge badge-live">Live</span>`;
  if (item.status === "finished") return `<span class="badge badge-finished">Finished</span>`;
  return `<span class="badge">Upcoming</span>`;
}

function matchHtml(item) {
  const showScores = item.status !== "upcoming";
  const named = item.competitors.filter((c) => c.name);
  let body;
  if (named.length >= 2) {
    body = `<div class="teams">${named
      .map(
        (c) => `<div class="team${c.winner ? " winner" : ""}">
          ${c.logo ? `<img src="${escapeHtml(c.logo)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
          <span class="team-name">${escapeHtml(c.name)}</span>
          ${showScores && c.score ? `<span class="team-score">${escapeHtml(c.score)}</span>` : ""}
        </div>`
      )
      .join("")}</div>`;
  } else {
    body = `<div class="match-name">${escapeHtml(item.name)}</div>`;
  }

  const meta = [];
  if (item.status === "upcoming") {
    const startsIn = Core.startsInLabel(item.date);
    if (startsIn) meta.push(escapeHtml(startsIn));
  }
  if (item.detail) meta.push(escapeHtml(item.detail));
  if (item.venue) meta.push(escapeHtml(item.venue));
  if (item.broadcasts.length) meta.push(`TV: ${escapeHtml(item.broadcasts.join(", "))}`);

  return `<li class="match">
    <div class="match-time">${escapeHtml(Core.formatDhakaTime(item.date))}<small>Dhaka</small></div>
    <div>${body}${meta.length ? `<div class="match-meta">${meta.map((m) => `<span>${m}</span>`).join("")}</div>` : ""}</div>
    ${badgeHtml(item)}
  </li>`;
}

function render() {
  els.heading.textContent = Core.formatDateHeading(state.dateKey);
  els.dateInput.value = state.dateKey;
  renderSportFilter();
  els.results.setAttribute("aria-busy", String(state.loading));

  if (state.loading) {
    els.summary.textContent = "Loading fixtures…";
    els.notice.hidden = true;
    els.results.innerHTML = `<div class="state"><div class="spinner" aria-hidden="true"></div><strong>Loading fixtures</strong>Fetching today's schedule for every sport.</div>`;
    return;
  }

  const visible = Core.filterEvents(state.events, {
    sport: state.sport,
    status: state.status,
    query: state.query,
  });
  const liveCount = state.events.filter((e) => e.status === "live").length;
  els.summary.textContent =
    `${visible.length} of ${state.events.length} events on ${Core.formatDateHeading(state.dateKey)}` +
    (liveCount ? ` · ${liveCount} live now` : "") +
    " · times in Asia/Dhaka";

  if (state.failures.length) {
    els.notice.hidden = false;
    els.notice.textContent =
      `Some sports could not be loaded right now (${state.failures.join(", ")}). ` +
      "Everything else below is up to date — press Refresh to try again.";
  } else {
    els.notice.hidden = true;
  }

  if (!state.events.length) {
    els.results.innerHTML = `<div class="state"><strong>No fixtures found for this date</strong>The data source returned no events for ${escapeHtml(Core.formatDateHeading(state.dateKey))}. Try the next day, or press Refresh.</div>`;
    return;
  }
  if (!visible.length) {
    els.results.innerHTML = `<div class="state"><strong>Nothing matches your filters</strong>Try a different sport, status or search term.</div>`;
    return;
  }

  els.results.innerHTML = Core.groupEvents(visible)
    .map(
      (group) => `<section class="group">
        <div class="group-head">
          <span class="sport-tag">${escapeHtml(group.sport)}</span>
          <h2>${escapeHtml(group.league)}</h2>
          <span class="group-count">${group.items.length} ${group.items.length === 1 ? "event" : "events"}</span>
        </div>
        <ul class="match-list">${group.items.map(matchHtml).join("")}</ul>
      </section>`
    )
    .join("");
}

function setDate(dateKey) {
  state.dateKey = dateKey;
  syncUrl();
  setInterval(() => {
  const refresh = Core.shouldAutoRefresh({
    dateKey: state.dateKey,
    todayKey: Core.dhakaDateKey(new Date()),
    hasLive: state.events.some((item) => item.status === "live"),
    hidden: document.hidden,
    loading: state.loading,
  });
  if (refresh) load({ silent: true });
}, 60000);

els.search.value = state.query;
syncStatusChips();
load();
}

/* Keep the address bar shareable without adding history entries. */
function syncUrl() {
  const query = Core.serializeStateParams(state, Core.dhakaDateKey(new Date()));
  window.history.replaceState(null, "", `${window.location.pathname}${query}`);
}

function syncStatusChips() {
  document
    .querySelectorAll(".status-filter .chip")
    .forEach((chip) => chip.classList.toggle("chip-active", chip.dataset.status === state.status));
}

els.prev.addEventListener("click", () => setDate(Core.addDays(state.dateKey, -1)));
els.next.addEventListener("click", () => setDate(Core.addDays(state.dateKey, 1)));
els.today.addEventListener("click", () => setDate(Core.dhakaDateKey(new Date())));
els.refresh.addEventListener("click", () => load());
els.dateInput.addEventListener("change", () => {
  if (els.dateInput.value) setDate(els.dateInput.value);
});
els.search.addEventListener("input", () => {
  state.query = els.search.value;
  syncUrl();
  render();
});
els.sportFilter.addEventListener("click", (event) => {
  const button = event.target.closest("[data-sport]");
  if (!button) return;
  state.sport = button.dataset.sport;
  syncUrl();
  render();
});
document.querySelector(".status-filter").addEventListener("click", (event) => {
  const button = event.target.closest("[data-status]");
  if (!button) return;
  state.status = button.dataset.status;
  syncStatusChips();
  syncUrl();
  render();
});

setInterval(() => {
  const refresh = Core.shouldAutoRefresh({
    dateKey: state.dateKey,
    todayKey: Core.dhakaDateKey(new Date()),
    hasLive: state.events.some((item) => item.status === "live"),
    hidden: document.hidden,
    loading: state.loading,
  });
  if (refresh) load({ silent: true });
}, 60000);

els.search.value = state.query;
syncStatusChips();
load();
