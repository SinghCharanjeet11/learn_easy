# LearnEasy — Project Analysis

| | |
|---|---|
| Document | PROJECT_ANALYSIS.md (Phase 1 deliverable) |
| Date | 2026-11-03 |
| Scope | Every file in the checkout: `api/` (FastAPI), `app/` (Next.js), root configuration, `docs/` |
| Method | Full read of every hand-written file in the checkout (166 files in total; the generated `api.gen.ts`, the lockfile and the favicon were inspected by search or presence), backend test run, targeted defect probes, migration check, frontend install/lint/typecheck/test/build (see §14 Evidence) |
| Status legend | ✅ Fully implemented & verified · 🟡 Partially implemented · ❌ Missing · 🔧 Implemented but requires modification (defect / design gap) |

> **Primary-source gap.** `agents.md` names `docs/PRD.pdf` as the "primary source of truth". That file is **not in the checkout**. Requirements in this blueprint come from `agents.md`, `README.md`, `docs.md`, `task.md`, `docs/decisions.md`, and the code itself. Anything that can only come from the PRD is marked as an **assumption** or **open question**.

---

## 1. Project overview and objectives

LearnEasy is an **interactive AI learning studio**. Its core product loop, defined in `agents.md`, is:

**Learn → Visualize → Interact → Experiment → Understand → Assess → Improve**

The repository puts these activities in one authenticated workspace:

| Loop stage | Realised today by |
|---|---|
| Learn | Grounded tutor over the learner's own uploaded resources (RAG) |
| Visualize | Linked List pointer visualiser, note-derived Mermaid diagrams, procedural 3D Brain |
| Interact | Step/replay controls, region selection, optional hand gestures |
| Experiment | Restricted-DSL Linked List Code Lab (learner code is never executed) |
| Understand | Quick Notes with raw history, voice capture, protected AI refinement |
| Assess | Quiz, prediction, teach-back, mock-interview evidence |
| Improve | Evidence-derived concept states and "smallest useful revisit" recommendations |

Product principles that cannot be negotiated (`agents.md`):
- Real functionality only: no fabricated metrics, AI output or citations.
- Without an API key, the app runs in clearly labelled **demo mode**.
- Every external AI service sits behind an adapter.
- No code execution.
- Every AI output is schema-validated.
- Raw notes are immutable history.
- Timestamp bounds are enforced in the retrieval SQL.
- Camera and microphone only start on explicit user action.
- Secrets live only in environment variables.

The README describes itself accurately: *"It is not a finished general-purpose learning platform."*

---

## 2. Existing technology stack

| Layer | Technology (version from lockfiles/requirements) | Notes |
|---|---|---|
| Frontend framework | Next.js **16.4.4** App Router, React **19.3**, TypeScript strict | `app/AGENTS.md` warns that this Next version has breaking changes; read `node_modules/next/dist/docs/` before writing framework code. `next.config.ts` enables `cacheComponents`, `partialPrefetching`, `experimental.agentFeedback` |
| Styling | Tailwind CSS 4 (Turbopack loader) + hand-written tokens in `globals.css` (312 lines) | Most styling is custom CSS classes, not Tailwind utilities |
| Client state | Zustand 5 (`session`, `tutor-context` stores) | |
| Validation (client) | Zod 4 | Code-lab events, diagram specs |
| Editors / viz | Monaco (`@monaco-editor/react`), React Three Fiber 9 + drei 10, three 0.187, Mermaid 12 | |
| Vision | `@mediapipe/tasks-vision` 1.2 | WASM and model are **loaded at runtime from jsdelivr / storage.googleapis.com** |
| Frontend tests | Vitest 3, Testing Library, jsdom | 8 test files |
| Backend | Python 3.11, FastAPI 0.136.3, Pydantic v2 (2.14 resolved), pydantic-settings | |
| Persistence | SQLAlchemy 2 (2.1.6 resolved), Alembic, PostgreSQL 16 (psycopg 3) | SQLite is used only in tests |
| Security libs | argon2-cffi (password hashing), python-jose (HS256 JWT) | |
| Parsing / HTTP | pypdf, python-multipart, httpx (provider calls) | |
| Backend tests | pytest + FastAPI TestClient on in-memory SQLite | 8 test files, **38 tests** |
| Contract | `openapi-typescript` → `app/src/types/api.gen.ts` (2,776 lines, generated) | |
| Containers | Docker Compose: `postgres:16-alpine`, `backend`, `frontend` | |
| Tooling | ESLint 9 (next core-web-vitals + TS), Makefile | |

**Fixed-stack items in `agents.md` that are not installed:** Framer Motion, lucide-react, Prettier, Playwright. The layout in `agents.md` says `frontend/` and `backend/`; the actual directories are `app/` and `api/`.

---

## 3. Repository structure

