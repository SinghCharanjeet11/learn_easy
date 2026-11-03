# LearnEasy — Feature Breakdown

| | |
|---|---|
| Document | FEATURE_BREAKDOWN.md (Phase 2 deliverable) |
| Date | 2026-11-03 |
| Related | [REQUIREMENTS.md](REQUIREMENTS.md) · [PROJECT_ANALYSIS.md](PROJECT_ANALYSIS.md) · [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) |

**Status codes:**

| Code | Meaning |
|---|---|
| ✅ | Done |
| 🟡 | Partial |
| ❌ | Missing |
| 🔧 | Needs modification |

**Priority:** Critical · High · Medium · Low.

**MVP column:**
- **Core**: part of the minimum complete working version (v1.0).
- **Enh**: optional enhancement.

---

## 0. Module map

| ID | Module / feature | Status | Priority | MVP |
|---|---|---|---|---|
| F-01 | Platform foundation (config, errors, logging, health) | 🟡 | High | Core |
| F-02 | Authentication & session lifecycle | 🟡 | Critical | Core |
| F-03 | Ownership, CSRF & authorization guarantees | ✅/🟡 | Critical | Core |
| F-04 | Rate limiting & abuse control | 🔧 | Critical | Core |
| F-05 | Dashboard | 🟡 | Medium | Core |
| F-06 | Quick Notes core | 🟡/🔧 | High | Core |
| F-07 | Voice transcription | ✅/🟡 | Medium | Core |
| F-08 | Note refinement | 🟡 | Medium | Core |
| F-09 | Note diagrams | ✅ | Low | Core (persist = Enh) |
| F-10 | Learning resources (ingestion) | 🟡 | High | Core |
| F-11 | Retrieval & grounded answers | 🟡 | Critical | Core |
| F-12 | Tutor sessions & tutor module | ❌ | High | Core |
| F-13 | Code Lab — Linked List | 🔧 | High | Core |
| F-14 | Code Lab — catalog & run history | ❌ | Medium | Core (Stack/Queue), Enh (BST/graph/sort) |
| F-15 | Subject Lab — Brain | ✅/🔧 | Medium | Core |
| F-16 | Gesture controls | ✅/🟡 | Low | Core (self-host assets) |
| F-17 | Adaptive learning & assessment | 🔧 | High | Core |
| F-18 | Mock interview | 🟡 | Medium | Core |
| F-19 | Durable background jobs | ❌ | High | Core |
| F-20 | Frontend shell, auth guard & shared API client | ❌/🔧 | Critical | Core |
| F-21 | Accessibility conformance | 🟡 | High | Core |
| F-22 | Observability | 🟡 | Medium | Core |
| F-23 | Deployment, CI & supply chain | 🟡 | Critical | Core |
| F-24 | Account management (password change, deletion) | ❌ | Medium | Core **[CONFIRM]** |
| F-25 | Optional enhancements (extra labs, GLB, subjects, diagram persistence, dedupe) | ❌ | Low | Enh |

---

## F-01 Platform foundation
- **Description:** App factory, settings, error envelope, request-ID logging, health.
- **Purpose:** Consistent, secure, observable baseline for every module.
- **Required functionality:**
  - Domain exception → envelope mapping with stable codes (ER-001/002).
  - Dynamic `mode` (ER-003).
  - Liveness `/health` and readiness `/health/ready` with a DB ping (NFR-009).
  - JSON log formatter (NFR-013).
  - Security-headers middleware (NFR-005).
- **Backend:** `core/exception.py`, `core/logging.py`, new `core/errors.py` (domain exceptions), new `core/headers.py`, `routes/health.py`.
- **Frontend dependencies:** Shared client (F-20) parses the envelope.
- **Database:** Readiness uses `SELECT 1`.
- **APIs:** `GET /health` (existing), `GET /health/ready` (proposed).
- **External integrations:** —
- **Status:** 🟡. Envelope and logging exist; `mode` is hard-coded; no readiness, headers or domain exceptions.
- **Priority:** High.
- **Depends on:** —

