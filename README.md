# Oche News

A fast, static PDC darts site built with [Astro](https://astro.build) and hosted on Vercel. It keeps itself up to date through GitHub Actions, and uses free data sources only.

| Page                                      | What it shows                                                                                                                                                                                                                                                  | Where the data comes from                                                                                                                        |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Calendar** (`/`)                        | PDC events on Sky Sports, ITV (incl. World Series) and PDCTV (European Tour), plus every Premier League night                                                                                                                                                  | PDC tournaments feed, filtered by the broadcaster map in `src/lib/pdc.mjs`                                                                       |
| **Home** (`/`)                            | Matchday page: hero, today's order of play (live scores), latest news, live race or rankings, what's coming up                                                                                                                                                 | Build-time data, refreshed in the browser                                                                                                        |
| **Calendar** (`/calendar`)                | Every Sky Sports, ITV and PDCTV event, filterable by broadcaster                                                                                                                                                                                               | `calendar.json`                                                                                                                                  |
| **Match centre** (`/match?id=<fixture>`)  | Score, averages, stat comparison, running-average chart, remaining-score chart per leg, leg table; refreshes every 15s while live                                                                                                                              | PDC fixtures feed + timeline (every visit), in the browser                                                                                       |
| **Tournament pages** (`/tournament/<id>`) | One page per calendar event with the full schedule, scores and results by day (or all days). The nav's Matches link (and `/matches`) goes to the current event                                                                                                 | PDC tournaments feed, refreshed **live in the browser every 30s** during an event; other events load their schedule from the feed in the browser |
| **News** (`/news`)                        | Our own dated reports, published in three editions a day (5am, 1pm and 7pm UK). The page covers the last month; tournament round-ups stay on their tournament page longer. Research feeds are listed in `scripts/news/run.mjs` and are never named on the site | PDC data plus news feeds, written up by the newsdesk routine                                                                                     |
| **Player pages** (`/players/<slug>`)      | A profile page for each of the top 128: season average, first-9 average, 180s, checkout %, record, career titles, tournament history (linked to tournament pages) and the latest news                                                                          | Generated at build from `public/data/players/*.json`                                                                                             |
| **Rankings** (`/rankings`)                | PDC Order of Merit, plus a **Live race** view while a ranking event is on; click a player for age, country, darts, season average (plus first-9 average, 180s, checkout %), season record and full tournament history                                          | PDC rankings + participants feeds; history built from ~500 tournaments since 2005                                                                |

## Preview before going live

Changes that alter how the site looks are pushed to the **`preview` branch** first. Vercel builds it at **https://preview.ochenews.com**, which only people signed in to the Vercel account can open and which search engines are told not to index (`X-Robots-Tag` in `vercel.json`). Once it has been checked there, the branch is merged into `main`, which deploys to ochenews.com.

- Before pushing a change to `preview`, bring the branch up to date with `main` (`git checkout preview && git merge main`): the data jobs and the newsdesk only update `main`, so the preview's scores and news are otherwise stale.
- Automatic work (data refreshes, the newsdesk, maintenance fixes) keeps going straight to `main`.

## How it stays up to date

All automation is in `.github/workflows/`. Each job validates the data by building the site, and only commits when something actually changed. Every commit to `main` triggers a Vercel deploy.

| Workflow                               | Schedule                                                  | Does                                                                                                                                                                                                                                                                   |
| -------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clock.yml`                            | always running                                            | starts the jobs below on time                                                                                                                                                                                                                                          |
| `refresh-data.yml`                     | checks hourly; `scripts/data-plan.mjs` decides what's due | calendar 3 times a day (06, 12, 18 UK); current tournament (order of play, draw) 3 times a day, hourly on event days; live race hourly only while a ranking event is in play or awaiting the official list. Tick "full" when starting it by hand to refresh everything |
| Claude routine (claude.ai)             | 5am, 1pm and 7pm UK                                       | follows `NEWSDESK.md`: the three editions (fires at 04, 05, 12, 13, 18 and 19 UTC and skips the hours that aren't an edition in London)                                                                                                                                |
| `publish-newsdesk.yml`                 | when the routine pushes a `claude/newsdesk-*` branch      | merges news-only changes into `main`                                                                                                                                                                                                                                   |
| `news.yml`                             | daily, 03:30 UTC                                          | deletes reports older than a month (round-ups after 200 days)                                                                                                                                                                                                          |
| Claude maintenance routine (claude.ai) | every 3 hours                                             | follows `MAINTENANCE.md`: fixes jobs that are still failing                                                                                                                                                                                                            |
| `refresh-players.yml`                  | daily, 04:30 UTC                                          | Order of Merit, form (Elo), player profiles, season records, tournament history, player images                                                                                                                                                                         |

GitHub runs scheduled jobs late, or skips them, on quiet repositories (the "hourly" job ran every 8 to 14 hours, the daily one about 10 hours late). So **`clock.yml`** starts them on time (`scripts/clock.mjs`): it runs inside GitHub Actions for just under six hours at a time, starts each job when it is due (UK time), and starts the next clock as it ends. It uses the run's own token, so there is nothing to renew. Each job's own `schedule` stays as a backup, and a slot is never run twice (the clock checks whether the job has already started since it was due).

| Job                   | Started by the clock at (UK time)                                                  |
| --------------------- | ---------------------------------------------------------------------------------- |
| `refresh-data.yml`    | every hour at :07 (it then decides what's due)                                     |
| `refresh-players.yml` | 04:40 daily                                                                        |
| `news.yml`            | 03:30 daily                                                                        |
| `refresh-photos.yml`  | Mondays 03:15                                                                      |
| `news-quality.yml`    | Mondays 08:00                                                                      |
| `site-check.yml`      | 07:15 and 19:45 daily: opens the live site in a browser and checks every main page |

If a job fails, it opens a GitHub issue (and comments on it for repeat failures), and closes it itself when the job next succeeds. The site keeps serving the last good data. A Claude routine (claude.ai, every 3 hours) follows [`MAINTENANCE.md`](MAINTENANCE.md): it takes anything still broken, finds the cause, fixes and checks it, and pushes the fix to `main`. All jobs can also be run by hand from the **Actions** tab (**Run workflow**).

### Newsdesk and duplicates

Reports are written only by a scheduled Claude routine that follows [`NEWSDESK.md`](NEWSDESK.md): a Morning Oche and at most three other stories a day.

`scripts/news/run.mjs` is research only. It groups feed items that cover the same story (shared headline words and players), marks anything a report from the last few days already covers (`coveredBy`), lists the day's player interviews from darts YouTube channels, and lists new equipment from the makers' feeds. `npm run news:check` then rejects a story that covers a match already reported in the last 48 hours, goes over the daily limit, or breaks the house rules.

### Known limits

- **Three-dart averages**: the PDC's free feed has no averages, and the sites that do (DartsDatabase, DartsOrakel) block automated access. Player pop-ups show the season win–loss record, legs won % and titles instead.
- **Broadcasters**: the PDC feed says whether an event is televised, but not which channel shows it. Channels are mapped per event type in `src/lib/pdc.mjs`. If a new televised event type appears, the hourly job lists it in its run summary.
- **Player photos**: `node scripts/find-portraits.mjs` looks for freely licensed photos of ranked players without one, using the player's Wikidata image (only when Wikidata confirms a darts player) or Commons files that name the player and are filed under a darts category; then run `make-cutouts.mjs` and `make-photos.mjs` for the new players (Mac). Many lower-ranked players (e.g. Charlie Manby, Sebastian Bialecki, Cristo Reyes) have no freely licensed photo anywhere yet, so they show initials. Only Creative Commons photos from Wikimedia Commons are used (`public/portraits`, credits at `/credits`). Other players show their initials. The homepage hero uses cut-outs of the same photos (`public/cutouts`), made on a Mac with `node scripts/make-cutouts.mjs` (macOS Vision subject lifting). Re-run it when new portraits are added. `node scripts/make-photos.mjs` (also Mac only) downloads larger versions of the same photos for news covers (`public/photos`, face positions in `src/data/photo-faces.json`) and the general darts photos listed in `src/data/news-library.json` (`public/news-img`). It also records each face's position (`src/data/faces.json`, via `scripts/tools/faces.swift`), so the hero and news covers can crop around the face at any size. News covers (`src/lib/covers.ts`) use a story's `image` if set, otherwise a photo of the player(s) named in the headline, otherwise a topical darts photo. Tournament round-ups (`kind: recap`, written from `npm run recap-facts -- <id>`) are linked from each tournament page's News tab.
- **Averages**: the PDC fixtures feed (`fixtures.darts.web.gc.pdcservices.co.uk/v2/<id>/timeline`) has every visit of every match. Tournament pages show each match's averages live; the daily players job sums points and darts for every main-tour match this season (cached in `data/stats-cache.json`, about 5,600 matches a year) to give darts-weighted season averages that match the PDC's own figures.
- **Live race**: worked out once a day by `scripts/refresh-live-race.mjs` (in the daily players job) and saved to `src/data/live-race.json`, so the Rankings page and homepage show it instantly; the page says when it was last updated. The PDC only republishes the official rankings after each event, and drops each event's prize money exactly 104 weeks after it was played. While a ranking event is on, the Rankings page (and the homepage tile) takes the official list, removes the money from every ranking event whose 104 weeks run out by the end of the current event (for the 2026 Grand Slam: the 2024 Grand Slam and the 2024 Players Championship Finals), adds what each player has guaranteed so far, and re-ranks. The feed gives each round's prize but not the winner's or group placings, so known winner prizes are listed in `WINNER_PRIZE` in `src/lib/pdc.mjs` and every group-stage exit counts the base group prize; figures can differ from sites like dartsrankings.com by a few thousand pounds.

## Local development

```sh
npm install
npm run dev            # http://localhost:4321
npm run data:fast      # refresh calendar, rankings, current tournament
npm run data:players   # refresh player profiles (first run fetches ~500 tournaments)
npm run news -- --dump=/tmp/research.json  # the newsdesk's research files
npm test               # unit tests (node:test, tests/*.test.mjs)
npm run verify         # tests, type checks, lint and formatting (Vercel runs all but the formatting check before every deploy)
npm run format         # format scripts, styles and docs (Prettier)
npm run site-check -- http://localhost:4321   # browser check of a running site (after `npx playwright install chromium`)
```

### How the code is organised

| Where                                      | What goes there                                                                                                                                                                                       |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/pages/`                               | One file per route. Markup and the page's own styles; any browser script is a one-line import of a module in `src/scripts/`                                                                           |
| `src/layouts/Layout.astro`                 | The frame every page shares: head, menu, live bar, phone tab bar, Play sheet, search dialog, footer                                                                                                   |
| `src/components/`                          | Pieces used on more than one page (`NewsArt`, `DayResults`, `CalendarMonths`, `Logo`…)                                                                                                                |
| `src/scripts/site/`                        | Browser code every page runs: live bar, search, TV sync, settings, navigation                                                                                                                         |
| `src/scripts/match/`, `src/scripts/pages/` | Browser code for one page (the match centre is split into header, charts, form and the loader)                                                                                                        |
| `src/lib/`                                 | Shared code used at build time, in the browser and by the Node scripts. Plain JavaScript (`.mjs`, so Node runs it directly) type-checked with `npm run check:js`; TypeScript where only Astro uses it |
| `src/lib/pdc/`                             | The PDC's feeds (`feed`), the live race (`live-race`), the PDPA ledger (`ledger`) and the live layer (`live`); `src/lib/pdc.mjs` re-exports them all                                                  |
| `src/lib/pdc-types.ts`                     | The shapes of the PDC data the site reads. Add to it rather than using `any`                                                                                                                          |
| `src/lib/html.mjs`                         | `esc()` (make text safe for HTML) and `ukDate()`: use these, never a local copy                                                                                                                       |
| `src/data/`                                | Data the refresh jobs write (don't edit by hand)                                                                                                                                                      |
| `scripts/`                                 | Node scripts: data refreshes, news research and checks, photos, the clock                                                                                                                             |
| `tests/`                                   | Unit tests for `src/lib` and the scripts' pure logic                                                                                                                                                  |

**Adding a page:** create `src/pages/<route>.astro` using `Layout`, put browser code in `src/scripts/pages/<route>.ts`, reuse helpers from `src/lib`, add the page to `PAGES` in `scripts/site-check.mjs` if it matters, and run `npm run verify`.

**Adding shared logic:** put it in `src/lib` with a test in `tests/`. Escape anything from a feed with `esc()` before it goes into HTML.

**Security headers** (content security policy and others) are in `vercel.json`. A new outside service (an API the browser calls, an embed) must be added to the policy there, or the browser will block it; `npm run site-check` reports any block as a script error.

**Repository size:** the repository holds about 70 MB of images and every data refresh adds a little history. That's fine for now; if it passes a few hundred MB, move the photos to Vercel Blob storage and keep only code and small data in git.

## Design

"Floodlight Bento": chalk background, ink tiles for anything live, volt green (`--volt`) reserved for live numbers and the active menu item, Oche red for urgency, Anton (`--poster`) for scores, averages and headlines with Inter for reading. Tokens are in `src/styles/global.css`.

## Site-wide features

- **Live bar**: while the current event is on, a bar under the menu shows live scores (or the next match today) on every page, refreshed every 30 seconds, linking to the match centre.
- **Search** (⌘K / Ctrl+K, or the search tab on phones): players, events and news from `/search.json`, built at deploy.
- **Phones**: a bottom tab bar replaces the top menu.
- **Flags**: SVG flags from flag-icons (MIT) in `public/flags`.
- **Images**: cover photos have 600px and 1200px WebP copies (`scripts/make-image-sizes.mjs`) served with `srcset`.
- **Player pages** add a form guide, recent matches (linked to the match centre), an average-by-event chart and a world-ranking chart. Ranking history builds up in `rankings.json` (`history`), one snapshot per change in the official order, so that chart and the rankings-table trend lines appear after the next ranking update.
- **Play** (`/play`): Predictor (pick winners in the current event; picks in localStorage, two points for an underdog), Guess the player (daily, six clues), Checkout trainer (60-second checkout drill, `src/lib/checkout.mjs`), Head to head (`/h2h?a=<slug>&b=<slug>`), My Oche (`/my`, followed players' matches, form and news) and Records (`/records`, best single-match numbers of the season from `data/stats-cache.json`).
- **World Championship hub** (`/world-championship`): countdown, seeds (top 32 in the rankings), form players, roll of honour and Ally Pally news. The roll of honour and "defending champion" are built from PDC results (`src/lib/wc-roll.ts`), so a new champion appears within the hour of the final.
- **Share result card**: finished matches in the match centre can be shared as a 1200×630 image drawn in the browser (`src/lib/share-card.mjs`).
- **Dark mode**: follows the device, with an Auto / Light / Dark switch in the footer (saved per browser). Text uses `--fg` / `--fg-2`; `--ink` stays the dark tile colour in both themes.
- **Calendar**: the two years before are in the page above this season's months; it opens scrolled to the current events.
- **News previews** drop off the homepage and news page once their matches start (`matches` in the story, `src/lib/news.ts`).
