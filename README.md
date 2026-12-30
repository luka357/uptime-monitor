# Uptime Monitor

[![Tests](https://github.com/luka357/uptime-monitor/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/luka357/uptime-monitor/actions/workflows/tests.yml)

Checks websites every 12 minutes, records if they are up and how fast they answer, sends a Discord alert when one goes down or recovers, and shows the history on a live 3D dashboard.

**Live: https://uptime-monitor-m0yv.onrender.com**

![The dashboard: a glowing green sphere beats inside a ring of bars. A new check arrives as a beam of light, the site goes down and the sphere breaks into red pieces, then it recovers, and the ring unrolls into a chart.](docs/demo.webp)

*The demo uses generated test data. The live page shows real checks.*

## The dashboard

- **The sphere is the site's state.** It beats when the site is up (faster for a faster site), breaks into red pieces when it is down, and goes grey and still when no check has arrived for 30 minutes.
- **The ring is the site's checks.** The height of a bar is the response time, and red means failed. You can turn the ring, and scrolling unrolls it into the chart.
- **Sign up, or log in with GitHub, and add up to 3 websites of your own.** Only you can see them.
- 24 hours, 7 days or 30 days, with uptime, response times and outages.
- The numbers also work without 3D support, and visitors who turned motion off get a still picture.

## How it works

```mermaid
flowchart LR
    cron["Cloudflare Worker<br/>every 12 minutes"] -- "POST /api/run-checks/<br/>with a secret token" --> django["Django API<br/>Render, Docker"]
    django -- "opens each site,<br/>measures the time" --> sites["Checked websites"]
    django -- "saves every check" --> db[("PostgreSQL<br/>Neon")]
    django -- "only when the state changes" --> discord["Discord alert"]
    browser["Visitor's browser"] -- "page and /api" --> page["React page<br/>Render static site"]
    page -- "forwards /api" --> django
```

1. A small Cloudflare Worker is the alarm clock. It is outside Django because a free Render service falls asleep, and a sleeping program can't wake itself up.
2. Django checks the token, opens every active site, and saves the status code and the response time.
3. If the state is different from the last check, it sends one Discord message. No change, no message.
4. The page asks the API for the history, draws it, and reloads it every 2 minutes while the tab is visible.

## Built with

| Part | Tools |
|---|---|
| Backend | Python, Django, Django REST Framework, PostgreSQL |
| Frontend | React, Vite, Three.js with GLSL shaders, a hand-drawn SVG chart |
| Tests | pytest, run on PostgreSQL by GitHub Actions after every push |
| Hosting | Docker, Render, Neon, Cloudflare Workers. Everything runs on free plans |

## What broke, and how it was fixed

**Checking every 5 minutes would have stopped the database after 17 days.** The free Neon plan has 400 hours a month, and the database sleeps only after 5 quiet minutes, so it would never have slept. Every 12 minutes is rare enough for Neon and often enough to keep Render awake, which sleeps after 15. The health check doesn't use the database for the same reason.

**A site looked slow, and the first guess was wrong.** Checks took about 1,300 ms, but sometimes only 220 ms. The first suspect was the small free server that does the checking. A timing log showed that it needed 15 ms for its own work. The site's answer began after 246 ms but was complete only after 1,336 ms, so the slow part is the second half of that page, probably a server that has to wake up.

**Every refresh of the page stuttered.** The first guess, the shaders, was wrong here too. The profiler showed that building the 320 pieces of the sphere took 0.17 seconds, and React's development mode did it twice. Lists with a fixed size and a later start fixed it.

**The published page asked a stranger's server.** The simple `onrender.com` name in the configuration already belonged to somebody else, so Render gave the backend another one. The clue was the answer's headers: they came from a different kind of server.

**An old "up" proves nothing about now.** If the checks stop, the last result would stay green forever. After 30 minutes without a check, the page says "no signal" instead of guessing.

## API

| Endpoint | What it does |
|---|---|
| `GET /api/sites/` | All sites |
| `GET /api/sites/<id>/checks/` | Checks, newest first |
| `GET /api/sites/<id>/status/?days=1` | Latest check and uptime % |
| `GET /api/sites/<id>/history/?days=1` | Checks grouped per minute or hour, for the chart |
| `POST /api/run-checks/` | Check all active sites now (needs a token) |
| `GET /api/health/` | "I am running", for the hosting service. Doesn't use the database |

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
- `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`: for "Continue with GitHub" (`.env.example` explains how to get them)

### Or run the backend with Docker

With [Docker](https://docs.docker.com/get-started/) you need no Python, and you get PostgreSQL instead of SQLite. Fill in `SECRET_KEY` and `POSTGRES_PASSWORD` in `.env`, stop `runserver` (both use port 8000), then:

```
docker compose up --build
docker compose exec web python manage.py createsuperuser
```

Run the second command in another terminal. `docker compose down` stops everything and keeps the data. The frontend still starts with `npm run dev`.

Run the backend tests with `.venv\Scripts\python -m pytest`.

## Not done yet

- Alerts for users: only the public example sites send Discord alerts for now.
- Logging in with Google, and a way to reset a forgotten password.
- Automated tests for the frontend. It is linted and built on every push, but tested by hand.
- Checks from more than one place, to tell a slow site from a slow connection.

## How this was made

A learning project by Luka Julakidze, built together with [Claude Code](https://claude.com/claude-code), which wrote most of the code. The plan, the decisions and the notes from every step are in [PLAN.md](PLAN.md), [PROGRESS.md](PROGRESS.md) and [frontend/DESIGN.md](frontend/DESIGN.md).
