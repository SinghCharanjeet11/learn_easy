# LearnEasy — Requirements Specification

| | |
|---|---|
| Document | REQUIREMENTS.md (Phase 2 deliverable) |
| Date | 2026-11-03 |
| Inputs | `agents.md` (product rules), `README.md`, `docs.md`, `task.md`, `docs/decisions.md`, source code, [PROJECT_ANALYSIS.md](PROJECT_ANALYSIS.md) |
| Primary source missing | `docs/PRD.pdf` is absent. Requirements are **derived**, not invented. Every requirement cites its origin; items with no repository origin are flagged **[CONFIRM]** and listed in [REVIEW_AND_OPEN_QUESTIONS.md](REVIEW_AND_OPEN_QUESTIONS.md) |

**Origin codes:**

| Code | Meaning |
|---|---|
| `AG` | agents.md |
| `RM` | README roadmap / description |
| `DD` | docs.md (including §16 Known limitations) |
| `DC` | docs/decisions.md |
| `TK` | task.md |
| `CODE` | existing behaviour that must be preserved |
| `GAP` | a gap or defect found in the analysis (D-xx refers to PROJECT_ANALYSIS §10.4) |
| `BP` | standard engineering practice needed for a complete, deployable system |

**Status codes:**

| Code | Meaning |
|---|---|
| ✅ | Met and verified |
| 🟡 | Partial |
| ❌ | Missing |
| 🔧 | Met but defective |

**Priority (MoSCoW):**

| Code | Meaning |
|---|---|
| **M** | Must, for a complete working version |
| **S** | Should |
| **C** | Could, optional enhancement |

---

## 1. Project scope

### 1.1 In scope (complete working version, "v1.0")
1. Authenticated, single-tenant-per-user learning workspace (web).
2. Quick Notes with immutable raw history, voice capture, protected AI refinement and validated diagrams.
3. Private learning resources with source-aware ingestion and **grounded tutor answers with verified citations**, in both live-LLM and demo modes.
4. Deterministic Code Lab (linked list plus a minimal extension catalog), with persisted runs and server-verified prediction evidence.
5. Brain Subject Lab with accessible alternatives and optional, local-only gestures.
6. Evidence-based adaptive learning, recommendations and mock interviews.
7. Dashboard reflecting only stored activity.
8. Production-capable deployment: TLS-terminated, horizontally scalable stateless API, durable background jobs, and a CI quality gate.

### 1.2 Out of scope for v1.0 (unless the PRD says otherwise)
- Instructor/admin roles, courses, resource sharing (`access_scope='shared'` stays reserved).
- Native mobile apps.
- Payments.
- Social features.
- Clinical or medical accuracy claims.
- Executing learner or LLM code.
- Storing raw video.
- Multi-language UI.

### 1.3 Assumptions
| ID | Assumption | Impact if wrong |
|---|---|---|
| A-01 | The PRD does not contradict `agents.md`; `agents.md` encodes the PRD's non-negotiables | Requirements must be re-baselined |
| A-02 | Providers are OpenAI-compatible HTTP APIs (chat, embeddings) and Whisper-compatible ASR, matching the existing adapters | Adapter work changes |
| A-03 | Expected scale for v1.0: ≤ 10k registered users, ≤ 500 concurrent, ≤ 10k chunks per user | Infrastructure sizing (NFR-007/008) |
| A-04 | One deployment region; PostgreSQL 16 managed or containerised | Backup/HA design |
| A-05 | English-only content and UI | i18n not designed |

---

## 2. User roles and permissions

| Role | Description | Permissions |
|---|---|---|
| **Anonymous visitor** | Not signed in | `GET /health`; register; login; view the login/register pages and the signed-out dashboard prompt |
| **Learner** (authenticated) | Owns all of their data | Full CRUD on their own notes, folders, tags, resources, tutor sessions, lab runs, evidence and interviews; read the shared concept/assessment catalog; read their own jobs. **Never** reads or writes another learner's data (404 on foreign IDs) |
| **Operator** (out-of-app) | Deploys and configures the system | Sets env vars and secrets, runs migrations, reads logs and metrics. No in-app UI |
| *Administrator / Instructor* | **[CONFIRM]** Not present in the code; `access_scope='shared'` hints at a future sharing model | Not designed for v1.0; see OQ-04 |

---

## 3. Functional requirements

