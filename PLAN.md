# PLAN.md — Junior Developer → AI-capable Full-Stack Engineer

**Goal:** get hired (Georgia + remote) as a junior backend/full-stack developer who can build and evaluate AI features.
**Start:** Mon 30 Nov 2026 · **Length:** 16 weeks (to ~mid-March 2027) · **Budget:** ~15–18 focused hours/week
**Rule:** quality over quantity. 3 flagship projects, deployed and explained well, beat 20 half-finished ones.

---

## Session ritual (every coding session)

1. **Start:** have Claude read CLAUDE.md + the last PROGRESS.md entry and name the next step.
2. **Work:** small steps, one feature per branch.
3. **End:** update PROGRESS.md, tick boxes in this file, `git commit`.

## Weekly rhythm (4 free days)

| Block | Hours | Use |
|---|---|---|
| Deep build 1 | 5 | Flagship project work |
| Deep build 2 | 5 | Flagship project work or the week's learning topic |
| Learning/practice | 3 | Docs, tutorials, small exercises, 2–3 easy algorithm problems |
| Write-up + job track | 2–3 | README, LinkedIn post, applications (from Week 8) |

If a week is lost to work or exams, **do not double up**. Move the unchecked boxes to the next week.

## The 3 flagship projects

- **A. Spotly Uptime Monitor** — Django/DRF + React, checks every few minutes, Telegram alerts, timeline dashboard, deployed. Shows: backend, background jobs, deployment, monitoring.
- **B. Document Q&A (RAG)** — upload documents, ask questions, answers cite sources. Shows: LLM API, embeddings, vector search, evaluation.
- **C. Spotly AI upgrade** — LLM-powered "where should I go right now?" with structured output + a test set measuring quality. Shows: AI feature in a real product, evaluation.

---

## Phase 1 — Real fundamentals (Weeks 1–6)

### Week 1 (30 Nov) — Setup + monitor skeleton
- [ ] Create project repo for Project A with README, CLAUDE.md, PROGRESS.md, PLAN.md
- [ ] Scope Project A on one page: what is in v1, what is not
- [ ] Django project + DRF: `Target` and `CheckResult` models, migrations, admin
- [ ] Rebuild the Django/DRF flow from a blank folder **without copying** from old projects
- [ ] Commit on a feature branch, open a pull request to yourself

### Week 2 (7 Dec) — Checks that run
- [ ] A function that pings Spotly, records status + response time
- [ ] Run it on a schedule (Celery + Redis, or a simple scheduler to start)
- [ ] API endpoints to list results and current status
- [ ] First tests with pytest (at least 5 meaningful ones)

### Week 3 (14 Dec) — Telegram alerts + React dashboard
- [ ] Telegram bot sends "down" and "recovered" alerts (no duplicate spam)
- [ ] React dashboard: current status + timeline of recent checks
- [ ] Handle errors and timeouts properly

### Week 4 (21 Dec) — Docker + PostgreSQL
- [ ] Dockerfile + docker-compose (app, database, worker)
- [ ] Move from SQLite to PostgreSQL
- [ ] Environment variables for secrets; none committed to Git
- [ ] Learn what each Docker command does as you run it

### Week 5 (28 Dec) — Deploy
- [ ] Deploy Project A to one cloud provider (pick one, stay with it)
- [ ] Live URL + HTTPS; monitor is really watching Spotly
- [ ] Basic CI: tests run automatically on every push (GitHub Actions)

### Week 6 (4 Jan) — Polish Project A
- [ ] README: demo GIF, architecture diagram, setup steps, "what went wrong and how I fixed it"
- [ ] You can explain every file in the project out loud (record yourself once)
- [ ] LinkedIn post #1: Project A write-up
- [ ] GitHub profile: pin Project A, clean old repos

---

## Phase 2 — The AI layer (Weeks 7–13)

### Week 7 (11 Jan) — LLM API basics
- [ ] Call an LLM API from your Django backend
- [ ] Structured JSON output validated with Pydantic
- [ ] Tool calling: one simple example that works
- [ ] Handle API errors, retries, cost limits

### Week 8 (18 Jan) — Embeddings + search · **job search starts**
- [ ] Understand embeddings, chunking, similarity search (write it in your own words)
- [ ] Postgres + pgvector set up
- [ ] Ingest a few documents and retrieve relevant chunks
- [ ] Update CV and LinkedIn; apply to 3 jobs this week (even if not ready)

### Week 9 (25 Jan) — Project B: RAG app
- [ ] Upload documents → chunk → embed → store
- [ ] Ask a question → retrieve → answer with source citations
- [ ] Simple React front end
- [ ] Apply to 3 jobs

### Week 10 (1 Feb) — Evaluate it
- [ ] Write 20–30 test questions with known correct answers
- [ ] Script that scores answers (right/wrong, source correct)
- [ ] Change one thing (chunk size, prompt, model) and **measure** whether it helped
- [ ] Apply to 3 jobs

### Week 11 (8 Feb) — Deploy + polish Project B
- [ ] Deploy Project B; reuse what you learned in Week 5
- [ ] README with architecture diagram and the evaluation results
- [ ] LinkedIn post #2: what the evaluation taught you
- [ ] Apply to 3 jobs

### Week 12 (15 Feb) — Project C: AI inside Spotly
- [ ] LLM-powered place recommendation with structured output
- [ ] Fallback if the model fails or returns nonsense
- [ ] Small test set measuring recommendation quality
- [ ] Apply to 3 jobs

### Week 13 (22 Feb) — Finish C + security basics
- [ ] Deploy and write up Project C
- [ ] Review all 3 projects for: leaked secrets, missing input validation, no auth on sensitive endpoints
- [ ] LinkedIn post #3
- [ ] Apply to 3 jobs

---

## Phase 3 — Interview-ready (Weeks 14–16)

### Week 14 (1 Mar) — Explain your work
- [ ] 2-minute spoken summary of each project (what, why, hardest bug, what you'd change)
- [ ] 10 common backend questions answered aloud (REST, SQL joins, indexes, auth, Git, Docker)
- [ ] Mock interview with a friend or cousin Guja

### Week 15 (8 Mar) — Gaps
- [ ] List the 5 questions you could not answer in interviews/mocks; study each properly
- [ ] Algorithm practice: easy problems on arrays, strings, hash maps
- [ ] Apply to 5 jobs

### Week 16 (15 Mar) — Review and decide
- [ ] Count: applications sent, replies, interviews. What is the pattern?
- [ ] Decide next 8 weeks: another flagship, TypeScript, cloud certification, or open-source contributions
- [ ] Update this plan

---

## Always-on habits

- Every project: you must be able to explain every file. If AI wrote it, read it until you can.
- One LinkedIn post per finished project, written about what you learned and what broke.
- Never commit secrets. Never leave a deployed project without a README.
- Applications: aim for 3–5 a week from Week 8. Tailor each to the job's stack.
- Local market: also look at Georgian companies' direct career pages and local developer communities, not only job boards. Remote: focus on roles that list Python/Django/LLM APIs.

## Later (not now)

TypeScript, Next.js, Kubernetes, fine-tuning models. Useful, but none are needed for the first offer.
