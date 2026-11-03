# LearnEasy system and developer documentation

This document describes behavior present in this checkout. The product rules in `agents.md` are available, but the referenced `docs/PRD.pdf` is absent. This is therefore an implementation guide, not a claim that the full master specification has been met.

## 1. System overview

LearnEasy is a local-development learning studio. The Next.js app in `app/` calls a FastAPI service in `api/`; the API stores user-owned content and learning evidence in PostgreSQL. The main learning loop represented by current code is: use source material or a tutor, experiment in the Linked List lab, keep notes, and assess/revisit concepts.

### Implemented routes

| Page | Purpose |
| --- | --- |
| `/` | Authenticated dashboard with real notes, learning evidence/recommendations, and recent interview sessions; empty states when no records exist |
| `/login`, `/register` | Account entry |
| `/tutor` | Question answering from the learner's ingested resources, with source citations |
| `/resources` | Upload/list/delete private resources |
| `/notes` | Notes library and editor, transcription/refinement/diagram workflows |
| `/code-lab` | Linked List JSON operation editor and event replay |
| `/learning` | Concepts, evidence, assessments and revision suggestions |
| `/interview` | Role-targeted mock interview practice and scorecard |
| `/learn/brain` | Educational procedural Brain schematic and region assessment |
| `/labs` | Placeholder route explaining which lab modules are available |

The dashboard progress count is derived from stored evidence, not elapsed time or fabricated metrics. Current lab runs are not persisted; the dashboard says so explicitly. Recent sessions currently means saved interview sessions, not tutor conversations, because tutor session history is not stored.

## 2. Architecture and boundaries

```text
Browser (Next.js App Router)
  ├─ typed API clients ── cookie credentials + CSRF header ──┐
  ├─ local note drafts (localStorage)                         │
  └─ optional camera/microphone processed in-browser          │
                                                               ▼
FastAPI /api/v1 ── auth dependency + request validation ── SQLAlchemy repositories/services
                                                               │
                                                               ▼
                                                         PostgreSQL
```

Pydantic schemas define the API contract; `app/src/types/api.gen.ts` is generated from `/openapi.json`. Routes compose dependencies and call services; database queries belong in repositories/services and user-owned query paths carry `owner_id`. External provider calls use adapter interfaces. The code lab accepts a bounded operation list and emits deterministic events; neither learner nor LLM code is executed.

The frontend has client components where state, browser storage, audio/video, or interactive rendering are needed. App Router pages are small route entries. CSS tokens and responsive rules are in `app/src/app/globals.css`.

## 3. Source file guide

### API entry, core, persistence, and migrations

| File | Responsibility |
| --- | --- |
| `api/app/main.py` | FastAPI app factory, CORS, exception handlers, request logging and router registration |
| `api/app/api/v1/router.py` | Versioned API route composition |
| `api/app/api/deps.py` | `get_current_user` cookie/JWT authentication and double-submit CSRF dependency |
| `api/app/core/config.py` | Environment-backed settings and production secret/cookie/CORS validation |
| `api/app/core/security.py` | Argon2 password hashing and short-lived JWT/CSRF token helpers |
| `api/app/core/exception.py` | Consistent error response envelope |
| `api/app/core/logging.py` | Request IDs and content-safe method/path/status/duration logs |
| `api/app/core/rate_limit.py` | In-process route/IP request window counters |
| `api/app/db/base.py`, `api/app/db/session.py` | Declarative base, engine/session and FastAPI DB dependency |
| `api/app/models/user.py` | User identity and password hash |
| `api/app/models/note.py` | Note, revision, folder and tag tables |
| `api/app/models/ai_notes.py` | Refinement/transcription jobs and per-user AI settings |
| `api/app/models/resource.py` | Private resource and metadata-bearing chunk tables |
| `api/app/models/learning.py` | Concepts, assessments, attempts, evidence and interview sessions |
| `api/alembic/env.py` | Alembic metadata and database URL setup |
| `api/alembic/versions/0001_create_users.py` | User table |
| `api/alembic/versions/0002_quick_notes.py` | Notes, revisions, folders and tags |
| `api/alembic/versions/0003_rag_resources.py` | Resources and chunks |
| `api/alembic/versions/0004_ai_learning.py` | AI jobs/settings, learning records and starter concepts/assessments |