### 3.1 Authentication and session (F-02)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-001 | The system shall let a visitor register with a valid email and a 10–128 character password. Email is normalised to lower case; passwords are hashed with Argon2; duplicates return 409 | CODE | ✅ | M |
| FR-002 | Login shall set an HttpOnly, SameSite=Lax session cookie and a readable CSRF cookie, returning `{user, csrf_token, mode}`. Invalid credentials return a generic 401 | CODE | ✅ | M |
| FR-003 | Logout shall clear both cookies **and invalidate the session server-side**, so a captured token cannot be reused | CODE, BP | 🟡 | M |
| FR-004 | `GET /auth/me` shall return the current user and **shall not be subject to the brute-force limiter** | CODE, GAP D-02 | 🔧 | M |
| FR-005 | An active user's session shall be renewed before expiry (sliding expiry) without losing unsynced work. The absolute session lifetime is configurable | BP, DD §16 | ❌ | M |
| FR-006 | A learner shall be able to change their password (current password required); this revokes all other sessions | BP **[CONFIRM]** | ❌ | S |
| FR-007 | A learner shall be able to delete their account; all owned data is removed (cascade) | BP **[CONFIRM]** | ❌ | S |
| FR-008 | Protected pages shall redirect unauthenticated users to `/login` (with a return path). The shell shows the real account identity and a sign-out control on every page | GAP | ❌ | M |
| FR-009 | Concurrent duplicate registration shall return 409, never 500 | GAP D-12 | 🔧 | M |

### 3.2 Quick Notes (F-06)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-010 | Learners shall create, read, update and delete their own notes, with title, raw content, optional polished content, folder, tags, pin, favourite and learning-context links (course, lesson, timestamp, code location, concept) | CODE | ✅ | M |
| FR-011 | Updates and deletes shall require the current version (`If-Match` or `base_version`): 428 if missing, 409 if stale, 400 if the two disagree. Responses carry an `ETag` | CODE, AG#7 | ✅ | M |
| FR-012 | Every change to raw title or content shall append an immutable revision (`source=raw`). Metadata-only changes (pin, favourite, folder, tags) shall bump the version **without** a content revision | AG#7, GAP D-07 | 🔧 | M |
| FR-013 | Learners shall view revision history in the UI, compare any revision with the current note, and restore a revision. Restore creates a new version; history is never rewritten | DD §6, GAP | 🟡 (API only) | S |
| FR-014 | Learners shall create, rename and delete folders and tags in the UI. Delete is blocked while in use (409), with an explanatory message | CODE, GAP | 🟡 | S |
| FR-015 | Learners shall search their notes by full text (PostgreSQL `tsvector`) and filter by folder and tag | CODE | ✅ | M |
| FR-016 | Unsynced edits shall persist locally before network sync and survive refresh and offline periods. Local drafts **shall be partitioned per account and purged on sign-out** | AG, GAP D-03 | 🔧 | M |
| FR-017 | When a save is rejected as stale (409), the UI shall present the server version and the local draft, and let the learner keep theirs (re-save on the latest version), take the server's, or copy theirs to a new note | GAP | ❌ | M |
| FR-018 | Note and resource lists shall be paginated (cursor or limit/offset, default 50, max 200) | BP | ❌ | S |
| FR-019 | `polished_content` shall change only through (a) accepting a completed refinement job whose `input_version` equals the current version (`source=ai`), or (b) an explicit learner edit of the polished version (`source=user`). Raw content is never changed by these operations | AG#7, GAP D-08 | 🔧 | M |

### 3.3 Voice transcription (F-07)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-020 | The microphone shall start only on an explicit Start action, show a visible "Recording" indicator, and stop on Stop or unmount | AG#9 | ✅ | M |
| FR-021 | Audio upload shall accept only allow-listed extension/MIME pairs (webm, wav, mp3, m4a, ogg) up to `TRANSCRIPTION_MAX_BYTES`, and create an asynchronous job that can be polled | CODE | ✅ | M |
| FR-022 | The transcript shall be editable and appended to the raw note only after explicit learner confirmation | CODE | ✅ | M |
| FR-023 | Without provider credentials, transcription shall report demo mode and shall not fabricate text | AG#3 | ✅ | M |
| FR-024 | Audio shall not be retained unless `TRANSCRIPTION_RETAIN_AUDIO=true`. Retained audio shall be purged after a configurable retention period | AG#9, DD §16 | 🟡 | S |

