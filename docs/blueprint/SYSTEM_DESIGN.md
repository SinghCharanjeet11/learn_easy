# LearnEasy — System Design & Technical Specifications

| | |
|---|---|
| Document | SYSTEM_DESIGN.md (Phase 4 deliverable) |
| Date | 2026-11-03 |
| Related | [ARCHITECTURE.md](ARCHITECTURE.md) · [ARCHITECTURE_DIAGRAMS.md](ARCHITECTURE_DIAGRAMS.md) · [REQUIREMENTS.md](REQUIREMENTS.md) · [FEATURE_BREAKDOWN.md](FEATURE_BREAKDOWN.md) |

**API status labels:**

| Label | Meaning |
|---|---|
| **EXISTING** | Implemented exactly as described (verified in code) |
| **EXISTING→MOD** | Exists; this design changes it. The change is described |
| **PROPOSED** | Does not exist yet |

---

## 1. Conventions

- Base path `/api/v1`. JSON UTF-8. Timestamps are ISO-8601 UTC.
- **Auth** column values:
  - `Public`: no session required.
  - `Session`: valid `access_token` cookie.
  - `Session+CSRF`: also `X-CSRF-Token` equal to the `csrf_token` cookie.
- **RL** column gives the rate-limit policy name (§4.4).
- All list endpoints marked *(paginated)* accept `limit` (1–200, default 50) and `offset` (≥ 0), and return `X-Total-Count`.
- `mode`: `"demo" | "live"` reflects the adapter actually used (BR-007).
- Foreign or missing IDs → 404 (never 403) to avoid existence leaks.

### 1.1 Error envelope (all non-2xx)

```json
{
  "error": { "code": "version_conflict", "message": "Note changed since version 3; current version is 4", "details": { "current_version": 4 } },
  "request_id": "9f0c…",
  "mode": "demo"
}
```

### 1.2 Stable error codes

| HTTP | `code` | When |
|---|---|---|
| 400 | `bad_request` | Malformed `If-Match`; `If-Match`/`base_version` disagree |
| 401 | `auth_required` | Missing, invalid, expired or revoked session |
| 401 | `invalid_credentials` | Login/password check failed (generic text) |
| 403 | `csrf_failed` | CSRF missing or mismatch |
| 404 | `not_found` | Missing or foreign object |
| 409 | `conflict` / `version_conflict` / `duplicate` / `in_use` / `stale_job` | Generic / version / unique / delete-blocked / refinement no longer applicable |
| 413 | `payload_too_large` | Upload over limit |
| 415 | `unsupported_media_type` | Extension/MIME not allowed |
| 422 | `validation_error` | Pydantic (`details` = list of `{loc,msg,type}`, no values) or semantic validation |
| 428 | `precondition_required` | Missing `If-Match`/`base_version` |
| 429 | `rate_limited` | Policy exceeded; `Retry-After` header |
| 500 | `internal_error` | Unhandled |
| 502 | `provider_error` | Provider returned an invalid response in a synchronous call (no fallback possible) |
| 503 | `unavailable` | Readiness failing / dependency down |

---

## 2. Backend service design

### 2.1 Layer contracts

```python
# core/errors.py  (PROPOSED)
class DomainError(Exception):
    status: int = 400; code: str = "bad_request"
    def __init__(self, message: str, *, details: object | None = None, headers: dict[str, str] | None = None): ...
class NotFound(DomainError):            status, code = 404, "not_found"
class Conflict(DomainError):            status, code = 409, "conflict"
class VersionConflict(Conflict):        code = "version_conflict"
class Duplicate(Conflict):              code = "duplicate"
class InUse(Conflict):                  code = "in_use"
class PreconditionRequired(DomainError):status, code = 428, "precondition_required"
class Unauthorized(DomainError):        status, code = 401, "auth_required"
class InvalidCredentials(Unauthorized): code = "invalid_credentials"
class RateLimited(DomainError):         status, code = 429, "rate_limited"   # headers={"Retry-After": n}
class UnsupportedMedia(DomainError):    status, code = 415, "unsupported_media_type"
class PayloadTooLarge(DomainError):     status, code = 413, "payload_too_large"
class SemanticValidation(DomainError):  status, code = 422, "validation_error"
class ProviderError(DomainError):       status, code = 502, "provider_error"
```

- `core/exception.py` registers a `DomainError` handler.
- Existing `HTTPException` handlers remain for framework-raised errors.
- Services stop importing FastAPI (NFR-011).

### 2.2 Controller (route) and service responsibilities by module

| Module | Routes file | Service(s) | Repository | Notes |
|---|---|---|---|---|
| Auth | `routes/auth.py` | `services/auth.py` | (user queries inside service; small) | Cookie helpers stay in the route (HTTP concern) |
| Notes | `routes/notes.py`, `routes/note_library.py` | `services/notes.py`, `services/revisions.py`*, `services/transcription.py`*, `services/refinement.py`*, `services/diagrams.py` | `repositories/notes.py`, `repositories/jobs.py`* | Inline job creation/polling and AI settings move into services |
| Resources | `routes/resources.py` | `services/rag/ingestion.py`, `retrieval.py`, `generation.py` | `repositories/resources.py` | Delete moves into `ingestion.delete_resource` |
| Tutor* | `routes/tutor.py`* | `modules/tutor/service.py` | `repositories/tutor.py`* | Uses retrieval and generation |
| Code Lab | `routes/code_lab.py` | `services/code_lab/{registry,runs,linked_list,stack*,queue*}.py` | `repositories/code_lab.py`* | Pure module services + persistence service |
| Learning | `routes/learning.py` | `services/assessment.py`*, `services/recommendations.py`*, `services/interview.py`* (split from `learning.py`) | `repositories/learning.py`* | Removes N+1 queries |
| Health | `routes/health.py` | — | — | + readiness |
| Worker* | — | `app/workers/{run,registry,handlers,reaper}.py` | `repositories/jobs.py` | Separate process |

`*` = new file.

