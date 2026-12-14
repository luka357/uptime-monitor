# Uptime Monitor

## What this project is
A service that checks Spotly (and later other URLs) every few minutes, records up/down status and response time, sends Discord alerts when a site goes down or recovers, and shows history on a dashboard.

## Stack
Django + DRF, PostgreSQL (Neon), Cloudflare Worker cron as the scheduler, Discord webhook, React dashboard, Docker, GitHub Actions. Hosting on Render. Free tiers only; no Celery or Redis. Full details in PLAN.md under "Stack and hosting".

## Environment
- Packages: this project uses uv. Install with `uv pip install <name>`, then `uv pip freeze > requirements.txt`. Plain `pip` is not available in the virtual environment.

## How we work
- Small steps, one feature per branch.
- Explain every terminal command before or while running it.
- Claude Code writes the code in the terminal while Luka watches. Before writing, say in one or two sentences what the next piece does and why.
- Before each commit, Luka explains the new code back in his own words. Correct anything he gets wrong, then commit.
- Now and then (about once per feature), leave one small function or a few lines for Luka to type himself, with a hint, and review what he writes.
- Point to a good docs page or tutorial when a topic is important for his career (for example HTTP status codes, the Django ORM).
- Luka must be able to explain every file in the project.
- Never commit secrets (.env, tokens). Use environment variables.

## Session ritual
1. Start: read CLAUDE.md + the last PROGRESS.md entry, name the next step.
2. Work: small steps, one feature per branch.
3. End: update PROGRESS.md, tick boxes in PLAN.md, git commit.