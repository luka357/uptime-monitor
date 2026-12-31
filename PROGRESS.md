# Progress

## 2026-11-30 — Week 0

- Created repo, set local Git name/email, added PLAN.md and CLAUDE.md.
- Next step: first commit, then connect to GitHub and start the Django project (Week 1).

## 2026-12-08 — Week 1: Django setup (branch `django-setup`)

- Fixed the GitHub 403 on push: erased the old keychain login, pushed with a fine-grained token.
- Installed uv, created a Python 3.12 venv (Mac only had 3.9), installed Django 5.2 LTS + DRF, pinned them in requirements.txt.
- Added .gitignore (.venv, .env, db.sqlite3, caches).
- Created the `config` project and `monitor` app; registered `rest_framework` and `monitor`.
- Added `Site` and `Check` models, migrations and admin; added Spotly as the first site.
- PR #1 merged into main.

## 2026-12-12 — Week 2: check function (branch `check-function`)

- Added `monitor/checks.py`: `check_site()` GETs a URL with a 10s timeout, times it, saves a `Check` (up/down, status code, ms, error). `check_all_sites()` runs it for every active site.
- Up = status 200–399. No response at all (DNS, refused, SSL, timeout) is caught and saved as down.
- Tested by hand against https://spotly-bay.vercel.app/ → UP, 200, 539 ms.

## 2026-12-14 — Week 2: tests done, PR #2 merged

- Added 14 pytest tests for `check_site` / `check_all_sites` (up, down, timeout, connection error, inactive sites), all passing.
- PR #2 (check-function) merged into main; old branches deleted.
- Moved to a Windows PC.
- Next step: API endpoints (branch `checks-api`): list sites, list checks, and a "run checks" endpoint the scheduler can call.

## 2026-12-16 — Week 3: API endpoints (branch `checks-api`)

- Switched alerts from Telegram to Discord webhook (CLAUDE.md, PLAN.md now match the job roadmap).
- Read-only API with a DRF `ReadOnlyModelViewSet` + router: `GET /api/sites/`, `/api/sites/<id>/`, `/api/sites/<id>/checks/` (newest first, 50 per page).
- `GET /api/sites/<id>/status/?days=1`: latest check + uptime % from one `aggregate()` query. Uptime is `null` (unknown) when there are no checks, not 0. `days` must be 1–30, else 400.
- `POST /api/run-checks/`: needs `Authorization: Bearer <RUN_CHECKS_TOKEN>`. Compared with `secrets.compare_digest` (no timing attack); if the env var is unset, everyone is rejected (fail closed). 401 for bad token, 405 for GET.
- 16 API tests in `monitor/test_api.py`; 30 tests in total, all passing.
- New PC has its own empty `db.sqlite3` (gitignored): made a superuser and re-added Spotly in the admin.
- Learned: 401 vs 403, fail closed, mocking, ORM aggregation, null vs 0.
- Next step: Discord down/recovered alerts (new branch), then Docker + React dashboard. About 1.5 weeks behind the plan; use the buffer week if needed.

## 2026-12-19 — Week 4: Discord alerts (branch `discord-alerts`)

- Added `monitor/alerts.py`: `status_changed()` compares the previous and new check and alerts only on up→down or down→up (no repeat spam while a site stays down). A new site counts as "was up", so starting down alerts and starting up stays quiet.
- `send_discord_message()` posts to `DISCORD_WEBHOOK_URL` (env var) with a 10s timeout. Missing URL or Discord unreachable → logged warning, returns False; the check is always saved first, so alerting can never break monitoring.
- `allowed_mentions: {"parse": []}` so text like `@everyone` in an error or site name can't ping the server.
- `check_site()` now: read previous check → `save_check()` → `notify_if_status_changed()`.
- `conftest.py` removes the webhook URL in every test so pytest never posts to Discord. 12 new tests; 42 in total, all passing.
- Learned: alert on state changes, defaults for "no history", treating outside text as data (same idea as SQL injection / XSS).
- Not done yet: real end-to-end alert. Needs a Discord server + webhook in `.env` (no server yet).
- Next step: Docker + docker-compose with local PostgreSQL, or the React dashboard.