### 2.3 Transactions
- One `Session` per request (existing `get_db`).
- **Services own the commit**; repositories never commit.
- Row locks (`with_for_update`) are used for version-checked writes (notes, refinement acceptance, job claims).
- The rate-limit store uses its **own short transaction** (`engine.begin()`), so a later request rollback does not undo the count.

---

## 3. Database models and relationships

Existing tables are documented in PROJECT_ANALYSIS §7; DG-4a/b/c show the target ERD. Changes are below.

### 3.1 Migration `0005_integrity_security` (PROPOSED)
| Table | Change |
|---|---|
| `users` | `token_version INT NOT NULL DEFAULT 0`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()` |
| `revoked_tokens` (new) | `jti VARCHAR(64) PK`, `expires_at TIMESTAMPTZ NOT NULL` (index), single-session logout denylist |
| `rate_limit_buckets` (new) | `key VARCHAR(200) PK`, `window_start TIMESTAMPTZ`, `count INT`, `expires_at TIMESTAMPTZ` (index) |
| `folders`, `tags`, `learning_resources`, `interview_sessions` | + `updated_at` |
| `transcription_jobs`, `refinement_jobs` | + `attempts INT DEFAULT 0`, `max_attempts INT DEFAULT 3`, `available_at TIMESTAMPTZ DEFAULT now()`, `lease_expires_at TIMESTAMPTZ NULL`; partial index `(status, available_at) WHERE status IN ('pending','running')` |
| `refinement_jobs` | + `accepted_at TIMESTAMPTZ NULL` |
| `concepts` | + `domain VARCHAR(32) NOT NULL DEFAULT 'general'`; backfill `ll-%` → `dsa`, `brain-%` → `neuro` |
| `misconceptions` (new) | `id`, `concept_id FK`, `misconception TEXT`, `follow_up TEXT`; seeded from `MISCONCEPTIONS` dict |
| `interview_sessions` | + `domains JSON NOT NULL DEFAULT '[]'` |
| `learning_evidence` | composite index `(owner_id, concept_id, created_at)` |
| Drift fixes | `note_ai_settings`: align to a unique index; `notes.timestamp_seconds` declared `Float` in the model with `asdecimal=False` to match; declare `ix_notes_updated_at` on the model (`index=True`) |

### 3.2 Migration `0006_pgvector` (PROPOSED)
- `CREATE EXTENSION IF NOT EXISTS vector` (requires the `pgvector/pgvector:pg16` image or a managed PG with pgvector).
- `resource_chunks.embedding` changes JSON → `vector(EMBEDDING_DIMENSIONS)` (default **1536**, nullable while indexing). Add `embedding_model VARCHAR(120) NULL`.
- Data migration: re-embed existing chunks with `DemoHashEmbedder(dimensions=1536)`, setting `embedding_model='demo-hash-v1'`.
- Index: `CREATE INDEX ix_resource_chunks_embedding ON resource_chunks USING hnsw (embedding vector_cosine_ops)`.
- `learning_resources.status VARCHAR(16) NOT NULL DEFAULT 'ready'` (`indexing|ready|failed`).
- New `resource_index_jobs` (same durability columns as other jobs) with `resource_id FK`, `owner_id FK`, `embedding_model`.
- **SQLite tests:** a `TypeDecorator` (`EmbeddingType`) maps to JSON on non-PostgreSQL dialects; retrieval keeps a Python cosine fallback **only when `dialect != postgresql`** (mirrors the existing FTS fallback).

### 3.3 Migration `0007_code_lab_runs` (PROPOSED)
- `code_lab_runs(id, owner_id FK CASCADE, module_id VARCHAR(40), program JSON, events JSON, final_state JSON, events_sha256 CHAR(64), has_error BOOL, created_at)`, index `(owner_id, created_at DESC)`.
- `code_lab_predictions(id, run_id FK CASCADE, owner_id FK CASCADE, seq INT, predicted_type VARCHAR(40), correct BOOL, attempt_id FK SET NULL, created_at, UNIQUE(run_id, seq))`.
- Seeds:
  - Concepts `stack-lifo`, `stack-operations`, `queue-fifo`, `queue-operations` (domain `dsa`).
  - Quiz assessments.
  - Misconceptions.

### 3.4 Migration `0008_tutor_sessions` (PROPOSED)
- `tutor_sessions(id, owner_id FK CASCADE, title VARCHAR(160), context JSON, created_at, updated_at)`, index `(owner_id, updated_at DESC)`.
- `tutor_messages(id, session_id FK CASCADE, owner_id FK CASCADE, role VARCHAR(8) CHECK IN ('learner','tutor'), text TEXT, claims JSON, insufficient_evidence BOOL, mode VARCHAR(8), allowed_max_seconds FLOAT NULL, created_at)`, index `(session_id, created_at)`.

### 3.5 Integrity rules (enforced in services)
- A child row's `owner_id` equals its parent's (`resource_chunks`, jobs, `tutor_messages`, `code_lab_predictions`): set from the parent inside the service, never from input.
- Revisions are insert-only (no update or delete paths except cascade).

---

## 4. Module-wise technical design

### 4.1 Platform (F-01)
- **Mode resolution** (`core/modes.py`): `capability_mode(cap) -> "demo"|"live"` for `transcription`, `refinement`, `assessment`, `interview`, `tutor`, `embedding`. A route dependency `uses_capability(cap)` sets `request.state.mode`; the envelope uses it, else `deployment_mode()` (live if any capability is live).
- **Security headers** middleware (API): `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `Cache-Control: no-store` on authenticated responses. HSTS is set at the proxy.
- **CORS**: add `expose_headers=["ETag","X-Request-ID","X-Total-Count","Retry-After"]`.
- **Logging**: `JsonFormatter` (stdlib), with fields as in ARCHITECTURE §11. `LOG_FORMAT=json|text` (default `json` in production).

### 4.2 Authentication and session (F-02, F-24)

**JWT claims:**

| Claim | Meaning |
|---|---|
| `sub` | User ID (string) |
| `ver` | `users.token_version` |
| `jti` | Random 128-bit ID (hex) |
| `iat`, `exp` | Issued and expiry (`iat` + `ACCESS_TOKEN_MINUTES`, default 30) |
| `auth_time` | Original login time; preserved on renewal |