## F-02 Authentication & session lifecycle
- **Description:** Register, login, logout, me, session renewal and revocation.
- **Purpose:** Secure identity for owner-scoped data.
- **Required functionality:**
  - FR-001…009.
  - `users.token_version` claim check.
  - Sliding renewal: re-issue the cookie when less than half the lifetime remains.
  - IntegrityError → 409.
  - Remove `/me` and `/logout` from the brute-force limiter.
- **Backend:** `routes/auth.py`, `services/auth.py`, `core/security.py`, `api/deps.py`, `models/user.py`, migration `0005`.
- **Frontend dependencies:** Auth guard and user display (F-20); session store hydration from `/auth/me`.
- **Database:** `users.token_version INT NOT NULL DEFAULT 0`, `users.updated_at`, `revoked_tokens(jti PK, expires_at)` (migration `0005`).
- **APIs:** Existing `/auth/*`; proposed `POST /auth/password`, `DELETE /auth/account` (F-24).
- **External integrations:** —
- **Status:** 🟡
- **Priority:** Critical.
- **Depends on:** F-01, F-04.

## F-03 Ownership, CSRF & authorization guarantees
- **Description:** Every user-owned query is filtered by the session owner; double-submit CSRF.
- **Purpose:** Data isolation (NFR-001/002, BR-017).
- **Required functionality:**
  - Keep the existing wiring tests.
  - Add a generated cross-account route matrix test.
  - Ensure new tables (tutor sessions, lab runs, jobs) follow the pattern.
  - Rotate CSRF at login (already new per login).
- **Backend:** `api/deps.py`, repositories, `tests/test_authorization_matrix.py` (new).
- **Frontend dependencies:** Shared client sends CSRF.
- **Database:** `owner_id` FKs on all new tables.
- **APIs:** All.
- **Status:** ✅ wiring, 🟡 matrix coverage.
- **Priority:** Critical.
- **Depends on:** F-02.

## F-04 Rate limiting & abuse control
- **Description:** Per-route, per-IP (and per-user for authenticated routes) limits.
- **Purpose:** Brute-force and cost-abuse protection (SR-005).
- **Required functionality:**
  - Remove the client-controllable `limit` parameter (D-01).
  - Dependency factory with server-side policy.
  - Separate buckets: `auth-credential` (login/register), `ai` (refine/transcribe/answer/diagram/interview), `ingest`, `lab`.
  - `Retry-After` header.
  - Pluggable store: in-memory (dev) and PostgreSQL (prod, multi-instance).
  - Trusted-proxy client-IP resolution.
- **Backend:** `core/rate_limit.py` (rewrite), new `models/rate_limit.py` (PG store), settings `RATE_LIMIT_BACKEND`, `TRUSTED_PROXIES`.
- **Frontend dependencies:** Show the 429 message with retry time.
- **Database:** `rate_limit_buckets(key TEXT PK, window_start TIMESTAMPTZ, count INT)`, upserted atomically.
- **APIs:** All rate-limited routes; OpenAPI must no longer show `limit`.
- **Status:** 🔧
- **Priority:** Critical.
- **Depends on:** F-01.

## F-05 Dashboard
- **Description:** Overview of evidence, notes, sessions, recommendations, labs.
- **Purpose:** Shows "what next" from real data (FR-061/062).
- **Required functionality:**
  - Include tutor sessions and lab runs.
  - Use the shared client.
  - Remove dashboard-only sign-out (moves to the shell).
- **Backend:** Optional aggregate `GET /dashboard` (proposed) to replace 3–5 calls.
- **Frontend dependencies:** `components/dashboard/dashboard.tsx`.
- **Database:** Reads only.
- **APIs:** Existing `/learning/home`, `/notes/recent`, `/learning/interviews/recent`; proposed `/tutor/sessions?limit=`, `/code-lab/runs?limit=`.
- **Status:** 🟡
- **Priority:** Medium.
- **Depends on:** F-12, F-14, F-20.

