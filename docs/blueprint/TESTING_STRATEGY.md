# LearnEasy — Quality, Security & Testing Strategy

| | |
|---|---|
| Document | TESTING_STRATEGY.md (Phase 6 deliverable) |
| Date | 2026-11-03 |
| Baseline (measured 2026-11-03) | Backend **38 passed** (pytest, SQLite). Frontend Vitest **16 passed / 1 failed** on Node 24.19 (`drafts.test.ts`: `localStorage.clear is not a function`; environment-specific, Dockerfile uses Node 22, not re-run on 22). ESLint ✓. `tsc` ✓ **only after `next typegen`**. `next build` ✓. PostgreSQL ✗ not run (Docker daemon unavailable) |
| Related | [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) maps each requirement to the tests named here |

---

## 1. Principles
1. **Tests are part of every task** (DoD). This document defines the suites, tools and gates.
2. **Prove behaviour, not implementation:** use golden traces, contract snapshots and Given/When/Then acceptance tests (REQUIREMENTS §12).
3. **The production database is the test target for DB behaviour.** SQLite stays for fast unit tests. Anything involving FTS, pgvector, `SKIP LOCKED`, constraints or migrations runs on PostgreSQL 16 in CI.
4. **No real provider calls in CI.** Fake adapters, and an `httpx.MockTransport` for HTTP adapters, exercise live-mode code paths deterministically.
5. **Defects become regression tests first** (red → fix → green), starting with the 9 probes in PROJECT_ANALYSIS §14.

## 2. Tooling (from the existing stack; additions justified)

| Purpose | Tool | Status | Justification |
|---|---|---|---|
| Backend unit/API | pytest, FastAPI `TestClient` (httpx) | Existing | — |
| Backend coverage | `pytest-cov` | **Add (dev)** | Coverage gate NFR-012 |
| HTTP adapter fakes | `httpx.MockTransport` | Existing library | No new dependency |
| Clock control | Injected `now()` provider in `core/security.py` and the worker | Design | Avoids adding freezegun |
| PostgreSQL integration | CI service container `pgvector/pgvector:pg16`; pytest marker `@pytest.mark.pg` (skipped without `TEST_DATABASE_URL`) | **Add (config)** | Required for NFR-015 |
| Property tests (optional) | `hypothesis` | Optional (dev) | DSL invariants (no lost nodes, pointer consistency) |
| Frontend unit/component | Vitest 3, Testing Library, jsdom | Existing | — |
| Frontend accessibility | `vitest-axe` / `@axe-core/playwright` | **Add (dev)** | NFR-010 automated checks |
| End-to-end smoke | Playwright (Chromium + WebKit) | **Add (dev)**; listed in `agents.md` stack | NFR-014, AC suites |
| Load | k6 (CLI, scripts in `load/`) | **Add (tool, not a dependency)** | NFR-007 |
| Dependency audit | `pip-audit`, `npm audit --omit=dev` | **Add (CI)** | SR-013 |
| Image scan | Trivy (CI action) | **Add (CI)** | SR-013/014 |
| DAST (optional) | OWASP ZAP baseline against staging | Optional | Header, cookie and CSP regressions |

**Housekeeping:** `api/requirements.txt` currently ships `pytest` and `httpx` in the production image. Split into `requirements.txt` (runtime; keep `httpx`, which adapters use) and `requirements-dev.txt` (pytest, pytest-cov, pip-audit) as part of T-901.