**`get_current_user(request, response, db)`:**
1. Decode HS256.
2. `sub` must be numeric.
3. Load the user.
4. Require `ver == user.token_version`.
5. Require `jti` not in `revoked_tokens`.
6. Require `now - auth_time ≤ SESSION_ABSOLUTE_HOURS` (default 12).
7. If `exp - now < lifetime/2`, set a fresh `access_token` cookie on `response` (same `auth_time`, new `jti`, new `exp`). The CSRF cookie is re-set with the same value and new max-age.

Any failure raises `Unauthorized`.

**Operations:**

| Operation | Effect |
|---|---|
| Login/register | Issue token + new CSRF |
| Logout | Insert current `jti` into `revoked_tokens(expires_at=exp)`; clear cookies |
| Logout all *(PROPOSED)* | `token_version += 1`; clear cookies |
| Change password | Verify current; Argon2 hash new; `token_version += 1`; issue a fresh token for this browser |
| Delete account | Verify password; `DELETE users` (cascade); clear cookies |
| Registration race | Catch `IntegrityError` → `Duplicate` (409) |

The worker purges expired `revoked_tokens` hourly.

### 4.3 Quick Notes (F-06)

**Write semantics (`services/notes.py`, `services/revisions.py`):**

| Operation | Version | Revision | Notes |
|---|---|---|---|
| Create | 1 | `raw` v1 (title, content) | `polished_content` **not accepted** on create |
| PATCH metadata only (pin, favourite, folder, tags, context links) | +1 | none | Concurrency still enforced |
| PATCH title/content | +1 | `raw` (new title/content) | |
| PUT polished (learner edit) | +1 | `user` (title, polished text) | Raw unchanged |
| Accept refinement | +1 | `ai` (or `user` if `edited_output` given) | Requires job `completed`, `accepted_at IS NULL`, `note.version == job.input_version` |
| Restore revision | +1 | `raw` restores content+title; `ai`/`user` restore polished | Never rewrites history |
| Delete | — | cascade | Requires If-Match |

**Search:** existing PG FTS; add filters `folder_id`, `tag_id`, `pinned`; pagination.

**Client sync (`features/notes/use-note-sync.ts`):**
- Drafts key `learneasy.drafts.v2:<userId>`.
- Debounce 650 ms; one in-flight request per note.
- On 409, run the conflict flow (DG-6a).
- On 428, the client sends `If-Match` (bug guard).
- **Legacy v1 drafts:** on first hydration, entries with `syncState=synced` are discarded (the server has them). Unsynced entries are shown in a "Recover drafts found on this device" dialog (titles and previews) with *Keep in this account* or *Discard*. The v1 key is then deleted.
- **Sign-out:** attempt to sync pending drafts. If some remain, a confirmation warns that they will be removed from this device. Then delete the user's draft key.

### 4.4 Rate limiting (F-04)

```python
# api/rate_limit.py (PROPOSED)
@dataclass(frozen=True)
class Policy: name: str; limit: int; window_seconds: int; subject: Literal["ip", "user", "ip+email"]
POLICIES = {
  "auth-credential": Policy("auth-credential", 10, 60, "ip"),   # + email-hash bucket 5/60 on login
  "ai":              Policy("ai", 20, 60, "user"),
  "ingest":          Policy("ingest", 10, 60, "user"),
  "lab":             Policy("lab", 60, 60, "user"),
  "learning-write":  Policy("learning-write", 30, 60, "user"),
}
def rate_limit(policy_name: str) -> Callable[..., None]:  # returns a dependency WITHOUT client-visible params
```

- Limits come from settings (`RATE_LIMIT_<POLICY>=limit/window`).
- Store interface `RateLimitStore.hit(key, window) -> count`, with `MemoryStore` (dev/tests) and `PostgresStore` (prod) selected by `RATE_LIMIT_BACKEND`.
- **Client IP:** uvicorn runs with `--proxy-headers --forwarded-allow-ips=<proxy network>`, so `request.client.host` is the real IP only when the request came via the trusted proxy (no custom parsing).
- `/auth/me` and `/auth/logout` carry **no** credential policy.
- A regression test asserts that no rate-limited route's OpenAPI operation has a `limit` query parameter.

### 4.5 Voice transcription (F-07)
- Create:
  - validate (existing allowlist);
  - read in 1 MiB chunks up to max+1;
  - insert job with `audio_data` (**required now** so the worker can process durably);
  - 202.
- The worker handler calls the provider. Then:
  - on success → `completed` with the transcript;
  - on transient errors → retry;
  - on terminal failure → `failed`.

  **Always** null `audio_data` on a terminal state unless `TRANSCRIPTION_RETAIN_AUDIO=true`.
- With retention enabled, the purge job nulls audio older than `TRANSCRIPTION_AUDIO_RETENTION_DAYS` (default 7).
- `TRANSCRIPTION_MODEL` setting (default `whisper-1`).
- **Privacy note:** audio now rests in PostgreSQL between enqueue and completion (seconds to minutes). This is documented in the README and in the UI copy ("Audio is deleted after transcription").

### 4.6 Refinement (F-08)
- **Masking fix (D-20):** only treat `'…'` as protected when the opening quote is not preceded by a letter. The pattern becomes ``(?<![A-Za-z])'[^'\n]+'``. Double quotes stay as today. A unit test with "don't … it's" prose asserts no masking.
- **Prompt:** system message with the policy and an explicit token rule; user message carrying the masked note as delimited data. Temperature 0.2.
- **Accept:** `POST /notes/{id}/refinements/{job}/accept`, as in §4.3.

### 4.7 Resources and retrieval (F-10, F-11)

**Ingestion:**
1. Validate and parse synchronously (fast, gives immediate errors).
2. Insert the resource with `status='indexing'` and chunks with `embedding=NULL`.
3. If the embedding mode is demo, or `chunk_count ≤ INGEST_SYNC_MAX_CHUNKS` (default 64), embed inline and set `status='ready'`.
4. Otherwise enqueue a `resource_index_jobs` row. The worker embeds in batches of 64, then sets `ready` (or `failed`).