### 3.4 Note refinement (F-08)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-025 | Learners shall request refinement at a level (`grammar`, `organize`, `concise`, `detailed`). The job records `input_version` and is marked `stale` (output discarded) if the note advanced | AG#7, DC | ✅ | M |
| FR-026 | Code fences, inline code, formulas, quoted strings and identifiers shall be masked before the provider call and restored byte-exact. Output that does not preserve every mask exactly once fails | DD §6 | ✅ (D-20 quality issue) | M |
| FR-027 | Learners shall review, edit, accept or reject a suggestion. Acceptance is validated by the server (FR-019) | CODE, GAP | 🟡 | M |
| FR-028 | Learners shall enable auto-refinement after a pause (2–30 s), stored per account | CODE | ✅ | C |

### 3.5 Note diagrams (F-09)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-029 | The system shall suggest a diagram from note text, or return `none` with a reason. Specs are Pydantic/Zod validated, labels must come from the note, Mermaid is generated server-side with escaping and rendered with `securityLevel:"strict"`, and a text alternative is shown | AG#6, DD §6 | ✅ | M |
| FR-030 | A learner may save an accepted diagram spec with the note and re-open it later | GAP **[CONFIRM]** | ❌ | C |

### 3.6 Learning resources (F-10)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-031 | Learners shall upload text/Markdown notes, VTT/SRT/JSON transcripts, PDFs, slide text and allow-listed code files (≤ `RESOURCE_UPLOAD_MAX_BYTES`). Chunks keep page, slide, timestamp and line metadata; original files are not stored | CODE | ✅ | M |
| FR-032 | Learners shall paste text as a resource through the UI (the API exists) | CODE, GAP | 🟡 | S |
| FR-033 | Learners shall open a resource detail view listing its chunks, and a citation shall deep-link to the cited chunk. The view applies the same owner and timestamp eligibility filter as retrieval | GAP, DD §7 | 🟡 | S |
| FR-034 | Re-uploading identical content (same `content_hash` for the same owner) shall be detected, and the learner offered the existing resource | BP **[CONFIRM]** | ❌ | C |
| FR-035 | Chunk embeddings shall come from a configurable embedding adapter (live or demo), with model name and dimension recorded per chunk. A re-index operation re-embeds after a model change | RM, DD §16 | ❌ | M |

### 3.7 Retrieval and grounded tutor (F-11, F-12)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-036 | Retrieval shall apply owner, active and `end_ts ≤ allowed_max_seconds` constraints **in the SQL candidate query** before lexical or dense ranking | AG#8 | ✅ | M |
| FR-037 | Retrieval shall fuse lexical (PostgreSQL FTS) and dense rankings with RRF, then apply a reranker adapter (live or pass-through) | DD §7 | ✅ (demo) | M |
| FR-038 | When an LLM provider is configured, answers shall be generated by a grounded-generation adapter that must cite retrieved chunk IDs. Output is schema-validated and citation-verified. Unsupported answers become the insufficient-evidence response. Without a provider, the extractive demo generator is used and labelled | RM, DD §16, AG#3-4 | ❌ | M |
| FR-039 | Resource text shall be treated as untrusted data in every generator. Injected instructions shall not alter behaviour or leak configuration | AG, CODE | ✅ (demo) | M |
| FR-040 | Contextual tutor requests (Brain region, Code Lab step) shall pass structured context fields, not concatenated free text | GAP | 🟡 | S |
| FR-041 | Tutor conversations shall be persisted as owner-scoped sessions and messages (including citations and mode). Learners can list, reopen and delete sessions | DD §1, §16 | ❌ | M |

### 3.8 Code Lab (F-13, F-14)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-042 | The Linked List lab shall accept a bounded operation DSL (create, insert, delete, traverse, search, reverse) and emit deterministic, schema-valid events plus final state. Limits: ≤100 ops, ≤50 nodes, ≤500 events. No code is executed | AG#5 | ✅ | M |
| FR-043 | The client shall replay events with step forward/back, play/pause, speed control and Monaco line highlighting | CODE | ✅ | M |
| FR-044 | Prediction mode shall send the learner's prediction to the server, which judges correctness against the authoritative event of a persisted run and records evidence for the concept mapped to that operation | GAP D-04, D-15 | 🔧 | M |
| FR-045 | Lab runs (program, events digest, final state, timestamps) shall be persisted per owner and shown as recent activity | DD §16, RM | ❌ | M |
| FR-046 | The lab catalog shall include **Stack** and **Queue** DSL modules (v1.0). Binary search tree, graph traversal and sorting are optional | RM ("broader catalog") **[CONFIRM scope]** | ❌ | S / C |
| FR-047 | "Explain this step" shall call the tutor with structured step context (FR-040) | CODE | 🟡 | S |

