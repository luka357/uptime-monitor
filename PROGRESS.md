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
