# LearnEasy — System Architecture

| | |
|---|---|
| Document | ARCHITECTURE.md (Phase 3 deliverable) |
| Date | 2026-11-03 |
| Diagrams | [ARCHITECTURE_DIAGRAMS.md](ARCHITECTURE_DIAGRAMS.md); diagrams are referenced here as **[DG-n]** |
| Related | [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) (LLD details) · [REQUIREMENTS.md](REQUIREMENTS.md) |

Markers used in this document:
- **[EXISTING]**: verified in the current code.
- **[PROPOSED]**: new design.
- **[MODIFIED]**: existing component that changes.

---

## 1. Evaluation of the existing architecture

| Aspect | Assessment | Decision |
|---|---|---|
| Layered FastAPI monolith (routes → services → repositories → ORM) | Sound, simple, matches `agents.md`. Layering is mostly respected | **Keep** |
| Next.js App Router client calling the API with cookies | Works; thin route entries; feature folders are well organised | **Keep**; consolidate the HTTP client |
| Adapter pattern for every provider with demo fallback | Excellent fit for BR-007; already applied consistently | **Keep and extend** (embeddings, grounded generator) |
| OpenAPI → generated TS types | Correct single source of truth | **Keep**; add a CI check that types are regenerated |
| Deterministic Code Lab DSL | Safe (BR-006), testable (golden traces) | **Keep**; generalise to modules |
| Timestamp/owner filter inside SQL | Correct (BR-005) | **Keep**; extend to pgvector and chunk views |
| `BackgroundTasks` for AI jobs | Not durable; ties jobs to API replicas | **Replace** with a PostgreSQL-backed worker |
| In-process rate limiter | Bypassable (D-01), per-process, proxy-unaware | **Replace** with a policy-based limiter and pluggable store |
| JSON embeddings + Python cosine | O(N) per query | **Replace** with pgvector |
| Services raising `HTTPException` | Couples domain to HTTP | **Refactor** to domain exceptions |
| Single-stage Docker images; migrations at start; no proxy/TLS | Not production-ready | **Replace** with a production profile |

**Guiding principle:** no new runtime technology unless an existing component cannot meet a requirement. The only additions are:
- the **pgvector extension** (inside the existing PostgreSQL);
- a **worker process** (same codebase);
- a **reverse proxy** (TLS termination, required for `COOKIE_SECURE`).

Redis is deliberately **not** introduced (see ADR-02).

---

## 2. Overall system architecture and HLD

See **[DG-1] System Context** and **[DG-2] High-Level Architecture**.

```text
                    ┌──────────────── Learner's browser ─────────────────┐
                    │ Next.js client (React 19)  · local drafts (per user)│
                    │ · MediaPipe (local only)    · mic capture (explicit) │
                    └───────────────▲──────────────────────┬──────────────┘
                                    │ HTTPS (same origin)  │
                         ┌──────────┴──────────────────────▼─────────┐
                         │  Reverse proxy (TLS, headers, body limits) │  [PROPOSED]
                         └───────┬───────────────────────────┬────────┘
                       /         │                           │ /api/*
              ┌────────────────────▼──────┐        ┌────────────▼──────────────┐
              │ web: Next.js server (SSR/ │        │ api: FastAPI ×N (stateless)│ [MODIFIED]
              │ static, standalone build) │        └─────┬───────────┬──────────┘
              └───────────────────────────┘              │           │ enqueue
                                                          │ SQL       ▼
                                           ┌──────────────▼───────┐  ┌───────────────┐
                                           │ PostgreSQL 16 +      │◀─│ worker ×M     │ [PROPOSED]
                                           │ pgvector [MODIFIED]  │  │ (same code)   │
                                           └──────────────────────┘  └──────┬────────┘
                                                                            │ HTTPS
                     ┌──────────────────────────────────────────────────────▼──────────┐
                     │ External providers (optional): Chat LLM · Embeddings · ASR       │
                     └─────────────────────────────────────────────────────────────────┘
```

### 2.1 Major system components