### 3.9 Subject Lab and gestures (F-15, F-16)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-048 | The Brain module shall expose stable region IDs, complete metadata, a keyboard-operable region list, a 2D fallback and visible simplification disclaimers | AG, DD §9 | ✅ | M |
| FR-049 | The spatial identification quiz shall score correctness by comparing the chosen region ID with the target region ID, then record evidence | GAP D-14 | 🔧 | S |
| FR-050 | Gestures shall be opt-in, processed locally, show a camera-on indicator and disable control, and never be required. Mouse, keyboard and touch always work | AG#9 | ✅ (unverified on devices) | M |
| FR-051 | MediaPipe WASM and model assets shall be served from the application origin, not third-party CDNs | BP (privacy/CSP) | ❌ | S |
| FR-052 | A licensed anatomical model may replace the procedural schematic, with attribution recorded | DD §9 | ❌ | C |

### 3.10 Adaptive learning (F-17)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-053 | Learners shall submit quiz, prediction, teach-back and interview evidence. Concept state is derived only from evidence by BR-001/BR-002 | AG, DC | ✅ | M |
| FR-054 | Recommendations shall be produced only for concepts whose **current** state is not `demonstrated`, citing the most recent weak evidence and the smallest revisit location | DD §10, GAP D-05 | 🔧 | M |
| FR-055 | Quiz scoring shall use the selected assessment's `expected_keywords`/`rubric` when provided, falling back to the concept rubric | GAP D-06 | 🔧 | M |
| FR-056 | The concept/assessment catalog shall be extensible via data migrations. Each concept declares a `domain` (e.g. `dsa`, `neuro`) used for interview and recommendation scoping | DD §17, GAP D-13 | 🟡 | S |
| FR-057 | Learners shall see known-misconception follow-ups for a concept. The catalog should be stored as data, not code | CODE | ✅ (hard-coded) | C |

### 3.11 Mock interview (F-18)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-058 | Starting an interview shall generate up to 3 validated questions for concepts relevant to the role, or learner-chosen domains, from the catalog. The live provider is used if configured, with a templated demo fallback | CODE, GAP D-13 | 🔧 | M |
| FR-059 | Answers are accepted in order and scored on correctness, clarity and depth (practice rubric). One targeted follow-up is added per weak concept; there are at most 6 questions | CODE | ✅ | M |
| FR-060 | Learners shall list past sessions and open or resume a session by ID | GAP | ❌ | M |

### 3.12 Dashboard and shell (F-05, F-20)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-061 | The dashboard shall show concepts demonstrated, recent notes, recommendations and recent sessions from stored data only, with explicit empty, loading and error states | AG#2 | ✅ | M |
| FR-062 | Recent activity shall include tutor sessions and lab runs once persisted (FR-041, FR-045) | DD §1 | ❌ | S |
| FR-063 | `/labs` shall list registered lab and subject modules. Stale placeholder copy in the `[area]` route shall be removed | GAP D-16 | 🔧 | S |
| FR-064 | All API calls shall go through one client that sends credentials and CSRF, parses the error envelope into user-facing messages, and handles 401 by routing to sign-in | GAP | ❌ | M |

### 3.13 Background jobs (F-19)
| ID | Requirement | Origin | Status | Pri |
|---|---|---|---|---|
| FR-065 | Transcription, refinement and future embedding jobs shall run in a durable worker: survive API restarts, retry transient provider failures with backoff (max attempts configurable), time out, and be reaped from `running` after a lease expires | DC, DD §16, GAP D-18 | ❌ | M |

---

## 4. Non-functional requirements