## F-06 Quick Notes core
- **Description:** Notes CRUD, versions, revisions, folders, tags, search, local drafts.
- **Purpose:** Durable personal knowledge capture with immutable raw history (BR-003).
- **Required functionality:**
  - FR-010…019.
  - Revision semantics (D-07).
  - Polished-content protection and an accept endpoint (D-08).
  - Per-user drafts (D-03).
  - Conflict UI.
  - Revision history/restore UI.
  - Folder/tag manage UI.
  - Pagination.
- **Backend:** `services/notes.py`, `repositories/notes.py`, `routes/notes.py` (move inline logic out), `schemas/notes.py` (split `NoteUpdate`: polished content not accepted on the generic PATCH).
- **Frontend dependencies:**
  - `features/notes/*`: split `notes-workspace.tsx` into `use-note-sync.ts`, `note-toolbar.tsx`, `refinement-review.tsx`, `revision-history.tsx`, `conflict-dialog.tsx`, `library-manager.tsx`.
  - Draft key `learneasy.drafts.v2.<userId>`.
- **Database:** Revision `source` semantics; optional `note_revisions.polished_content` is not needed (see design §4.3).
- **APIs:** Existing notes, folders and tags; proposed:
  - `POST /notes/{id}/revisions/{version}/restore`
  - `PUT /notes/{id}/polished`
  - `POST /notes/{id}/refinements/{job}/accept`
  - pagination params.
- **Status:** 🟡/🔧
- **Priority:** High.
- **Depends on:** F-02, F-20.

## F-07 Voice transcription
- **Description:** Explicit mic capture → ASR job → reviewed append.
- **Purpose:** Hands-free note capture (FR-020…024).
- **Required functionality:**
  - Move job execution to the worker (F-19).
  - Configurable ASR model.
  - Retention purge for retained audio.
  - Pass env through Compose (D-09).
- **Backend:** `services/note_ai.py` → split into `services/transcription.py`; worker handler.
- **Frontend dependencies:** `voice-capture.tsx` (unchanged behaviour; shared client).
- **Database:** Job columns per DR-005.
- **APIs:** Existing transcription endpoints.
- **External integrations:** Whisper-compatible ASR.
- **Status:** ✅ behaviour, 🟡 durability.
- **Priority:** Medium.
- **Depends on:** F-19, F-23.

## F-08 Note refinement
- **Description:** Protected, versioned AI polishing.
- **Purpose:** Better notes without corrupting technical content (FR-025…028).
- **Required functionality:**
  - Server-side accept (FR-027/019).
  - Fix the apostrophe masking false positive (D-20): match quoted spans only where the quote is not inside a word.
  - Worker execution.
  - Prompt hardening (system role, delimiters).
- **Backend:** `services/refinement.py` (split from `note_ai.py`), `routes/notes.py`.
- **Frontend dependencies:** `refinement-review.tsx`.
- **Database:** `refinement_jobs` + DR-005 columns; `accepted_at`.
- **APIs:** Existing create/poll; proposed accept.
- **External integrations:** Chat LLM.
- **Status:** 🟡
- **Priority:** Medium.
- **Depends on:** F-06, F-19.

## F-09 Note diagrams
- **Description:** Deterministic, validated diagram suggestions.
- **Purpose:** Visualize notes (FR-029; FR-030 optional).
- **Required functionality:** Keep as is. Optionally persist the accepted spec (`note_diagrams` table).
- **Backend:** `services/diagrams.py`.
- **Frontend dependencies:** `note-diagram-panel.tsx`.
- **Database:** Optional `note_diagrams(id, note_id, owner_id, spec JSON, created_at)`.
- **APIs:** Existing `POST /notes/{id}/diagram`; optional `GET/PUT /notes/{id}/diagram/saved`.
- **Status:** ✅
- **Priority:** Low.
- **Depends on:** F-06.