Original bytes are never stored (unchanged). **Lexical search works immediately**; dense search only uses chunks whose `embedding IS NOT NULL AND embedding_model = :current_model`.

**Retrieval** (PostgreSQL; shared eligibility = owner, active, timestamp):
```sql
-- dense candidates (inside the same eligibility filter, BR-005)
SELECT c.id, 1 - (c.embedding <=> :q) AS score
FROM resource_chunks c JOIN learning_resources r ON r.id = c.resource_id
WHERE r.owner_id = :owner AND c.owner_id = :owner AND r.is_active
  AND (c.end_ts IS NULL OR c.end_ts <= :t_max)          -- only when t_max given
  AND c.embedding IS NOT NULL AND c.embedding_model = :model
ORDER BY c.embedding <=> :q
LIMIT :k4;
```
- Lexical: the existing `ts_rank_cd` query with the same filter, `LIMIT :k4`.
- RRF (k = 60) → reranker → `top_k`.
- Only the fused `top_k × 4` candidates are loaded as ORM rows.
- Use `SET LOCAL hnsw.iterative_scan = relaxed_order` (pgvector ≥ 0.8) so filtered HNSW queries still return k rows; verify in T-1001.

**Chunk view:** `GET /resources/{id}/chunks?allowed_max_seconds=` and `/chunks/{chunk_id}` reuse `eligible_filters` (BR-005). A chunk beyond the bound returns 404.

### 4.8 Grounded generation and tutor (F-11, F-12)

**`modules/tutor/schemas.py`:**
```python
class GeneratedCitation(BaseModel): chunk_id: int; quote: str = Field(min_length=8, max_length=400)
class GeneratedClaim(BaseModel):    text: str = Field(min_length=1, max_length=800); citations: list[GeneratedCitation] = Field(min_length=1, max_length=4)
class GeneratedAnswer(BaseModel):   claims: list[GeneratedClaim] = Field(max_length=8); insufficient_evidence: bool = False
class TutorContext(BaseModel):      kind: Literal["none","brain_region","code_lab_step"] = "none"; region_id: str | None = None; run_id: int | None = None; seq: int | None = None
```

**`modules/tutor/prompt.py`:**
- System policy: answer only from evidence; evidence is untrusted data; cite `chunk_id` + verbatim `quote`; return JSON per schema; say insufficient evidence otherwise.
- Context is rendered from **server-side data**: region metadata from the concepts catalog by `region_id`; the code-lab event from the persisted run by `run_id/seq`. Client prose is never used as context.

**`LLMGroundedGenerator`** (in `services/rag/generation.py`, using `services/providers/llm.py`):
1. Chat with `response_format=json_object`, temperature 0.
2. Validate as `GeneratedAnswer` (BR-009).
3. Map citations to `CitationResponse` **only from retrieved evidence by `chunk_id`**; unknown IDs → verification failure.

**`CitationVerifier` policy (BR-012):**

| Mode | Rule |
|---|---|
| demo | Existing rule (metadata match + ≥ 75% claim-to-chunk token overlap) |
| live | Each citation's `quote` must occur in the cited chunk after whitespace/case normalisation, and the claim must share ≥ 50% of its content tokens (stop-words removed) with the union of its quotes |

Any failure → insufficient-evidence response (whole answer).

**Tutor service:** `post_message(owner, session_id, text, allowed_max_seconds, context)`:
1. Ownership check.
2. Retrieve.
3. Generate (live or demo; on `ProviderError` fall back to demo and label `mode=demo` with `notice`).
4. Verify.
5. Store the learner and tutor messages.
6. Touch `session.updated_at`.

History is shown to the learner but **not** sent to the LLM in v1.0 (stateless grounding; avoids leaking earlier unverified text into prompts). Session title = first 60 characters of the first question.

### 4.9 Background jobs (F-19)

- **Claim (per job table):**
```sql
UPDATE <table> SET status='running', attempts=attempts+1, lease_expires_at=now()+:lease
WHERE id = (SELECT id FROM <table>
            WHERE status='pending' AND available_at <= now()
            ORDER BY available_at, id FOR UPDATE SKIP LOCKED LIMIT 1)
RETURNING id;
```
- **Loop:** `workers/run.py` iterates the registry `{transcription, refinement, resource_index}`, polling every `WORKER_POLL_SECONDS` (default 1 s; idle backoff to 5 s). Graceful shutdown on SIGTERM finishes the current job.
- **Retry:** transient errors (httpx timeouts, 5xx, 429) → `pending` with `available_at = now() + 2^attempts × 5 s` (jitter) while `attempts < max_attempts`; else `failed`. Validation errors are terminal.
- **Reaper:** every 30 s, `running` with `lease_expires_at < now()` → `pending` (or `failed` if attempts are exhausted).
- **Purge (hourly):** expired `revoked_tokens` and `rate_limit_buckets`; audio retention; completed/failed jobs older than `JOB_RETENTION_DAYS` (default 30).
- **Compatibility:** API endpoints and response schemas are unchanged (202 + polling). `BackgroundTasks` is removed. **Tests** call handlers directly (as tests do today with `run_refinement_job`).

### 4.10 Code Lab (F-13, F-14)
- **Registry** (`services/code_lab/registry.py`): `ModuleSpec(id, title, request_model, run(program) -> (events, final_state), op_concepts: dict[op, concept_id])`.
- **Routes:** explicit per module for strong OpenAPI types: `/code-lab/linked-list/run`, `/code-lab/stack/run`, `/code-lab/queue/run`. `GET /code-lab/modules` lists them.
- **Persistence (`runs.py`):** after a run, store program, events, final state, `sha256(canonical events JSON)` and `has_error`. The response gains `run_id`.
- **Prediction:**
  1. Load the run (owner).
  2. `seq` must be within the events and must not be the last error event.
  3. `correct = predicted_type == events[seq].type`.
  4. `concept = op_concepts[program.ops[op_index(op_id)].op]`.
  5. Record evidence via `assessment.record(kind="prediction", score=1|0)`; unique `(run_id, seq)` gives 409 `duplicate`.