| Component | Responsibility | Tech | State |
|---|---|---|---|
| Browser client | UI, local drafts, replay reducers, Mermaid/three/Monaco rendering, optional gesture inference | Next.js 16, React 19 | Per-user `localStorage` drafts only |
| Web server | Serves the Next.js build (mostly static/prerendered pages) | Node 22 | Stateless |
| Reverse proxy | TLS, routing `/api/*` → api and `/` → web, security headers, request body limits, real client IP | Caddy 2 (ADR-07) | Stateless |
| API | HTTP contract, auth, validation, business logic, synchronous provider calls (tutor answer, teach-back, interview questions) | FastAPI | Stateless (after ADR-02) |
| Worker | Long-running jobs: transcription, refinement, re-embedding, retention purge, job reaping | Python, same `app` package | Stateless |
| Database | Source of truth: users, content, evidence, jobs, rate-limit buckets, vectors, FTS | PostgreSQL 16 + pgvector | Stateful |
| Providers | ASR, chat LLM, embeddings (all optional) | OpenAI/Whisper-compatible HTTP | External |

---

## 3. Low-level design (LLD) overview

See **[DG-3] Component Diagram**. Full module-level design is in SYSTEM_DESIGN.md.

### 3.1 Backend package layout (target)

```text
api/app/
  main.py                    app factory (unchanged role)
  api/
    deps.py                  get_db, get_current_user (+token_version), require_csrf   [MODIFIED]
    rate_limit.py            rate_limit(policy) dependency factory                      [PROPOSED; replaces core/rate_limit usage]
    v1/router.py
    routes/                  auth, health, notes, note_library, resources, tutor*, code_lab, learning
  core/
    config.py                + LLM/EMBEDDING/WORKER/RATE_LIMIT/TRUSTED_PROXIES settings  [MODIFIED]
    errors.py                DomainError hierarchy                                       [PROPOSED]
    exception.py             envelope + DomainError mapping + dynamic mode               [MODIFIED]
    logging.py               JSON formatter, request/job context                         [MODIFIED]
    headers.py               security headers middleware                                 [PROPOSED]
    security.py              Argon2, JWT(ver), CSRF                                      [MODIFIED]
    modes.py                 ProviderMode, capability → mode resolution                  [PROPOSED]
  db/                        base, session
  models/                    user, note, ai_notes, resource, learning, tutor*, code_lab*, rate_limit*
  repositories/              notes, resources, learning*, tutor*, code_lab*, jobs*
  schemas/                   per domain (+ tutor*, pagination*)
  services/
    auth.py, notes.py, revisions.py*, transcription.py*, refinement.py*, diagrams.py
    assessment.py*, recommendations.py*, interview.py*       (split from learning.py)
    rag/ adapters.py (+OpenAICompatibleEmbedder), chunking.py, ingestion.py, retrieval.py, generation.py
    code_lab/ registry.py*, runs.py*, linked_list.py, stack.py*, queue.py*
    providers/ llm.py*       shared OpenAI-compatible chat client (timeouts, JSON mode, errors)
  modules/tutor/             prompt.py, schemas.py, service.py  (filled)                [MODIFIED]
  workers/                   run.py, registry.py, handlers.py, reaper.py                 [PROPOSED]
```

`*` marks a new file.

### 3.2 Frontend layout (target)

```text
app/src/
  app/                       routes (+ /labs, /resources/[id], /settings, /tutor/[sessionId])
  components/layout/         app-shell (user menu, sign-out, RequireAuth), nav
  components/ui/             states, dialogs (conflict), toasts
  lib/http.ts                single typed client (CSRF, envelope → ApiError, 401 handling)   [PROPOSED]
  lib/session.ts             hydrate session from /auth/me, sign-out (purges drafts)          [PROPOSED]
  features/<domain>/api.ts   thin wrappers over lib/http                                      [MODIFIED]
  features/notes/            use-note-sync, conflict-dialog, revision-history, library-manager
  features/code-lab/         registry (linked-list, stack, queue), generic replay per module
  stores/                    session (user, csrf), tutor-context (structured context)
  types/api.gen.ts           generated
```