## 2026-12-20 — Week 4: dashboard, part 1 (branch `dashboard`)

- PR #4 (Discord alerts) merged. Roadmap artifact updated: alerts ticked, Week 1 model names fixed (Site/Check).
- React (Vite) app in `frontend/`. In dev, Vite proxies `/api` to Django on port 8000, so no CORS yet (needed at deploy).
- Design decided together, written in `frontend/DESIGN.md`: for developers; "alive and technical" on a calm base; light + dark following the system; green is the only accent; mono for numbers; subtle motion; heartbeat chart as the hero; 24h/7d/30d; hand-drawn SVG.
- New endpoint `GET /api/sites/<id>/history/?days=1-30`: checks grouped per minute (1 day) or per hour (2–30 days) with `Trunc` + `values().annotate()` (SQL GROUP BY). Avg speed counts only up checks; all-down bucket = null. 8 new tests, 50 in total, all passing.
- `python manage.py seed_checks [--clear] [--hours N]`: fake checks every 5 min with a 20-min outage, for local testing only (refuses when DEBUG is off).
- Heartbeat chart (`frontend/src/Heartbeat.jsx`): response time line, red drops for outages, gaps where checks are missing (15 min / 2 h rule), hover tooltip. Committed.
- Learned: same-origin policy + proxy, useState/useEffect, GROUP BY / bucketing, why gaps must stay gaps, keeping renders pure (no Date.now() in render).
- **Not committed yet (step 3):** `frontend/src/hooks.js` (useTick, useNow, useJson with the ignore flag), range toggle, live status line with pulse / "No signal" after 15 min, auto-refresh every 30 s. Builds and lints clean, not checked in the browser yet.
- Next step: start Django (`.venv\Scripts\python manage.py runserver`) and Vite (`cd frontend`, `npm run dev`) in your own terminals, check step 3 in the browser (pulse, 7d/30d toggle, gap before the last real check), explain it, commit. Then step 4: light/dark polish + layout, README screenshot.
- Memory note: the PC ran low on RAM twice and the background servers were stopped; Chrome, Discord and an unused MySQL were the biggest users.

## 2026-12-24 — Week 4: dashboard, final design (branch `dashboard`)

- Step 3 from last time (live status, range toggle, auto-refresh) was checked in the browser and committed.
- First built a calm light/dark design. Luka wanted futuristic, 3D and motion instead, so `frontend/DESIGN.md` was rewritten and the page rebuilt. Dark only now.
- The pulse core: a 3D sphere that beats when the site is up, turns red and breaks into plates when it is down, and goes grey and still when there is no signal. The ring around it is the real checks; scrolling unrolls it into the timeline chart.
- Files: `PulseCore.jsx` (bridge from React), `coreScene.js` (plain Three.js scene), `coreShaders.js` (GLSL), `history.js` (calculations without React), `SiteList.jsx`, `format.js`. The 3D code loads separately (`lazy`), and the page works without it.
- Fixed after Luka's review: pale bars crossed the chart line (now cut exactly at the line), and lifted plates snapped shut (now they settle softly, one by one).
- `seed_checks --demo` adds three inactive demo sites (fast, down, no signal). `--clear` deletes ALL checks and the demo sites. 3 new tests; 53 in total, all passing. The frontend has no saved tests yet.
- Learned: React decides what to show and the scene draws it; why an old check can't prove "is up"; code splitting with `lazy()`.
- Moved the key numbers out of the first screen into their own section (`Numbers.jsx`): uptime with one block per hour/day, and average response compared with the last, fastest and slowest. One failed check is drawn bigger than its real share so it stays visible; the text has the exact numbers.
- Fixed: after a fast jump down the page, the 3D core stayed frozen behind the text.
- Checked on a real phone. Fixed there: the ball blinked while scrolling (resizing empties the canvas, so it now redraws at once), the ball was blurry (pixel ratio was capped at 1.75, now there is a total pixel limit), and the chart line was too thick on small screens.
- README added with a screenshot (test data) and setup steps.
- Before deploy: move `SECRET_KEY` and `DEBUG` out of `settings.py` into environment variables; the current key is public on GitHub.
- Dashboard PR #5 merged.

