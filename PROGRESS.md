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
