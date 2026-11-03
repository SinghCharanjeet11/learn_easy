# LearnEasy system and developer documentation

This document describes behaviour present in this checkout. `docs/PRD.pdf` (named by `agents.md` as the source of truth) is absent, so this is an implementation guide, not a claim that the master specification is met. The planning set behind this implementation is in `docs/blueprint/`.

## 1. System overview

The Next.js app in `app/` calls the FastAPI service in `api/` with cookie credentials. PostgreSQL 16 with pgvector stores all user content, learning evidence, background jobs, rate-limit counters and embeddings. A separate worker process (same codebase) runs long jobs. In production Caddy serves web and API on one HTTPS origin.

| Page | Purpose |
| --- | --- |
| `/` | Public landing page: live headline trace, in-browser stack preview, real screens of the app |
| `/dashboard` | Studio overview: real totals, the learning loop as a flow with the next step, next-up recommendation, recent work, activity tab |
| `/login`, `/register` | Account entry; `?next=` returns to the requested page (same-site paths only) |
| `/notes` | Notes library and editor: drafts, conflicts, history, voice, refinement, diagrams, folder/tag management |
| `/resources` | Upload or paste resources, re-index, source view (`?resource=&chunk=&t=` opens a cited chunk) |
| `/tutor` | Persisted tutor sessions; `?run=&seq=` opens a session about a Code Lab step |
| `/labs`, `/code-lab` | Lab index; Linked List, Stack and Queue labs (`?module=`) |
| `/learning` | Concepts, evidence, quick assessments, misconceptions, recommendations |
| `/learn/brain` | Brain schematic, region list, spatial quiz, optional gestures |
| `/interview` | Topic-scoped mock interviews, history and resume (`?session=`) |
| `/settings` | Change password, sign out everywhere, delete account |

Every page except `/`, `/login` and `/register` requires a session; the shell redirects anonymous visitors to `/login?next=…`, and signing in without `next` lands on `/dashboard`.

## 2. Architecture and boundaries

```text
Browser ── lib/http.ts (cookies, CSRF, error envelope, 401/429) ──▶ FastAPI /api/v1
                                                                    ├─ dependencies: session, CSRF, rate-limit policy
                                                                    ├─ routes (thin) → services → repositories → PostgreSQL
                                                                    └─ adapters → optional AI providers (demo fallbacks)
worker (python -m app.workers.run) ── claims jobs with FOR UPDATE SKIP LOCKED ──▶ PostgreSQL
```

- **Routes** parse input, compose dependencies, call one service and shape headers.
- **Services** enforce business rules and raise `app/core/errors.py` domain errors (`NotFound`, `VersionConflict`, `RateLimited`, …), mapped centrally to the error envelope.
- **Repositories** hold owner-filtered queries, including the retrieval eligibility filter.
- **Adapters** wrap every provider; `app/core/modes.py` reports whether each capability is `demo` or `live`.
- No learner or model code is ever executed: labs consume a bounded operation DSL.

The frontend is client-rendered feature folders under `app/src/features`, sharing `lib/http.ts` and `lib/session.ts`. API types are generated from OpenAPI into `app/src/types/api.gen.ts`; Zod validates payloads that drive rendering (lab events, diagram specs).

## 3. Source guide

| Area | Files |
| --- | --- |
| App wiring | `api/app/main.py` (CORS, headers, logging, handlers), `api/app/api/v1/router.py` |
| Core | `core/config.py` (settings + production guard), `core/security.py` (Argon2, JWT claims), `core/errors.py`, `core/exception.py`, `core/modes.py`, `core/rate_limit.py`, `core/logging.py`, `core/headers.py` |
| Auth | `api/deps.py` (session validation, renewal, CSRF), `routes/auth.py`, `services/auth.py` |
| Notes | `routes/notes.py`, `routes/note_library.py`, `services/notes.py`, `services/revisions.py`, `services/transcription.py`, `services/refinement.py`, `services/diagrams.py`, `repositories/notes.py` |
| Jobs | `services/jobs.py` (enqueue, claim, retry, reap, purge), `services/resource_index.py`, `workers/run.py` |
| Resources and tutor | `routes/resources.py`, `routes/tutor.py`, `services/rag/*`, `modules/tutor/*`, `services/providers/llm.py`, `repositories/resources.py`, `repositories/tutor.py` |
| Code Lab | `routes/code_lab.py`, `services/code_lab/{registry,runs,linked_list,stack,queue}.py` |
| Learning | `routes/learning.py`, `services/{assessment,recommendations,interview}.py`, `repositories/learning.py` |
| Web | `app/src/lib/{http,session,api}.ts`, `components/layout/app-shell.tsx`, `features/*` |