## 2026-12-25 — Status animations (branch `status-animation`)

- Every status change now has its own animation: waking up, breaking apart, repairing, and losing the signal (glitch, then faint calls without an answer). See `CHANGES` in `coreScene.js` and `frontend/DESIGN.md`.
- A test button plays the changes one by one. It exists only with `npm run dev` (`import.meta.env.DEV`), not in the published site.
- Learned: React only passes the new state; the scene compares it with the old one and picks the animation. "No signal" means nobody checked in the last 15 minutes.
- Not checked: the new animations on a real phone.
- Decided: customer accounts and an "Add website" button come after deploying (version 2).
- Animations PR #6 merged.

## 2026-12-25 — Docker, all 4 steps (branch `docker`)

- Step 1 (committed): `SECRET_KEY`, `DEBUG` and `ALLOWED_HOSTS` come from environment variables, locally from `.env` (`python-dotenv`). New secret key; the old one is public in the git history and no longer used. Without a key Django refuses to start; without `DEBUG` it is off.
- Step 2 (committed): `Dockerfile`, `.dockerignore`, gunicorn (runs Django for real visitors) and whitenoise (admin CSS). The image builds and the admin login page opens in a container. The API gives an error there because the container has no database yet.
- 53 backend tests pass.
- Learned: an image is the packed program, a container is that program running. The code inside is a copy, so a code change needs a new image and a new container.
- Step 3: `compose.yml` starts PostgreSQL, creates the tables (`migrate`), then starts Django. The database comes from `DATABASE_URL`; without it Django still uses SQLite. Checked: data survives `docker compose down`, and all 53 tests pass on PostgreSQL inside the container.
- `docker compose down -v` also deletes the data. Don't add `-v` by accident.
- Step 4: Luka started it himself, made an admin user and added a site.
- Learned: the data survives because it is in a volume, not in the container.
- Next step: merge the Docker PR, then GitHub Actions / deploying (see PLAN.md).
- For deploying: with `DEBUG` off, Django does not print errors to the log by default. Add a `LOGGING` setting.

## 2026-12-25 — Smooth loading (branch `smooth-loading`)

- Fixed: every refresh played the "signal lost" glitch. Opening the page is not a change, so now the pieces only come together.
- Fixed: a 0.17 s freeze while loading. The profiler showed slow code that built the sphere, and it ran twice because of React StrictMode (development only). My first guess, the shaders, was wrong.
- Fixed: a white flash before the CSS arrives.
- Learned: measure with a profiler before fixing speed.
- Docker PR #7 merged.
- Loading PR #8 merged.

## 2026-12-25 — GitHub Actions (branch `github-actions`)

- `.github/workflows/tests.yml` runs after every push: backend tests on PostgreSQL 17 plus a check for missing migrations, and the frontend lint and build. First run green: 53 tests passed.
- Pushing workflow files needed the extra `workflow` permission: `gh auth refresh -h github.com -s workflow`.
- Learned: CI runs the tests on a clean computer, so it finds what only works on ours.
- Next step: Neon database, then Render. Before that: `LOGGING`, CORS and the API address for the published frontend.

## 2026-12-25 — Ready for Render (branch `render-deploy`)