```text
learn_easy/
├── .env.example            Environment template (local-only placeholder values)
├── .gitignore              Ignores .env*, venvs, node_modules, .next, sqlite files
├── agents.md               Agent/product rules (stack, non-negotiables, DoD, UX direction)
├── README.md               Setup, env vars, security notes, roadmap
├── docs.md                 System/developer documentation (17 sections)
├── task.md                 Delivery tracker ([x]/[ ]/[~])
├── docs/decisions.md       Architecture decisions log
├── docker-compose.yml      postgres + backend + frontend
├── Makefile                dev/test/lint/typecheck/build/migrate shortcuts
├── api/                    FastAPI service
│   ├── Dockerfile          python:3.11-slim, runs `alembic upgrade head && uvicorn`
│   ├── alembic/            env.py + 4 migrations (0001–0004)
│   ├── app/
│   │   ├── main.py         App factory: CORS, exception handlers, request logging, router
│   │   ├── api/deps.py     get_current_user (cookie JWT), require_csrf (double-submit)
│   │   ├── api/v1/router.py   /api/v1 composition
│   │   ├── api/routes/     auth, health, notes, note_library, resources, code_lab, learning
│   │   ├── core/           config, security, exception, logging, rate_limit
│   │   ├── db/             Declarative Base, engine/session, get_db
│   │   ├── models/         user, note, ai_notes, resource, learning
│   │   ├── repositories/   notes, resources (owner-filtered queries)
│   │   ├── schemas/        Pydantic contracts per domain
│   │   ├── services/       auth, notes, note_ai, diagrams, learning, rag/*, code_lab/*
│   │   └── modules/tutor/  prompt.py, schemas.py, service.py — ⚠ ALL THREE FILES ARE EMPTY
│   └── tests/              conftest + 7 test modules + 2 fixtures
└── app/                    Next.js client
    ├── Dockerfile          node:22-alpine, single stage, `npm run build && npm start`
    └── src/
        ├── app/            Route entries (each 3–5 lines) + globals.css; [area] catch-all placeholder
        │                   ⚠ `src/app/l` is an empty stray file
        ├── components/     layout/app-shell, auth/auth-form, dashboard, ui/states
        ├── features/       notes, rag, code-lab, learning, interview, subject-lab
        ├── lib/api.ts      Auth-only API client
        ├── stores/         session (user + csrf), tutor-context (Brain region)
        └── types/api.gen.ts  Generated OpenAPI types
```

There is no `.github/` folder (no CI), no `.dockerignore` in either package, and no `app/public/` folder.

**Version control:** git repository on branch `developing`, with 2 commits (`23ac0bc`, `c7a33b4`, both titled "LearnEasy") and remote `origin` = `github.com/SinghCharanjeet11/learn_easy` (`origin/HEAD → developing`). There is no `main` branch and no tags.

---

## 4. Current backend architecture

The backend is a layered monolith inside a single FastAPI process:

```text
HTTP ─▶ Middleware (CORS → request-id/logging)
      ─▶ Router /api/v1 ─▶ Route handler
            Depends: get_db, get_current_user, require_csrf, check_route_rate_limit
      ─▶ Service (business rules)  ─▶ Repository (owner-filtered SQL) ─▶ PostgreSQL
                                 └─▶ Adapter (provider HTTP via httpx, or deterministic demo)
      ─▶ FastAPI BackgroundTasks (in-process) for transcription/refinement jobs
```

**Cross-cutting behaviour (verified in code):**

| Concern | Implementation | File |
|---|---|---|
| Configuration | `pydantic-settings` `Settings`, `lru_cache`d. Production validator rejects short or placeholder `SECRET_KEY`, `COOKIE_SECURE=false`, and `*` CORS | `core/config.py` |
| Error envelope | `{"error":{code,message,details},"request_id","mode"}`; validation details omit submitted values. ⚠ `mode` is hard-coded to `"demo"` | `core/exception.py` |
| Request logging | Validates or creates `X-Request-ID`; logs method, path, status and duration only; unhandled exceptions become a 500 envelope | `core/logging.py` |
| Rate limiting | Process-local `dict[str, deque]` keyed by `client.host:route_path` | `core/rate_limit.py` |
| Auth | Cookie `access_token` (HS256 JWT, 30 min, `sub`=user id) | `api/deps.py`, `core/security.py` |
| CSRF | Double-submit: `csrf_token` cookie (not HttpOnly) must equal the `X-CSRF-Token` header (`hmac.compare_digest`) | `api/deps.py` |
| DB session | One sync `Session` per request; `pool_pre_ping` | `db/session.py` |

**Layering compliance.** Repositories exist for notes and resources only. Several routes do data access inline, against the "thin routes" rule:
- `notes.py`: transcription and refinement job creation and polling, AI settings writes.
- `resources.py`: resource delete.

Services import and raise `fastapi.HTTPException`, which couples the domain layer to HTTP; `learning.py` even imports it inside functions. The learning, interview and AI-job domains have no repositories at all.

---

## 5. Existing modules and their responsibilities