## 3. Unit testing
| Area | What to test | Location |
|---|---|---|
| Services (pure logic) | `derive_evidence_state` (all branches incl. boundaries 0.4/0.7/0.75); recommendation rule; quiz keyword source; interview scoring and follow-up cap; spatial scoring | `api/tests/test_learning_*.py` |
| Notes | Revision semantics matrix (create, metadata, content, polished, accept, restore); version checks; folder/tag guards | `test_note_revisions.py` |
| Refinement | Masking/restoration: code, formulas, identifiers; **apostrophes not masked**; token count ≠ 1 → failure | `test_ai_learning.py` |
| Diagrams | Spec validation (dup IDs, dangling edges, counts, label source); Mermaid escaping of `" < > [ ] { } &` | `test_ai_learning.py` |
| Chunking | Transcript (VTT/SRT/JSON) parsing, invalid timestamps, slide markers, code line windows, PDF pages | `test_rag_chunking.py` |
| Retrieval | RRF ordering; reranker identity preservation; verifier demo/live policies (verbatim quote, overlap thresholds, metadata mismatch) | `test_rag.py`, `test_tutor_generation.py` |
| Code Lab | Golden traces (byte-identical); per-op edge cases; limits; stack/queue invariants (optional property tests) | `test_code_lab.py`, `test_stack.py`, `test_queue.py` |
| Security helpers | JWT claims (`ver`, `jti`, `auth_time`); renewal threshold; CSRF compare; rate-limit window maths | `test_security_unit.py` |
| Worker | Retry classification (timeout/5xx/429 transient; 4xx/schema terminal); backoff schedule; lease maths | `test_jobs_unit.py` |
| Frontend pure | `replay` per module; `GestureMapper`; drafts namespace and legacy migration; `ApiError` parsing; citation labels | co-located `*.test.ts` |
| Frontend components | `RequireAuth`, `ConflictDialog`, `RevisionHistory`, `LibraryManager`, `PredictionPanel`, `CitationChip`, states | co-located `*.test.tsx` |

## 4. Integration testing
| Suite | Scope | Runs on |
|---|---|---|
| API integration | Route → service → repository → DB through `TestClient` (existing style) | SQLite (fast) + PostgreSQL (marker) |
| PostgreSQL behaviour (T-802) | FTS ranking; GIN index use; pgvector dense query **inside eligibility filter**; HNSW + `iterative_scan`; `SKIP LOCKED` with 2 concurrent workers; rate-limit upsert atomicity under concurrency; CHECK/UNIQUE constraints; cascade on account delete | PostgreSQL 16 + pgvector |
| Worker integration | Enqueue via API → worker process handles → poll returns completed; crash simulation (kill mid-job) → reaper → completion | PostgreSQL |
| Provider adapters | `httpx.MockTransport` returning success, malformed JSON, schema-invalid JSON, 429, 500, timeout. Asserts fallback and `mode` | Any |
| Frontend ↔ API contract | `npm run gen:api` diff must be empty in CI; Zod schemas parse recorded API fixtures | CI |

## 5. API testing
For every endpoint in SYSTEM_DESIGN §5:
- **Happy path:** status, body schema (validate against the OpenAPI response model), headers (`ETag`, `X-Total-Count`, `Retry-After`, `X-Request-ID`).
- **Auth matrix:** no cookie → 401; mutation without CSRF → 403 (existing wiring tests + per-route spot checks).
- **Ownership:** user B with user A's IDs → 404 (T-801 generates the cases from the route table).
- **Validation:** boundary values (min/max lengths, ranges, list sizes) → 422 with `details[].loc` and **no echoed values**.
- **Error envelope:** every error has `error.code` from SYSTEM_DESIGN §1.2, plus `request_id` and `mode`.
- **OpenAPI snapshot:** `openapi.json` stored and diffed. Intended changes update the snapshot in the same PR (T-808). Assert that no operation has a `limit` query parameter except paginated list endpoints (D-01 guard).

## 6. Database testing
1. **Migrations:** `alembic upgrade head` → `alembic downgrade base` → `upgrade head` on empty PostgreSQL 16 for every PR touching `alembic/` or `models/`.
2. **Drift:** `alembic check` (or `compare_metadata` assertion) must report zero diffs. Today there are 5 (PROJECT_ANALYSIS §7); fixed in T-203.
3. **Data migrations:** `0006` re-embed and `0005` misconception seed are tested on a fixture DB with pre-existing rows (upgrade from `0004` with data).
4. **Constraints:** attempt invalid rows (negative page, `end_ts < start_ts`, bad `source`) → `IntegrityError`.
5. **Cascades:** delete user → zero rows in every owned table (enumerated from metadata so new tables are covered automatically).
6. **Performance smoke:** seeded 10k chunks per user; retrieval query plan uses the HNSW and GIN indexes (`EXPLAIN` assertions in T-1001).