- Selection colour PR #10 merged. Neon project created in Frankfurt (PostgreSQL 17, no extras). Its address goes only into Render, never into `.env`: tests on our computer must not touch the real data.
- `render.yaml` describes the Django backend and the React page. The page's address forwards `/api/...` to Django, so no CORS setup is needed. Not tested yet: only possible on Render.
- `/api/health/` tells Render that Django is running. No answer for about a minute: Render restarts it. It doesn't use the database, so Neon can sleep.
- Errors are printed to the log when `DEBUG` is off. HTTPS settings for the admin login. The container updates the tables itself when it starts, because free Render services have no other place for it.
- Checks will run every 12 minutes, not 5. Neon's free 400 hours would run out in about 17 days at 5 minutes, and Render sleeps after 15. "No signal" now means no check for 30 minutes.
- The page reloads every 2 minutes, and not at all in a hidden tab.
- 54 backend tests pass; the refresh was checked in a browser with a fake clock.
- Next step: Render account, connect the project, add the secrets, make an admin user (no shell on the free plan), then the Cloudflare cron.

## 2026-12-26 — Online on Render

- Page: https://uptime-monitor-m0yv.onrender.com, backend: https://uptime-monitor-api-2all.onrender.com. The simple names belonged to other people, so Render added letters, and `render.yaml` had to forward `/api/*` to the real address (PR #12).
- Checked online: health, sites, admin login page and its CSS, run-checks refuses without the token, and the page's `/api/` reaches Django. After sleeping, the first answer took 31 seconds.
- Learned: if a secret is shown anywhere, replace it (rotate). The Neon password was changed.
- Discord server "Uptime alerts" with #alerts and a webhook. No real alert tested yet.
- Admin user made and Spotly added online.
- `cloudflare/`: the timer. It calls `/api/run-checks/` with the secret token at :00, :12, :24, :36 and :48. The token is a Cloudflare secret, the same value as `RUN_CHECKS_TOKEN` on Render. Upload changes from that folder with `npx wrangler deploy`.
- First automatic check arrived at 09:00 UTC: Spotly up, 1382 ms.
- Learned: a wrong token is refused by Django (401), not by Cloudflare, and the page would show "no signal" after 30 minutes.
- Next step: test a real Discord alert with a site that does not exist, then the README (demo GIF, diagram).
- Real Discord alert tested: "Test site is DOWN" arrived at the 09:12 UTC run. The text was too long and technical, so branch `clear-alerts` makes it short and sends the details to the log.
- Speed: Spotly's first check took 1382 ms, the second 219 ms. Probably a cold start. Look again when there are about 120 checks.
- New-check animation (branch `new-check-animation`): a beam of light at "now" that settles into its bar. Luka saw some problems with it; ask which ones.
- Ask again: how does the page know that a check is new? (its `id` is different from the last one)
- Who is slow, Spotly or us? Spotly's page comes in two parts: 8 KB ready-made from Frankfurt, then 39 KB made fresh, probably by a server in the USA. After a quiet time that second part seems to need about a second (cold start; not proven yet). A weak processor like Render's added only 100-150 ms in a test. My first guess, our own computer, was probably wrong.
- Branch `check-timing`: every run logs our own speed, and for each site when the answer began and when it was complete. Read a few runs in Render's Logs (search "Timing"), then decide.
- Proven with the timing log on Render (10:12 UTC run): our own computer 15 ms; Spotly's answer began after 246 ms but was complete only after 1336 ms. Its second part has a cold start. Fix it in Spotly later (cache that part).
- Design fixes from Luka's phone photos (branch `phone-design`): the ball really sits inside the ring (back bars behind it, front bars before it), the ring no longer touches the title on phones, and a new site's chart begins at its first check instead of a long empty space.
- PR #17 merged and online. Branch `spin-ring`: Luka's idea to move the columns around the ball. Swipe or drag turns the ring, and it sways gently by itself. Ask if he likes the swaying.
- Branch `readme` (made on top of `spin-ring`): README rewritten with the live link, a moving demo (`docs/demo.webp`, test data), a diagram of all parts and "What broke, and how it was fixed". Luka must be able to tell each of those stories himself. Next: the 2-minute spoken explanation.
- PRs #18 and #19 merged and online. Luka likes the swaying and how the ring rolls after a swipe, so both stay as they were.
- The real problem Luka saw was another one: after turning the ring, scrolling down unwound every full turn at once, very fast. The code remembered full turns. Now it forgets them (`turnRing()` in `coreScene.js`). Same branch.