| Module | Backend | Frontend | Responsibility |
|---|---|---|---|
| Platform | `main.py`, `core/*`, `db/*`, `routes/health.py` | `app/layout.tsx`, `globals.css` | Bootstrap, config, logging, errors, health |
| Auth | `routes/auth.py`, `services/auth.py`, `schemas/auth.py`, `models/user.py` | `components/auth/auth-form.tsx`, `lib/api.ts`, `stores/session.ts` | Register, login, logout, me |
| Dashboard | composes `/learning/home`, `/notes/recent`, `/learning/interviews/recent` | `components/dashboard/dashboard.tsx` | Evidence-backed overview, sign-out |
| Quick Notes | `routes/notes.py`, `routes/note_library.py`, `services/notes.py`, `repositories/notes.py`, `models/note.py` | `features/notes/*` | Notes CRUD, versions, revisions, folders, tags, search, local drafts |
| Voice capture | `services/note_ai.py` (transcription), `models/ai_notes.py` | `features/notes/voice-capture.tsx` | Mic capture → async ASR job → reviewed append |
| Refinement | `services/note_ai.py` (masking, provider, job) | `notes-workspace.tsx` | Protected-span AI polishing with stale discard |
| Diagrams | `services/diagrams.py`, `schemas/note_ai.py` | `features/notes/note-diagram-panel.tsx`, `diagrams.ts` | Detect → spec → validated Mermaid |
| Resources (RAG ingest) | `routes/resources.py`, `services/rag/{ingestion,chunking,adapters}.py`, `models/resource.py` | `features/rag/resources-workspace.tsx` | Upload, source-aware chunking, demo embeddings |
| Retrieval & answers | `services/rag/{retrieval,generation}.py`, `repositories/resources.py` | `features/rag/tutor-workspace.tsx`, `citation-chip.tsx` | Filtered hybrid retrieval, extractive answers, citation verification |
| Tutor module | `modules/tutor/*` — **empty** | — | Intended: prompt policy, contracts, orchestration |
| Code Lab | `routes/code_lab.py`, `services/code_lab/linked_list.py`, `schemas/code_lab.py` | `features/code-lab/*` | Restricted DSL → deterministic events → client replay |
| Subject Lab (Brain) | concepts seeded in `0004` migration | `features/subject-lab/brain-*` | Procedural R3F model, region list, 2D fallback, spatial quiz |
| Gestures | — | `features/subject-lab/gesture-*` | MediaPipe hand landmarks → `GestureMapper` commands |
| Adaptive learning | `routes/learning.py`, `services/learning.py`, `models/learning.py` | `features/learning/*` | Evidence, state derivation, recommendations, misconceptions |
| Mock interview | same as above | `features/interview/interview-workspace.tsx` | Role-targeted questions, rubric scorecard, follow-ups |

---

## 6. API inventory (verified from route code and generated OpenAPI)

All paths are prefixed `/api/v1`. **Auth** = `get_current_user`. **CSRF** = `require_csrf`. **RL** = rate-limited.

| # | Method | Path | Auth | CSRF | RL | Handler → service | Notes |
|---|---|---|---|---|---|---|---|
| 1 | GET | `/health` | – | – | – | inline | Always `{"status":"ok","mode":"demo"}`; no DB check |
| 2 | POST | `/auth/register` | – | – | ✔ | `register_user` | 201 + cookies; 409 duplicate |
| 3 | POST | `/auth/login` | – | – | ✔ | `authenticate_user` | 401 generic message |
| 4 | POST | `/auth/logout` | ✔ | ✔ | ✔ | inline | Clears cookies only; JWT stays valid until expiry |
| 5 | GET | `/auth/me` | ✔ | – | ✔ ⚠ | inline | Shares the auth brute-force limiter (10/min/IP) |
| 6 | GET | `/notes?q=` | ✔ | – | – | repo `list_notes` | PG full-text or ILIKE; **unpaginated** |
| 7 | GET | `/notes/recent` | ✔ | – | – | repo | 4 previews |
| 8 | POST | `/notes` | ✔ | ✔ | – | `create_note` | Sets ETag; writes revision v1 |
| 9 | GET | `/notes/{id}` | ✔ | – | – | repo | ETag |
| 10 | PATCH, PUT | `/notes/{id}` | ✔ | ✔ | – | `save_note` | Requires If-Match or `base_version` (428/409/400) |
| 11 | DELETE | `/notes/{id}` | ✔ | ✔ | – | `delete_note` | Requires If-Match |
| 12 | GET | `/notes/{id}/revisions` | ✔ | – | – | repo | Newest first; **no UI consumer** |
| 13 | POST | `/notes/{id}/transcriptions` | ✔ | ✔ | ✔ | inline + `run_transcription` (BackgroundTasks) | 415/413/422; 202 |
| 14 | GET | `/notes/{id}/transcriptions/{job}` | ✔ | – | – | inline | Owner-filtered |
| 15 | POST | `/notes/{id}/refinements` | ✔ | ✔ | ✔ | inline + `run_refinement_job` | 409 if version mismatch; 202 |
| 16 | GET | `/notes/{id}/refinements/{job}` | ✔ | – | – | inline | |
| 17 | GET, PUT | `/notes/settings/ai` | ✔ | PUT | – | `get_ai_settings` | Lazily creates the row on GET |
| 18 | POST | `/notes/{id}/diagram` | ✔ | ✔ | ✔ | `suggest_diagram` | Deterministic; not persisted |
| 19 | GET, POST | `/folders` | ✔ | POST | – | repo/service | 409 duplicate |
| 20 | PATCH, DELETE | `/folders/{id}` | ✔ | ✔ | – | service | Delete blocked (409) if notes are present; **no UI for rename/delete** |
| 21 | GET, POST | `/tags` | ✔ | POST | – | repo/service | |
| 22 | PATCH, DELETE | `/tags/{id}` | ✔ | ✔ | – | service | Delete blocked if attached; **no UI** |
| 23 | GET | `/resources` | ✔ | – | – | repo | Unpaginated |
| 24 | GET | `/resources/{id}` | ✔ | – | – | repo | |
| 25 | POST | `/resources/upload` (multipart) | ✔ | ✔ | ✔ | `ingest_resource` | Ext/MIME allowlist, bounded read |
| 26 | POST | `/resources/text` | ✔ | ✔ | ✔ | `ingest_text_resource` | **No UI consumer** |
| 27 | DELETE | `/resources/{id}` | ✔ | ✔ | – | inline `db.delete` | Cascade to chunks |
| 28 | POST | `/resources/search` | ✔ | ✔ | ✔ | `retrieve_resources` | **No UI consumer** |
| 29 | POST | `/resources/answer` | ✔ | ✔ | ✔ | `answer_from_resources` | Extractive demo only |
| 30 | POST | `/code-lab/linked-list/run` | ✔ | ✔ | ✔ | `run_linked_list` | ≤100 ops, ≤50 nodes, ≤500 events |
| 31 | GET | `/learning/home` | ✔ | – | – | `learning_home` | N+1 queries per concept |
| 32 | GET | `/learning/assessments` | ✔ | – | – | `assessments` | Shared catalog |
| 33 | GET | `/learning/interviews/recent` | ✔ | – | – | `recent_interviews` | 5 most recent |
| 34 | POST | `/learning/evidence` | ✔ | ✔ | ✔ | `submit_evidence` | ⚠ prediction score is client-asserted |
| 35 | GET | `/learning/misconceptions/{concept_id}` | ✔ | – | – | `misconception_followup` | Hard-coded dict of 4 entries |
| 36 | POST | `/learning/interviews` | ✔ | ✔ | ✔ | `start_interview` | Questions always drawn from `ll-%` concepts |
| 37 | POST | `/learning/interviews/{id}/answers` | ✔ | ✔ | ✔ | `answer_interview` | Ordered answers; follow-ups |