### API routes, schemas, repositories and services

| File | Responsibility |
| --- | --- |
| `api/app/api/routes/auth.py`, `health.py` | Registration/session lifecycle and public health |
| `api/app/api/routes/notes.py`, `note_library.py` | Note/revision CRUD, AI job endpoints, folders and tags |
| `api/app/api/routes/resources.py` | Resource ingestion/list/delete, retrieval and grounded answer endpoints |
| `api/app/api/routes/code_lab.py` | Authenticated Linked List run endpoint |
| `api/app/api/routes/learning.py` | Assessment evidence, learning home, misconceptions and interviews |
| `api/app/schemas/` | Pydantic auth, note, AI, resource, code-lab and learning request/response contracts |
| `api/app/repositories/notes.py`, `resources.py` | Owner-filtered access to notes and retrieval candidates |
| `api/app/services/auth.py`, `notes.py` | Authentication and transactional notes operations |
| `api/app/services/note_ai.py` | Transcription/refinement adapters, protected spans, async job functions and settings |
| `api/app/services/diagrams.py` | Note-derived diagram detector/spec/Mermaid generation |
| `api/app/services/rag/chunking.py` | Source-specific chunk parsing and metadata retention |
| `api/app/services/rag/ingestion.py` | File checks, safe names, text/PDF extraction, embeddings and persistence |
| `api/app/services/rag/adapters.py` | Embedding and reranker interfaces with deterministic demo implementations |
| `api/app/services/rag/retrieval.py` | Filtered lexical/dense retrieval, RRF, reranking and citation verification |
| `api/app/services/rag/generation.py` | Grounded answer orchestration and insufficient-evidence response |
| `api/app/services/code_lab/linked_list.py` | Restricted deterministic Linked List event generator |
| `api/app/services/learning.py` | Evidence scoring/state derivation, recommendations, teach-back and interview logic |
| `api/app/modules/tutor/{prompt,schemas,service}.py` | Tutor prompt policy, contract and orchestration helpers |

### Frontend routes and modules

| Files | Responsibility |
| --- | --- |
| `app/src/app/{page,layout,globals.css}` | Root dashboard route, metadata/shell entry, theme and shared responsive/accessibility styling |
| `app/src/app/{login,register}/page.tsx`, `components/auth/auth-form.tsx` | Authentication screens and form behavior |
| `app/src/app/{tutor,resources,notes,code-lab,learning,interview}/page.tsx` | Feature route entries |
| `app/src/app/learn/brain/page.tsx` | Brain subject route |
| `app/src/app/[area]/page.tsx` | Available-area/placeholder view |
| `app/src/components/layout/app-shell.tsx` | Responsive main navigation and page shell |
| `app/src/components/dashboard/dashboard.tsx` | Dashboard queries real user data and renders empty/error/loading states |
| `app/src/components/dashboard/dashboard.test.tsx` | Dashboard data/empty-state interaction test |
| `app/src/components/ui/states.tsx` | Shared loading, error and empty primitives |
| `app/src/features/notes/{api,drafts,notes-workspace}.ts*` | Notes API contract, local-first draft persistence and editor/sync flow |
| `app/src/features/notes/{voice-capture,note-diagram-panel}.tsx` | Explicit voice capture/review and safe diagram suggestion rendering |
| `app/src/features/notes/diagrams.ts` | Client Zod diagram schema |
| `app/src/features/rag/{api,resources-workspace,tutor-workspace,citation-chip}.ts*` | Upload/list, tutor queries, timestamp limit and citation UI |
| `app/src/features/code-lab/{api,types,replay,registry,code-lab-workspace}.ts*` | Generated API integration, Zod events, deterministic replay, module registry and lab controls |
| `app/src/features/learning/{api,learning-workspace}.ts*` | Evidence-backed learning home and assessment UI |
| `app/src/features/interview/interview-workspace.tsx` | Interview setup, answers, follow-ups and practice scorecard |
| `app/src/features/subject-lab/{types,brain-module,brain-workspace}.ts*` | Subject module contract, procedural Brain renderer, selection and accessible region/quiz UI |
| `app/src/features/subject-lab/{gesture-mapper,gesture-controls}.ts*` | Unit-testable landmark mapper and explicit camera activation/lifecycle |
| `app/src/lib/api.ts`, `stores/session.ts`, `stores/tutor-context.ts` | Auth API helper/session state and tutor region context |
| `app/src/types/api.gen.ts` | Generated OpenAPI TypeScript definitions; do not hand-edit API schema types |