## F-10 Learning resources (ingestion)
- **Description:** Upload and parse resources into metadata-rich chunks with embeddings.
- **Purpose:** Grounding material for the tutor (FR-031…035).
- **Required functionality:**
  - Paste-text UI.
  - Resource detail and chunk view.
  - Production embedding adapter.
  - pgvector storage.
  - Re-index job.
  - Optional dedupe.
  - Pagination.
  - Streaming size enforcement.
- **Backend:** `services/rag/ingestion.py`, `services/rag/adapters.py` (`OpenAICompatibleEmbedder`), `repositories/resources.py`, `routes/resources.py` (delete moves to the service).
- **Frontend dependencies:** `resources-workspace.tsx` (+ paste form), new `resource-detail.tsx` route `/resources/[id]`.
- **Database:**
  - `CREATE EXTENSION vector`.
  - `resource_chunks.embedding vector(N)` + `embedding_model`.
  - HNSW index.
  - Migration `0006`.
- **APIs:** Existing; proposed `GET /resources/{id}/chunks`, `GET /resources/{id}/chunks/{chunk_id}`, `POST /resources/reindex`.
- **External integrations:** Embeddings API.
- **Status:** 🟡
- **Priority:** High.
- **Depends on:** F-19 (embedding large uploads asynchronously), F-23 (pgvector image).

## F-11 Retrieval & grounded answers
- **Description:** Filtered hybrid retrieval, grounded generation, citation verification.
- **Purpose:** Trustworthy tutor answers (FR-036…040; BR-005, BR-012).
- **Required functionality:**
  - Dense search in SQL (pgvector) within the eligibility filter.
  - `LLMGroundedGenerator` that returns JSON `{claims:[{text, chunk_ids[]}]}` validated by Pydantic, mapped to citations from retrieved evidence only, then `CitationVerifier`.
  - Mode reporting.
  - Structured context.
- **Backend:** `services/rag/retrieval.py`, `services/rag/generation.py`, `modules/tutor/{prompt,schemas,service}.py` (fill: prompt policy, contracts, orchestration).
- **Frontend dependencies:** `tutor-workspace.tsx`, `citation-chip.tsx` (deep link to chunk).
- **Database:** pgvector index (F-10).
- **APIs:** Existing `/resources/search`, `/resources/answer` (mode becomes `demo|live`); proposed `/tutor/sessions/{id}/messages` (F-12).
- **External integrations:** Chat LLM, embeddings, optional reranker.
- **Status:** 🟡
- **Priority:** Critical.
- **Depends on:** F-10.

## F-12 Tutor sessions & tutor module
- **Description:** Persisted conversations with grounded messages.
- **Purpose:** Continuity, dashboard activity, context-aware tutoring (FR-041/040).
- **Required functionality:**
  - Create, list, get and delete sessions.
  - Post a message, producing a grounded answer stored with citations, mode and context.
  - Contexts: none, brain-region, code-lab-step.
  - Bounded history (last N turns summarised as plain text; history is never passed as citations).
- **Backend:** New `models/tutor.py`, `repositories/tutor.py`, `modules/tutor/service.py`, `routes/tutor.py`.
- **Frontend dependencies:** `tutor-workspace.tsx` (session list + thread), `stores/tutor-context.ts` (structured context).
- **Database:**
  - `tutor_sessions(id, owner_id, title, context JSON, created_at, updated_at)`.
  - `tutor_messages(id, session_id, owner_id, role, text, claims JSON, insufficient_evidence, mode, allowed_max_seconds, created_at)`.
