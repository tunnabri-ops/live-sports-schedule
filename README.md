# Live Sports Schedule

Daily fixtures, live scores and kickoff times for football, cricket, basketball,
tennis, American football, baseball, ice hockey, golf, MMA, rugby and Formula 1 —
in one page, with all times converted to Asia/Dhaka.

**Live site:** https://tunnabri-ops.github.io/live-sports-schedule/

## Features

- Today's schedule by default, with previous/next day navigation and a date picker
- Sport filter (A–Z) with per-sport event counts
- Search by team, league or venue
- Shareable links: the date, sport, status and search term live in the URL
  (`?date=2027-01-02&sport=Cricket&status=live`), so a copied link opens
  the same view
- Live / upcoming / finished filter, with live badges and scores
- Live scores refresh automatically every minute while a match is live
  (today only, and only while the tab is visible)
- Events grouped by sport and league, in kickoff order
- Kickoff times in Asia/Dhaka (UTC+6); a Dhaka day is assembled from the two
  calendar days the data source splits it across, so early-morning fixtures
  are not lost
- Broadcaster names shown when the data source lists them
- Responsive layout for phone and desktop, keyboard-focusable controls

## Data source

Fixture and score data comes from ESPN's public scoreboard endpoints
(`site.api.espn.com`), which need no API key and allow cross-origin browser
requests. Cricket uses ESPN's scorepanel feed, which lists the series
currently in play, so cricket coverage is strongest around today and live
multi-day matches (such as Tests) stay visible until they finish.

Data is shown as provided. Broadcaster names come from the feed and rights
vary by country — check your local broadcaster or official streaming service.
This project does not host or link to live streams.

## Run locally

No build step and no dependencies. Serve the folder with any static server:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` directly from disk also works in most browsers.

## Tests

```sh
node tests/core.test.js
# or
npm test
```

The suite covers Dhaka date/time conversion, ESPN event normalization
(including cricket innings scores), date membership for multi-day events,
filtering, grouping and de-duplication.

## Project layout

```
index.html          page structure
assets/styles.css   styling
assets/core.js      pure helpers (dates, normalization, filtering) — unit tested
assets/app.js       data fetching and rendering
tests/core.test.js  Node test suite, no framework
```

## License

MIT — see [LICENSE](LICENSE). Fixture data remains the property of its provider.