---

## 4. Component responsibilities and boundaries

| Layer | Allowed to | Not allowed to |
|---|---|---|
| Route handler | Parse and validate the request (Pydantic), compose dependencies, call one service function, shape the response/headers | Query the ORM, contain business rules, call providers |
| Service | Enforce business rules (BR-*), orchestrate repositories and adapters, raise `DomainError` | Import FastAPI, read `Request`, build HTTP responses |
| Repository | Owner-filtered SQLAlchemy queries; eligibility filters (BR-005) | Business decisions, commits outside the unit of work given by the service |
| Adapter | Talk to one external capability; return validated domain DTOs; report `mode` | Touch the DB |
| Worker handler | Claim job → call service → persist outcome | Bypass services |
| Frontend feature | UI state, calls via `lib/http`, Zod validation of AI/structural payloads | Hand-written API types that duplicate OpenAPI (C-02) |

---

## 5. Frontend–backend communication

| Topic | Design |
|---|---|
| Transport | HTTPS JSON (multipart for uploads). Production is **same-origin**: the proxy routes `/api/*` to the API, so `NEXT_PUBLIC_API_URL` becomes empty or relative. CORS is not needed in production but stays configured for development (`localhost:3000 → :8000`) |
| Auth | HttpOnly cookie `access_token`; `credentials: "include"` |
| CSRF | Header `X-CSRF-Token` = `csrf_token` cookie on non-GET requests (existing). Implemented once in `lib/http.ts` |
| Concurrency | `If-Match: "<version>"` on note writes; `ETag` responses |
| Errors | Envelope → `ApiError{status, code, message, requestId}`; 401 → session cleared and redirect to `/login?next=`; 429 → show `Retry-After` |
| Async work | 202 + job resource; client polls `GET …/{job_id}` with backoff (existing pattern; 400–700 ms, max ~45 attempts) |
| Contract | `npm run gen:api` after every schema change; CI fails if the regenerated file differs |

---

## 6. API communication flow

See **[DG-6a/b/c/d] Data Flows**.

Request pipeline:
1. **Proxy:** TLS, body limit, `X-Forwarded-For`.
2. **CORS middleware** (dev only effective).
3. **Security headers.**
4. **Request context:** request ID and JSON log.
5. **Router.**
6. **Dependencies:** `get_db`, `get_current_user` (JWT + `token_version`), `require_csrf`, `rate_limit(policy)`.
7. **Handler.**
8. **Service.**
9. **Repository or adapter.**
10. **Response, or `DomainError` → envelope.**

Session renewal happens in a response hook when the token is past half its lifetime (SYSTEM_DESIGN §4.2).

---

## 7. Database architecture

See **[DG-4] ERD**.

- **One PostgreSQL 16 database** with the `vector` extension. Alembic owns the schema; migrations run as a **one-off job**, not at API start.
- **Schema groups:**
  - Identity: `users`.
  - Notes: `notes`, `note_revisions`, `folders`, `tags`, `note_tags`, `note_ai_settings`.
  - Jobs: `transcription_jobs`, `refinement_jobs`.
  - RAG: `learning_resources`, `resource_chunks`.
  - Tutor: `tutor_sessions`, `tutor_messages` [PROPOSED].
  - Labs: `code_lab_runs`, `code_lab_predictions` [PROPOSED].
  - Learning: `concepts`, `assessments`, `misconceptions` [PROPOSED], `assessment_attempts`, `learning_evidence`, `interview_sessions`.
  - Operations: `rate_limit_buckets`, `revoked_tokens` [PROPOSED].
  - Indexing jobs: `resource_index_jobs` [PROPOSED].
- **Ownership:** every learner-owned table has `owner_id → users.id ON DELETE CASCADE`. Account deletion is a single `DELETE FROM users`.
- **Search:** GIN FTS indexes (existing); HNSW `vector_cosine_ops` index on `resource_chunks.embedding` [PROPOSED].
- **Planned migrations:**