- **APIs:** Proposed `/tutor/sessions` (GET, POST), `/tutor/sessions/{id}` (GET, DELETE), `/tutor/sessions/{id}/messages` (POST).
- **External integrations:** via F-11.
- **Status:** ❌
- **Priority:** High.
- **Depends on:** F-11, F-03.

## F-13 Code Lab — Linked List
- **Description:** DSL → events → replay; prediction evidence.
- **Purpose:** Experiment safely (FR-042…044, 047).
- **Required functionality:**
  - Persist each run (F-14).
  - Server-verified predictions (`POST /code-lab/runs/{id}/predictions`).
  - Op → concept mapping (create/traverse → `ll-node-pointer`/`ll-traversal-complexity`, insert → `ll-insertion`, delete → `ll-deletion`, reverse → `ll-reversal`).
  - Structured "explain step".
- **Backend:** `services/code_lab/linked_list.py` (unchanged core), new `services/code_lab/runs.py`, `routes/code_lab.py`.
- **Frontend dependencies:** `code-lab-workspace.tsx` (split into `list-diagram.tsx`, `prediction-panel.tsx`, `event-timeline.tsx`), `registry.ts`.
- **Database:** `code_lab_runs`, `code_lab_predictions` (F-14).
- **APIs:** Existing run (returns `run_id`); proposed predictions.
- **Status:** 🔧
- **Priority:** High.
- **Depends on:** F-14, F-17.

## F-14 Code Lab — catalog & run history
- **Description:** Generic `module_id` run storage plus Stack/Queue modules.
- **Purpose:** Broader DSA practice, activity history (FR-045/046).
- **Required functionality:**
  - `code_lab_runs(module_id, program, events, final_state)`.
  - List recent runs.
  - Stack (push/pop/peek/is_empty) and Queue (enqueue/dequeue/peek/is_empty) DSLs with golden tests.
  - Concept seeds `stack-*`, `queue-*`.
  - Optional BST, graph BFS/DFS, sorting.
- **Backend:** `services/code_lab/{registry,runs,stack,queue}.py`, per-module request/response schemas in `schemas/code_lab.py`. **Explicit per-module routes** (`/code-lab/linked-list/run` unchanged, `/code-lab/stack/run`, `/code-lab/queue/run`) give strongly typed OpenAPI.
- **Frontend dependencies:** Registry modules, generic replay per module, renderers.
- **Database:** Migration `0007`: runs, predictions, concept seeds.
- **APIs:** Proposed `GET /code-lab/modules`, `POST /code-lab/stack/run`, `POST /code-lab/queue/run`, `GET /code-lab/runs`, `GET /code-lab/runs/{id}`, `POST /code-lab/runs/{id}/predictions`.
- **Status:** ❌
- **Priority:** Medium.
- **Depends on:** F-13.

## F-15 Subject Lab — Brain
- **Description:** Procedural R3F model, region list, fallback, spatial quiz, tutor handoff.
- **Purpose:** Spatial learning (FR-048/049/052).
- **Required functionality:**
  - Correct quiz scoring: send `{target_region_id, chosen_region_id}` to a server endpoint, or a structured evidence variant judged server-side.
  - Structured tutor context.
- **Backend:** Proposed `POST /learning/spatial-answers` (server compares IDs → score 1/0 → evidence).
- **Frontend dependencies:** `brain-workspace.tsx`.
- **Database:** Uses `assessment_attempts`/`learning_evidence`.
- **Status:** ✅ visuals, 🔧 scoring.
- **Priority:** Medium.
- **Depends on:** F-17.

## F-16 Gesture controls
- **Description:** Opt-in MediaPipe hand control.
- **Purpose:** Alternative interaction (FR-050/051).
- **Required functionality:**
  - Self-host WASM and model under `app/public/vendor/mediapipe/`.
  - Device smoke checklist.
  - Handle camera-denied messaging (exists).