## 7. Authentication and authorization testing
| Case | Expected |
|---|---|
| Register → me → logout → me | 201 → 200 → 200 → 401 (existing) |
| Replay the pre-logout cookie | 401 (jti revoked) |
| Password change in browser A; request from browser B | B → 401; A continues with re-issued cookie |
| Token signed with another key / `alg:none` / tampered `sub` | 401 |
| Token past `exp`; token past absolute cap with fresh `exp` | 401 |
| Token in final half of lifetime | 200 + `Set-Cookie` renewal |
| Deleted user's token | 401 |
| Cookie flags | `HttpOnly` (session), `SameSite=Lax`, `Secure` when `COOKIE_SECURE=true`, `Path=/` |
| CSRF: missing, mismatched, cookie-only, header-only | 403 `csrf_failed` |
| Cross-account access on every path-ID route (notes, revisions, jobs, folders, tags, resources, chunks, tutor sessions, runs, predictions, interviews) | 404 |
| Shared catalog reads without session | 401 |
| Frontend: unauthenticated visit to a protected route | Redirect to `/login?next=…`; after login returns |
| Frontend: user switch on the same browser | Previous user's drafts invisible and never synced (D-03 regression) |

## 8. Input validation and negative test cases
| Area | Negative cases |
|---|---|
| Auth | Invalid email; password 9 and 129 characters; Unicode passwords (accepted); JSON with extra fields (ignored) |
| Notes | Title "" and 241 characters; content 200,001; 51 tag IDs; foreign folder or tag IDs (404); `If-Match` `W/"x"`, `"0"`, `"abc"` (400); `If-Match` ≠ `base_version` (400); missing both (428); stale (409) |
| Uploads | Wrong extension/MIME pair; `.pdf` with `text/plain`; empty file; max+1 bytes; non-UTF-8 text; malformed PDF; `../../etc/passwd` filename → sanitised; null bytes in filename; 0-length after extraction |
| Transcripts | Missing `start`/`end`; `end < start`; negative, NaN or boolean timestamps; VTT without cues |
| Retrieval | `query` "" and 1001 characters; `top_k` 0 and 31; negative `allowed_max_seconds` |
| Code Lab | 101 ops; 51 values; `insert` without value; position out of range; delete on empty; string value > 200 characters; unknown op; event cap 500 reached → error event |
| Predictions | `seq` out of range; duplicate (run, seq) → 409; foreign run → 404; client-sent `is_correct` ignored (field rejected) |
| Learning | Unknown concept (404); assessment of another concept (422); `kind` prediction or interview on public endpoint (422 after T-603) |
| Interview | Out-of-order index (409); answer after completion (409); 21st question index (422) |
| Diagrams | 31 nodes; 61 edges; edge to missing node; label not in note; ID with spaces |
| Provider outputs | Non-JSON; schema-invalid JSON; unknown concept IDs; uncited claims; quote not in chunk; output dropping a mask token |

## 9. Security testing (checklist; Phase 3 DoD)
| ID | Test | Tool | Requirement |
|---|---|---|---|
| SEC-T01 | Rate-limit bypass attempts: `?limit=`, header spoofing (`X-Forwarded-For` from an untrusted source), parallel bursts across 2 API instances | pytest + PG; k6 burst | SR-005, D-01 |
| SEC-T02 | Credential stuffing: 11 logins/min per IP → 429; 6/min per email from different IPs → 429 | pytest | SR-005 |
| SEC-T03 | Token forgery, alg confusion, replay after logout, password change revocation | pytest | SR-002 |
| SEC-T04 | CSRF matrix on every mutation (generated from routes) | pytest | SR-004 |
| SEC-T05 | Response headers: CSP, nosniff, Referrer-Policy, frame-ancestors (API + web), HSTS (prod proxy) | pytest + Playwright | SR-009 |
| SEC-T06 | CORS: disallowed origin gets no ACAO; credentials only for allow-listed origins; prod rejects `*` | pytest | SR-008 |
| SEC-T07 | Upload abuse: oversize streaming (memory bounded), polyglot PDF, zip-bomb-like PDF page counts (page cap), path traversal names | pytest | SR-006 |
| SEC-T08 | Prompt injection corpus in resources (ignore instructions, reveal secrets, fake citations, JSON-breaking quotes) against demo and fake-live generators | pytest | SR-012 |
| SEC-T09 | XSS: note/resource/diagram labels containing `<script>`, `"><img onerror>`, Mermaid directives (`%%{init}`, `click`) → escaped or rejected; rendered SVG contains no script | pytest + Vitest | SR-009 |
| SEC-T10 | SQL injection probes in `q`, `query`, IDs, filenames → treated as data (no errors, no extra rows) | pytest | SR-007 |
| SEC-T11 | Error responses contain no stack traces, SQL, paths or input values | pytest | SR-010 |
| SEC-T12 | Logs contain no bodies, query strings, cookies or note text (caplog with canary strings) | pytest | NFR-006 |
| SEC-T13 | Images: no `.env`, run as non-root, no dev dependencies | CI script + Trivy | SR-014, D-10 |
| SEC-T14 | Dependency CVEs: `pip-audit`, `npm audit --omit=dev` → no high/critical without an exception record | CI | SR-013 |
| SEC-T15 | Client storage: no tokens in `localStorage`; drafts namespaced; purged on sign-out | Vitest + Playwright | SR-011 |
| SEC-T16 | Camera/mic: no `getUserMedia` call before explicit action; indicator visible while active; no third-party requests from gestures | Playwright (permissions + request log) | BR-008, FR-051 |