Tests live beside frontend modules as `*.test.ts[x]` and in `api/tests/`.

## 4. Authentication and API conventions

### Authentication behavior

Registration/login validate email/password, hash passwords with Argon2, and set short-lived JWT and CSRF cookies. The session cookie is `HttpOnly`, `SameSite=Lax`, path `/`, and uses the configurable `Secure` flag. State-changing authenticated routes require `X-CSRF-Token` matching the readable CSRF cookie. `/auth/me` returns the current account. `/auth/logout` clears both cookies. In production `SECRET_KEY` must be unique and at least 32 characters, `COOKIE_SECURE=true`, and CORS origins must be explicit.

Protected endpoints inject `get_current_user`; public exceptions are `/health`, registration, and login. All authenticated data operations derive owner identity from the cookie, never from a client-supplied owner ID. Unknown or other-owner object IDs generally return 404.

### Endpoint inventory

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | Public | Health/mode |
| POST | `/api/v1/auth/register`, `/login` | Public, rate-limited | Create session |
| POST | `/api/v1/auth/logout` | Auth + CSRF | End session |
| GET | `/api/v1/auth/me` | Auth | Current account |
| GET/POST/GET/PATCH/DELETE | `/api/v1/notes`, `/api/v1/notes/{id}` | Auth; CSRF on writes | Note list/create/read/update/delete |
| GET | `/api/v1/notes/recent` | Auth | Four owner-scoped title/text previews for the dashboard |
| GET | `/api/v1/notes/{id}/revisions` | Auth | Owner's raw revision history |
| POST/GET | `/api/v1/notes/{id}/transcriptions[/{job}]` | Auth; CSRF + rate limit on upload | Submit and poll transcription |
| POST/GET | `/api/v1/notes/{id}/refinements[/{job}]` | Auth; CSRF + rate limit on creation | Start and poll refinement |
| GET/PUT | `/api/v1/notes/settings/ai` | Auth; CSRF on write | Auto-refinement preference |
| POST | `/api/v1/notes/{id}/diagram` | Auth + CSRF + rate limit | Suggest or validate edited diagram |
| GET/POST/PATCH/DELETE | `/api/v1/folders`, `/api/v1/tags` | Auth; CSRF on writes | Note organization |
| GET/POST/DELETE | `/api/v1/resources[/{id}]` | Auth; CSRF on writes | Private resources |
| POST | `/api/v1/resources/upload`, `/text` | Auth + CSRF + rate limit | Ingest source material |
| POST | `/api/v1/resources/search`, `/answer` | Auth + CSRF + rate limit | Retrieve or answer from allowed material |
| POST | `/api/v1/code-lab/linked-list/run` | Auth + CSRF + rate limit | Run bounded operations; emit events |
| GET | `/api/v1/learning/home`, `/assessments`, `/interviews/recent` | Auth | User evidence and recent sessions |
| POST | `/api/v1/learning/evidence`, `/interviews` | Auth + CSRF + rate limit | Save assessment or start practice |
| GET | `/api/v1/learning/misconceptions/{concept_id}` | Auth | Known misconception follow-up |
| POST | `/api/v1/learning/interviews/{id}/answers` | Auth + CSRF + rate limit | Save interview response/evidence |

All routes are additionally visible from live OpenAPI at `/openapi.json` and Swagger UI at `/docs`.

### Example requests

Register or sign in; the response sets cookies and includes the CSRF token used by the browser client:

```http
POST /api/v1/auth/register
Content-Type: application/json

{"email":"learner@example.test","password":"a-long-example-passphrase"}
```

Create then update a note with its current entity tag:

```http
POST /api/v1/notes
Content-Type: application/json
X-CSRF-Token: <csrf-cookie-value>

{"title":"Pointer notes","content":"A node stores a next pointer."}
```

```http
PATCH /api/v1/notes/1
If-Match: "1"
X-CSRF-Token: <csrf-cookie-value>
Content-Type: application/json

{"content":"A node stores a value and a next pointer."}
```