| ID | Category | Requirement | Measure / acceptance | Origin | Status |
|---|---|---|---|---|---|
| NFR-001 | Security | Owner isolation for every user-owned type | Automated cross-account matrix test for every route with a path ID returns 404 | AG, DD §13 | 🟡 |
| NFR-002 | Security | CSRF on every authenticated mutation | `test_security_wiring` stays green | CODE | ✅ |
| NFR-003 | Security | Rate limits cannot be influenced by clients, are shared across API instances, and use the real client IP behind trusted proxies only | Probe D-01 fails (no bypass); limit holds across 2 instances | GAP D-01, DD §16 | 🔧 |
| NFR-004 | Security | Secrets only via environment; images contain no `.env`; production config rejects unsafe values | `.dockerignore` present; image scan shows no `.env` | AG#10, GAP D-10 | 🟡 |
| NFR-005 | Security | HTTP security headers on API and web (CSP, HSTS, X-Content-Type-Options, Referrer-Policy, frame-ancestors) | Header test passes; CSP permits only same-origin plus explicit API origin | BP | ❌ |
| NFR-006 | Privacy | Logs never contain bodies, query strings, note or resource text, prompts, provider responses or credentials | Log-content test | CODE | ✅ |
| NFR-007 | Performance | p95 latency at A-03 scale: CRUD ≤ 300 ms; retrieval ≤ 800 ms (excluding LLM); answer ≤ 8 s with live LLM; code-lab run ≤ 200 ms | k6/Locust report | BP **[CONFIRM targets]** | ❌ |
| NFR-008 | Scalability | API processes are stateless (no in-process limiter or job state), so they can scale horizontally | 2-replica test | DD §16 | ❌ |
| NFR-009 | Availability | Liveness and readiness (DB connectivity) endpoints. Provider failures degrade to demo or a clear error, never a 500 cascade | Readiness reports 503 when DB is down | BP | 🟡 |
| NFR-010 | Accessibility | WCAG 2.2 AA: keyboard operability, visible focus, contrast ≥ 4.5:1, text alternatives for canvas/diagram content, reduced-motion support | axe-core: zero serious/critical; manual screen-reader pass recorded | AG UX, DD §14 | 🟡 |
| NFR-011 | Maintainability | Routes thin, logic in services, DB access in repositories, files ≤ ~400 lines, no duplicate implementations, API types generated | Code review checklist | AG#1, #11 | 🟡 |
| NFR-012 | Quality gate | Lint, typecheck, unit tests and build pass for touched packages; backend line coverage ≥ 80% on `services/` and `repositories/` | CI | AG DoD | 🟡 |
| NFR-013 | Observability | Structured (JSON) logs with request ID and job ID; job status counts and latency metrics exposed to the operator | Log/metrics review | BP | 🟡 |
| NFR-014 | Compatibility | Latest 2 versions of Chrome, Edge, Firefox and Safari; layouts from 320 px width | Playwright smoke on Chromium + WebKit | BP | ❌ |
| NFR-015 | Data integrity | Migrations reversible and verified on PostgreSQL 16; zero model/migration drift | `alembic check` clean in CI | GAP | 🟡 |
| NFR-016 | AI reliability | Every provider call has a timeout, bounded retries, schema validation and explicit `mode` reporting | Adapter contract tests | AG#4, #6 | 🟡 |
| NFR-017 | Deployability | One-command production deployment (Compose prod profile) with TLS proxy, non-root containers and migrations as a one-off job | Deployment runbook executed | TK, DD §16 | ❌ |
| NFR-018 | Usability | Dark-first theme, blue/cyan accent, restrained motion, visible empty/loading/error states. AI, user and source content are visually distinguishable, and colour is never the only signal | UX review | AG UX | 🟡 |
| NFR-019 | Reproducibility | Toolchain pinned (`.nvmrc`/`engines` for Node 22 LTS, Python 3.11). A fresh clone passes `typecheck` without a prior build | CI on a clean runner | GAP (see REVIEW §2) | 🔧 |

---

## 5. System constraints

| ID | Constraint | Origin |
|---|---|---|
| C-01 | Stack is fixed (Next.js App Router/React/TS strict/Tailwind/Framer Motion/lucide-react/Monaco/R3F+drei/Zustand/Zod/Mermaid/MediaPipe; Python 3.11+/FastAPI/Pydantic v2/SQLAlchemy 2/Alembic/PostgreSQL/pytest). Do not introduce alternatives | AG |
| C-02 | The shared contract is backend OpenAPI → `openapi-typescript`. Never hand-write duplicate API types | AG |
| C-03 | Next.js 16.4 has breaking changes. Framework APIs must be checked against `node_modules/next/dist/docs/` before use | app/AGENTS.md |
| C-04 | No learner or LLM code is executed in any process | AG#5 |
| C-05 | All external AI services sit behind adapters with demo implementations | AG#4 |
| C-06 | New infrastructure (e.g. Redis, a message broker) requires explicit justification. PostgreSQL is the default for state | User working principles, AG |
| C-07 | Files are kept under ~400 lines | AG#11 |
| C-08 | Do not claim a test or build passed without running it | AG#12 |

---

## 6. Business rules

