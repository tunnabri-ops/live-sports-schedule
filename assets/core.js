"use strict";

/* Pure helpers shared by the browser app and the Node test suite. */

const DHAKA_TZ = "Asia/Dhaka";

function pad2(n) {
  return String(n).padStart(2, "0");
}

/** YYYY-MM-DD for a Date, in Asia/Dhaka. */
function dhakaDateKey(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DHAKA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Add whole days to a YYYY-MM-DD key without timezone drift. */
function addDays(dateKey, days) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/** ESPN wants YYYYMMDD. */
function espnDateParam(dateKey) {
  return dateKey.replaceAll("-", "");
}

/** Kickoff time in Dhaka, e.g. "9:00 PM". */
function formatDhakaTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: DHAKA_TZ,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/** Human heading for a date key, e.g. "Saturday, 12 December 2026". */
function formatDateHeading(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function humanizeSlug(slug) {
  if (!slug) return "";
  return slug
    .replace(/^\d{4}(-\d{2})?-/, "")
    .split("-")
    .filter(Boolean)
    .map((word) => (word.length <= 3 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1)))
    .join(" ");
}

function statusOf(event) {
  const state = event?.status?.type?.state || "";
  if (state === "in") return "live";
  if (state === "post") return "finished";
  return "upcoming";
}

function broadcastNames(competition) {
  const names = [];
  for (const item of competition?.broadcasts || []) {
    for (const name of item?.names || []) {
      if (name && !names.includes(name)) names.push(name);
    }
  }
  const single = competition?.broadcast;
  if (typeof single === "string" && single && !names.includes(single)) names.push(single);
  return names;
}

function competitorName(competitor) {
  return (
    competitor?.team?.displayName ||
    competitor?.athlete?.displayName ||
    competitor?.athlete?.fullName ||
    competitor?.displayName ||
    ""
  );
}

function competitorLogo(competitor) {
  return competitor?.team?.logo || competitor?.athlete?.headshot?.href || "";
}

/**
 * Turn one ESPN event into the shape the UI renders.
 * `leagueName` comes from the scoreboard payload when the event has none.
 */
function normalizeEvent(event, sport, leagueName) {
  const competition = (event.competitions || [])[0] || {};
  const competitors = (competition.competitors || []).map((c) => ({
    name: competitorName(c),
    shortName: c?.team?.shortDisplayName || c?.team?.abbreviation || "",
    logo: competitorLogo(c),
    score: c?.score == null ? "" : String(c.score),
    winner: Boolean(c?.winner),
    homeAway: c?.homeAway || "",
  }));
  // Home team first when ESPN labels them.
  competitors.sort((a, b) => (a.homeAway === "home" ? -1 : b.homeAway === "home" ? 1 : 0));

  const status = statusOf(event);
  const detail =
    event?.status?.summary ||
    event?.status?.type?.shortDetail ||
    event?.status?.type?.detail ||
    event?.status?.type?.description ||
    "";

  return {
    id: `${sport}:${event.id}`,
    sport,
    league: leagueName || humanizeSlug(event?.season?.slug) || sport,
    name: event.name || event.shortName || competitors.map((c) => c.name).join(" vs "),
    shortName: event.shortName || "",
    date: event.date || competition.date || "",
    endDate: competition.endDate || "",
    status,
    detail: status === "upcoming" ? "" : detail,
    venue: competition?.venue?.fullName || event?.venue?.fullName || "",
    broadcasts: broadcastNames(competition),
    competitors,
  };
}

/** True when the event belongs on the selected Dhaka date. */
function isOnDhakaDate(item, dateKey) {
  if (!item.date) return false;
  if (dhakaDateKey(new Date(item.date)) === dateKey) return true;
  // Multi-day events (Tests, golf, tennis) stay visible while in progress.
  if (item.status === "live" && item.endDate) {
    const start = dhakaDateKey(new Date(item.date));
    const end = dhakaDateKey(new Date(item.endDate));
    return start <= dateKey && dateKey <= end;
  }
  return false;
}

function filterEvents(items, { sport = "All", status = "all", query = "" } = {}) {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (sport !== "All" && item.sport !== sport) return false;
    if (status !== "all" && item.status !== status) return false;
    if (!q) return true;
    const haystack = [
      item.name,
      item.league,
      item.sport,
      item.venue,
      ...item.competitors.map((c) => `${c.name} ${c.shortName}`),
    ]
      .join(" ")
      .toLowerCase();
    return q.split(/\s+/).every((word) => haystack.includes(word));
  });
}

/** Group by sport, then league, keeping kickoff order inside each group. */
function groupEvents(items) {
  const sorted = [...items].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const groups = new Map();
  for (const item of sorted) {
    const key = `${item.sport} — ${item.league}`;
    if (!groups.has(key)) groups.set(key, { sport: item.sport, league: item.league, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()].sort(
    (a, b) => a.sport.localeCompare(b.sport) || a.league.localeCompare(b.league)
  );
}

function dedupeEvents(items) {
  const seen = new Map();
  for (const item of items) {
    const existing = seen.get(item.id);
    // Prefer the copy with a score or a live status.
    if (!existing || (item.status === "live" && existing.status !== "live")) {
      seen.set(item.id, item);
    }
  }
  return [...seen.values()];
}

const SportsCore = {
  DHAKA_TZ,
  dhakaDateKey,
  addDays,
  espnDateParam,
  formatDhakaTime,
  formatDateHeading,
  humanizeSlug,
  statusOf,
  broadcastNames,
  normalizeEvent,
  isOnDhakaDate,
  filterEvents,
  groupEvents,
  dedupeEvents,
};

if (typeof module !== "undefined" && module.exports) module.exports = SportsCore;
if (typeof window !== "undefined") window.SportsCore = SportsCore;