## 4. Authentication and API conventions

- **Session:** login and registration hash passwords with Argon2 and set an `HttpOnly`, `SameSite=Lax` `access_token` cookie (HS256 JWT with `sub`, `ver`, `jti`, `iat`, `exp`, `auth_time`) and a readable `csrf_token` cookie.
- **Validation:** every request checks the signature, expiry, `ver == users.token_version`, that `jti` is not revoked, and the 12-hour absolute cap. Past half its 30-minute lifetime the cookie is renewed.
- **Logout:** revokes the current `jti`. Logout-all and password change increment `token_version`, revoking every session. Account deletion cascades to all owned rows.
- **CSRF:** state-changing routes require `X-CSRF-Token` equal to the cookie. The CSRF check depends on the session, so unauthenticated requests get 401 first.
- **Ownership:** owner identity always comes from the session, and other users' IDs return 404.
- **Lists:** paginated lists accept `limit` (1–200) and `offset` and return `X-Total-Count`.
- **Errors** use one envelope with a stable code: `{"error": {"code", "message", "details"}, "request_id", "mode"}`. Codes include `auth_required`, `invalid_credentials`, `csrf_failed`, `not_found`, `version_conflict`, `duplicate`, `in_use`, `stale_job`, `precondition_required`, `payload_too_large`, `unsupported_media_type`, `validation_error`, `rate_limited` (with `Retry-After`), `provider_error`, `internal_error`. Validation details never echo submitted values.

### Endpoint inventory (`/api/v1`)

| Area | Endpoints |
| --- | --- |
| Health | `GET /health`, `GET /health/ready` (database check) |
| Auth | `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/logout-all`, `/auth/password`; `GET /auth/me`; `DELETE /auth/account` |
| Notes | `GET/POST /notes` (search `q`, `folder_id`, `tag_id`, `pinned`), `GET /notes/recent`, `GET/PATCH/PUT/DELETE /notes/{id}` (`If-Match`), `PUT /notes/{id}/polished`, `GET /notes/{id}/revisions` (`source`), `POST /notes/{id}/revisions/{version}/restore`, `GET/PUT /notes/settings/ai`, `POST /notes/{id}/diagram` |
| Note jobs | `POST /notes/{id}/transcriptions` (202), `GET …/transcriptions/{job}`, `POST /notes/{id}/refinements` (202), `GET …/refinements/{job}`, `POST …/refinements/{job}/accept` |
| Folders, tags | `GET/POST /folders`, `PATCH/DELETE /folders/{id}`, `GET/POST /tags`, `PATCH/DELETE /tags/{id}` |
| Resources | `GET /resources`, `GET /resources/{id}`, `GET /resources/{id}/chunks`, `GET /resources/{id}/chunks/{chunk}` (both accept `allowed_max_seconds`), `POST /resources/upload`, `POST /resources/text`, `POST /resources/reindex`, `POST /resources/search`, `POST /resources/answer`, `DELETE /resources/{id}` |
| Tutor | `GET/POST /tutor/sessions`, `GET/DELETE /tutor/sessions/{id}`, `POST /tutor/sessions/{id}/messages` |
| Code Lab | `GET /code-lab/modules`, `POST /code-lab/{linked-list,stack,queue}/run`, `GET /code-lab/runs`, `GET /code-lab/runs/{id}`, `POST /code-lab/runs/{id}/predictions` |
| Learning | `GET /learning/home`, `/learning/domains`, `/learning/assessments`, `/learning/misconceptions/{concept}`, `/learning/interviews`, `/learning/interviews/recent`, `/learning/interviews/{id}`; `POST /learning/evidence` (quiz, teach-back), `/learning/spatial-answers`, `/learning/interviews`, `/learning/interviews/{id}/answers` |