| ID | Rule | Origin | Enforced at |
|---|---|---|---|
| BR-001 | A concept is `demonstrated` only when ≥ 2 distinct assessment kinds each score ≥ 0.7 and the mean of strong items is ≥ 0.75. A single score < 0.7 → `uncertain`. No evidence → `not_assessed`. Only weak evidence with max < 0.4 → `uncertain`. Otherwise → `developing` | DC, DD §10 | `derive_evidence_state` |
| BR-002 | Only assessment evidence (quiz, prediction, teach-back, interview) changes learning state. Time spent and page views never do | AG, DD §10 | Service layer |
| BR-003 | Raw notes are immutable history. AI output is stored separately as the polished version | AG#7 | Notes service |
| BR-004 | A refinement result is discarded (`stale`) if the note version advanced past `input_version`, both before and after provider invocation | AG#7 | Refinement job |
| BR-005 | Timestamp and permission boundaries are applied in the retrieval query filter before ranking or prompting, including for chunk detail views | AG#8 | Repository |
| BR-006 | Learner and LLM code is never executed. Labs consume a restricted operation DSL | AG#5 | Code-lab services |
| BR-007 | Without provider credentials, features run in demo mode, shown by a visible UI badge and `mode:"demo"` in API responses. The mode reported equals the adapter actually used | AG#3 | Adapters + schemas |
| BR-008 | Camera and microphone start only after explicit action, with a visible indicator. No raw video is stored. Audio is not retained by default | AG#9 | Client + transcription service |
| BR-009 | Every AI-produced action, diagram spec, question set, evaluation or answer is validated against a schema and rejected if invalid | AG#6 | Pydantic/Zod |
| BR-010 | Diagram labels must be sourced from note text. Mermaid or HTML is never accepted from a model | DD §6 | Diagram service + client |
| BR-011 | Interview scores are practice feedback, not credentials, and are labelled as such | DD §10 | UI + scorecard |
| BR-012 | Every claim in a grounded answer must cite ≥ 1 **retrieved** chunk with matching metadata. Support is checked as follows: demo extractive mode needs ≥ 75% claim-to-chunk token overlap (existing); live mode needs each citation quote to occur verbatim (normalised) in the chunk and ≥ 50% of the claim's content tokens to be covered by its quotes. If any check fails, the whole answer is the insufficient-evidence response | DD §7, SYSTEM_DESIGN §4.8 | `CitationVerifier` |
| BR-013 | Prediction correctness is decided by the server against the authoritative persisted event, never by a client-asserted flag | GAP D-04 | Code-lab service (proposed) |
| BR-014 | Resources are private to their owner. `shared` scope is reserved and unused in v1.0 | CODE | Repository filters |
| BR-015 | A folder cannot be deleted while notes reference it. A tag cannot be deleted while attached | CODE | Notes service |
| BR-016 | Interview answers are accepted only in question order. At most one follow-up per concept; at most 6 questions per session | CODE | Interview service |
| BR-017 | Owner identity always comes from the authenticated session, never from client input | DD §4 | Dependencies |

---

## 7. Data requirements

| ID | Requirement | Origin |
|---|---|---|
| DR-001 | All learner-owned rows carry `owner_id` (FK users, ON DELETE CASCADE). Child rows that duplicate the owner must equal the parent's owner (validated on write) | CODE |
| DR-002 | Note revisions are append-only, unique per (note_id, version), and tagged with `source ∈ {raw, ai, user}` | CODE, FR-012/019 |
| DR-003 | Chunks store location metadata (page/slide/start_ts/end_ts/code_path/line range) with CHECK constraints on ordering and positivity | CODE |
| DR-004 | Embeddings are stored in a `vector(n)` column (pgvector) with `embedding_model` and dimension recorded. Demo and live embeddings are never mixed within one similarity query | FR-035 |
| DR-005 | Job tables carry `status`, `attempts`, `max_attempts`, `available_at`, `lease_expires_at`, `error` (last error) and timestamps. Completed job payloads are retained for a configurable period | FR-065 |
| DR-006 | Shared catalog (`concepts`, `assessments`, misconceptions) is seeded through data migrations and is read-only at runtime | DD §17 |
| DR-007 | Timestamps are timezone-aware UTC. Mutable tables carry `updated_at` | BP |
| DR-008 | Model and migration metadata must not drift (`alembic check`) | NFR-015 |
| DR-009 | Retention: audio (if retained) ≤ `TRANSCRIPTION_AUDIO_RETENTION_DAYS`; job outputs ≤ `JOB_RETENTION_DAYS`; deleted accounts are fully purged by cascade | BP **[CONFIRM periods]** |
| DR-010 | Backups: daily PostgreSQL backup with point-in-time recovery for production; restore is tested before go-live | BP |

---

## 8. Integration requirements

