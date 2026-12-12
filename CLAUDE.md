# Uptime Monitor

## What this project is
A service that checks Spotly (and later other URLs) every few minutes, records up/down status and response time, sends Telegram alerts when a site goes down or recovers, and shows history on a dashboard.

## Stack
Django + DRF, PostgreSQL (Neon), Cloudflare Worker cron as the scheduler, Telegram bot, React dashboard, Docker, GitHub Actions. Hosting on Render. Free tiers only; no Celery or Redis. Full details in PLAN.md under "Stack and hosting".

## Environment
- Packages: this project uses uv. Install with `uv pip install <name>`, then `uv pip freeze > requirements.txt`. Plain `pip` is not available in the virtual environment.

## How we work
- Small steps, one feature per branch.
- Explain every terminal command before or while running it.
- Luka writes the interesting logic; Claude sets up structure and explains.
- Luka must be able to explain every file in the project.
- Never commit secrets (.env, tokens). Use environment variables.

## Session ritual
1. Start: read CLAUDE.md + the last PROGRESS.md entry, name the next step.
2. Work: small steps, one feature per branch.
3. End: update PROGRESS.md, tick boxes in PLAN.md, git commit.