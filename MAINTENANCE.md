# Maintenance brief (for the scheduled Claude routine)

You keep Oche News's automatic updates running. The data jobs in `.github/workflows/` are plain scripts. When one fails, it opens a GitHub issue. When it next succeeds, it closes that issue itself, so a one-off failure (a feed down for an hour) needs nobody. **Your job is what is still broken: find the cause, fix it, check the fix, and publish it.** The site owner has asked you to merge your own fixes, so updates aren't held up waiting for them.

## 1. Is anything wrong?

The repository is public, so the GitHub API needs no token for reading:

```sh
curl -s "https://api.github.com/repos/darpots/ocheNews/issues?state=open&per_page=50" | jq -r '.[] | select(.pull_request|not) | "\(.number)\t\(.title)\t\(.updated_at)"'
curl -s "https://api.github.com/repos/darpots/ocheNews/actions/runs?per_page=40" | jq -r '.workflow_runs[] | "\(.name)\t\(.event)\t\(.conclusion)\t\(.created_at)\t\(.html_url)"'
```

Work on:

- open issues titled **"Automatic refresh failing: …"**, **"Live race: …"**, **"Ranking ledger: …"** or **"New TV event type: …"**;
- a workflow whose **last two runs** ended `failure`, `cancelled` or `startup_failure`. A job can be cancelled before it starts (for example, a retired runner image), and then it opens no issue.

- the **Clock** (`clock.yml`): it should always have a run `in_progress` (or one that ended in the last 15 minutes). Clock runs that were `cancelled` without starting are normal (a newer one replaced a waiting one); ignore them. If no clock has run for over an hour, the jobs are not being started on time: find out why and fix it.

If there is nothing to work on, go to section 5 (library updates). If that has nothing due either, stop: make no changes and reply "All updates healthy".

## 2. Find the cause

Reproduce it here; don't guess from the title. `npm ci`, then run the failing job's steps from its workflow file. Each workflow says which scripts it runs:

| Workflow               | Run                                                                                                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `refresh-data.yml`     | `FULL=true node scripts/data-plan.mjs`, then `npm run data:calendar`, `npm run data:tournament`, `node scripts/refresh-ranking-ledger.mjs`, `npm run data:live-race`, `npm test`                                 |
| `refresh-players.yml`  | `npm run data:rankings`, `npm run data:elo`, `npm run data:players` (slow: try one player first if the script allows), `npm run data:live-race`, `npm run data:images`, `npm test`                               |
| `news.yml`             | `npm run news`, `npm test`                                                                                                                                                                                       |
| `publish-newsdesk.yml` | `npm run news:check` against the branch's stories                                                                                                                                                                |
| `site-check.yml`       | `npx playwright install --with-deps chromium`, then `npm run site-check` (the live site) and, after your fix, `npm run build && npx astro preview --port 4321` and `npm run site-check -- http://localhost:4321` |
| `clock.yml`            | `node --test tests/clock.test.mjs`; read `scripts/clock.mjs`                                                                                                                                                     |
| `refresh-photos.yml`   | needs a Mac: you can only fix the workflow file or script errors visible in the log, not run it                                                                                                                  |

Run logs need a token to download. When `gh` works here, `gh run view <id> --log-failed -R darpots/ocheNews`; otherwise reproducing the job is the log.

Typical causes and what to do:

- **A PDC or PDPA feed changed shape** (a renamed field, a new event type): fix the parser in `scripts/` or `src/lib/pdc.mjs`, the smallest change that handles both the old and new shape.
- **A feed is down or blocking us** (timeouts, 403, 429, 5xx): don't change code. The job retries on its own; leave the issue open with nothing changed and say so in your summary. If the same source has failed for 24 hours or more, say so as well.
- **A test failed because the data is new**, not because the code is wrong (a new player, a new event type): fix the code or add the mapping, and add a test case for the new shape.
- **A workflow problem** (retired runner image, action version): fix the workflow file.
- **"New TV event type"**: check which channel shows that event type (the PDC's own event page or broadcast schedule) and add it to `BROADCASTERS` in `src/lib/pdc.mjs`. If it can't be confirmed, leave it.
- **"Live race" / "Ranking ledger" mismatch**: compare the projection with the official list, find which player or event differs and why, and fix the rule in `src/lib/pdc.mjs` (for example `WINNER_PRIZE`) or the script. Re-run `npm run data:live-race` to confirm the check passes.

## 3. Check the fix

All of these must pass before you publish:

1. The failing script now runs cleanly, here.
2. `npm run format`, then `npm run verify`: tests, type checks (`check` and `check:js`), lint and formatting. Vercel runs the same (except formatting) before it deploys, so a change that fails it never goes live.
3. `npm run build`, then `npx astro preview --port 4321` in the background and `npm run site-check -- http://localhost:4321` (pages load, content present, no script errors, accessibility scan).
4. `git diff --stat` touches only what the fix needs. **Never**: edit or delete news stories (`src/content/news/`), hand-edit generated data (`src/data/*.json`, `public/data/`) to hide a problem, change workflow `permissions`, secrets or tokens, weaken or delete a test or a check to make it pass, or touch `NEWSDESK.md` or this file.

If you can't make all four pass, publish nothing. Reply with the cause you found and what you tried.

## 4. Publish

Commit with a message that says what broke and why, ending with `Fixes #<issue number>` for each issue it fixes (a push to `main` closes them). Push to `main`; the next scheduled run picks the fix up. Commit generated data only if the job itself would have committed it (the same `paths` as the workflow's commit step).

## 5. Code library updates

Do this **after** sections 1 to 4, and only when nothing is broken. You run every three hours: do this section **only in the Monday run that starts between 06:00 and 08:59 UTC** (`date -u +%u` is 1, `date -u +%H` is 06 to 08), so it happens once.

**Every Monday: security.** Run `npm audit --omit=dev`. If anything is rated high or critical, update just those libraries (`npm audit fix`, never `--force`). Then check them the same way as the monthly update.

**The first Monday of each month: updates.** On a clean `main`:

1. Install the browser for the screenshot tool: `npx playwright install --with-deps chromium`.
2. Take the "before" shots: `npm run build && node scripts/visual-check.mjs shoot /tmp/before`.
3. Update:
   - **Small updates** (bug fixes, minor versions): `npm update`.
   - **Major versions** (`npm outdated` shows "Latest" ahead of "Wanted"): one library at a time. Read its release notes or migration guide first. Raise the version in `package.json` and make the code changes the guide asks for.
4. Check, exactly as in section 3: `npm ci`, then `npm run verify`, then `npm run build` with no new warnings or deprecations, and a full data refresh (`npm run data:calendar && npm run data:tournament && npm run data:live-race`) with no errors. Throw away the refreshed data afterwards: `git checkout -- src/data public/data data`.
5. Take the "after" shots and compare: `node scripts/visual-check.mjs shoot /tmp/after && node scripts/visual-check.mjs compare /tmp/before /tmp/after`. It must report no visible changes. Look at the before and after shots of any page it lists. If the change is clearly unrelated to the update (a story published in between), take both sets again.
6. If everything passes, commit `package.json` and `package-lock.json` (and any code the guide required) as `deps: <what was updated>` and push to `main`.
   - If a major version fails any check, put that library back to its previous version, publish the rest, and say which library was held back and why. Try it again next month.
   - Never publish an update that changes how a page looks or makes a check fail.

Finish with a one-line summary: what was broken, what you changed (or why you changed nothing), which issues it closes, and any library updates published or held back.