| Migration | Contents |
|---|---|
| `0005_integrity_security` | Drift fix, `users.token_version`/`updated_at`, `revoked_tokens`, `updated_at` columns, job durability columns, `concepts.domain`, `misconceptions` (seeded), `rate_limit_buckets` |
| `0006_pgvector` | Extension, vector column, `embedding_model`, HNSW index, demo re-embed |
| `0007_code_lab_runs` | Runs, predictions, stack/queue concept seeds |
| `0008_tutor_sessions` | Tutor sessions and messages |

---

## 8. Authentication and authorization architecture

See **[DG-5a] Login/Session** and **[DG-5b] Authorized request & revocation**.

| Decision | Choice | Rationale |
|---|---|---|
| Session token | Keep the stateless HS256 JWT in an HttpOnly cookie, adding **`ver`** (compared with `users.token_version`) and **`jti`** (checked against a small `revoked_tokens` denylist) claims (ADR-04) | Logout revokes only this browser's token (`jti`). Password change and logout-all revoke every session (`ver`). Two cheap indexed lookups in the existing `get_current_user` DB round-trip; no new infrastructure |
| Renewal | Sliding: when `exp - now < lifetime/2`, re-issue the cookie on the response | Long note sessions no longer expire mid-work (FR-005) |
| Absolute lifetime | `iat` + `SESSION_ABSOLUTE_HOURS` (default 12 h), after which re-login is required | Limits stolen-cookie value |
| CSRF | Double-submit (existing); new token per login | SameSite=Lax plus the header blocks cross-site form posts |
| Authorization | Single learner role; owner filter in every repository (BR-017); 404 for foreign IDs | Matches the current model; a role column is not needed for v1.0 (OQ-04) |
| Brute force | `auth-credential` policy: 10/min per IP and 5/min per email (email bucket hashed) | Fixes D-02; protects targeted accounts |

---

## 9. Third-party integrations

| Capability | Adapter interface | Live implementation | Demo | Called from |
|---|---|---|---|---|
| ASR | `TranscriptionProvider` [EXISTING] | Whisper-compatible HTTP | No transcript + message | Worker |
| Refinement | `RefinementProvider` [EXISTING] | OpenAI-compatible chat (`services/providers/llm.py`) | Identity | Worker |
| Teach-back | `TeachBackEvaluator` [EXISTING] | chat JSON mode | Keyword rubric | API (sync, 45 s timeout) |
| Interview questions | `InterviewQuestionProvider` [EXISTING] | chat JSON mode | Templates | API (sync) |
| Embeddings | `EmbeddingAdapter` [EXISTING protocol] | `OpenAICompatibleEmbedder` [PROPOSED] | `DemoHashEmbedder` | API (query); worker (ingest/re-index) |
| Grounded answers | `AnswerGenerator` [EXISTING protocol] | `LLMGroundedGenerator` [PROPOSED] | `DemoExtractiveGenerator` | API (sync, streaming optional later) |
| Reranker | `RerankerAdapter` [EXISTING] | (optional) | Pass-through | API |
| Hand tracking | Browser module | MediaPipe, **self-hosted assets** [MODIFIED] | — | Browser only |

**Configuration** [PROPOSED]:
- Shared defaults: `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL`.
- Optional per-capability overrides: `REFINEMENT_*` (kept for backward compatibility), `TUTOR_*`, `ASSESSMENT_*`.
- Embeddings: `EMBEDDING_API_URL/KEY/MODEL/DIMENSIONS`.
- ASR: `TRANSCRIPTION_API_URL/KEY/MODEL`.

`core/modes.py` resolves the `mode` for each capability from configuration, and responses report the adapter actually used (BR-007).

---

## 10. Data flow between components