## 2026-12-27 — Accounts, step 1 (branch `accounts`)

- PR #20 merged and online. Introduction film finished (38 s, widescreen); it is on Luka's PC, not in the repo.
- New app `accounts`: sign up, log in, log out, "who am I". Django's own users and sessions, no new package. 25 new tests, 88 in total.
- Login is a session cookie that JavaScript can't read (HttpOnly), so forms need CSRF protection. Limits: about 10 login tries per name a minute, 30 new accounts an hour (per gunicorn worker, and we run 2).
- The "Log in" button shows only with `npm run dev` until users can add their own sites (`HAS_ACCOUNTS` in `App.jsx`).
- Learned: passwords are saved as a hash, which can't be turned back. Weak ones can still be guessed, so they are refused.
- After the merge, check online: does the login cookie get through Render's forwarding?
- Next step: every site belongs to a user; add and delete your own, at most 3. Block private addresses (SSRF) before strangers can enter any. Then own Discord webhooks.
- Eye button in the password field: shows or hides what is typed (`PasswordInput` in `Account.jsx`). Learned: a button in a form sends the form unless it has `type="button"`.
- Agreed order: My sites, then GitHub and Google login (OAuth, probably `django-allauth`), then own Discord alerts, then show the "Log in" button to everybody.
- PR #21 merged. Checked online without an account: the login cookie arrives through Render's forwarding, our own form is accepted, a form from another website is refused.

## 2026-12-27 — My sites, step 2 (branch `my-sites`)

- Every site can have an owner. No owner = a public example (Spotly). Users see their own sites and the examples, can add at most 3 and delete them. All users together: 50.
- `monitor/fetch.py` is the only place that opens addresses. It refuses private IP addresses (SSRF) at every connection, also after redirects, and connects to exactly the IP it checked. 10 seconds for everything, at most 2 MB, only ports 80 and 443.
- 8 websites are opened at the same time, so a slow one doesn't hold up the others.
- A new site is opened before it is saved: typing mistakes show at once, and the first check is there immediately.
- We now say "UptimeMonitor/1.0" when we open a site. Wikipedia refused us without it.
- Only our own sites send alerts to our Discord. Users get their own alerts in a later step.
- Bugs the tests found: port 99999 crashed the server, and a site deleted during a run was still counted.
- Next step: GitHub and Google login.
- PR #22 merged and online.
- New order: first show the "Log in" button to everybody (branch `show-login`), because Luka wants to show Guja the page only when users can add their own sites. Then GitHub and Google login, then own alerts.
- First check with the new fetching code on Render worked (12:24 UTC, both sites up).
- Learned: hiding a button is not protection. Django makes the account, so the rules must be in Django. Ask Luka again: why could somebody sign up without the button?
- PR #23 merged and online. Luka made a real account on his phone and added two sites: it works.

## 2026-12-27 — Phone fixes (branch `mobile-fixes`)

- What Luka found on his phone: the title "BACHOSWEB" lost its B to the next line, the header was too full, a tap next to the login window closed it, and a weak password got three messages at once.
- The title is now measured instead of counting its letters (`TitleRuler` in `App.jsx`), because W is much wider than I. Long names break only between words.
- On phones the header shows only the page name, the user name and "Log out". The dots on the site buttons say the rest.
- Windows close only with × or Escape. One password message at a time (`PASSWORD_MESSAGES` in `accounts/serializers.py`). 144 tests.
- PR #24 merged, but on Luka's iPhone the title was cut off ("BACHOSW"). Most likely it was measured with the replacement font, and iPhone browsers didn't report when our wider font arrived. Reproduced in Chrome by delaying the font and blocking that message.
- Fixed on branch `title-fix-iphone`: an invisible copy of the title is watched with a ResizeObserver, so any change of its width counts.
- Learned: phone size in Chrome on a PC is not an iPhone. Normally all iPhone browsers use Apple's WebKit, so test there too.
- PR #25 merged. Luka hasn't said yet if BACHOSWEB fits on his iPhone.

