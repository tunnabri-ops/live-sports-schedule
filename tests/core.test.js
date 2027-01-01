"use strict";

const assert = require("node:assert/strict");
const Core = require("../assets/core.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// --- Date and time conversion (Asia/Dhaka, UTC+6) ---

test("dhakaDateKey rolls over at Dhaka midnight, not UTC midnight", () => {
  // 2026-12-12T19:30Z is 01:30 on 13 December in Dhaka.
  assert.equal(Core.dhakaDateKey(new Date("2026-12-12T19:30:00Z")), "2026-12-13");
  assert.equal(Core.dhakaDateKey(new Date("2026-12-12T17:59:00Z")), "2026-12-12");
});

test("formatDhakaTime converts UTC kickoff to Dhaka time", () => {
  assert.equal(Core.formatDhakaTime("2026-12-12T15:00:00Z"), "9:00 PM");
  assert.equal(Core.formatDhakaTime("2026-12-12T04:30:00Z"), "10:30 AM");
  assert.equal(Core.formatDhakaTime("not-a-date"), "");
});

test("addDays crosses month and year boundaries", () => {
  assert.equal(Core.addDays("2026-12-12", 1), "2026-12-13");
  assert.equal(Core.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(Core.addDays("2026-03-01", -1), "2026-02-28");
});

test("espnDateParam strips dashes", () => {
  assert.equal(Core.espnDateParam("2026-12-12"), "20261212");
});

test("formatDateHeading names the weekday", () => {
  assert.equal(Core.formatDateHeading("2026-12-12"), "Saturday, 12 December 2026");
});

test("startsInLabel counts down to kickoff", () => {
  const now = new Date("2027-01-01T10:00:00Z");
  assert.equal(Core.startsInLabel("2027-01-01T10:00:20Z", now), "Starting now");
  assert.equal(Core.startsInLabel("2027-01-01T10:25:00Z", now), "Starts in 25 min");
  assert.equal(Core.startsInLabel("2027-01-01T12:15:00Z", now), "Starts in 2h 15m");
  assert.equal(Core.startsInLabel("2027-01-01T13:00:00Z", now), "Starts in 3h");
  assert.equal(Core.startsInLabel("2027-01-03T14:00:00Z", now), "Starts in 2d 4h");
  assert.equal(Core.startsInLabel("2027-01-03T10:00:00Z", now), "Starts in 2d");
  assert.equal(Core.startsInLabel("2027-01-01T09:00:00Z", now), "");
  assert.equal(Core.startsInLabel("not-a-date", now), "");
});

// --- Normalization ---

const sampleEvent = {
  id: "401879206",
  date: "2026-12-12T15:00Z",
  name: "Brentford at Fulham",
  shortName: "BRE @ FUL",
  season: { slug: "2026-27-english-premier-league" },
  status: { type: { state: "pre", description: "Scheduled", shortDetail: "12 Dec" } },
  competitions: [
    {
      venue: { fullName: "Craven Cottage" },
      broadcasts: [{ market: "national", names: ["Peacock"] }, { names: ["Peacock", "USA Net"] }],
      competitors: [
        { homeAway: "away", score: "0", team: { displayName: "Brentford", abbreviation: "BRE", logo: "b.png" } },
        { homeAway: "home", score: "0", team: { displayName: "Fulham", abbreviation: "FUL", logo: "f.png" } },
      ],
    },
  ],
};

test("normalizeEvent puts the home team first and dedupes broadcasters", () => {
  const item = Core.normalizeEvent(sampleEvent, "Football", "");
  assert.equal(item.competitors[0].name, "Fulham");
  assert.equal(item.competitors[1].name, "Brentford");
  assert.deepEqual(item.broadcasts, ["Peacock", "USA Net"]);
  assert.equal(item.venue, "Craven Cottage");
  assert.equal(item.status, "upcoming");
  assert.equal(item.detail, ""); // scheduled detail is noise before kickoff
});

test("normalizeEvent derives the league from the season slug", () => {
  const item = Core.normalizeEvent(sampleEvent, "Football", "");
  assert.equal(item.league, "English Premier League");
});

test("normalizeEvent keeps cricket innings scores and result text", () => {
  const cricket = {
    id: "1545498",
    date: "2026-12-12T09:50Z",
    name: "Melbourne Renegades v Perth Scorchers",
    status: { summary: "Scorchers won by 4 wkts (15b rem)", type: { state: "post", shortDetail: "Final" } },
    competitions: [
      {
        broadcasts: [],
        competitors: [
          { score: "163/6", team: { displayName: "Melbourne Renegades" } },
          { score: "164/6 (17.3/20 ov, target 164)", winner: true, team: { displayName: "Perth Scorchers" } },
        ],
      },
    ],
  };
  const item = Core.normalizeEvent(cricket, "Cricket", "Big Bash League");
  assert.equal(item.status, "finished");
  assert.equal(item.detail, "Scorchers won by 4 wkts (15b rem)");
  assert.equal(item.competitors[1].score, "164/6 (17.3/20 ov, target 164)");
  assert.deepEqual(item.broadcasts, []);
});

test("statusOf maps ESPN states", () => {
  assert.equal(Core.statusOf({ status: { type: { state: "in" } } }), "live");
  assert.equal(Core.statusOf({ status: { type: { state: "post" } } }), "finished");
  assert.equal(Core.statusOf({ status: { type: { state: "pre" } } }), "upcoming");
  assert.equal(Core.statusOf({}), "upcoming");
});

// --- Date membership ---

test("isOnDhakaDate uses the Dhaka calendar day", () => {
  const lateUtc = { date: "2026-12-11T20:00:00Z", status: "upcoming", endDate: "" };
  assert.equal(Core.isOnDhakaDate(lateUtc, "2026-12-12"), true); // 02:00 Dhaka, 12th
  assert.equal(Core.isOnDhakaDate(lateUtc, "2026-12-11"), false);
});

test("live multi-day events stay visible until they end", () => {
  const testMatch = {
    date: "2026-12-09T02:20:00Z",
    endDate: "2026-12-14T23:59:00Z",
    status: "live",
  };
  assert.equal(Core.isOnDhakaDate(testMatch, "2026-12-12"), true);
  assert.equal(Core.isOnDhakaDate({ ...testMatch, status: "finished" }, "2026-12-12"), false);
});

// --- Filtering, grouping, dedupe ---

const items = [
  { id: "1", sport: "Football", league: "English Premier League", name: "Brentford at Fulham", venue: "Craven Cottage", status: "upcoming", date: "2026-12-12T15:00Z", competitors: [{ name: "Fulham", shortName: "FUL" }, { name: "Brentford", shortName: "BRE" }] },
  { id: "2", sport: "Cricket", league: "Big Bash League", name: "Renegades v Scorchers", venue: "", status: "live", date: "2026-12-12T09:50Z", competitors: [{ name: "Melbourne Renegades", shortName: "" }] },
  { id: "3", sport: "Football", league: "LaLiga", name: "Sevilla at Real Madrid", venue: "Bernabeu", status: "finished", date: "2026-12-12T20:00Z", competitors: [{ name: "Real Madrid", shortName: "RMA" }] },
];

test("filterEvents filters by sport and status", () => {
  assert.equal(Core.filterEvents(items, { sport: "Football" }).length, 2);
  assert.equal(Core.filterEvents(items, { status: "live" }).length, 1);
  assert.equal(Core.filterEvents(items, { sport: "All", status: "all" }).length, 3);
});

test("filterEvents searches team, league and venue, word by word", () => {
  assert.equal(Core.filterEvents(items, { query: "fulham" }).length, 1);
  assert.equal(Core.filterEvents(items, { query: "real madrid" }).length, 1);
  assert.equal(Core.filterEvents(items, { query: "big bash" }).length, 1);
  assert.equal(Core.filterEvents(items, { query: "craven" }).length, 1);
  assert.equal(Core.filterEvents(items, { query: "arsenal" }).length, 0);
});

test("groupEvents groups by sport and league in kickoff order", () => {
  const groups = Core.groupEvents(items);
  assert.deepEqual(groups.map((g) => `${g.sport}/${g.league}`), [
    "Cricket/Big Bash League",
    "Football/English Premier League",
    "Football/LaLiga",
  ]);
});

test("dedupeEvents keeps one copy and prefers the live one", () => {
  const dupes = [
    { id: "Football:1", status: "upcoming" },
    { id: "Football:1", status: "live" },
    { id: "Football:2", status: "upcoming" },
  ];
  const result = Core.dedupeEvents(dupes);
  assert.equal(result.length, 2);
  assert.equal(result.find((r) => r.id === "Football:1").status, "live");
});


// --- Shareable URL state ---

test("parseStateParams reads a shared link and rejects bad values", () => {
  const today = "2027-01-01";
  assert.deepEqual(
    Core.parseStateParams("?date=2027-01-02&sport=Cricket&status=live&q=bangladesh", today),
    { dateKey: "2027-01-02", sport: "Cricket", status: "live", query: "bangladesh" }
  );
  assert.deepEqual(Core.parseStateParams("", today), {
    dateKey: today, sport: "All", status: "all", query: "",
  });
  // 30 February does not exist; unknown status falls back too.
  assert.equal(Core.parseStateParams("?date=2027-02-30", today).dateKey, today);
  assert.equal(Core.parseStateParams("?status=paused", today).status, "all");
});

test("serializeStateParams omits defaults and round-trips", () => {
  const today = "2027-01-01";
  assert.equal(
    Core.serializeStateParams({ dateKey: today, sport: "All", status: "all", query: "" }, today),
    ""
  );
  const state = { dateKey: "2027-01-05", sport: "Football", status: "upcoming", query: "real madrid" };
  assert.deepEqual(Core.parseStateParams(Core.serializeStateParams(state, today), today), state);
});

test("shouldAutoRefresh only refreshes live scores on today's visible page", () => {
  const base = { dateKey: "2027-01-01", todayKey: "2027-01-01", hasLive: true, hidden: false, loading: false };
  assert.equal(Core.shouldAutoRefresh(base), true);
  assert.equal(Core.shouldAutoRefresh({ ...base, dateKey: "2026-12-31" }), false);
  assert.equal(Core.shouldAutoRefresh({ ...base, hasLive: false }), false);
  assert.equal(Core.shouldAutoRefresh({ ...base, hidden: true }), false);
  assert.equal(Core.shouldAutoRefresh({ ...base, loading: true }), false);
});

console.log(`\n${passed} tests passed`);
