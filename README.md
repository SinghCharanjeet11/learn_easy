# LearnEasy

LearnEasy is an interactive learning studio for connecting explanation with action: **Learn → Visualize → Interact → Experiment → Understand → Assess → Improve**. The current repository implements the foundation and several working learning modules. It is not a finished general-purpose learning platform: the PRD PDF referenced by `agents.md` is not in this checkout, so PRD-specific acceptance remains unverified.

## Vision and problem

Many learning tools separate explanations, practice, and personal notes. LearnEasy brings those activities into one workspace so learners can ask about their own material, experiment with a deterministic data-structure lab, preserve notes, and use stored assessment evidence to choose a next step.

## What is implemented

- Cookie-based account registration, login, logout, and current-user session.
- A data-backed dashboard with learning recommendations, evidence-based progress, recent notes, and recent interview practice sessions. Lab runs are not persisted and are clearly identified as unavailable activity history.
- Quick Notes with owner-scoped CRUD, folders, tags, search, local draft recovery, raw revisions, version checks, reviewed voice transcription, protected refinement suggestions, and validated diagrams.
- Private learning-resource ingestion and timestamp-bounded retrieval with citations verified against retrieved chunks.
- A deterministic Linked List Code Lab. Learner code is never executed.
- A procedural Brain showcase, accessible region list, optional browser-local hand gestures, and practice questions.
- Assessment evidence, revision recommendations, and mock interview practice.

Some AI adapters and embeddings use explicit demo behavior when credentials are absent. Demo mode never claims to have transcribed or generated content that it did not produce.

## Screenshots

Replace these placeholders with current screenshots saved under `docs/screenshots/`. Keep personal notes, email addresses, tokens, API keys, and private learning resources out of screenshots.

<!-- Replace the paths below with committed, sanitized screenshots. -->

![Dashboard screenshot placeholder](docs/screenshots/dashboard.png)

![Quick Notes screenshot placeholder](docs/screenshots/quick-notes.png)

![Interactive lab screenshot placeholder](docs/screenshots/linked-list-lab.png)

## Stack

- **Web:** Next.js App Router 16, React 19, strict TypeScript, Tailwind CSS 4, Zustand, Zod, Monaco, React Three Fiber/drei, Mermaid, and MediaPipe Tasks Vision.
- **API:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, PostgreSQL, and pytest.
- **Contracts and checks:** OpenAPI-generated TypeScript API types, ESLint, TypeScript, Vitest, Testing Library, Docker Compose.

## Architecture

The `app/` package is a client-rendered Next.js workspace organized by route and feature. It calls the `api/` FastAPI service with HTTP-only cookie credentials. The API exposes versioned JSON endpoints under `/api/v1`, keeps route handlers thin, and separates SQLAlchemy models, repositories, schemas, and service logic. PostgreSQL stores users, notes/revisions, learning resources/chunks, AI jobs, concepts/evidence, assessments, and interview sessions. External provider calls are behind adapters; no learner code is executed.

The generated frontend contract is `app/src/types/api.gen.ts`, derived from the live API schema by `npm run gen:api`.

## Repository structure

```text
api/
  app/api/          FastAPI dependencies, versioned router, endpoint modules
  app/core/         settings, security, errors, rate limiting, request logging
  app/db/           SQLAlchemy base and session factory
  app/models/       persistent data models
  app/repositories/ owner-filtered data access
  app/schemas/      request and response contracts
  app/services/     notes, RAG, code lab, diagrams, learning and AI adapters
  alembic/          database migrations
  tests/            API, service and migration behavior tests
app/
  src/app/          App Router pages and global design tokens
  src/components/   app shell, auth, dashboard and state primitives
  src/features/     notes, RAG, code lab, learning, interview, Brain and gestures
  src/lib/           typed API/session client
  src/stores/        Zustand session and tutor context
  src/types/         generated OpenAPI declarations
docs/                architecture decisions and product documentation
```

## Prerequisites

- Docker Desktop with Compose (recommended for the full local stack), or Python 3.11+ and Node.js/npm compatible with the lockfile.
- PostgreSQL 16 when running the API outside Compose.
- Browser permission for microphone/camera only when the learner explicitly starts voice capture or enables gestures.

## Install and configure

```powershell
Copy-Item .env.example .env
```

For development, the example values are local-only. Before any deployment, set a unique random `SECRET_KEY`, set `COOKIE_SECURE=true`, use explicit HTTPS `CORS_ORIGINS`, and provide private database credentials. The API loads environment variables (and `.env` relative to its working directory); Compose passes the root `.env` values to services.

### Environment variables