## 2026-12-30 — The ring follows the hand (branch `ring-direction`)

- Luka's find on his PC: turn the ring left, flick right, let go, and it rolled on to the left and hurried back. The code mixed the new speed with the old one.
- Now only the last 80 ms in one direction count, pressing holds the ring still, and it comes back more calmly (`MAX_HOME_SPEED` in `coreScene.js`).
- PR #26 merged. Luka tested it on his PC: works.

## 2026-12-30 — Log in with GitHub (branch `github-login`)

- Written by hand in `accounts/github.py` instead of using `django-allauth`: we need only a small part of it, and Luka can explain every step.
- The visitor goes to GitHub and comes back with a code that works once. Django swaps it for a token, asks "who is this?" and forgets the token. We save only GitHub's number for the account (`LinkedAccount`), because names can change.
- Protection: `state` (only the browser that started can finish), PKCE (a stolen code is worth nothing), and a GitHub name never opens an existing account with the same name.
- 32 new tests, 176 in total.
- GitHub's form changed: "Authorization callback URL" is now called "Redirect URI". Wildcard matching stays off.
- For the live page: a second OAuth app, and its ID and secret in Render's settings of `uptime-monitor-api`. Without them the button doesn't show.
- Tried with the real GitHub on Luka's PC: works. His question: why are my sites gone? They belong to another user (Test1). Next: connect GitHub to an account you already have.
- PR #27 opened for the login.

## 2026-12-30 — Connect GitHub (branch `connect-github`)

- A user with a password clicks their name and connects GitHub. After that, both ways open the same account.
- Starting it needs a POST with the CSRF token. With a simple link, another website could connect the attacker's GitHub to our user's account.
- The callback checks that the same user is still logged in. A GitHub account that already belongs to another user is never moved.
- 8 new tests, 184 in total.
- On the live page: connect first, then log in with GitHub. The other way round, GitHub makes its own account and can't be connected any more.
- Idea for later: draw the ball at most 60 times a second. On a 120 Hz monitor it probably works twice as hard as needed.
- PR #28 merged. The GitHub keys are in Render, and Luka connected GitHub to Test1 on the live page: works.

## 2026-12-31 — Ready to share (branch `ready-to-share`)

- Tested the whole page like a new visitor. The biggest problem was no bug: nothing said what the page is for. Now people without a site of their own see one sentence and a button, before and after signing up.
- Links to the page show a card with a picture in chats and on LinkedIn (`og:` tags in `index.html`, picture in `public/preview-3.jpg`, 2400 x 1260, made from the real 3D scene).
- The header shows the version from `package.json`. This is 1.0.0.
- Small fixes: space above the site buttons on a phone held sideways, and "1514 ms" stays on one line.
- Idea for later: add sites from your GitHub projects. It needs no extra permission for public ones, but most projects have no website address.
- The title no longer covers the ball on wide screens: the ball stands as far right as its ring fits, and the title is a little smaller.
- New link banner: the ball with its columns and only the name; the question "Is your website up right now?" is the title under it (the 3D scene is real, the checks in the picture are example data).
- LinkedIn kept showing the old banner: it remembers a picture by its address. A new picture needs a new file name (`preview-2.jpg`).
- Final link banner (`preview-3.jpg`): text on the left, ball on the right. Designed with a template on opengraph.xyz, then rebuilt as a small HTML page, because the downloaded picture had a black box in it.