Live reference: `/docs` and `/openapi.json` (hidden when `EXPOSE_API_DOCS=false`).

### Example: Code Lab run

```http
POST /api/v1/code-lab/stack/run
X-CSRF-Token: <csrf-cookie-value>
Content-Type: application/json

{"ops":[{"op_id":"p1","op":"push","source_line":1,"value":"A"},{"op_id":"p2","op":"pop","source_line":2}]}
```

The response contains `run_id`, ordered `events` and `final_state`. Predictions are posted as `{"seq": 0, "predicted_type": "item_pushed"}` to `/code-lab/runs/{run_id}/predictions`.

## 5. Data model and ownership

| Table | Notes |
| --- | --- |
| `users` | email, Argon2 hash, `token_version`, timestamps |
| `revoked_tokens`, `rate_limit_buckets` | Session denylist and shared rate-limit counters (purged by the worker) |
| `notes`, `note_revisions`, `folders`, `tags`, `note_tags`, `note_ai_settings` | Owner-scoped. Revisions are append-only with `source` raw / ai / user |
| `transcription_jobs`, `refinement_jobs`, `resource_index_jobs` | `status`, `attempts`, `max_attempts`, `available_at`, `lease_expires_at`, `error` |
| `learning_resources`, `resource_chunks` | Private. Chunks keep page / slide / timestamp / line metadata and `embedding vector(1536)` + `embedding_model`, indexed with HNSW and GIN full-text |
| `tutor_sessions`, `tutor_messages` | Conversations, with verified claims and citations stored per message |
| `code_lab_runs`, `code_lab_predictions` | Program, authoritative events and final state; one server-judged prediction per run step |
| `concepts`, `assessments`, `misconceptions` | Shared catalogue with `domain` (`dsa`, `neuro`), seeded by migrations |
| `assessment_attempts`, `learning_evidence`, `interview_sessions` | Owner-scoped evidence and practice sessions |

Every owned table cascades from `users`, so deleting an account deletes its data. The model and migrations are kept in sync (`tests/test_migrations.py` fails on drift). Expression and vector indexes are migration-managed.

## 6. Quick Notes internals

- **Drafts:** written to `localStorage` under `learneasy.drafts.v2:<userId>` before every sync, and purged on sign-out. Drafts from the old shared key are never synced silently; the first person to sign in is asked to keep or discard unsynced ones.
- **Versions:** every write bumps `version` (`If-Match` / `base_version`; 428 if missing, 409 `version_conflict` if stale). Only title or content changes append a `raw` revision; metadata-only changes do not.
- **Conflicts:** on 409 the editor shows both versions and offers *keep mine*, *use the server version* or *save mine as a new note*. Nothing is lost.
- **Polished version:** never written by the generic note update. It changes only via `PUT /notes/{id}/polished` (`user` revision) or by accepting a completed refinement (`ai` revision; `user` if edited). Accepting is refused (`stale_job`) if the raw note changed after the suggestion.
- **Refinement:** masks code fences, inline code, formulas, quoted strings and identifiers. Prose apostrophes are not masked. The output must keep every mask exactly once. The job is marked `stale` if the note version moves.
- **Transcription:** audio stays in the job row only until the job finishes, then is deleted unless `TRANSCRIPTION_RETAIN_AUDIO=true` (then purged after `TRANSCRIPTION_AUDIO_RETENTION_DAYS`).
- **Diagrams:** validated server-side, with labels that must come from the note. Mermaid is generated by escaping and rendered with `securityLevel: "strict"`, plus a text alternative.