The response carries a new `ETag`. A stale `If-Match` or `base_version` fails with a conflict; saves write raw revision history.

Bound RAG retrieval to a lecture timestamp. The SQL eligibility query applies the owner and `end_ts <= allowed_max_seconds` conditions before lexical/dense scoring:

```http
POST /api/v1/resources/search
X-CSRF-Token: <csrf-cookie-value>
Content-Type: application/json

{"query":"What is a pointer?","allowed_max_seconds":120,"top_k":5}
```

Run the deterministic Code Lab (operations use the request schema; no submitted source is evaluated):

```http
POST /api/v1/code-lab/linked-list/run
X-CSRF-Token: <csrf-cookie-value>
Content-Type: application/json

{"ops":[{"op":"create","values":[3,7]},{"op":"insert","value":5,"position":1}]}
```

### Error response

HTTP and validation failures use this envelope; validation details contain field locations and messages rather than submitted values:

```json
{
  "error": {"code": "validation_error", "message": "Request validation failed", "details": []},
  "request_id": "server-generated-or-validated-id",
  "mode": "demo"
}
```

## 5. Database schema and ownership

| Table | Main fields/relations | Owner boundary |
| --- | --- | --- |
| `users` | email, password hash, creation time | User identity |
| `notes` | owner, title, raw/polished text, version, pin/favorite, optional course/lesson/time/code/concept links, folder and tags | `owner_id` |
| `note_revisions` | note, version, source (`raw`, `ai`, `user`), title/content snapshot | Via owning note; repository joins to owned note |
| `folders`, `tags` | owner and name; note/tag association | `owner_id` |
| `transcription_jobs` | note, owner, state, mode, transcript/error, optional audio bytes | `owner_id` and note owner |
| `refinement_jobs` | note, owner, input version, settings, state, output/error/mode | `owner_id` and note owner |
| `note_ai_settings` | unique owner preference and pause length | `owner_id` |
| `learning_resources` | owner, source metadata, access scope, hash, chunk count | Private; `owner_id` |
| `resource_chunks` | resource/owner, text, timestamp/page/slide/code ranges, embedding JSON | `owner_id` and resource owner |
| `concepts`, `assessments` | shared seeded concepts, prerequisites, rubrics and prompt definitions | Shared catalog |
| `assessment_attempts`, `learning_evidence` | owner, concept, assessment kind, response/score, explanation, revisit location | `owner_id` |
| `interview_sessions` | owner, target role, questions, answers, scorecard, mode/status | `owner_id` |

The database currently stores demo embeddings as JSON rather than requiring pgvector. Migrations `0001`–`0004` create the schema and seed a limited linked-list/brain concept catalog.

## 6. Quick Notes internals

Every raw save increments `Note.version`, snapshots the saved raw note in `NoteRevision`, and checks optimistic concurrency using `If-Match` and/or `base_version`. The editor writes browser draft state before scheduling network sync. Draft recovery can offer unsynced content after refresh/offline. Folder/tag/note queries are owner-filtered.

Transcription requires an explicit browser Start/Stop action, then validates filename extension, MIME type, and configured byte limit. The transcript is editable and is appended only after learner confirmation. Transcription jobs use FastAPI `BackgroundTasks`. Uploaded audio is not retained unless `TRANSCRIPTION_RETAIN_AUDIO=true`.

Refinement captures `input_version` and one setting (`grammar`, `organize`, `concise`, `detailed`). Before provider invocation, code fences, inline code, formulas, quoted spans, and identifiers are replaced with mask tokens. The worker verifies every protected token occurs exactly once, restores exact original bytes, then re-locks/re-reads the note version. If it advanced, the job becomes `stale` and output is discarded. Accepted output is written as the separate polished version; raw content is not modified by the job. Job execution is in-process and not durable across API process loss.

Diagram specs are bounded and Pydantic/Zod validated: known type, unique node/edge IDs, existing edge endpoints, bounded counts/labels, and labels sourced from note text. Mermaid is produced by deterministic escaping/generation, never accepted from an LLM. The client renders under Mermaid `securityLevel: "strict"` and includes a textual relationship list for assistive access. The detector returns `none` with a reason for vague notes.

## 7. AI and RAG behavior

### Ingestion and adapters