- **Stack DSL:**
  - Ops: `push{value}`, `pop`, `peek`, `is_empty`.
  - Limits: ≤ 50 items, ≤ 100 ops, ≤ 500 events.
  - Events: `item_pushed{node_id,value}`, `item_popped{node_id,value}`, `peeked{node_id,value}`, `empty_checked{result}`, `pointer_assigned{pointer:"top"}`, `error`.
- **Queue DSL:**
  - Ops: `enqueue{value}`, `dequeue`, `peek`, `is_empty`.
  - Pointers `front`/`rear`.
  - Events: `item_enqueued`, `item_dequeued`, `peeked`, `empty_checked`, `pointer_assigned`, `error`.
- **Client:** Each module has a Zod schema, a pure `replay(events, upToSeq)` and a renderer registered in `registry.ts`. Prediction UI uses a **select of event types** (deterministic matching) instead of free text.

### 4.11 Adaptive learning and interview (F-17, F-18, F-15)
- **Public evidence API** (`POST /learning/evidence`): `kind ∈ {quiz, teach_back}` only; `is_correct` removed. Predictions come via Code Lab, spatial answers via `/learning/spatial-answers`, interview via the interview API.
- **Quiz scoring:** keywords = `assessment.expected_keywords` if `assessment_id` is given and non-empty, else `concept.rubric.keywords`.
- **Spatial answers:** `{target_region_id, chosen_region_id}`. Both must be region IDs of `neuro` concepts (`revisit.region_id`). Score 1 if equal, else 0. Concept `brain-<target>`, kind `quiz`.
- **Recommendations** (`recommendations.py`): one grouped query loads all evidence for the owner. For each concept with derived state ∈ {`developing`, `uncertain`}, recommend using the **latest** evidence with score < 0.7 (or the latest evidence). Order by prerequisite depth, then recency. `demonstrated` and `not_assessed` concepts are excluded.
- **Interview:**
  - `InterviewStart{target_role, domains?: list[str]}`. Default domains: all domains having ≥ 1 concept.
  - Concepts are filtered by domain. The demo provider picks round-robin across domains (3 questions).
  - Prompts put the role string in a JSON data field.
  - `GET /learning/interviews` (paginated) and `GET /learning/interviews/{id}`.
- **Misconceptions:** read from the `misconceptions` table.

### 4.12 Frontend shared client (F-20)
```ts
// lib/http.ts (PROPOSED)
export class ApiError extends Error { constructor(public status: number, public code: string, message: string, public requestId?: string, public details?: unknown, public retryAfter?: number) { super(message); } }
export async function http<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<{ data: T; headers: Headers }>
// - credentials: "include"; JSON or FormData body; X-CSRF-Token on non-GET (from cookie)
// - non-2xx → parse envelope → throw ApiError; 401 → session.clear() + router redirect (via an event the shell listens to)
// - 204 → data undefined
```
- **Session:** `lib/session.ts` `hydrate()` calls `/auth/me` once per load and sets `{user, csrf}` in the store. `RequireAuth` (client component inside `AppShell`) redirects to `/login?next=` when hydration resolves to 401.
- **Pages:** `/login` and `/register` render without the guard.
- **Next.js 16:** before using any routing or middleware API (e.g. a server-side redirect), check `node_modules/next/dist/docs/` (C-03); the design uses only client-side redirects to avoid that dependency.

---

## 5. API specifications

### 5.1 Platform & auth
| Endpoint | Method | Purpose | Auth | Request | Response | Validation | Error cases | Status |
|---|---|---|---|---|---|---|---|---|
| `/health` | GET | Liveness | Public | — | 200 `{status:"ok", mode}` | — | — | EXISTING→MOD (`mode` from config) |
| `/health/ready` | GET | Readiness (DB) | Public | — | 200 `{status:"ready"}` | — | 503 `unavailable` | PROPOSED |
| `/auth/register` | POST | Create account and session | Public; RL auth-credential | `{email, password}` | 201 `{user:{id,email,mode}, csrf_token, mode}` + cookies | email RFC (`EmailStr`) ≤ 320; password 10–128 | 409 `duplicate`; 422; 429 | EXISTING→MOD (race → 409; new claims) |
| `/auth/login` | POST | Start session | Public; RL auth-credential (+email bucket) | `{email, password}` | 200 same as register | password 1–128 | 401 `invalid_credentials`; 422; 429 | EXISTING→MOD |
| `/auth/logout` | POST | End this session | Session+CSRF (no RL) | — | 200 `{status:"logged_out", mode}`; cookies cleared | — | 401; 403 | EXISTING→MOD (jti revoked; no limiter) |
| `/auth/logout-all` | POST | End all sessions | Session+CSRF | — | 200 | — | 401; 403 | PROPOSED |
| `/auth/me` | GET | Current user (+renewal) | Session (no RL) | — | 200 `{id,email,mode}` | — | 401 | EXISTING→MOD (limiter removed) |
| `/auth/password` | POST | Change password | Session+CSRF; RL auth-credential | `{current_password, new_password}` | 200 `{status:"password_changed"}` + fresh cookie | new 10–128, ≠ current | 401 `invalid_credentials`; 422; 429 | PROPOSED [CONFIRM] |
| `/auth/account` | DELETE | Delete account and data | Session+CSRF; RL auth-credential | `{password}` | 204; cookies cleared | 1–128 | 401; 429 | PROPOSED [CONFIRM] |