## 7. Resources, retrieval and grounded answers

- **Ingestion:** validates the extension/MIME pair, PDF magic bytes and size (read in bounded chunks), parses source-specific chunks, and stores them. Original files are not stored. Demo embeddings, or small inputs, are embedded inline. Large live uploads are embedded by a `resource_index` job while lexical search already works.
- **Retrieval:** applies owner, private, active and `end_ts ≤ allowed_max_seconds` **in SQL** for full-text search, pgvector cosine search and chunk views alike. Results are fused with reciprocal-rank fusion, then reranked (pass-through demo reranker). Only chunks embedded with the current model take part in dense search.
- **Generation:** without a provider, `DemoExtractiveGenerator` selects source sentences. With a provider, `LLMGroundedGenerator` sends the question and evidence as JSON data (never instructions) and must return claims citing retrieved `chunk_id`s with verbatim quotes.
- **Citation check:** `CitationVerifier` rejects any answer citing an unretrieved chunk, mismatched metadata, a quote not found in the chunk, or a claim its quotes do not cover. The whole answer then becomes the insufficient-evidence message. Provider failures fall back to the labelled demo answer with a notice.
- **Tutor context:** context (a Brain region, a Code Lab step) is a reference resolved from server data, never client prose. Conversation history is shown but not sent to the model.

## 8. Code Lab

`services/code_lab/registry.py` defines the Linked List, Stack and Queue modules: bounded DSL (≤ 100 ops, ≤ 50 items, ≤ 500 events), deterministic event types, and an operation → concept mapping. Each run is persisted. A prediction is judged by comparing `predicted_type` with the stored event at `seq`, and is recorded as evidence for the concept of that event's operation. The client never sends a score. The client registry mirrors this with Zod schemas, pure replay reducers (`replay`, `replayStack`, `replayQueue`) and SVG renderers with text alternatives.

## 9. Brain and gestures

The Brain module exposes stable region IDs, metadata, a keyboard-operable list and a 2D fallback, and states clearly that it is a simplified schematic. The identification quiz posts `{target_region_id, chosen_region_id}`; the server scores by comparing IDs. Gestures start only on **Enable gestures**, show a camera indicator, process frames locally, and load WASM and the model from `/vendor/mediapipe` (copied by `scripts/vendor-mediapipe.mjs`). Mouse, keyboard and touch always work.

## 10. Adaptive learning and interview

Concept state comes only from evidence:
- `demonstrated` requires two distinct assessment kinds each ≥ 0.7, with a strong-item mean ≥ 0.75.
- A single weak signal gives `uncertain`.

Quiz scoring uses the assessment's own keywords. Recommendations cover only concepts that are `developing` or `uncertain`, cite the latest weak evidence, and are ordered by prerequisites. Interviews draw questions from the chosen domains (demo templates or a validated live set), score correctness, clarity and depth as practice feedback, add one follow-up per weak concept (at most 6 questions), and can be resumed.

## 11. Execution flows

1. **Save note:** edit → per-user draft → 650 ms debounce → PATCH with `If-Match` → version + 1 (+ raw revision if content changed) → synced, or conflict dialog on 409.
2. **Refine:** POST job (input version) → worker claims → mask → provider/demo → verify masks → completed or stale → learner accepts → server checks job and version → polished + `ai` revision.
3. **Ask the tutor:** message → SQL-filtered full-text + vector candidates → fusion → generator → citation verification → stored message with citations.
4. **Lab run:** program → deterministic module → persisted run → replay → prediction judged on the server → evidence.
5. **Job lifecycle:** `pending` → `running` (lease) → `completed` / `stale` / `failed`. Transient provider errors retry with backoff, and expired leases are re-queued by the worker.

## 12. Configuration and operation

See `.env.example` and the README. Development Compose runs `postgres` (pgvector), `migrate`, `backend`, `worker` and `frontend`. Production Compose (`docker-compose.prod.yml`) adds Caddy, two API replicas, the PostgreSQL rate limiter, read-only non-root containers and hidden API docs. With `JOBS_INLINE=true` (the default when running the API alone) jobs run inside the API process; durable execution needs the worker.