- **Frontend dependencies:** `gesture-controls.tsx` (`FilesetResolver.forVisionTasks("/vendor/mediapipe/wasm")`).
- **Status:** ✅ logic, 🟡 assets and device verification.
- **Priority:** Low.
- **Depends on:** F-23 (CSP).

## F-17 Adaptive learning & assessment
- **Description:** Evidence, state derivation, recommendations, misconceptions, catalog.
- **Purpose:** The "Assess → Improve" loop (FR-053…057; BR-001/002).
- **Required functionality:**
  - Fix recommendations (D-05) and quiz rubric source (D-06).
  - Concept `domain`.
  - Repository for learning queries (remove N+1).
  - Misconceptions as data.
  - Remove client-asserted `is_correct` from the public `EvidenceCreate`; predictions go through F-13.
- **Backend:** `services/learning.py` (split: `services/assessment.py`, `services/recommendations.py`, `services/interview.py`), new `repositories/learning.py`.
- **Frontend dependencies:** `learning-workspace.tsx` (show assessment titles instead of concept IDs).
- **Database:** Migration `0005`/`0007`: `concepts.domain`, `misconceptions` table seeded from the dict.
- **APIs:** Existing; `EvidenceCreate` loses `is_correct` (breaking: regenerate types).
- **Status:** 🔧
- **Priority:** High.
- **Depends on:** F-13 (prediction flow).

## F-18 Mock interview
- **Description:** Role-targeted practice with rubric scorecard.
- **Purpose:** FR-058…060.
- **Required functionality:**
  - Domain selection (FR-056).
  - `GET /learning/interviews` (paginated) and `GET /learning/interviews/{id}`.
  - Resume UI.
  - Prompt hardening (role string as data).
- **Backend:** `services/interview.py`, `routes/learning.py`.
- **Frontend dependencies:** `interview-workspace.tsx` (session list, resume).
- **Database:** `interview_sessions.domains JSON`, `updated_at`.
- **APIs:** Proposed list and get; `InterviewStart.domains`.
- **External integrations:** Chat LLM.
- **Status:** 🟡
- **Priority:** Medium.
- **Depends on:** F-17.

## F-19 Durable background jobs
- **Description:** PostgreSQL-backed job queue plus a separate worker process.
- **Purpose:** Reliability across restarts and replicas (FR-065).
- **Required functionality:**
  - Generic `jobs` dispatch, or `status/attempts/lease` columns on the existing job tables (design §4.9 chooses the latter to keep current APIs).
  - Claim with `FOR UPDATE SKIP LOCKED`.
  - Lease and heartbeat.
  - Retries with backoff.
  - Reaper.
  - Retention purge.
  - CLI entry `python -m app.workers.run`.
- **Backend:** New `app/workers/{run.py,registry.py,handlers.py}`, `services/jobs.py`.
- **Database:** Migration `0005`: columns `attempts`, `max_attempts`, `available_at`, `lease_expires_at` on `transcription_jobs`/`refinement_jobs` (the existing `error` column holds the last error). Migration `0006`: `resource_index_jobs` with the same columns.
- **APIs:** Unchanged (create returns 202; poll).
- **Status:** ❌
- **Priority:** High.
- **Depends on:** F-01; enables F-07, F-08, F-10.

## F-20 Frontend shell, auth guard & shared API client
- **Description:** One HTTP client, session hydration, protected routing, shell identity and sign-out, labs index, error UX.
- **Purpose:** FR-008, FR-063, FR-064; removes 5 duplicated clients.
- **Required functionality:**
  - `lib/http.ts`: typed by `api.gen.ts`, CSRF, envelope parsing → `ApiError {status, code, message, requestId}`, 401 handling.
  - `SessionProvider`/`RequireAuth` in `AppShell`.
  - Header user menu.
  - `/labs` index from registries.
  - Delete stale `[area]` entries and the stray `src/app/l`.
  - Adopt lucide-react icons and Framer Motion for restrained transitions with reduced-motion support (AG stack).