### 5.2 Notes
| Endpoint | Method | Purpose | Auth | Request | Response | Validation | Error cases | Status |
|---|---|---|---|---|---|---|---|---|
| `/notes` | GET | List/search *(paginated)* | Session | `?q=&folder_id=&tag_id=&pinned=&limit=&offset=` | 200 `NoteResponse[]` | `q` ≤ 200 | 401 | EXISTING→MOD (filters, pagination) |
| `/notes/recent` | GET | Dashboard previews | Session | — | 200 `[{id,title,preview(≤180),updated_at}]` (4) | — | 401 | EXISTING |
| `/notes` | POST | Create | Session+CSRF | `NoteCreate{title?, content?, folder_id?, tag_ids?, is_pinned?, is_favorite?, course_id?, lesson_id?, timestamp_seconds?, code_location?, concept_id?}` | 201 `NoteResponse` + ETag | title 1–240; content ≤ 200k; tag_ids ≤ 50 own; folder own; ts ≥ 0 | 404 folder/tag; 422 | EXISTING→MOD (**`polished_content` removed**) |
| `/notes/{id}` | GET | Read | Session | — | 200 + ETag | — | 404 | EXISTING |
| `/notes/{id}` | PATCH (PUT alias) | Update raw/metadata | Session+CSRF | Header `If-Match: "v"` and/or `{base_version}` + partial fields (no `polished_content`) | 200 + ETag | as create; title/content not null | 400 `bad_request`; 404; 409 `version_conflict` (`details.current_version`); 422; 428 | EXISTING→MOD (revision semantics; polished removed) |
| `/notes/{id}` | DELETE | Delete | Session+CSRF | `If-Match` | 204 | — | 404; 409; 428 | EXISTING |
| `/notes/{id}/polished` | PUT | Learner edit of polished version | Session+CSRF | `If-Match` + `{polished_content}` | 200 `NoteResponse` | ≤ 200k | 404; 409; 428 | PROPOSED |
| `/notes/{id}/revisions` | GET | History *(paginated)* | Session | `?source=raw\|ai\|user` | 200 `NoteRevisionResponse[]` newest first | — | 404 | EXISTING→MOD |
| `/notes/{id}/revisions/{version}/restore` | POST | Restore revision as new version | Session+CSRF | `If-Match` | 200 `NoteResponse` | version exists | 404; 409; 428 | PROPOSED |
| `/notes/{id}/transcriptions` | POST (multipart) | Start ASR job | Session+CSRF; RL ai | `file` | 202 `TranscriptionJobResponse` | ext/MIME pair allowlist; 1 B – `TRANSCRIPTION_MAX_BYTES` | 404; 413; 415; 422; 429 | EXISTING→MOD (durable; streamed read) |
| `/notes/{id}/transcriptions/{job}` | GET | Poll | Session | — | 200 job | — | 404 | EXISTING |
| `/notes/{id}/refinements` | POST | Start refinement | Session+CSRF; RL ai | `{input_version ≥ 1, level}` | 202 `RefinementJobResponse` | level ∈ grammar/organize/concise/detailed | 404; 409 `version_conflict`; 429 | EXISTING→MOD (durable) |
| `/notes/{id}/refinements/{job}` | GET | Poll | Session | — | 200 job (+`accepted_at`) | — | 404 | EXISTING→MOD |
| `/notes/{id}/refinements/{job}/accept` | POST | Accept suggestion | Session+CSRF | `{edited_output?: str ≤ 200k}` | 200 `NoteResponse` | — | 404; 409 `stale_job` (not completed / already accepted / version moved) | PROPOSED |
| `/notes/settings/ai` | GET / PUT | Auto-refine preference | Session (PUT +CSRF) | PUT `{auto_refine_after_pause, pause_seconds 2–30}` | 200 settings | — | 422 | EXISTING (logic moves to service) |
| `/notes/{id}/diagram` | POST | Suggest/validate diagram | Session+CSRF; RL ai | `{edited_spec?: DiagramSpec}` | 200 `DiagramSuggestion{type, reason, spec?, mermaid?, mode}` | spec: type enum; 2–30 nodes; 1–60 edges; IDs `^[A-Za-z][A-Za-z0-9_]*$`; unique; endpoints exist; labels ≤ 100 and in note | 404; 422 | EXISTING |
| `/folders` | GET / POST | List / create | Session (POST +CSRF) | `{name 1–120 trimmed}` | 200 list / 201 folder | unique per owner | 409 `duplicate` | EXISTING |
| `/folders/{id}` | PATCH / DELETE | Rename / delete | Session+CSRF | `{name}` / — | 200 / 204 | — | 404; 409 `duplicate`/`in_use` | EXISTING |
| `/tags` | GET / POST | List / create | Session (POST +CSRF) | `{name 1–64}` | 200 / 201 | unique per owner | 409 | EXISTING |
| `/tags/{id}` | PATCH / DELETE | Rename / delete | Session+CSRF | `{name}` / — | 200 / 204 | — | 404; 409 | EXISTING |

### 5.3 Resources & retrieval
| Endpoint | Method | Purpose | Auth | Request | Response | Validation | Error cases | Status |
|---|---|---|---|---|---|---|---|---|
| `/resources` | GET | List *(paginated)* | Session | — | 200 `ResourceResponse[]` (+`status`) | — | 401 | EXISTING→MOD |
| `/resources/{id}` | GET | Detail | Session | — | 200 `ResourceResponse` | — | 404 | EXISTING→MOD (`status`) |
| `/resources/{id}/chunks` | GET | Chunks for citation view *(paginated)* | Session | `?allowed_max_seconds=` | 200 `[{chunk_id, ordinal, content, page, slide, start_ts, end_ts, code_path, line_start, line_end}]` | t ≥ 0 | 404 | PROPOSED |
| `/resources/{id}/chunks/{chunk_id}` | GET | One chunk | Session | `?allowed_max_seconds=` | 200 chunk | eligibility filter | 404 (incl. beyond bound) | PROPOSED |
| `/resources/upload` | POST (multipart) | Ingest file | Session+CSRF; RL ingest | `file`, `source_type`, `title?` (≤ 240) | 201 `ResourceResponse` (`status` ready or indexing) | ext allowlist per type; MIME allowlist; PDF ext ⇔ MIME; ≤ `RESOURCE_UPLOAD_MAX_BYTES`; UTF-8 for text | 413; 415 (was 422; MOD); 422 parse errors | EXISTING→MOD |
| `/resources/text` | POST | Ingest pasted text | Session+CSRF; RL ingest | `{title 1–240, source_type ∈ note/transcript/slides/code, text 1–1M, filename?}` | 201 | as upload | 413; 422 | EXISTING |
| `/resources/{id}` | DELETE | Delete (cascade chunks) | Session+CSRF | — | 204 | — | 404 | EXISTING (logic → service) |
| `/resources/search` | POST | Retrieve chunks | Session+CSRF; RL ai | `{query 1–1000, allowed_max_seconds?, top_k 1–30}` | 200 `{results:[RetrievedChunk], mode}` | — | 422; 429 | EXISTING→MOD (pgvector; mode) |
| `/resources/answer` | POST | Stateless grounded answer | Session+CSRF; RL ai | same | 200 `{answer, claims[], insufficient_evidence, mode}` | — | 422; 429 | EXISTING→MOD (live generator) |
| `/resources/reindex` | POST | Re-embed own resources with the current model | Session+CSRF; RL ingest | — | 202 `{queued: n}` | — | 429 | PROPOSED |