**Missing read endpoints the UI would need:**
- `GET /learning/interviews/{id}`: resume a session.
- A chunk or excerpt view for citation navigation.
- Tutor session history.
- Code-lab run history.

⚠ **Verified defect, RL bypass.** `check_route_rate_limit(request, *, limit=None)` is used directly as a FastAPI dependency. FastAPI therefore exposes `limit` as an **optional client-controlled query parameter** on all 11 rate-limited non-auth routes; it appears as `query?: { limit?: number | null }` in `api.gen.ts`. A probe confirmed that `?limit=100000` removes the limit (§14).

---

## 7. Database architecture and relationships

**Engine:** PostgreSQL 16 (production target), SQLite (tests). **Migrations:** linear chain `0001_create_users → 0002_quick_notes → 0003_rag_resources → 0004_ai_learning`.

| Table | Key columns | Relationships / constraints | Indexes |
|---|---|---|---|
| `users` | id, email(320, unique), password_hash, created_at | — | `ix_users_email` unique |
| `folders` | id, owner_id, name(120), created_at | FK users CASCADE; UQ(owner_id,name) | owner_id |
| `tags` | id, owner_id, name(64), created_at | FK users CASCADE; UQ(owner_id,name) | owner_id |
| `notes` | id, owner_id, folder_id, title, content, polished_content, version, is_pinned, is_favorite, course_id, lesson_id, timestamp_seconds, code_location, concept_id, created_at, updated_at | FK users CASCADE; FK folders SET NULL | owner_id, folder_id, updated_at, **GIN tsvector(title‖content)** (PG only) |
| `note_revisions` | id, note_id, version, source(raw/ai/user), title, content, created_at | FK notes CASCADE; UQ(note_id,version); CHECK source | note_id |
| `note_tags` | note_id, tag_id | composite PK; both FKs CASCADE | — |
| `transcription_jobs` | id, note_id, owner_id, filename, content_type, status, mode, transcript, error, audio_data(bytea), timestamps | FKs CASCADE | note_id, owner_id |
| `refinement_jobs` | id, note_id, owner_id, input_version, settings(JSON), status, output, error, mode, timestamps | FKs CASCADE | note_id, owner_id |
| `note_ai_settings` | id, owner_id, auto_refine_after_pause, pause_seconds | UQ(owner_id) | owner_id |
| `learning_resources` | id, owner_id, title, filename, mime_type, source_type, access_scope(private/shared), is_active, chunk_count, content_hash, created_at | FK users CASCADE; CHECK source_type, access_scope | owner_id |
| `resource_chunks` | id, resource_id, owner_id, ordinal, content, source_type, page, slide, start_ts, end_ts, code_path, line_start, line_end, **embedding(JSON)**, created_at | FKs CASCADE; UQ(resource_id,ordinal); 5 CHECKs (ranges positive and ordered) | resource_id, owner_id, **GIN tsvector(content)** (PG only) |
| `concepts` | id(str PK), title, description, prerequisites(JSON), rubric(JSON), revisit(JSON) | Shared catalog; seeded with 12 rows (5 linked-list, 7 brain) | — |
| `assessments` | id, concept_id, kind, prompt, expected_keywords(JSON), rubric(JSON) | FK concepts CASCADE; seeded with 12 quiz rows | concept_id |
| `assessment_attempts` | id, owner_id, assessment_id, concept_id, kind, response, score, feedback, created_at | FK users CASCADE, assessments SET NULL, concepts CASCADE | owner_id, assessment_id, concept_id |
| `learning_evidence` | id, owner_id, concept_id, attempt_id, kind, score, state, explanation, revisit(JSON), created_at | FK users/concepts CASCADE, attempts SET NULL | owner_id, concept_id, attempt_id |
| `interview_sessions` | id, owner_id, target_role, status, questions(JSON), answers(JSON), scorecard(JSON), mode, created_at | FK users CASCADE | owner_id |

**Observations:**
1. **Ownership is denormalised.** `owner_id` is stored on child rows (chunks, jobs) as well as parents, and the retrieval filter checks both. That is good defence-in-depth, but no DB constraint guarantees the child's owner equals the parent's owner. The application enforces it at write time.
2. **Embeddings are JSON.** Dense scoring loads every eligible chunk into Python and computes cosine similarity per query (`retrieval.py`). That is O(N) per query and will not scale past a few thousand chunks per user. `pgvector` is not installed.
3. **Model and migration drift.** Alembic `compare_metadata` reports 5 diffs:
   - `note_ai_settings`: the migration has a unique constraint plus a non-unique index; the model has a unique index.
   - `notes.timestamp_seconds`: Float vs Double.
   - `ix_notes_updated_at`: exists in the migration but not on the model.

   None is harmful today, but a future `--autogenerate` would emit noisy changes.
