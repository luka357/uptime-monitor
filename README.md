# Uptime Monitor

[![Tests](https://github.com/luka357/uptime-monitor/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/luka357/uptime-monitor/actions/workflows/tests.yml)

Checks websites, records if they are up and how fast they answer, sends a Discord alert when one goes down or recovers, and shows the history on a live dashboard.

![The dashboard: "SPOTLY IS UP" next to a glowing 3D sphere with a ring of bars around it](docs/dashboard.png)

*The data in this screenshot is generated test data, not real measurements.*

## The dashboard

- The 3D core shows the selected site's state: it beats when the site is up, turns red and breaks apart when it is down, and goes grey and still when no check has arrived for 30 minutes.
- The ring around it is the site's checks. Scrolling unrolls it into the response time chart.
- 24 hours, 7 days or 30 days, with uptime, response times and outages. Refreshes every 2 minutes while the tab is visible.
- Works without 3D support, and shows a still picture to visitors who turned motion off.

## Built with

- **Backend:** Django, Django REST Framework, pytest
- **Frontend:** React, Vite, Three.js, a hand-drawn SVG chart

## API

| Endpoint | What it does |
|---|---|
| `GET /api/sites/` | All sites |
| `GET /api/sites/<id>/checks/` | Checks, newest first |
| `GET /api/sites/<id>/status/?days=1` | Latest check and uptime % |
| `GET /api/sites/<id>/history/?days=1` | Checks grouped per minute or hour, for the chart |
| `POST /api/run-checks/` | Check all active sites now (needs a token) |

## Run it locally

You need Python, [uv](https://docs.astral.sh/uv/) and Node.js. The commands are for Windows.

```
uv venv
uv pip install -r requirements.txt
copy .env.example .env
.venv\Scripts\python manage.py migrate
.venv\Scripts\python manage.py createsuperuser
.venv\Scripts\python manage.py runserver
```

Before `migrate`, open `.env` and fill in `SECRET_KEY` (the file explains how).

Add a site at http://127.0.0.1:8000/admin/. Then start the frontend in a second terminal:

```
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. To fill the dashboard with test data (this deletes all existing checks):

```
.venv\Scripts\python manage.py seed_checks --clear --demo --hours 720
```

Settings come from environment variables, which are read from `.env` on your own computer. `.env.example` lists all of them. Optional locally:

- `RUN_CHECKS_TOKEN`: the token for `POST /api/run-checks/`
- `DISCORD_WEBHOOK_URL`: where alerts are sent

### Or run the backend with Docker

With [Docker](https://docs.docker.com/get-started/) you need no Python, and you get PostgreSQL instead of SQLite. Fill in `SECRET_KEY` and `POSTGRES_PASSWORD` in `.env`, stop `runserver` (both use port 8000), then:

```
docker compose up --build
docker compose exec web python manage.py createsuperuser
```

Run the second command in another terminal. `docker compose down` stops everything and keeps the data. The frontend still starts with `npm run dev`.

Run the backend tests with `.venv\Scripts\python -m pytest`.

## Not done yet

Deployment and scheduled checks. See [PLAN.md](PLAN.md).