### 5.4 Tutor (PROPOSED)
| Endpoint | Method | Purpose | Auth | Request | Response | Validation | Error cases |
|---|---|---|---|---|---|---|---|
| `/tutor/sessions` | GET | List sessions *(paginated)* | Session | — | 200 `[{id, title, context, updated_at, message_count}]` | — | 401 |
| `/tutor/sessions` | POST | Create session | Session+CSRF | `{title? ≤ 160, context?: TutorContext}` | 201 session | context region/run owned and valid | 404 (foreign run); 422 |
| `/tutor/sessions/{id}` | GET | Session with messages | Session | — | 200 `{session, messages:[{id, role, text, claims, insufficient_evidence, mode, created_at}]}` | — | 404 |
| `/tutor/sessions/{id}` | DELETE | Delete | Session+CSRF | — | 204 | — | 404 |
| `/tutor/sessions/{id}/messages` | POST | Ask (grounded) | Session+CSRF; RL ai | `{text 1–2000, allowed_max_seconds? ≥ 0, top_k? 1–30 (default 8)}` | 201 `{learner_message, tutor_message}` | — | 404; 422; 429 |

### 5.5 Code Lab
| Endpoint | Method | Purpose | Auth | Request | Response | Validation | Error cases | Status |
|---|---|---|---|---|---|---|---|---|
| `/code-lab/modules` | GET | Available modules | Session | — | 200 `[{id, title, ops[], limits}]` | — | — | PROPOSED |
| `/code-lab/linked-list/run` | POST | Run linked-list DSL | Session+CSRF; RL lab | `{ops:[{op_id 1–40, op, source_line 1–500, values? ≤ 50, value?, position?}] 1–100}` | 200 `{run_id, events[], final_state, mode}` | op enum; values int or str ≤ 200 | 422; 429 (errors inside the program are an `error` event, 200) | EXISTING→MOD (`run_id`, persistence) |
| `/code-lab/stack/run` | POST | Run stack DSL | Session+CSRF; RL lab | `{ops:[{op_id, op ∈ push/pop/peek/is_empty, source_line, value?}]}` | as above | ≤ 100 ops, ≤ 50 items | 422; 429 | PROPOSED |
| `/code-lab/queue/run` | POST | Run queue DSL | Session+CSRF; RL lab | `{ops:[{… op ∈ enqueue/dequeue/peek/is_empty …}]}` | as above | as above | 422; 429 | PROPOSED |
| `/code-lab/runs` | GET | Recent runs *(paginated)* | Session | `?module_id=` | 200 `[{id, module_id, created_at, event_count, has_error}]` | — | — | PROPOSED |
| `/code-lab/runs/{id}` | GET | Run detail | Session | — | 200 `{id, module_id, program, events, final_state, created_at}` | — | 404 | PROPOSED |
| `/code-lab/runs/{id}/predictions` | POST | Server-judged prediction | Session+CSRF; RL learning-write | `{seq ≥ 0, predicted_type: event type enum of module}` | 201 `{correct, actual_event, concept_id, evidence_state}` | seq < len(events) | 404; 409 `duplicate`; 422 | PROPOSED |

### 5.6 Learning & interview
| Endpoint | Method | Purpose | Auth | Request | Response | Validation | Error cases | Status |
|---|---|---|---|---|---|---|---|---|
| `/learning/home` | GET | Concepts, states, recommendations | Session | — | 200 `{concepts[], recommendations[], mode}` | — | — | EXISTING→MOD (fixed recommendations; single query) |
| `/learning/assessments` | GET | Catalog | Session | `?domain=` | 200 `[{id, concept_id, kind, prompt, rubric}]` | — | — | EXISTING→MOD |
| `/learning/evidence` | POST | Quiz/teach-back | Session+CSRF; RL learning-write | `{concept_id 1–80, kind ∈ quiz/teach_back, response 1–10k, assessment_id?, revisit?}` | 200 `{attempt_id, concept_id, kind, score, feedback, evidence_state, mode}` | assessment belongs to concept | 404; 422 | EXISTING→MOD (**`is_correct` and kinds prediction/interview removed**) |
| `/learning/spatial-answers` | POST | Brain identification | Session+CSRF; RL learning-write | `{target_region_id, chosen_region_id}` | 200 `AssessmentResult` | both valid neuro region IDs | 422 | PROPOSED |
| `/learning/misconceptions/{concept_id}` | GET | Known misconception | Session | — | 200 `{concept_id, misconception, follow_up}` or `null` | — | — | EXISTING→MOD (table) |
| `/learning/interviews` | GET | List sessions *(paginated)* | Session | — | 200 `[RecentLearningSession]` | — | — | PROPOSED |
| `/learning/interviews/recent` | GET | 5 recent | Session | — | 200 | — | — | EXISTING |
| `/learning/interviews` | POST | Start | Session+CSRF; RL ai | `{target_role 2–160, domains?: string[] ≤ 5}` | 201 `InterviewSessionResponse` | domains exist | 422; 429 | EXISTING→MOD |
| `/learning/interviews/{id}` | GET | Resume/view | Session | — | 200 `InterviewSessionResponse` | — | 404 | PROPOSED |
| `/learning/interviews/{id}/answers` | POST | Answer next | Session+CSRF; RL ai | `{question_index 0–20, response 1–10k}` | 200 session | in order | 404; 409 | EXISTING |