4. **No `updated_at` columns** on users, folders, tags, resources or interview sessions. **No soft-delete.** There are no retention or cleanup jobs for finished AI jobs.
5. **Seed data is inside a schema migration** (`0004`). The concept catalog cannot be extended without a new migration. That is acceptable per `docs.md` §17, but it couples content to schema.
6. **`access_scope='shared'`** is allowed by a CHECK constraint, but no feature uses it (reserved).
7. **PostgreSQL migration is unverified.** The chain upgrades and downgrades cleanly on SQLite (verified), and the PG-specific GIN statements are guarded by dialect checks.

---

## 8. Authentication and authorization flow

1. **Register/Login.** The `RegisterRequest` password is 10–128 characters; email is normalised to lower case. Passwords are hashed with Argon2 (default parameters). The response sets two cookies:
   - `access_token`: HS256 JWT `{sub: user_id, exp: +30 min}`; HttpOnly, SameSite=Lax, Secure=`COOKIE_SECURE`, Path=/, max-age 30 min.
   - `csrf_token`: random 32 bytes; **readable by JS**; same attributes otherwise.

   The body returns `{user, csrf_token, mode}`.
2. **Authenticated request.** `get_current_user` decodes the cookie JWT, requires a numeric `sub`, and loads the `User`. A missing, invalid or expired token, or a deleted user, gives 401 `"Authentication required"`.
3. **Mutation.** `require_csrf` compares the cookie with the `X-CSRF-Token` header. A test (`test_security_wiring.py`) asserts that every non-public route has `get_current_user` and every authenticated mutation has `require_csrf`.
4. **Authorization model.** There is a single role: an authenticated **learner** who owns their data. Every user-owned query filters by `owner_id` from the JWT, never from client input. Other users' IDs return 404 rather than 403, which avoids existence leaks. The shared catalogs (`concepts`, `assessments`) are readable by any authenticated user. There are no admin, instructor or operator roles.
5. **Logout** deletes the cookies only; there is no server-side token revocation.
6. **Frontend.**
   - The session store keeps `user` and `csrfToken` in memory only.
   - Every feature API reads the `csrf_token` cookie directly; five near-identical `request()` helpers exist.
   - There is **no route guard**: pages render and then fail with 401 errors.
   - The shell shows the hard-coded text "Student workspace · Demo mode".
   - Sign-out exists only on the dashboard.

**Gaps:**
- No session renewal. A 30-minute hard expiry interrupts long note sessions; local drafts mitigate data loss.
- No revocation on password change, and no password change or reset at all.
- No account deletion.
- Registration races can raise an unhandled `IntegrityError`, which returns a 500.
- `/auth/me` is rate-limited by the brute-force limiter (verified): about 10 page loads per minute per IP gives 429.

---

## 9. External integrations

| Integration | Adapter | Trigger | Config | Demo fallback |
|---|---|---|---|---|
| Speech-to-text (Whisper-compatible HTTP) | `WhisperHTTPTranscriptionProvider` (`note_ai.py`) | Transcription job | `TRANSCRIPTION_API_URL`, `TRANSCRIPTION_API_KEY` (model hard-coded `whisper-1`) | `DemoTranscriptionProvider` returns an empty transcript plus an explanatory message |
| Chat LLM (OpenAI-compatible) — refinement | `OpenAICompatibleRefinementProvider` | Refinement job | `REFINEMENT_API_URL/KEY/MODEL` | Identity (returns the masked text unchanged) |
| Chat LLM — teach-back rubric | `OpenAICompatibleRubricEvaluator` (`learning.py`) | Teach-back evidence | same `REFINEMENT_*` | Keyword rubric |
| Chat LLM — interview questions | `OpenAICompatibleInterviewQuestionProvider` | Interview start | same `REFINEMENT_*` | Templated questions |
| Embeddings | `EmbeddingAdapter` protocol | Ingest and query | **none** | `DemoHashEmbedder` (token hashing, 128-d) — the only implementation |
| Reranker | `RerankerAdapter` protocol | Retrieval | **none** | Pass-through — the only implementation |
| RAG answer generation | `AnswerGenerator` protocol; `build_grounded_prompt()` exists but is **unused** | `/resources/answer` | **none** | `DemoExtractiveGenerator` — the only implementation |
| MediaPipe Hand Landmarker | Browser dynamic import | Enable gestures | — | Fetches WASM from `cdn.jsdelivr.net` and the model from `storage.googleapis.com` at runtime |
| Mermaid, Monaco | npm packages | Client render | — | — |

⚠ **Compose does not pass the provider variables.** `docker-compose.yml` passes only `DATABASE_URL`, `SECRET_KEY`, `ENVIRONMENT`, `COOKIE_SECURE`, `CORS_ORIGINS` and `AUTH_RATE_*` to `backend`. `TRANSCRIPTION_*`, `REFINEMENT_*`, `RESOURCE_UPLOAD_MAX_BYTES`, `TRANSCRIPTION_MAX_BYTES` and `TRANSCRIPTION_RETAIN_AUDIO` set in the root `.env` **never reach the container**. As a result, live providers cannot be enabled under Compose, despite the README's statement that "Compose passes the root `.env` values to services".

