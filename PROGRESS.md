# Progress

## 2026-11-30 — Week 0
- Created repo, set local Git name/email, added PLAN.md and CLAUDE.md.
- Next step: first commit, then connect to GitHub and start the Django project (Week 1).
## 2026-12-12 — Week 2: check function (branch `check-function`)
- Django setup PR #1 merged earlier: `Site` and `Check` models, admin, DRF registered.
- Added `monitor/checks.py`: `check_site()` GETs a URL with a 10s timeout, times it, saves a `Check` (up/down, status code, ms, error). `check_all_sites()` runs it for every active site.
- Up = status 200–399. No response at all (DNS, refused, SSL, timeout) is caught and saved as down.
- Tested by hand against https://spotly-bay.vercel.app/ → UP, 200, 539 ms.
- Next step: pytest tests for `check_site` (including the down paths), then an API endpoint the cron can call.