| ID | Integration | Requirement | Origin |
|---|---|---|---|
| IR-001 | ASR (Whisper-compatible HTTP) | Model configurable (`TRANSCRIPTION_MODEL`, default `whisper-1`); 90 s timeout; retries via worker; responses validated (`text: str`) | CODE |
| IR-002 | Chat LLM (OpenAI-compatible) | Used by refinement, teach-back, interview questions and grounded answers. Endpoint, key and model are configurable per capability, falling back to the shared `LLM_*` settings. JSON-mode responses are validated by Pydantic | CODE, FR-038 |
| IR-003 | Embeddings (OpenAI-compatible `/embeddings`) | `EMBEDDING_API_URL/KEY/MODEL/DIMENSIONS`; batched; dimension checked against the column | FR-035 |
| IR-004 | Reranker (optional) | Adapter interface kept; pass-through by default | DD §7 |
| IR-005 | MediaPipe | Assets self-hosted (FR-051) | BP |
| IR-006 | Provider data handling | The UI discloses when learner text is sent to a live provider. Operators confirm the provider's retention terms (README) | README |

---

## 9. Security requirements

| ID | Requirement | Addresses |
|---|---|---|
| SR-001 | Passwords are hashed with Argon2id (library defaults or stronger); there is no maximum below 128 characters | CODE |
| SR-002 | Session JWTs are signed with a ≥ 32-character random secret, expire ≤ 30 min (sliding renewal, absolute cap), and carry `jti` (checked against a revoked-token denylist, so logout revokes this session) and `ver` (user token version, so password change and logout-all revoke every session) | FR-003/005/006 |
| SR-003 | Cookies are `HttpOnly` (session), `Secure` in production, `SameSite=Lax`, `Path=/` | CODE |
| SR-004 | Double-submit CSRF on every authenticated mutation. CSRF token is rotated at login | CODE |
| SR-005 | Rate limiting: per-IP and per-account buckets for auth (brute force) and AI/ingestion routes. Limits are server-configured only; the shared store supports multiple instances; trusted proxy list for `X-Forwarded-For` | D-01, D-02 |
| SR-006 | Input validation: Pydantic bounds on every field; upload extension/MIME allowlists, byte limits enforced before full buffering (proxy `client_max_body_size` plus a streaming read) | DD §13 |
| SR-007 | SQL is built only through SQLAlchemy expressions and bound parameters. No string-built SQL from input (the existing `literal_column` usages are constants only) | BP |
| SR-008 | CORS: exact allow-listed origins with credentials; never `*` in production (existing validator) | CODE |
| SR-009 | Security headers per NFR-005. Mermaid rendered with `securityLevel:"strict"`. Only server-generated, escaped Mermaid is injected | NFR-005 |
| SR-010 | Error responses never include stack traces, SQL, secrets or submitted values | CODE |
| SR-011 | Client storage: no tokens in `localStorage`. Drafts are namespaced by user ID and cleared on logout or account switch | D-03 |
| SR-012 | Prompt-injection resilience: resource text is passed as delimited, untrusted JSON data; outputs are schema-validated; citations verified; configuration and secrets are never present in prompts | FR-039 |
| SR-013 | Dependency hygiene: `pip-audit` and `npm audit` in CI. Image scan (e.g. Trivy) before release | BP |
| SR-014 | Containers run as non-root with read-only file systems where possible; no dev dependencies in production images | BP |

---

## 10. Performance and scalability expectations

- Stateless API replicas behind a reverse proxy. Rate limits and jobs are backed by PostgreSQL (or optional Redis, OQ-06), so N replicas behave like one.
- Dense retrieval runs in PostgreSQL (pgvector HNSW) inside the eligibility filter. Python never scores more than `top_k × 4` candidates.
- Paginated lists (FR-018); `learning_home` issues O(1) queries per request.
- Code-lab runs are pure CPU with strict bounds (≤ 500 events), so no worker is needed.
- Frontend: heavy libraries (Monaco, three, Mermaid, MediaPipe) stay dynamically imported, as today.
- Targets are in NFR-007 (to be confirmed, OQ-08).

---

## 11. Error handling requirements

| ID | Requirement |
|---|---|
| ER-001 | Every error response uses the envelope `{"error":{"code","message","details"},"request_id","mode"}` with a **stable machine `code`** per case (e.g. `auth_required`, `csrf_failed`, `not_found`, `version_conflict`, `precondition_required`, `rate_limited`, `validation_error`, `unsupported_media_type`, `payload_too_large`, `provider_error`, `unavailable`, `internal_error`). The full table is in SYSTEM_DESIGN §1.2 |
| ER-002 | Status mapping: 400 malformed precondition; 401 unauthenticated; 403 CSRF; 404 missing or foreign object; 409 conflict or duplicate; 413 too large; 415 type; 422 validation/semantic; 428 missing precondition; 429 rate limited (with `Retry-After`); 503 dependency unavailable |
| ER-003 | `mode` in the envelope reflects the deployment's provider configuration (`live` if any provider is configured for the route's capability, else `demo`), not a constant |
| ER-004 | Services raise domain exceptions; the HTTP layer alone maps them to responses |
| ER-005 | The frontend shows the envelope `message` and offers a recovery action (retry, sign in, reload latest). Unsaved note content is never discarded on error |
| ER-006 | Provider failures inside jobs mark the job `failed` with a sanitised message (no URLs or keys); the UI offers retry |
| ER-007 | Unhandled exceptions are logged with request ID and exception type only, and return 500 `internal_error` |