⚠ **No `.dockerignore`.** `COPY . .` would copy a developer's `api/.env`, `app/.env*`, `node_modules` and `.next` into images, which risks leaking secrets and bloating images.

All provider calls use `httpx` with 45–90 s timeouts, no retries and no circuit breaking. Provider errors are truncated to 500 characters into `job.error`, which is shown to the user. Exception text could contain the provider URL; low risk.

---

## 10. Existing implementation status

### 10.1 Fully implemented and verified ✅
| Feature | Evidence |
|---|---|
| Registration, login, `/me`, cookie session + CSRF double-submit | `test_auth.py`, `test_security_wiring.py`; code read |
| Production configuration guard (secret/cookie/CORS) | `test_production_settings_reject_unsafe_cookie_secret_or_cors_values` |
| Consistent error envelope with request ID; content-safe request logs | code read; `test_protected_endpoint_requires_auth...` |
| Notes CRUD with optimistic concurrency (If-Match/base_version, 428/409) and owner isolation | `test_notes.py` |
| Folders and tags API (create/rename/delete with guards) | code read (API only) |
| Local-first drafts, retry on reconnect | `drafts.test.ts`, code read |
| Voice capture (explicit start/stop, indicator), transcription job, reviewed append, audio non-retention | code read; `test_note_refinement_and_voice_jobs_are_demo_labeled_and_owner_scoped` |
| Refinement: input_version, protected-span masking/verification, stale discard | `test_refinement_preserves_raw_and_stale_job_is_discarded`, `test_protected_code_formula...` |
| Diagram detection, spec validation (Pydantic + Zod), escaped Mermaid, label-source check, text alternative | `test_diagram_spec_validation...`, `diagrams.test.ts` |
| Resource ingestion for note/transcript/PDF/slides/code with metadata-preserving chunking, allowlists, size bounds, filename sanitisation | `test_rag.py`, `test_rag_chunking.py` |
| Owner and timestamp filtering in SQL before ranking; citation verification; insufficient-evidence refusal; injection-string exclusion | `test_timestamp_filter_precedes_ranking...`, `test_document_prompt_injection...` |
| Linked List DSL with golden traces, edge cases and limits; client replay reducer | `test_code_lab.py`, `replay.test.ts` |
| Brain module region metadata, 2D fallback, tutor-context handoff | `brain-module.test.ts` |
| Gesture mapper thresholds/debounce/mapping (pure logic) | `gesture-mapper.test.ts` |
| Evidence-state derivation rule (BR-001) | `test_evidence_state_rule_requires_distinct_assessment_signals` |
| Interview ordered answers, rubric scorecard, single follow-up, owner isolation | `test_interview_records_rubric...`, `test_user_cannot_read_another_users_interview` |
| Dashboard with real data and empty states | `dashboard.test.tsx` |

### 10.2 Partially implemented 🟡
| Feature | Implemented | Missing |
|---|---|---|
| RAG tutor | Retrieval, extractive answer, citations | Live LLM answer generator, production embeddings and reranker, conversation persistence, `modules/tutor` (empty) |
| Revision history | Stored and exposed via API | UI to view, compare or restore; correct `source` tagging |
| Note organisation | Create folder/tag in UI | Rename/delete in UI; tag filtering is local only |
| Resource library | Upload/list/delete | Paste-text UI, resource or chunk detail view (citation target), dedupe, pagination |
| Code Lab | Linked list | Run persistence, other structures, server-verified predictions |
| Assessment | Quiz, teach-back, prediction, interview evidence | Broader catalog; quiz uses the concept rubric instead of `assessment.expected_keywords` |
| Interview | Start/answer/scorecard | Resume/view/list history; role-specific concept selection |
| Gestures | Logic and lifecycle | Hardware/browser validation; self-hosted model assets |
| Deployment | Compose, Dockerfiles, `.env.example` | Prod profile, TLS proxy, non-root images, `.dockerignore`, env passthrough, CI |
| Testing | 38 backend + 16 frontend tests | PG integration, authorization matrix, Playwright smoke, a11y audit, performance |
| Background jobs | DB job records | Durable execution, retry, timeout/reaper, retention |

### 10.3 Missing ❌
- PRD document (`docs/PRD.pdf`).
- Live grounded tutor generation and tutor session history.
- Production embedding provider and vector index.
- Durable worker.
- Distributed rate limiting with trusted-proxy handling.
- Session renewal and revocation, password change/reset, account deletion and data export.
- Frontend route guard and a single API client.
- Code-lab run history.
- Data structures beyond the linked list.
- Additional subjects beyond the Brain.
- CI pipeline, security headers, observability (metrics, readiness).
- Playwright smoke tests.
- Framer Motion, lucide-react and Prettier (fixed stack in `agents.md`).
- Licensed anatomical asset (optional).
- Branch/release conventions: only `developing` exists; no protected `main`, no tags.