## 10. Vulnerability assessment (current code → planned mitigation)

| Category | Finding in current code (evidence) | Risk | Mitigation (task) |
|---|---|---|---|
| **Improper authentication** | Logout does not revoke the JWT (`routes/auth.py`); no renewal; 30 min hard expiry; registration race → 500 | Medium | `jti` denylist + `ver` (T-301), renewal (T-302), 409 (T-107) |
| | `python-jose` is lightly maintained | Low | Pin; optional PyJWT (T-1109) |
| **Authorization weaknesses** | Owner filters are consistently applied (verified); prediction evidence **client-asserted** (`is_correct`, D-04), so learners can forge mastery | High (integrity) | Server-judged predictions; narrow evidence kinds (T-603); matrix test (T-801) |
| | Shared catalog readable by any user (by design) | — | Keep |
| **SQL injection** | All queries are SQLAlchemy expressions with bound parameters; `literal_column` only with constants; `plainto_tsquery` parameterised | Low | Keep; static check + probes (SEC-T10) |
| **Sensitive data exposure** | Request logs are content-safe (verified). Provider exception text (may include URL) stored in `job.error` and shown to users. Audio optionally retained in DB. Drafts readable by the next user on shared devices (D-03) | High (D-03) / Low | Per-user drafts (T-104); sanitised error messages (T-201, T-402); audio purge (T-403) |
| **Insecure environment variable handling** | No `.dockerignore` → `COPY . .` can bake `api/.env` or `app/.env*` into images (D-10). Compose omits provider/limit vars (D-09). `alembic.ini` contains a sample DB URL with password. Production validator rejects weak `SECRET_KEY`, insecure cookies and `*` CORS (good) | High (D-10) | `.dockerignore` (T-106); env passthrough (T-105); blank `alembic.ini` URL (T-203); validator for half-configured providers (T-309) |
| **Improper input validation** | Pydantic bounds broadly present (good). Multipart may be spooled before the bounded read. MIME is client-declared (no magic-byte check). Code-lab and diagram schemas strict | Medium | Streamed reads + proxy limits (T-308); PDF strict parsing kept; optional magic-byte sniffing for PDF (`%PDF-`) in T-308 |
| **Rate-limiting issues** | Client can raise limits via `?limit=` on 11 routes (D-01, verified). `/me` limited at 10/min (D-02). Process-local store; keyed by `request.client.host` with no trusted-proxy handling (all users share the proxy IP behind a proxy) | **Critical** | Policy factory (T-101), session routes exempt (T-102), PG store (T-307), trusted proxy (T-306) |
| **CORS misconfiguration** | Exact allow-list with credentials; production rejects `*` (verified). Missing `expose_headers` (`ETag` unreadable cross-origin in dev) | Low | Add `expose_headers` (T-305); same-origin in prod (ADR-07) |
| **Insecure API endpoints** | `/health` reports `mode` only (fine). No unauthenticated data endpoints. Debug docs (`/docs`, `/openapi.json`) publicly reachable in all environments | Low–Medium | Disable or protect `/docs` and `/openapi.json` when `ENVIRONMENT=production` (setting `EXPOSE_API_DOCS`, T-305) |
| **Missing security headers** | None set by API or web | Medium | T-305 |
| **Third-party runtime code** | MediaPipe WASM and model fetched from jsdelivr/googleapis at runtime | Medium (supply chain/privacy) | Self-host (T-310) |
| **XSS** | Only `dangerouslySetInnerHTML` is Mermaid SVG from server-escaped source with `securityLevel:"strict"` | Low | Keep; SEC-T09 regression |