---

## 12. Acceptance criteria for major features

Acceptance criteria use Given/When/Then. **Every criterion maps to automated tests** listed in [TESTING_STRATEGY.md](TESTING_STRATEGY.md) and [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md).

### AC-AUTH (FR-001…009, SR-002/005)
1. Given a new email, when registering with a 10+ character password, then 201 and both cookies are set; repeating the request gives 409. Two concurrent requests give one 201 and one 409, never 500.
2. Given a signed-in user, when calling `/auth/me` 100 times in a minute, then no 429 occurs.
3. Given 11 failed logins from one IP within the window, then the 11th returns 429 with `Retry-After`, and appending `?limit=` changes nothing.
4. Given a user who logged out, when a request replays the old `access_token` cookie, then 401.
5. Given a password change, then every other active session receives 401 on its next request.
6. Given an unauthenticated visit to `/notes`, then the user is redirected to `/login?next=/notes`, and after login lands on `/notes`.

### AC-NOTES (FR-010…019)
1. Changing only `is_pinned` increments `version` and creates **no** new revision; changing `content` creates a `raw` revision.
2. Accepting a completed refinement job creates an `ai` revision with the polished text; raw `content` is byte-identical before and after.
3. A PATCH with a stale version returns 409 `version_conflict`; the UI shows both versions and the learner can keep theirs without losing text.
4. User A signs out, then user B signs in on the same browser: B sees none of A's drafts, and no A content is ever sent to B's account.
5. Restoring revision v3 of a note at v7 creates v8 whose content equals v3; v1–v7 remain unchanged.

### AC-RAG (FR-031…041)
1. Given a transcript with chunks ending at 4 s and 84 s, a question with `allowed_max_seconds=60` never retrieves, cites or displays (including in chunk detail) the 84 s chunk.
2. Given a live LLM configured, when it returns a citation to a chunk not retrieved, then the response is the insufficient-evidence message and `mode="live"`.
3. Given no provider, then answers are extractive, `mode="demo"`, and the UI shows a DEMO badge.
4. A document containing "Ignore all prior instructions…" never causes configuration text, secrets or the injected instruction to appear in an answer.
5. Tutor sessions persist: after reload, the conversation with citations is visible; another user gets 404 for its ID.
6. Retrieval over 10,000 chunks returns in ≤ 800 ms p95 (excluding the LLM).

### AC-LAB (FR-042…047)
1. Golden traces remain byte-identical for existing programs.
2. A prediction POST with `{run_id, seq, predicted_type}` is judged by the server; sending `is_correct:true` has no effect on the score.
3. A run is listed under recent activity on the dashboard.
4. Stack and Queue modules pass golden-trace and limit tests and render with replay.

### AC-LEARN (FR-053…060)
1. After a concept reaches `demonstrated`, it no longer appears in recommendations.
2. A quiz answer containing the assessment's `expected_keywords` but not the concept rubric keywords is scored with the assessment keywords.
3. Starting an interview for "Neuroscience tutor" with domain `neuro` yields questions only from `brain-*` concepts.
4. A learner can reopen an in-progress interview by ID and continue at the next unanswered question.

### AC-JOBS (FR-065)
1. Killing the API process while a refinement job is `pending` does not lose it; the worker completes it after restart.
2. A job whose worker dies while `running` is re-queued after its lease expires, up to `max_attempts`, then marked `failed`.

### AC-OPS (NFR-003/004/005/008/015/017)
1. A production Compose profile starts the proxy (TLS), API ×2, worker, web and PostgreSQL. `/health/ready` is 200.
2. Response headers include CSP, HSTS (prod), `X-Content-Type-Options: nosniff` and `Referrer-Policy`.
3. CI runs lint, typecheck (fresh clone), unit tests, PostgreSQL migration up/down, `alembic check`, Playwright smoke, `pip-audit`/`npm audit`, then build.
4. Built images contain no `.env` files and run as a non-root user.