### 10.4 Implemented but requires modification 🔧 (verified defects and design gaps)
| ID | Defect | Severity | Evidence |
|---|---|---|---|
| D-01 | Rate limit bypass via client `?limit=` on 11 routes | **Critical** | Probe `test_probe_rate_limit_bypassed_with_limit_query` |
| D-02 | `/auth/me` and `/auth/logout` share the 10/min auth limiter → normal browsing returns 429 | High | Probe `test_probe_auth_me_is_rate_limited` |
| D-03 | Local drafts (`localStorage` key `learneasy.quick-notes.drafts.v1`) are not scoped per user and not cleared on logout. On a shared device, user B sees user A's drafts and can **sync them into B's account** | **High** (privacy) | Code read `drafts.ts`, `notes-workspace.tsx`, `dashboard.tsx` signOut |
| D-04 | Prediction evidence score is whatever the client sends in `is_correct` → mastery can be self-asserted | High (integrity) | Probe `test_probe_prediction_score_is_client_asserted` |
| D-05 | Recommendations cite the first weak evidence ever, even after the concept is `demonstrated` | Medium | Probe `test_probe_stale_recommendation_persists_after_demonstrated` |
| D-06 | Quiz scoring ignores `assessments.expected_keywords`/`rubric` and uses the concept rubric | Medium | Code read `learning.py:109` |
| D-07 | Every PATCH, including pin/favorite/folder/polished-only changes, creates a `raw` revision; `ai`/`user` sources are never used; polished history is not captured | Medium | Probe `test_probe_pin_toggle_creates_raw_revision` |
| D-08 | `polished_content` is client-writable on create and update; "accept refinement" is a client-side merge, not server-validated against the job | Medium | Probe `test_probe_polished_content_writable_directly_by_client` |
| D-09 | Compose does not pass provider, upload and retention env vars to the backend | High (functional) | `docker-compose.yml` read |
| D-10 | No `.dockerignore` → secrets, `node_modules` and `.next` can enter images | High (security) | file inventory |
| D-11 | Error envelope `mode` hard-coded `"demo"`; several response schemas fix `mode: Literal["demo"]` | Low | `exception.py`; probe |
| D-12 | Registration race → unhandled `IntegrityError` → 500 | Low | `services/auth.py` read |
| D-13 | Interview questions always drawn from `ll-%` concepts, whatever the target role | Medium | `learning.py:195` |
| D-14 | Spatial quiz "identification" is scored by keyword overlap of a composed string, not by comparing the chosen region ID with the target | Low | `brain-workspace.tsx:56` |
| D-15 | Code-lab predictions always recorded against `ll-node-pointer`, whatever the operation | Low | `code-lab-workspace.tsx:125` |
| D-16 | `[area]` catch-all page shows stale "not available in this foundation release" copy; `/labs` in nav is a placeholder | Low | `[area]/page.tsx` |
| D-17 | Stray empty file `app/src/app/l`; empty `api/app/modules/tutor/*.py` | Low | inventory |
| D-18 | Jobs stuck in `running` forever if the process dies; no reaper | Medium | `note_ai.py` read |
| D-19 | Migrations run on every API container start (race with >1 replica) | Medium | Dockerfile/compose |
| D-20 | Refinement masking treats any `'…'` span as protected, so apostrophes in prose ("don't … it's") mask large spans and reduce refinement quality | Low | `_protected_pattern` |

---

## 11. Missing, incomplete or problematic components (consolidated)

1. **Requirements source.** The PRD is missing, so acceptance cannot be fully verified (README, docs.md §16).
2. **Security.**
   - D-01, D-02, D-03, D-04, D-10.
   - No security headers (CSP, HSTS, frame-ancestors, nosniff) on API or web.
   - Multipart bodies may be spooled before the bounded read (docs.md §13).
   - Rate limiter keys on `request.client.host`, with no trusted-proxy handling.
   - No session revocation.
3. **Reliability.** In-process jobs (D-18), no retries, migrations at container start (D-19).
4. **Scalability.** In-memory limiter; JSON embeddings with Python cosine scoring; unpaginated lists; N+1 in `learning_home`.
5. **Functional gaps.** Tutor LLM, tutor history, lab history, interview resume, revision UI, folder/tag management UI, resource detail/paste UI, additional labs.
6. **Architecture debt.** Inline DB access in routes; services raise `HTTPException`; five duplicated frontend `request()` helpers; empty tutor module; `mode` handling scattered and hard-coded.
7. **Documentation accuracy:**
   - `docs.md` §3 describes `modules/tutor/*` as implemented.
   - The `docs.md` §4 code-lab example omits the required `op_id`/`source_line` and would fail validation.
   - `docs.md` §7 says eligibility filters "private" resources, but the SQL checks only owner and active.
   - The README says Compose passes all root `.env` values.
   - `task.md` reports 33 backend tests; 38 exist and pass.
   - `agents.md` paths say `frontend/` and `backend/`.

---

## 12. Technical debt and potential improvements

| Area | Debt | Improvement (justified) |
|---|---|---|
| Layering | Routes `notes.py`/`resources.py` touch the ORM; services raise `HTTPException` | Move to services/repositories; introduce domain exceptions (`NotFound`, `Conflict`, `PreconditionRequired`, `Forbidden`) mapped in `core/exception.py`, so services become testable without HTTP |
| Dependencies | `check_route_rate_limit` signature leaks into OpenAPI | Factory `rate_limit(limit: int, scope: str)` returning a zero-arg dependency; no client parameters |
| Frontend API | 5 copies of `request()`/`csrfToken()` with differing error handling | One `lib/http.ts` client that parses the error envelope, applies CSRF, handles 401 globally, and is typed by `api.gen.ts` |
| Mode reporting | `mode` literals scattered | `ProviderMode = Literal["demo","live"]` and a helper that reports the actual adapter mode per response |
| Embeddings | JSON column + Python cosine | `pgvector` column and an HNSW index inside the same SQL eligibility filter (keeps BR-005) |
| Jobs | `BackgroundTasks` | DB-backed queue with a separate worker process using `SELECT … FOR UPDATE SKIP LOCKED`. **No new infrastructure** (PostgreSQL already present) |
| Learning queries | N+1 per concept | Single grouped query for evidence by owner |
| Migrations | Drift and seed-in-schema | `0005` drift-fix migration; future content seeds in dedicated data migrations |
| Config | `alembic.ini` embeds a sample DB URL with password | Leave blank; `env.py` already injects settings |
| JWT library | `python-jose` is lightly maintained | Optional: swap to PyJWT (same HS256 API surface); low urgency |
| Code size | `notes-workspace.tsx` is 359 lines (close to the ~400-line rule) | Extract a `useNoteSync` hook and toolbar/refinement subcomponents |
| Assets | MediaPipe fetched from third-party CDNs | Self-host under `app/public/vendor/mediapipe/` (privacy, offline, CSP) |

