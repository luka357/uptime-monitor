# PLAN.md: Junior Developer → AI-capable Full-Stack Engineer

**Goal:** get hired (Georgia + remote) as a junior backend/full-stack developer who can build and evaluate AI features.
**Start:** Mon 30 Nov 2026 · **Length:** 8 weeks + 1 buffer week (to end of January 2027) · **Budget:** ~20 focused hours/week
**Rule:** quality over quantity. 3 deployed projects Luka can fully explain beat many unfinished ones.

---

## Session ritual (every coding session)

1. **Start:** have Claude read CLAUDE.md + the last PROGRESS.md entry and name the next step.
2. **Work:** small steps, one feature per branch.
3. **End:** update PROGRESS.md, tick boxes in this file, `git commit`.

## Weekly rhythm (4 free days, ~20 h)

| Block | Hours | Use |
|---|---|---|
| Build | 12 | Current project |
| Learn | 4 | The week's new topic + 2–3 easy algorithm problems |
| Job track | 4 | Applications, CV/LinkedIn, one write-up per finished project |

A lost week (shifts, exams, holidays) uses the buffer week. Don't double up.

## Stack and hosting (DECIDED: do not change without updating this file)

Budget is **zero**: free tiers only, no credit card.

| Part | Choice | Why / limits to know |
|---|---|---|
| Backend | Python, Django + Django REST Framework | Luka already knows it |
| Database | **Neon** PostgreSQL (free plan) | 1 GB per project, no expiry, pgvector included. Not Render Postgres: free Render databases expire after 30 days |
| Backend hosting | **Render** free web service (deploy from GitHub, Dockerfile) | Sleeps after 15 min without traffic, ~1 min to wake. 750 free hours/month = one always-on service |
| Scheduler for checks | **Cloudflare Workers** Cron Trigger (free plan), every 12 min | A ~15-line JavaScript Worker that calls Django's `/api/run-checks/` endpoint with a secret token. Django does the checking, saving and alerting in Python. The 12-min call also keeps the Render service awake (it sleeps after 15). Not every 5 min: Neon's free plan has 400 hours a month at the smallest size and Neon sleeps after 5 quiet minutes, so it would never sleep and would run out after about 17 days. Free plan: 5 cron triggers per account |
| Frontend | React (Vite), deployed as a **Render static site** | Static sites are free and never sleep |
| Alerts | **Discord** webhook | Free. A webhook URL is a secret: anyone who has it can post to the channel, so keep it in an environment variable |
| LLM + embeddings (Projects B, C) | Google Gemini API, free tier | Already used in Spotly. Keep all AI calls in one module so the provider can be swapped |
| Vector search (Project B) | pgvector on Neon (a separate Neon project) | No separate vector database needed |
| Tests + CI | pytest + GitHub Actions | Free for public repos |
| Local dev | Docker + docker-compose (Django + local Postgres) | Same setup as production |
| Secrets | Environment variables on Render / Cloudflare; `.env` locally, listed in `.gitignore` | Never commit tokens |

**Do not use for these projects:** Celery or Redis (no free always-on worker needed), Render Postgres (expires), Vercel for Django (poor fit for Django, and its free cron is too infrequent), any paid plan.

**Project B note:** its Render service is allowed to sleep (no pings), so only Project A uses the always-on hours.

Free-tier limits change. Recheck the provider's pricing page before deploying.

## The 3 projects

- **A. Uptime Monitor** (Weeks 1–3): Django/DRF + React, checks Spotly every few minutes, Discord alerts, dashboard, deployed.
- **B. Document Q&A (RAG)** (Weeks 4–6): upload documents, ask questions, answers cite sources, measured with a test set.
- **C. Spotly AI evaluation** (Week 7): Spotly already uses an AI model. Build a test set and a Python script that checks its answers, and fix the known problem of mixing facts between places.

---

## Week 0 (25–29 Nov): DONE
- [x] Repo created, local Git identity set
- [x] PLAN.md, CLAUDE.md, PROGRESS.md added, first commit
- [x] Push to GitHub (sign-in fix pending)

## Project A: Uptime Monitor

### Week 1 (30 Nov): Backend that checks
- [x] Fix GitHub sign-in, push the repo
- [x] Django + DRF: `Site` and `Check` models, migrations, admin
- [x] Check function: request the URL, store status code + response time
- [x] `/api/run-checks/` endpoint protected by a secret token (locally, trigger it by hand or with a management command)
- [x] API: current status, list of results, uptime %
- [x] 5+ pytest tests
- [ ] Job track: update CV + LinkedIn headline/about

### Week 2 (7 Dec): Alerts, dashboard, Docker
- [x] Discord "down" / "recovered" alerts with no repeat spam
- [x] React dashboard: current status + timeline of checks
- [x] Docker + docker-compose with local PostgreSQL, secrets in environment variables
- [ ] Job track: **start applying, 3 per week from now on**

### Week 3 (14 Dec): Deploy and finish
- [x] Create Neon database; deploy Django to Render; deploy React as a Render static site
- [ ] Cloudflare Worker cron calls `/api/run-checks/` every 12 minutes; confirm checks arrive
- [x] GitHub Actions: tests run on every push
- [ ] README: demo GIF, architecture diagram, setup, "what broke and how I fixed it"
- [ ] Record a 2-minute spoken explanation of the project
- [ ] LinkedIn post #1, pin the repo

## Project B: Document Q&A (RAG)

### Week 4 (21 Dec): LLM + embeddings basics
- [ ] Call an LLM API from Django; structured JSON output validated with Pydantic
- [ ] One working tool-calling example; error handling and cost limits
- [ ] Embeddings + pgvector on Neon: store chunks and retrieve relevant ones
- [ ] Apply to 3 jobs

### Week 5 (28 Dec, New Year week; lighter): Build the app
- [ ] Upload → chunk → embed → store
- [ ] Question → retrieve → answer with source citations
- [ ] Simple React front end
- [ ] Apply to 3 jobs if possible

### Week 6 (4 Jan, includes 7 Jan holiday): Evaluate, deploy, write up
- [ ] 20–30 test questions with known answers + a scoring script
- [ ] Change one thing (chunk size, prompt, or model) and measure the effect
- [ ] Deploy (Render + Neon, same pattern as Project A); README with architecture and evaluation results
- [ ] LinkedIn post #2
- [ ] Apply to 3 jobs

## Project C: Spotly AI evaluation

### Week 7 (11 Jan)
- [ ] 20+ test requests (mood, occasion, weather) with what a good answer must contain
- [ ] Python script that calls Spotly and checks: valid place IDs, open now, facts match the place's data
- [ ] Fix at least one failure it finds (e.g. facts mixed between places) and show before/after numbers
- [ ] LinkedIn post #3
- [ ] Apply to 3 jobs

## Interview-ready

### Week 8 (18 Jan)
- [ ] 2-minute spoken summary of each project (what, why, hardest bug, what you'd change)
- [ ] 10 common backend questions answered aloud (REST, SQL joins, indexes, auth, Git, Docker)
- [ ] Mock interview with someone who programs
- [ ] Review: applications sent, replies, interviews; decide the next focus

### Week 9 (25 Jan): Buffer
- [ ] Catch up on anything unchecked; otherwise extra applications and gap study

---

## Always-on habits

- Be able to explain every file. If AI wrote it, read it until you can.
- Never commit secrets. Never leave a deployed project without a README.
- From Week 2: 3–5 applications a week, each tailored to the job's stack. Check Georgian companies' own career pages, not only job boards.

## Later (not now)

TypeScript, Next.js, Kubernetes, fine-tuning models.
