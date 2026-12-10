# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Committed UK darts fans who follow the PDC tour. They often use the site on a phone during a live event, as a second screen next to Sky Sports, ITV or PDCTV, to check the score, what's on and on which channel, who's next, and the latest news. Away from live play they come back for the news editions, the rankings and the live race, player pages and the games.

## Product Purpose

Oche News (ochenews.com) is an independent fan site that puts the whole PDC tour in one place: the TV calendar with broadcasters, live scores and a match centre, tournament pages, our own news reports, player profiles, the Order of Merit with a live race, stats and records, and fan games. Success means a fan can answer "what's on, what's the score, what happened, what does it mean" quickly on a phone, and has a reason to come back every day of an event.

## Positioning

_Inferred from the repository; not confirmed in the interview._

- **Our own numbers.** Figures the site works out itself from the PDC's feeds: the live Order of Merit race while a ranking event is on, darts-weighted season averages, Elo form, single-match records and score-left charts for every leg.
- **Our own voice.** Original reports written by our newsdesk ("a mate at the pub who happens to know every stat"), in three editions a day, never naming the outlets used for research.
- **Everything in one place.** What's on and which channel, live scores, news, rankings and player history together, fast and static, refreshed in the browser while matches are live.

## Operating Context

- Used mostly on phones, in front of the TV, during sessions that run for hours (afternoon and evening sessions, the Ally Pally over Christmas, Thursday Premier League nights). Live scores refresh every 15–30 seconds.
- News arrives in three editions a day (5am, 1pm and 7pm UK). All times are UK time.
- Content and data refresh automatically through GitHub Actions and scheduled Claude routines (`NEWSDESK.md`, `MAINTENANCE.md`). Changes that alter how the site looks go to the `preview` branch (preview.ochenews.com) before `main`.

## Capabilities and Constraints

- **Free data only.** Free data sources (the PDC's public live-scoring, fixtures and results feeds; Wikimedia Commons photos) and free hosting. No paid data feeds or services.
- Static Astro site on Vercel. Anything live is fetched in the browser. Any new outside service must be added to the content security policy in `vercel.json`.
- Known data limits: the PDC feed doesn't say which channel shows an event (mapped per event type in `src/lib/pdc.mjs`), and many lower-ranked players have no freely licensed photo, so they show initials.
- Personal features (Predictor picks, followed players in My Oche, theme choice) are kept in the browser's storage.
- Terminology: Order of Merit, live race, match centre, order of play, the Morning Oche, round-ups (recaps), Play (the games hub).
- Undecided: business model (ads, sponsorship or none) and accounts. Don't design for or against either.

## Brand Commitments

- Name: **Oche News**. Independent fan site, not affiliated with or endorsed by the PDC, Sky Sports, ITV or any player; the About page says so, and the site must never look official.
- Voice (from `NEWSDESK.md`): warm, quick, a bit cheeky, never sneering. Strict on facts, human in delivery. British English. Headlines under 65 characters, no clickbait questions. One opinion per story, clearly ours.
- Research outlets are never named or linked on the site (the only exception is an embedded video interview's channel).

## Evidence on Hand

- Live and historical PDC data: `src/data/`, `public/data/` (calendar, rankings, live race, player profiles, tournament history since 2005, `data/stats-cache.json`).
- Published news reports and covers: `src/pages/news/`, `public/photos`, `public/news-img`.
- Player portraits and cut-outs (Creative Commons, Wikimedia Commons): `public/portraits`, `public/cutouts`; credits at `/credits`.
- Flags: `public/flags` (flag-icons, MIT).
- No testimonials, user numbers, traffic figures or press coverage are on hand. Don't invent any.

## Product Principles

1. **Live first.** During an event the score and what's next win every bit of space and attention, on a phone.
2. **Our numbers, accurately.** Show figures we can stand behind, say when they were last updated, and be honest about data limits.
3. **Tell fans something a scoreboard can't.** Context, form, stakes and an opinion beat raw results.
4. **Fast and free.** Static pages, free data, nothing a fan has to sign up for or wait for.
5. **Fan-made, never official.** Independent in tone and look; never imitates the PDC or broadcasters.

## Accessibility & Inclusion

The theme follows the device by default, with an Auto / Light / Dark switch saved per browser. Phone tap targets are at least 44px and phone text at least 11px. No formal standard has been set yet.