---

## 13. Dependencies between modules

```text
Platform (config, db, errors, logging)
  └─▶ Auth & Session ──▶ Ownership/CSRF ──▶ every user-owned module
        ├─▶ Quick Notes ──▶ Transcription (jobs, ASR adapter)
        │        ├──────▶ Refinement (jobs, LLM adapter)
        │        └──────▶ Diagrams
        ├─▶ Resources ──▶ Retrieval ──▶ Tutor answers (LLM adapter) ──▶ Tutor sessions
        │                                    ▲            ▲
        ├─▶ Code Lab ───────(explain step)───┘            │
        ├─▶ Brain Subject Lab ──(region context)──────────┘
        ├─▶ Adaptive Learning (concept catalog, evidence) ◀── Code Lab predictions,
        │        ▲                                           Brain quiz, Interview
        │        └── Mock Interview (LLM adapter)
        └─▶ Dashboard ◀── Notes(recent), Learning(home), Interview(recent), [Tutor, Lab history: missing]
Background Jobs ◀── Transcription, Refinement, [future: ingestion/embedding]
Rate limiting ◀── Auth, AI routes, ingestion, code-lab, learning mutations
```

Critical-path dependencies for remaining work:
- Server-verified predictions (D-04) depend on **code-lab run persistence**.
- Live tutor depends on the **LLM adapter**, **tutor module**, and (for quality) **production embeddings**.
- Dashboard activity depends on **tutor sessions** and **lab runs**.
- Multi-instance deployment depends on a **durable worker** and a **distributed rate limiter**.

---

## 14. Evidence (commands actually executed during this analysis)

All runs used a virtualenv and a copy of `app/` in the session scratchpad. Python bytecode caches created by the test runs were removed afterwards. **No repository file was modified:** `git status --short` shows only the new, untracked `docs/blueprint/` folder.

| Command | Result |
|---|---|
| `pytest -q -p no:cacheprovider` (in `api/`) | **38 passed**, 1 deprecation warning (Starlette httpx TestClient) |
| Defect probes (9 tests, scratchpad `probes/test_probes.py`) | **9 passed**: confirms D-01, D-02, D-04, D-05, D-07, D-08, D-11 and the missing interview-GET/chunk endpoints |
| `alembic upgrade head` / `downgrade base` on SQLite | Both succeed; 12 concepts + 12 assessments seeded |
| Alembic `compare_metadata` | 5 drift items (see §7) |
| `docker info` | Daemon not running → **PostgreSQL migration and Compose startup NOT verified** |
| Frontend `npm ci`, `tsc --noEmit`, `vitest run`, `eslint` (on scratchpad copy) | See §14.1 |

### 14.1 Frontend verification (scratchpad copy, Node 24.19.0, npm 11.17)
| Command | Result |
|---|---|
| `npm ci` | ✓ 663 packages (warning: `esbuild` postinstall not in `allowScripts`) |
| `npx eslint` | ✓ exit 0 |
| `npx tsc --noEmit` (fresh clone) | ✗ `TS2304 Cannot find name 'PageProps'` (`[area]/page.tsx`) and `'LayoutProps'` (`layout.tsx`). These globals are generated by Next |
| `npx next typegen` then `tsc --noEmit` | ✓ exit 0 → the `typecheck` script must run typegen first (NFR-019) |
| `npx vitest run` | 16 passed, **1 failed**: `drafts.test.ts` → `localStorage.clear is not a function`. Likely environment-specific: Node 24's Web Storage global shadows jsdom's. The Dockerfile uses Node 22, which was not re-run. 17 tests exist; `task.md` reports "16 passed" |
| `npx next build` | ✓ 16 static/partial-prerendered routes (`/`, `/code-lab`, `/interview`, `/learn/brain`, `/learning`, `/login`, `/notes`, `/register`, `/resources`, `/tutor`, `/[area]` → `/learn`, `/labs`, …) |

### 14.2 Accessibility spot check (computed WCAG contrast of `globals.css` tokens)
| Pair | Ratio | AA (4.5:1 normal text) |
|---|---|---|
| `--muted` #8ba0b8 on surface #0e1b2b | 6.46 | ✓ |
| eyebrow #7690aa on surface | 5.24 | ✓ |
| nav link #a7b8cb on sidebar #0a1523 | 9.05 | ✓ |
| primary button text on #2668ad | 5.49 | ✓ |
| `--danger` #ff9b9b on surface | 8.60 | ✓ |
| **nav index #66809a on sidebar** | **4.47** | ✗ (just below; fixed in T-712) |

`globals.css` provides `:focus-visible` outlines on all interactive elements and a global `prefers-reduced-motion` override. Manual screen-reader and keyboard walkthroughs remain unverified (`docs.md` §14).