No credentials or secrets were found in the checkout. `.env.example` holds placeholders only, and no `.env` file is present.

## 11. Performance testing
| Scenario (k6) | Load | Target (NFR-007, to be confirmed in OQ-08) |
|---|---|---|
| Notes CRUD mix (70% read, 30% write) | 200 VUs, 10 min | p95 ≤ 300 ms, error rate < 0.5% |
| Retrieval `/resources/search`, 10k chunks per user, demo embedder | 50 VUs | p95 ≤ 800 ms |
| Tutor message with fake LLM (fixed 1 s latency) | 50 VUs | p95 ≤ 2 s overhead above the LLM latency |
| Code Lab run (100 ops) | 100 VUs | p95 ≤ 200 ms |
| Auth burst (rate-limit correctness under 2 API replicas) | 500 req/s for 30 s | Allowed count within ±1 of the policy across replicas |
| Job throughput (refinement, fake LLM 2 s) | 500 queued, 2 workers | Drains in ≤ 9 min; zero duplicates |

Profiling: PostgreSQL `pg_stat_statements` + `EXPLAIN ANALYZE` (T-1001). Frontend: Lighthouse on dashboard/notes (LCP ≤ 2.5 s on a mid-tier profile) and a bundle analysis (T-1003).

## 12. End-to-end testing (Playwright smoke, T-803)
Runs against Docker Compose in CI (demo mode; fake-LLM mode via an env-selected test adapter):
1. **Auth:** register → dashboard shows the empty states → sign out → protected route redirects.
2. **Notes:** create note → autosave indicator → reload persists → offline (route abort) shows "saved on this device" → reconnect syncs.
3. **Conflict:** two browser contexts edit the same note → second gets the conflict dialog → "keep mine" succeeds.
4. **Refine:** demo refine → accept → polished tab shows text → revision history shows an `ai` entry.
5. **Resources and tutor:** upload transcript fixture → ask with a time bound → cited chip shows a timestamp ≤ bound → chunk detail opens.
6. **Code Lab:** run template → step/back → prediction mode → evidence recorded → dashboard lists the run.
7. **Brain:** WebGL disabled → 2D fallback and region list usable by keyboard; gestures with camera permission denied → message, controls still usable.
8. **Accessibility:** `@axe-core/playwright` on every page (no serious or critical issues).

## 13. Regression testing
- **Every defect** D-01…D-20 has a named regression test (REQUIREMENTS_TRACEABILITY §5).
- **Golden traces:** existing linked-list traces stay byte-identical; Stack/Queue get their own golden files.
- **Contract snapshot:** OpenAPI diff plus a generated-types diff in CI.
- **Visual (optional):** Playwright screenshots of dashboard, notes and code lab at 375/1280 px, reviewed on change.
- **Full suite on every PR;** e2e and PostgreSQL suites are required on `main` merges.

## 14. CI quality gates (target pipeline)
| Stage | Command(s) | Gate |
|---|---|---|
| Lint | `npm run lint`; `ruff` (optional, add with T-709 if the team agrees) | 0 errors |
| Format | `prettier --check` (T-709) | clean |
| Typecheck | `npm run typecheck` (typegen + tsc) | 0 errors |
| Unit | `pytest -m "not pg"`; `npm test` | 100% pass |
| PostgreSQL | `alembic upgrade head && alembic downgrade base && alembic upgrade head`; `alembic check`; `pytest -m pg` | pass; zero drift |
| Contract | regenerate OpenAPI types; `git diff --exit-code` | no diff |
| Coverage | `pytest --cov=app/services --cov=app/repositories --cov-fail-under=80` | ≥ 80% |
| Build | `next build`; Docker images | success |
| E2E | Playwright smoke on Compose | pass |
| Security | `pip-audit`, `npm audit --omit=dev`, Trivy (HIGH/CRITICAL) | none unresolved |