| Flow | Path |
|---|---|
| Save note | Editor → per-user draft (localStorage) → debounce 650 ms → PATCH with If-Match → `notes` service (lock row, version+1, raw revision if content changed) → ETag → client marks synced |
| Refine | POST refinement (input_version) → job row `pending` → worker claims → mask → LLM → verify masks → lock note, check version → `completed`/`stale` → client polls → Accept → server validates job/version → polished + `ai` revision |
| Ingest | Upload → bounded read → validate → parse/chunk → embed (sync for ≤ N chunks, else worker) → `resource_chunks` with vector |
| Tutor answer | POST message → retrieval (SQL eligibility + FTS + pgvector) → RRF → rerank → generator (LLM/demo) → verify citations → store message → response |
| Lab run | POST program → deterministic service → events → persist run → response with `run_id` → client replay → prediction POST → server compares event → evidence |
| Evidence | Submission → evaluator → attempt + evidence → re-derive state for the concept → dashboard/recommendations |

---

## 11. Error handling and logging architecture

- **Domain errors** (`core/errors.py`):
  - `NotFound`, `Conflict(code)`, `PreconditionRequired`, `PreconditionFailed`, `Unauthorized`, `Forbidden`, `RateLimited(retry_after)`, `UnsupportedMedia`, `PayloadTooLarge`, `ValidationFailed`, `ProviderUnavailable`.
  - Each carries a stable `code`. They are mapped centrally to the envelope (ER-001/002).
- **Validation** (`RequestValidationError`) keeps the current safe details (no submitted values).
- **Unhandled exceptions:** logged with `request_id`, `error_type` and route; 500 `internal_error`.
- **Logging:**
  - JSON lines via the standard `logging` module (no new library).
  - Fields: `ts`, `level`, `event`, `request_id`, `job_id`, `user_hash` (salted hash, optional), `route`, `status`, `duration_ms`.
  - **Never logged:** bodies, query strings, note or resource text, prompts, provider payloads, cookies (NFR-006).
- **Worker logs:** `job_claimed`, `job_completed`, `job_failed{attempt}`, `job_reaped`.
- **Frontend:** errors surface to the UI with request ID ("Reference: …") for support. No third-party error tracker without approval (OQ-09).

---

## 12. Security architecture

See SR-001…014 and the TESTING_STRATEGY.md threat table. Defences by layer:

| Layer | Controls |
|---|---|
| Edge (proxy) | TLS 1.2+ with HSTS; request body limit (`max(RESOURCE_UPLOAD_MAX_BYTES, TRANSCRIPTION_MAX_BYTES)` + margin); real IP forwarding; optional coarse IP rate limit |
| Web | CSP: `default-src 'self'`; `script-src 'self'` (plus whatever Next 16 requires; verify), `worker-src 'self' blob:`, `connect-src 'self'`, `img-src 'self' data: blob:`, `style-src 'self' 'unsafe-inline'` (Mermaid); `frame-ancestors 'none'`; Permissions-Policy `camera=(self), microphone=(self)` |
| API | Cookie JWT + `ver`; CSRF; policy rate limits; Pydantic bounds; upload allowlists; owner filters; domain errors without internals; security headers on JSON |
| Data | Least-privilege DB role for the app (no superuser); separate migration role; backups encrypted at rest (provider) |
| AI | Untrusted-data prompts; JSON schema validation; citation verification; no secrets in prompts; per-capability timeouts |
| Client | No tokens in JS-readable storage except the CSRF value (by design); per-user drafts purged on sign-out; camera/mic gated |
| Supply chain | Pinned versions/lockfiles; `pip-audit`, `npm audit`; image scan; no runtime CDN code (MediaPipe self-hosted) |

---

## 13. Deployment architecture

See **[DG-7] Deployment**.

| Environment | Topology |
|---|---|
| Local dev | Existing `docker-compose.yml`, corrected: env passthrough, `.dockerignore`, `pgvector/pgvector:pg16`, `worker` service, `migrate` one-off. The Next dev server runs on :3000; the API on :8000 with CORS |
| Production (single host, v1.0) | `docker-compose.prod.yml`: `proxy` (Caddy, :80/:443) → `web` (Next standalone, non-root) and `api` (×2, uvicorn, non-root), `worker` (×1–2), `postgres` (pgvector, volume, or a managed PG), `migrate` (runs `alembic upgrade head` then exits; `api` depends on its success) |
| Scale-out path | Same images on any container platform; managed PostgreSQL with pgvector; API/worker replicas scale independently (stateless by design) |