- **Frontend dependencies:** `components/layout/app-shell.tsx`, `lib/*`, `stores/session.ts`, `app/[area]/page.tsx` → `app/labs/page.tsx`.
- **Status:** ❌/🔧
- **Priority:** Critical.
- **Depends on:** F-02.

## F-21 Accessibility conformance
- **Description:** WCAG 2.2 AA verification and fixes (NFR-010).
- **Required functionality:**
  - axe-core in Vitest/Playwright.
  - Keyboard walkthrough per widget.
  - Contrast audit of tokens.
  - Screen-reader pass (NVDA + VoiceOver).
  - Fix the gaps found.
- **Frontend dependencies:** All features.
- **Status:** 🟡
- **Priority:** High.
- **Depends on:** F-20.

## F-22 Observability
- **Description:** Structured logs, job and request metrics, readiness.
- **Required functionality:**
  - JSON logs (request_id, job_id, route, status, duration).
  - `/metrics` (optional, behind an operator network) or log-derived metrics.
  - Job counts by status.
- **Backend:** `core/logging.py`, worker logging.
- **Status:** 🟡
- **Priority:** Medium.
- **Depends on:** F-01, F-19.

## F-23 Deployment, CI & supply chain
- **Description:** Production profile, TLS proxy, images, CI, toolchain pinning.
- **Required functionality:**
  - `.dockerignore` (both packages).
  - Compose env passthrough (D-09).
  - Multi-stage non-root images; Next `output: "standalone"` (verify against Next 16 docs).
  - `pgvector/pgvector:pg16` image.
  - `migrate` one-off service (D-19).
  - `worker` service.
  - Caddy reverse proxy (automatic TLS) or nginx.
  - `.nvmrc` = 22.
  - Typecheck script runs `next typegen` first.
  - GitHub Actions pipeline.
  - Baseline tag + branch protection on the existing GitHub remote.
  - Backups.
- **Files:** `docker-compose.yml`, `docker-compose.prod.yml`, `api/Dockerfile`, `app/Dockerfile`, `deploy/Caddyfile`, `.github/workflows/ci.yml`, `app/package.json`, `.nvmrc`.
- **Status:** 🟡
- **Priority:** Critical.
- **Depends on:** —

## F-24 Account management **[CONFIRM]**
- **Description:** Change password (revoking other sessions); delete account.
- **Purpose:** FR-006/007. Minimum self-service hygiene. Password reset by email needs an email provider (OQ-05).
- **Backend:** `services/auth.py`, `routes/auth.py`.
- **Frontend dependencies:** `/settings` page.
- **Database:** `users.token_version`.
- **APIs:** Proposed `POST /auth/password`, `DELETE /auth/account`.
- **Status:** ❌
- **Priority:** Medium.
- **Depends on:** F-02.

## F-25 Optional enhancements
| Item | Requirement | Notes |
|---|---|---|
| BST / graph BFS-DFS / sorting labs | FR-046 (C) | Same DSL pattern as F-14 |
| Licensed anatomical GLB | FR-052 | Needs a licence and attribution |
| Additional subject modules | RM | `SubjectModule` contract exists |
| Persist diagrams | FR-030 | Small table |
| Resource dedupe | FR-034 | Use the existing `content_hash` |
| Live reranker | FR-037 | Adapter exists |
| Password reset by email | OQ-05 | Requires an email provider |
| PyJWT migration | Tech debt | Optional |

---

## Minimum complete working version (v1.0) vs enhancements

**Core (must ship):**
- F-01 through F-08.
- F-09 (as is).
- F-10 to F-13.
- F-14: run history and Stack/Queue only.
- F-15 to F-23.
- F-24, subject to confirmation.

**Enhancements (post-v1.0):** F-25 items; BST/graph/sorting labs; GLB; extra subjects; diagram persistence; dedupe; live reranker; email reset.