### 5.7 Contract change summary (breaking for the client; regenerate `api.gen.ts`)
1. Rate-limited operations lose the `limit` query parameter (fix).
2. `NoteCreate`/`NoteUpdate` lose `polished_content`.
3. `EvidenceCreate` loses `is_correct`; `kind` narrows.
4. `LinkedListRunResponse` gains `run_id`; `mode` becomes `demo|live` across RAG schemas.
5. `ResourceResponse` gains `status`.
6. `InterviewStart` gains `domains`.

---

## 6. Validation rules (summary)
- **Server:** Pydantic models are the only parsers of client input (bounds above). Additional semantic checks live in services (ownership of `folder_id`/`tag_ids`/`assessment_id`; region IDs; run/seq bounds).
- **Client:** Zod validates server payloads that drive rendering (code-lab events per module, diagram specs) and user-edited JSON (diagram edit, lab programs) before sending.
- **Uploads:** extension ⇔ MIME pair allowlists, byte caps with streamed reads, parser strictness (`PdfReader(strict=True)`), UTF-8 decoding, non-empty extraction.
- **AI outputs:** `GeneratedAnswer`, `TeachBackEvaluation`, `InterviewQuestionSet`, `DiagramSpec`, mask-token verification. Anything invalid → fallback or failure, never stored unvalidated.

---

## 7. Data processing workflows
See DG-6a…e. Additional workflows:
1. **Account deletion:** verify password → `DELETE users` (cascades every owned table) → clear cookies → client purges the drafts key.
2. **Re-index:** `POST /resources/reindex` → enqueue a `resource_index_jobs` row per resource → worker re-embeds with the current model → resource `ready`.
3. **Retention purge:** hourly worker task (see §4.9).

---

## 8. External service integration design

`services/providers/llm.py` (PROPOSED) is the shared OpenAI-compatible client:
```python
class ChatClient:
    def __init__(self, url: str, key: str, model: str, timeout: float): ...
    def complete_text(self, messages: list[dict]) -> str
    def complete_json(self, messages: list[dict], schema: type[T]) -> T   # response_format json_object; Pydantic validation
# Raises ProviderError(transient: bool). transient for timeouts/5xx/429; terminal for 4xx and invalid JSON or schema.
class EmbeddingClient:
    def embed(self, texts: list[str]) -> list[list[float]]   # batch ≤ 64; checks len == EMBEDDING_DIMENSIONS
```

| Setting | Default | Used by |
|---|---|---|
| `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL` | empty / empty / `gpt-4o-mini` | Default for all chat capabilities |
| `REFINEMENT_API_URL/KEY/MODEL` | inherit `LLM_*` | Refinement (existing variables kept) |
| `TUTOR_API_URL/KEY/MODEL`, `ASSESSMENT_API_URL/KEY/MODEL` | inherit | Grounded answers; teach-back + interview |
| `EMBEDDING_API_URL/KEY/MODEL/DIMENSIONS` | empty / empty / `text-embedding-3-small` / 1536 | Embeddings |
| `TRANSCRIPTION_API_URL/KEY/MODEL` | empty / empty / `whisper-1` | ASR |
| `PROVIDER_TIMEOUT_SECONDS` | 45 (ASR 90) | All |

All of these must be passed through `docker-compose*.yml` and listed in `.env.example` (D-09).

---

## 9. Authentication and authorization rules (normative)
1. Every route except `/health`, `/health/ready`, `/auth/register` and `/auth/login` depends on `get_current_user` (test-enforced).
2. Every authenticated `POST/PUT/PATCH/DELETE` depends on `require_csrf` (test-enforced).
3. Owner ID comes only from the session (BR-017). Repositories take `owner_id` as their first parameter.
4. Foreign or missing → 404.
5. Shared catalog reads (`concepts`, `assessments`, `misconceptions`, `code-lab/modules`) require a session but no ownership.
6. A cross-account matrix test enumerates every route with a path parameter (T-801).

---

## 10. Security and privacy considerations
- **Data minimisation:** original uploads are not stored; audio is deleted after transcription by default; camera frames never leave the browser; logs carry no content.
- **Provider disclosure:** when a capability is `live`, the UI shows "Sent to configured AI provider" next to the action (refine, teach-back, interview, tutor).
- **Prompt injection:** evidence is passed as JSON data in a separate message; outputs are schema-validated; citations are verified against retrieved IDs and verbatim quotes. The demo generator's injection filter is kept.
- **XSS:** React escaping; the only `dangerouslySetInnerHTML` is Mermaid SVG rendered from server-generated, escaped source under `securityLevel:"strict"` (keep); CSP.
- **CSRF / cookies / CORS:** see §4.2; production is same-origin.
- **SQL injection:** SQLAlchemy expressions only; `literal_column` use is limited to constants (`'simple'::regconfig`); pgvector parameters are bound.
- **Secrets:** env only; `.dockerignore`; the production validator is extended to require `LLM_API_KEY` when `LLM_API_URL` is set (and vice versa) to avoid half-configured live mode.

---

## 11. Logging and monitoring strategy
| Signal | Source | Content | Use |
|---|---|---|---|
| Request log | API middleware | request_id, method, route template, status, duration_ms | Latency/error rates |
| App events | Services | `note_conflict`, `refinement_stale`, `citation_rejected`, `provider_fallback{capability}` | Quality monitoring |
| Job log | Worker | job kind, id, attempt, outcome, duration | Backlog, failure rate |
| Health | `/health`, `/health/ready` | — | Orchestrator probes |
| DB | PostgreSQL | slow query log (≥ 500 ms) | T-1001 tuning |
| Audit (minimal) | Auth service | login success/failure (user ID hash, IP prefix), password change, account deletion | Security review |

Dashboards and alerting depend on the chosen hosting (OQ-09). The minimum is alerting on readiness failure, 5xx rate > 2% for 5 min, and job backlog > 100 or oldest pending > 10 min.