Allowed inputs include UTF-8 text/Markdown, code files from an extension allowlist, VTT/SRT/JSON transcript inputs, slide text, and PDF. Ingestion sanitizes basenames, checks declared MIME/extension compatibility, reads no more than configured limit plus one byte, and rejects empty/unextractable content. PDF chunks retain page numbers; transcript chunks keep timing; slides and code preserve slide/path/line metadata. The original uploaded files are not stored.

The current embedding is a deterministic hashing demo adapter. Lexical search uses PostgreSQL full-text search; non-PostgreSQL test fallback uses text matching. Dense similarity and lexical ranks are combined with reciprocal-rank fusion (RRF); the demo reranker passes candidates through.

### Timestamp and permission enforcement

`api/app/repositories/resources.py::eligible_chunks` filters active, private resources by `LearningResource.owner_id` and `ResourceChunk.owner_id` and constrains transcript chunks with `ResourceChunk.end_ts <= allowed_max_seconds` **in the database query**. The lexical query applies the same eligibility constraints. Retrieval then computes dense scores and fused ranks only from the eligible rows. Callers cannot retrieve an excluded future chunk by direct chunk ID through public API routes.

### Grounded answers and citations

The currently enabled generator is deterministic extractive demo behavior. It treats source text as untrusted data, selects source sentences, and excludes recognizable instruction-injection strings. `CitationVerifier` checks the cited chunk was among the retrieved candidates, IDs/resource/source metadata and location match, and text overlaps the chunk. A missing or unsupported claim yields “I don't have enough evidence…” with no claims/citations. The response mode is demo. No live LLM RAG answer adapter is enabled.

UI citation chips point to the source resource and display timestamp, page, slide, or code location when available. The time bound is passed on the request and enforced before ranking; it is not merely a prompt instruction.

## 8. Visualization and Linked List event replay

The backend `run_linked_list` service is the authoritative deterministic generator. It accepts a bounded JSON operation program, validates operation values/bounds and emits ordered events (`seq`, `op_id`, `source_line`, `type`, `payload`) plus a final state. Supported operations are create, insert, delete by value/position, traverse, search, reverse. Limits include 50 nodes and 500 emitted events. There is no `eval`/`exec` and no LLM-generated or learner code execution.

Event types cover node/pointer creation, edge connect/remove, node removal, value updates, traversal, search found/miss and errors. Client Zod schemas align to generated API types. `replay(events, upToSeq)` is a pure reducer; stepping backward recomputes from the prefix. Monaco line decoration is driven by event `source_line`, SVG nodes/pointers expose a readable legend, and the event list provides textual explanations. The prediction UI records correctness as learning evidence; it does not execute code.

The `DataStructureModule` registry currently registers only linked list. Other structures are extension points, not implemented features.

## 9. Brain and gesture modules

`SubjectModule` defines stable `id`, title, region metadata, renderer and actions. The Brain implementation has stable frontal, parietal, temporal, occipital, cerebellum, brainstem and hippocampus IDs. No licensed GLB exists in `app/public/models`; the current R3F scene is a procedural educational schematic and explicitly says it is simplified, not anatomically accurate, and not clinical advice. A keyboard-operable region list and text details expose all region information without requiring 3D rendering; renderer failure uses a labeled 2D fallback.

The optional gesture UI does not start the camera until the user presses **Enable gestures**, and shows camera-on status and a disable action. MediaPipe runs locally in the browser. The pure `GestureMapper` applies confidence/stability/debounce thresholds and maps landmarks to rotate/select/zoom/highlight/pause. Fixtures test it without a camera. Mouse, keyboard, touch and the region list remain available. Real camera permission/hardware behavior has not been browser-smoke-tested in this environment.

## 10. Adaptive learning and interview

Concept mastery uses evidence only (quiz, Code Lab prediction, teach-back, interview). Watching time and page views are not evidence. Rule in `derive_evidence_state`: no items → `not_assessed`; a single score below 0.7 → `uncertain`; `demonstrated` requires at least two distinct assessment kinds each scoring 0.7 or above and the mean of strong items at least 0.75; other evidence is `developing` (very weak-only evidence is `uncertain`). Recommendations cite the evidence ID/reason and the seeded smallest revisit path.