## 13. Security review against `agents.md`

| Rule | Implementation | Caveat |
| --- | --- | --- |
| Auth on protected routes | `get_current_user` on every route except health, register and login (test-enforced) | — |
| Owner isolation | Owner filters in every repository; foreign IDs return 404 | Cross-account tests cover each object type, not a generated matrix of every route |
| CSRF | Double-submit on every authenticated mutation (test-enforced) | — |
| Sessions | Revocable JWTs (per device and global), sliding renewal, absolute cap | Python-jose library is lightly maintained |
| Rate limiting | Named server policies; shared PostgreSQL store; real client IP only via trusted proxy headers | — |
| Uploads | Allow-lists, PDF magic bytes, streamed size limits, proxy body limits | MIME types are still client-declared for text formats |
| Secrets | Environment only; `.dockerignore`; production validator rejects weak values and half-configured providers | Operators own deployment secrets |
| Logging | Request ID, method, path, status, duration; JSON in production; proxy logs drop query strings | — |
| AI output | Pydantic/Zod validation, citation verification, injection-resistant prompts | No provider-level robustness guarantee |
| No code execution | Labs use a restricted DSL | — |
| Browser | CSP, `nosniff`, frame denial, permissions policy | CSP allows `'unsafe-inline'` scripts (no nonces) and the Monaco CDN |

## 14. Accessibility

Visible focus outlines, labelled controls, text alternatives for diagrams, labs and the Brain, reduced-motion support (CSS and Framer Motion), dialogs with `aria-modal`, and colour never used as the only signal. Colour tokens meet WCAG AA contrast. Not yet verified: a manual screen-reader pass and a full keyboard walkthrough on every device size.

## 15. Testing

- **Backend** (`api/tests`): auth and session security, rate-limit bypass and policies, notes and revision semantics, refinement and voice jobs, retries and lease reaping, RAG timestamp/owner filtering, live-generator verification with a fake provider, tutor sessions, Code Lab (golden traces, Stack/Queue, server-judged predictions), learning and interviews, migrations with drift checks. With `TEST_DATABASE_URL` it also covers pgvector retrieval, the shared rate-limit store and `SKIP LOCKED` claims.
- **Frontend:** Vitest for the HTTP client, per-user drafts, replay reducers, citation links, the login redirect, the dashboard, UI states and gestures.
- **End to end:** Playwright smoke tests (`app/e2e`) for the landing page and its live preview, the dashboard loop, redirect-to-login, notes autosave and history, Stack lab prediction, tutor citation to source view, sign-out-everywhere, and the Brain page loading no third-party code. They also fail on any CSP violation.

## 16. Known limitations

- The PRD is missing; product acceptance against it is unverified.
- Demo embeddings are not semantic and demo answers are extractive; live quality depends on configured providers.
- No email password reset; no instructor/admin roles or resource sharing (`access_scope='shared'` is reserved).
- Brain is a procedural schematic without a licensed anatomical model. Tree, graph and sorting labs are not built.
- Camera and microphone behaviour has not been tested on physical devices; no external penetration test has been done.

## 17. Extension guide

- **New lab module:**
  - Backend: add a bounded Pydantic program, a deterministic service emitting typed events, golden tests, a `ModuleSpec` with its op → concept map, an explicit `/code-lab/<id>/run` route, and concept seeds in a migration.
  - Frontend: add a Zod schema, a replay reducer, a renderer and a registry entry.
- **New AI capability:** use `services/providers/llm.py` (`ChatClient.complete_json` with a Pydantic schema), add a demo implementation, report the mode via `core/modes.py`, and test fallback and schema rejection with a fake client.
- **New owned table:** `owner_id` foreign key to `users` with `ON DELETE CASCADE`, an owner filter in the repository, a cross-account test, and a migration (the drift test enforces the model match).