| Variable | Purpose | Default / requirement |
| --- | --- | --- |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Compose database initialization | Local-only defaults in `.env.example` |
| `DATABASE_URL` | SQLAlchemy PostgreSQL URL | Compose default points at its `postgres` service |
| `SECRET_KEY` | Signs short-lived session JWTs | Local placeholder only; production requires a unique value of at least 32 characters |
| `ENVIRONMENT` | Runtime security profile | `development`; `production` enforces secret and cookie checks |
| `COOKIE_SECURE` | HTTPS-only auth cookies | `false` for local HTTP; must be `true` in production |
| `CORS_ORIGINS` | Comma-separated browser origins | `http://localhost:3000`; production must be explicit, never `*` |
| `AUTH_RATE_LIMIT`, `AUTH_RATE_WINDOW_SECONDS` | In-process per-IP request limits | `10` requests per `60` seconds per route |
| `RESOURCE_UPLOAD_MAX_BYTES` | Resource upload size limit | `10000000` bytes |
| `TRANSCRIPTION_MAX_BYTES` | Voice upload size limit | `20000000` bytes |
| `TRANSCRIPTION_RETAIN_AUDIO` | Store uploaded audio in the job record | `false`; opt in only after reviewing retention requirements |
| `TRANSCRIPTION_API_URL`, `TRANSCRIPTION_API_KEY` | Optional Whisper-compatible transcription adapter | Empty uses explicit demo mode |
| `REFINEMENT_API_URL`, `REFINEMENT_API_KEY`, `REFINEMENT_MODEL` | Optional OpenAI-compatible refinement, teach-back and interview question provider | Empty credentials use deterministic/demo adapters |
| `NEXT_PUBLIC_API_URL` | Browser-visible API origin | `http://localhost:8000` |

`NEXT_PUBLIC_API_URL` is public configuration, never a secret. Do not commit `.env` files.

## Database and migrations

Compose waits for PostgreSQL health and runs `alembic upgrade head` before starting the API. To migrate a separately running database:

```powershell
Set-Location api
alembic upgrade head
```

Migration history currently creates users, Quick Notes, RAG resources/chunks, and AI/learning/interview tables with starter concepts and assessments. The migration command must target a fresh PostgreSQL database for a clean setup.

## Start the application

From the repository root:

```powershell
docker compose up --build
```

Open the web app at `http://localhost:3000`. The API health endpoint is `http://localhost:8000/api/v1/health`; interactive API documentation is `http://localhost:8000/docs`.

To run packages separately, install `api/requirements.txt`, provide `DATABASE_URL` and `SECRET_KEY`, then run `uvicorn app.main:app --reload` from `api/`. Run `npm ci` and `npm run dev` from `app/`.

## AI providers and demo mode

Provider keys are optional. Without a configured transcription provider, the transcription adapter reports demo mode and does not invent transcript text. Refinement uses a labeled identity/demo result; diagrams use deterministic note-derived labels; RAG uses deterministic hashing, lexical retrieval, pass-through reranking, and extractive claims; interview questions use role-targeted demo questions. Teach-back uses a deterministic rubric check unless the configured compatible provider responds with a schema-valid score. API responses and relevant UI controls show mode. The procedural Brain asset is a clearly labeled educational schematic, not a clinical model.

Live refinement, interview and teach-back requests send learner text to the configured provider. Confirm the provider's retention and processing terms before enabling it for real learner data. RAG answer generation currently remains extractive demo behavior; API keys do not enable a live tutor answerer.

## API and contracts

API base path: `/api/v1`. Interactive endpoint reference: `/docs` (Swagger UI) and `/openapi.json` on the running API. To refresh frontend declarations while the backend is running:

```powershell
Set-Location app
npm run gen:api
```

Mutating cookie-authenticated endpoints require the CSRF header used by the API client. See `docs.md` for examples, data contracts, and error envelopes.

## Tests and quality checks

```powershell
Set-Location api
pytest
alembic upgrade head
Set-Location ../app
npm run typecheck
npm run lint
npm test
npm run build
```

Root-level shortcuts are available through `make test`, `make lint`, `make typecheck`, `make build`, and `make dev` where Make is installed. Compose smoke checks require a working Docker daemon.

## Security notes

Session JWTs are short-lived and held in `HttpOnly`, `SameSite=Lax` cookies; unsafe authenticated requests use a double-submit CSRF token. API CORS credentials are restricted to configured origins. Owner IDs are applied to user-owned reads and writes. Uploads have allowlists, bounded reads, sanitized names, and parser validation. Request logs record request IDs, method, route path, status and duration, but not bodies, query strings, credentials, note text, or provider responses. Rate limits are in-process and intended for development/single-instance use, not a production abuse-control boundary. Review the **Known limitations** section in `docs.md` before deployment.

## Roadmap

- Durable background job processing and production-ready distributed rate limiting.
- Persisted Code Lab run history and a broader data-structure catalog.
- Production RAG embedding/reranking and grounded live tutor generation.
- More assessments, learning subjects, interview history tools, browser/device accessibility checks, and deployment hardening.
- Obtain and review the missing `docs/PRD.pdf` before claiming full product or security-section acceptance.

## Contributing

Read `agents.md` and `app/AGENTS.md` before making changes. Preserve generated API types by regenerating them from OpenAPI, keep routes thin, add tests for new behavior, and update `task.md`, `README.md`, and `docs.md` to reflect only verified functionality. Keep secrets and personal learner data out of commits and fixtures.