Teach-back can use the optional OpenAI-compatible rubric adapter; it validates JSON to a bounded Pydantic `TeachBackEvaluation` and combines model score with deterministic keyword coverage. Missing/failing provider falls back to a demo rubric. Interviews use optional validated question-generation adapter or deterministic role-targeted demo questions. Answers generate rubric-based correctness, clarity and depth practice feedback, store evidence, and add a targeted follow-up when weak. Scores are not objective credentials. Dashboard recent session fields are limited and owner-scoped.

## 11. Execution flows

1. **Sign in:** form → auth endpoint → Argon2 verify/hash → short-lived JWT + CSRF cookies → `get_current_user` on protected routes.
2. **Save note:** editor change → local draft write → debounce → owner-scoped note update with version → raw revision committed → ETag/version returned.
3. **Refine note:** create job with input version → mask technical spans → provider/demo → token check/restore → lock and check current version → store separate output or mark stale → learner accepts separately.
4. **Ask about sources:** request query + optional allowed timestamp → SQL owner/private/time filter → lexical + dense candidates → RRF/demo reranker → extractive answer → citation verification → response or insufficient evidence.
5. **Run lab:** JSON ops → bounded Pydantic input → deterministic event generator → generated API response → Zod parse → pure client replay and timeline.
6. **Update learning state:** evidence/answer submission → evaluator → attempt/evidence row → derive concept state → dashboard/recommendation query scoped to user.

## 12. Configuration and local operation

See `.env.example` and README's variable table. Compose services are `postgres`, `backend`, and `frontend`. The backend container migrates before Uvicorn startup. Local API interactive docs are at `/docs`. `npm run gen:api` requires the API's `/openapi.json` to be reachable.

Quick checks:

```powershell
docker compose up --build
Set-Location api; pytest
Set-Location app; npm run typecheck; npm run lint; npm test; npm run build
```

For a clean schema check, point `DATABASE_URL` at a fresh database and run `alembic upgrade head`. PostgreSQL migration is the deployment target; SQLite is used in isolated tests and can smoke-test the migration chain, but is not a substitute for PostgreSQL verification.

## 13. Security review against `agents.md`

| Rule | Implementation/evidence | Remaining caveat |
| --- | --- | --- |
| Auth on protected API | `get_current_user` on every non-health/non-register/non-login route | Automated tests cover auth and ownership paths, not a generated route-by-route authorization matrix |
| Owner isolation | Notes/resources/evidence/interviews query using authenticated `owner_id`; resource chunk query includes owner and private scope | Continue adding cross-account tests for every new object type |
| CSRF | `SameSite=Lax` cookies plus double-submit token on state-changing authenticated routes | Signup/login are unauthenticated; browser-side CSRF behavior has not had an external penetration test |
| CORS/cookies | Credential CORS uses configured exact origins; auth cookies are HttpOnly/SameSite; production settings require Secure cookie and explicit origins | Local defaults intentionally use HTTP and an example database password; reverse-proxy/TLS setup is not deployment-hardened |
| Upload checks | Resource and audio extension/MIME allowlists, bounded reads, sanitized resource names, parsers reject invalid data | MIME comes from client and is not a cryptographic file signature; multipart parser may spool the body before route-level bounded reads |
| Rate limiting | Auth, code runs, ingestion/search/answer, notes AI, assessment/interview routes use per-IP/per-route window | Counter is process-local; multi-worker/container instances do not share limits and trusted proxy handling is not configured |
| Secrets | No `.env` is part of this checkout; `.env.example` contains local placeholders; production config rejects placeholder/short signing secrets | Credentials supplied at deployment remain operator responsibility; credential scanning in CI is not configured |
| Logging | Middleware logs request ID, method, path, status, duration and exception class only; no body/query/header/provider content | Web-server/proxy access logging must be configured to avoid sensitive query strings upstream |
| AI structures | Pydantic validates inputs and generated diagrams/interview questions/teach-back response; Zod validates client diagram and code events; citation verifier checks source IDs/overlap | Provider output schemas are validated at app boundary; no provider adversarial robustness guarantee |
| Timestamp permission | Owner/access/time criteria applied in SQL candidate query before lexical/dense ranking | Future shared-resource ACLs are not implemented; resources are currently private to owner |
| No arbitrary execution | Linked List lab accepts structured operations and emits deterministic events | No sandbox exists because no learner source code is run |

