# LearnEasy

LearnEasy is an interactive learning studio that connects explanation with action: **Learn → Visualize → Interact → Experiment → Understand → Assess → Improve**. The PRD PDF referenced by `agents.md` is not in this checkout, so PRD-specific acceptance remains unverified; requirements were derived from the repository (see `docs/blueprint/`).

## What is implemented

- **Accounts and sessions:** registration, login, per-device logout, sign out everywhere, password change (revokes other sessions), account deletion, sliding 30-minute sessions with a 12-hour cap, protected pages that redirect to sign-in and back.
- **Landing page (`/`):** explains the studio with a live headline (a real Linked List trace replayed in place of a word), a stack program visitors can type and watch run, and real screens of the working app captured by `app/scripts/capture-landing.mjs`.
- **Dashboard (`/dashboard`):** real totals (concepts demonstrated, evidence, lab runs, tutor sessions), the learning loop drawn as a flow from resources to demonstrated concepts with the next step highlighted, next-up recommendation, recent work and an activity tab. No fabricated metrics.
- **Quick Notes:** owner-scoped notes, folders and tags (create, rename, delete), full-text search, offline drafts stored per account, conflict resolution when a note changed elsewhere, revision history with restore, voice capture with reviewed transcripts, protected AI refinement accepted through the server, and validated Mermaid diagrams.
- **Resources and tutor:** private uploads or pasted text (notes, transcripts, PDFs, slides, code), pgvector + full-text hybrid retrieval with owner and timestamp limits enforced in SQL, persisted tutor conversations, grounded answers whose every claim is citation-verified, and a source view that opens the cited passage.
- **Code Lab:** deterministic Linked List, Stack and Queue labs (learner code is never executed), step/replay controls, persisted runs, and predictions judged by the server against the stored trace.
- **Brain showcase:** procedural 3D schematic, accessible region list, 2D fallback, server-judged identification quiz, and optional hand gestures processed locally with self-hosted MediaPipe assets.
- **Adaptive learning and interviews:** quiz, teach-back, prediction and interview evidence; concept states from evidence only; recommendations for concepts not yet demonstrated; topic-scoped mock interviews that can be resumed.

Without provider keys every AI feature runs on demo providers (`mode: "demo"` in API responses): answers are extracted from your own resources with citations, and features that need a provider say so where they are used. Settings → AI providers shows whether a provider is connected. The interface has light and dark themes.

## Stack

- **Web:** Next.js 16 (App Router), React 19, strict TypeScript, Tailwind CSS 4, Zustand, Zod, Monaco, React Three Fiber/drei, Mermaid, MediaPipe Tasks Vision, lucide-react, Framer Motion.
- **API:** Python 3.11, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, PostgreSQL 16 with pgvector.
- **Quality:** pytest (+ PostgreSQL suites), Vitest + Testing Library, Playwright smoke tests, ESLint, Prettier, OpenAPI-generated TypeScript types, GitHub Actions.

## Architecture

```text
Browser ── HTTPS ──▶ Caddy (TLS, headers, body limits) ──▶ web (Next.js standalone)
                                              └─ /api/* ─▶ api ×N (FastAPI, stateless) ──▶ PostgreSQL + pgvector
                                                          worker (durable jobs) ───────────┘
```

Routes are thin, business rules live in services, and owner-filtered queries live in repositories. Services raise domain errors that map to one error envelope with stable codes. Jobs (transcription, refinement, embedding) are rows in PostgreSQL claimed with `FOR UPDATE SKIP LOCKED`, retried with backoff and re-queued if a worker dies. Rate limits are server-configured policies stored in PostgreSQL so several API instances share them. Full design: `docs/blueprint/ARCHITECTURE.md` and `docs/blueprint/SYSTEM_DESIGN.md`.

## Repository structure

```text
api/
  app/api/          dependencies (auth, CSRF), pagination, versioned router, route modules
  app/core/         settings, security (JWT, CSRF, Argon2), errors, modes, rate limiting, logging, headers
  app/models/       SQLAlchemy models (users, notes, jobs, resources, tutor, learning, code lab, operations)
  app/repositories/ owner-filtered queries
  app/services/     notes, revisions, transcription, refinement, jobs, RAG, code lab, assessment, interview
  app/modules/tutor/ tutor prompt policy, schemas and session service
  app/workers/      background worker entry point
  alembic/          migrations 0001–0008
  tests/            unit, API, migration and PostgreSQL integration tests
app/
  src/app/          App Router pages and styles
  src/components/   shell (auth guard, account menu), dashboard, auth form, UI states
  src/features/     notes, rag (resources + tutor), code-lab, learning, interview, subject-lab, labs, settings
  src/lib/          shared HTTP client and session helpers
  e2e/              Playwright smoke tests
deploy/Caddyfile    production reverse proxy
docs/blueprint/     analysis, requirements, architecture, design, roadmap, test strategy
```