**CI/CD** (GitHub Actions on the existing `github.com/SinghCharanjeet11/learn_easy` remote):
1. Lint.
2. Typecheck (with typegen).
3. Unit tests.
4. PostgreSQL service: migrations up/down, `alembic check`, integration tests.
5. OpenAPI types up to date.
6. Playwright smoke against Compose.
7. Audits.
8. Build images and scan.
9. (Manual) deploy.

---

## 14. Scalability and performance considerations

| Concern | Approach |
|---|---|
| Horizontal API scaling | No process state: rate limits in PG (`INSERT … ON CONFLICT … RETURNING count`), jobs in PG |
| Rate-limit store load | One upsert per limited request; buckets keyed by `policy:subject:window`; purge expired buckets in the worker. If write load becomes a bottleneck (> ~1k limited req/s), switch the store to Redis behind the same interface (ADR-02) |
| Vector search | HNSW index; filtered query `WHERE owner_id = :me AND (end_ts IS NULL OR end_ts <= :t) ORDER BY embedding <=> :q LIMIT k*4`. The planner may post-filter, so use `hnsw.iterative_scan` (pgvector ≥ 0.8) or partial strategies; verify with `EXPLAIN` in T-1001 |
| Long-running provider calls | Jobs for ASR/refinement/re-embedding. Tutor answer stays synchronous with a 30 s timeout (streaming is an enhancement) |
| DB connections | SQLAlchemy pool per process (`pool_size` 5–10). Total = replicas × pool < PG `max_connections`. Add PgBouncer only if needed |
| Frontend | Static prerender for most routes (verified build output); heavy libraries dynamically imported |
| Hot paths | Paginate lists; single-query learning home; indexes `learning_evidence(owner_id, concept_id, created_at)`, `tutor_messages(session_id, created_at)`, `code_lab_runs(owner_id, created_at)` |

---

## 15. Architecture decision records (summary)

| ADR | Decision | Alternatives considered | Why |
|---|---|---|---|
| ADR-01 | Keep a modular monolith plus a worker from the same codebase | Microservices | Team size, shared transactions, zero network boundaries needed |
| ADR-02 | PostgreSQL for job queue and rate-limit store; no Redis in v1.0 | Redis/RQ/Celery | PostgreSQL already present; `SKIP LOCKED` is a proven queue pattern at this scale (A-03); fewer moving parts. Interfaces allow Redis later |
| ADR-03 | pgvector for embeddings | External vector DB; keep JSON | Keeps the BR-005 filter and the vector search in **one SQL query**; no new service |
| ADR-04 | JWT + `token_version` (all sessions) + `jti` denylist (single session) | Server-side session table; refresh tokens | Smallest change that delivers per-device logout, global revocation and sliding renewal; `get_current_user` already loads the user |
| ADR-05 | Domain exceptions mapped centrally | Keep `HTTPException` in services | Testability, layering (NFR-011) |
| ADR-06 | One frontend HTTP client typed by OpenAPI | Keep per-feature clients | Removes 5 duplicates; consistent errors/CSRF/401 |
| ADR-07 | Caddy reverse proxy, same-origin routing | nginx; separate origins + CORS | Automatic TLS; same-origin removes CORS and cookie cross-site issues and simplifies CSP. nginx is an equal alternative (OQ-07) |
| ADR-08 | Lab modules are pure synchronous services | Run in the worker | Bounded CPU (≤ 500 events); determinism; no queue latency |
| ADR-09 | Shared `LLM_*` settings with per-capability overrides | Separate keys per feature only | Backward compatible (`REFINEMENT_*`), simpler operations |
| ADR-10 | Per-user namespaced local drafts, purged on sign-out | IndexedDB encryption; no local drafts | Fixes D-03 with minimal change while keeping offline resilience |