The PRD's section 11 is not present in the checkout, so that section has not been reviewed. No external claim of full security compliance is made.

## 14. Accessibility work and gaps

The UI includes visible `:focus-visible` outlines for links, controls, and keyboard-focusable elements; labeled inputs/sections; semantic navigation/headings; status/error announcements; explicit text labels in addition to color-coded states; reduced-motion overrides; text alternatives for diagram relationships and Brain regions; and non-camera controls. Responsive navigation remains keyboard focusable. Automated checks include ESLint accessibility rules and component tests.

Not verified: manual screen-reader passes, WCAG contrast audit, full keyboard walkthrough for every widget, browser zoom/reflow, and camera denial across browser/device combinations. Mermaid and WebGL Canvas accessibility still depends on the textual alternatives.

## 15. Testing

Backend tests live in `api/tests/` and cover authentication, note ownership/versioning, ingestion/RAG time and owner filtering, citation/refusal/injection cases, deterministic code events, AI note staleness/protected spans/diagram validation, learning state/recommendations/interview isolation. Frontend Vitest covers drafts, diagram validation, code replay, citation chips, gesture mapping, Brain region mapping, UI state primitives and dashboard empty/loading-backed data.

Commands: `cd api && pytest`; fresh DB `cd api && alembic upgrade head`; frontend `cd app && npm run typecheck && npm run lint && npm test && npm run build`. Docker smoke is `docker compose up --build` and requires Docker daemon availability.

## 16. KNOWN LIMITATIONS

- The referenced PRD PDF is missing; product acceptance and PRD section 11 review are incomplete.
- No live RAG answer-generation adapter; RAG answers are extractive demo output. Embedding and reranker are demo implementations.
- No-key transcription is explicitly a no-transcription demo; provider credentials/configuration are required for real ASR. Refinement without a provider is an identity suggestion.
- FastAPI `BackgroundTasks` runs in the API process; a crash/redeploy can interrupt a job. No durable queue/retry/retention cleanup is implemented.
- Rate limiting is in-memory per process; distributed production abuse controls and trusted proxy configuration are not implemented.
- Dashboard does not persist tutor or lab activity history; recent sessions are mock interviews only.
- The Brain is a procedural schematic without a licensed anatomical GLB. No stack/queue/tree/graph/sorting labs exist yet.
- Production PostgreSQL/Compose was not available during the last environment validation; SQLite migration tests do not establish PostgreSQL deployment readiness.
- Full browser/device, assistive technology, penetration, and deployment smoke testing are not present.
- No license has been selected; do not infer permission to redistribute assets or code beyond applicable repository terms.

## 17. Extension guide

### Add a data-structure lab

Implement a backend service that accepts a bounded Pydantic operation schema and produces deterministic typed events; never evaluate submitted source. Add golden event tests and boundary tests. Add matching client Zod schemas, a pure replay reducer and a `DataStructureModule` registration. Keep the OpenAPI-generated types as the contract source.

### Add a 3D subject

Implement the `SubjectModule` contract with stable region IDs, complete metadata, a renderer and named actions. Map each selectable mesh to a stable ID. Supply a keyboard-accessible region list, textual explanation and 2D/failure fallback. Record asset license/attribution under `app/public/models/` before adding external models; do not overstate accuracy.

### Add an AI provider

Define a provider adapter protocol and a no-key demo implementation. Read credentials from settings only. Validate structured provider output with Pydantic before persistence or display, keep request logs free of prompt/content/key, handle timeout/provider failure, return explicit mode, and test fallback/schema rejection. For refinement preserve masks and enforce `input_version` before writing output.

### Add a diagram type

Extend the Pydantic literal and Zod enum together, constrain node/edge shape, keep IDs/endpoints/counts/labels validated, add deterministic escaped Mermaid generation, preserve note-source label checks, update the textual alternative, and add validation/render tests. Do not accept raw Mermaid or HTML from a model.

### Add an assessment or concept

Add a migration seed with prerequisites, prompt/rubric and smallest revisit location. Store attempts/evidence with the authenticated owner. Keep mastery derived only from assessment evidence and document/test any threshold changes. Recommendations must cite evidence and must not fabricate activity metrics.