## Run locally with Docker (recommended)

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Compose starts PostgreSQL with pgvector, runs migrations once (`migrate`), then the API, the background worker and the web app. Open http://localhost:3000 (landing page; the studio is at `/dashboard` after signing in). API health: http://localhost:8000/api/v1/health/ready. Interactive API docs: http://localhost:8000/docs.

## Run without Docker

Requirements: Python 3.11, Node.js 22 (`.nvmrc`), and a PostgreSQL 16 database with the `vector` extension.

```powershell
# API (jobs run inline in this mode; set JOBS_INLINE=false and start the worker for durable jobs)
Set-Location api
pip install -r requirements-dev.txt
$env:DATABASE_URL = "postgresql+psycopg://learneasy:learneasy-local-only@localhost:5432/learneasy"
alembic upgrade head
uvicorn app.main:app --reload
# optional, in another terminal: python -m app.workers.run

# Web
Set-Location ../app
npm ci
npm run dev
```

## Configuration

All settings are environment variables; `.env.example` lists every one with a safe local default. Key ones:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL URL (SQLite only in tests) |
| `SECRET_KEY` | Signs session tokens. Production requires a unique value of at least 32 characters |
| `ENVIRONMENT`, `COOKIE_SECURE`, `CORS_ORIGINS` | `production` enforces secure cookies, a strong secret and explicit origins |
| `RATE_LIMIT_BACKEND`, `RATE_LIMIT_*` | `memory` (one process) or `postgres` (shared); limits as `<count>/<seconds>` |
| `JOBS_INLINE` | `true` runs jobs inside the API; `false` leaves them to the `worker` service |
| `LLM_*`, `REFINEMENT_*`, `TUTOR_*`, `ASSESSMENT_*` | OpenAI-compatible chat provider (shared default plus per-feature overrides) |
| `EMBEDDING_*` | OpenAI-compatible embeddings. Changing `EMBEDDING_DIMENSIONS` needs a migration |
| `TRANSCRIPTION_*` | Whisper-compatible speech-to-text; audio is deleted after transcription unless `TRANSCRIPTION_RETAIN_AUDIO=true` |
| `NEXT_PUBLIC_API_URL` | Browser-visible API origin; empty means same origin (production) |

Live providers receive learner text (notes, questions, retrieved excerpts). Confirm their retention terms before enabling them; the UI labels when a feature runs live. Never commit `.env` files.

## Database and migrations

Migrations `0001`–`0008` create users, notes, resources and chunks, AI jobs, learning records, session revocation, shared rate limits, pgvector embeddings, Code Lab runs and tutor sessions. Compose runs them as a one-off `migrate` service. Manually: `cd api && alembic upgrade head`.

## Tests and quality checks

```powershell
Set-Location api
pytest                                   # SQLite unit/API tests
$env:TEST_DATABASE_URL = "postgresql+psycopg://user:pass@localhost:5432/empty_test_db"
pytest                                   # adds PostgreSQL migration, drift, pgvector, rate-limit and job suites

Set-Location ../app
npm run lint; npm run format:check; npm run typecheck; npm test; npm run build
npm run e2e                              # Playwright smoke tests against a running stack
```

CI (`.github/workflows/ci.yml`) runs all of these, plus the generated-types check, dependency audits, an image check (no `.env` files, non-root) and a vulnerability scan.

## Production deployment

```powershell
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

`.env.production` must set `LEARNEASY_DOMAIN`, `POSTGRES_PASSWORD` and `SECRET_KEY`. The production stack serves web and API on one HTTPS origin through Caddy (automatic certificates), runs two API replicas with a shared PostgreSQL rate limiter, a worker, and one-off migrations. Containers run as non-root with read-only file systems; API docs are hidden. Back up the `postgres_data` volume (or use a managed PostgreSQL with pgvector and point-in-time recovery).

## Security notes

Sessions are short-lived JWTs in `HttpOnly`, `SameSite=Lax` cookies, revocable per device or everywhere. State-changing requests require a double-submit CSRF token. Every user-owned query filters by the session owner and returns 404 for anything else. Uploads are allow-listed and size-bounded while streaming. Rate limits cannot be changed by clients. API and web send security headers, including a Content-Security-Policy. Logs never contain request bodies, query strings, note text or credentials. AI output is schema-validated and citations are verified before display. The Monaco editor still loads from `cdn.jsdelivr.net`, which the CSP allows.

## Known limitations

- `docs/PRD.pdf` is missing; product acceptance against it is unverified.
- Demo embeddings are token hashing, not semantic; demo answers are extractive. Live quality depends on the configured providers.
- No email-based password reset (needs an email provider).
- The Brain model is a simplified procedural schematic, not anatomy.
- Manual screen-reader and device camera testing have not been done.

## Contributing

Read `agents.md` and `app/AGENTS.md` first. Keep routes thin, add tests for new behaviour, regenerate `app/src/types/api.gen.ts` with `npm run gen:api` after API changes, and keep `task.md`, `README.md`, `docs.md` and `docs/blueprint/TASK_TRACKER.md` limited to verified behaviour.
