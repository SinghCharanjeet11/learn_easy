# LearnEasy — Task Tracker

| | |
|---|---|
| Document | TASK_TRACKER.md (Phase 5 deliverable) |
| Last updated | 2026-11-03 |
| Phases | See [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md). Requirement IDs are in [REQUIREMENTS.md](REQUIREMENTS.md); feature IDs in [FEATURE_BREAKDOWN.md](FEATURE_BREAKDOWN.md); defect IDs (D-xx) in [PROJECT_ANALYSIS.md §10.4](PROJECT_ANALYSIS.md) |

**Status legend** (as requested; "In Progress" is flagged with 🔄 so it is distinguishable from Not Started):

| Marker | Status |
|---|---|
| `- [ ]` | Not Started |
| `- [ ] 🔄` | In Progress |
| `- [x]` | Completed |
| `- [!]` | Blocked (reason given) |

**Size:**

| Size | Effort |
|---|---|
| S | ≤ 0.5 day |
| M | 1–2 days |
| L | 3–5 days |

Estimates assume one developer familiar with the stack.

**Progress summary**

| Phase | Tasks | Done | Blocked |
|---|---|---|---|
| A: Analysis & design (this exercise) | 9 | 9 | 0 |
| P0: Prerequisites | 9 | 0 | 1 |
| P1: Critical defects + foundations | 12 | 0 | 0 |
| P2: Backend & DB consistency | 14 | 0 | 0 |
| P3: Auth & security | 10 | 0 | 2 |
| P4: Durable jobs | 4 | 0 | 0 |
| P5: RAG & tutor | 10 | 0 | 0 |
| P6: Learning loop & labs | 8 | 0 | 0 |
| P7: Frontend completion | 12 | 0 | 0 |
| P8: Cross-cutting QA | 8 | 0 | 0 |
| P9: Deployment | 6 | 0 | 0 |
| P10: Performance | 3 | 0 | 0 |
| P11: Optional | 9 | 0 | 0 |
| **Total** | **114** | **9** | **3** |

---

## Phase A: Analysis and design (completed 2026-11-03)
- [x] **A-01** Full repository analysis → PROJECT_ANALYSIS.md · Refs: Phase 1 brief
- [x] **A-02** Backend test run (38 passed) and defect probes (9 confirmed) · Refs: PROJECT_ANALYSIS §14
- [x] **A-03** Frontend verification (install, lint ✓, typecheck ✓ after typegen, Vitest 16/17, build ✓) · Refs: REVIEW §2
- [x] **A-04** Requirements, feature breakdown and traceability · Refs: REQUIREMENTS.md, FEATURE_BREAKDOWN.md, REQUIREMENTS_TRACEABILITY.md
- [x] **A-05** Architecture and 15 Mermaid diagrams (parser-validated) · Refs: ARCHITECTURE.md, ARCHITECTURE_DIAGRAMS.md
- [x] **A-06** System design and API specifications · Refs: SYSTEM_DESIGN.md
- [x] **A-07** Roadmap and task tracker · Refs: this file
- [x] **A-08** Testing and security strategy · Refs: TESTING_STRATEGY.md
- [x] **A-09** Final review and open questions · Refs: REVIEW_AND_OPEN_QUESTIONS.md

## Phase 0: Prerequisites, decisions and hygiene
- [!] **T-001** Obtain `docs/PRD.pdf`; re-baseline requirements against it · Refs: A-01, OQ-01 · S · **Blocked: PRD not in the checkout; needs the owner**
- [ ] **T-002** Tag baseline commit `c7a33b4` as `baseline-2026-11-03`; agree branch strategy and protection on GitHub; add `.gitattributes` (line endings) · Refs: F-23 · S
- [ ] **T-003** Record answers to OQ-01…OQ-14 in `docs/decisions.md` · Refs: all · S · Depends: user review
- [ ] **T-004** Pin toolchain: `.nvmrc` (22), `engines`, Python 3.11 note · Refs: NFR-019 · S
- [ ] **T-005** `typecheck` script runs `next typegen` before `tsc --noEmit` (verify the command in Next 16 docs) · Refs: NFR-019 · S
- [ ] **T-006** `drafts.test.ts` injects an in-memory `Storage` (fails on Node 24 today) · Refs: NFR-019 · S
- [ ] **T-007** Delete the stray empty file `app/src/app/l` · Refs: D-17 · S
- [ ] **T-008** Correct doc inaccuracies (tutor module claim, code-lab example, Compose env claim, test counts, eligibility "private" wording, `agents.md` paths) · Refs: PROJECT_ANALYSIS §11.7 · S
- [ ] **T-009** Baseline CI: pytest, lint, typecheck, Vitest, build · Refs: NFR-012, F-23 · M · Depends: T-002, OQ-11

## Phase 1: Critical defects and integration foundations
- [ ] **T-101** `rate_limit(policy)` dependency factory; remove client `limit` param; OpenAPI regression test; regenerate types. Update `test_code_lab.py::test_endpoint_requires_auth_and_returns_demo_events` (asserts a 429 on the 11th run) to read the `lab` policy limit; keep `MemoryStore.clear()` for the conftest reset · Refs: D-01, NFR-003, SR-005, F-04 · M
- [ ] **T-102** Credential policy only on register/login; no limiter on `/me` and `/logout`; per-email bucket on login · Refs: D-02, FR-004, SR-005 · S · Depends: T-101
- [ ] **T-103** `Retry-After` header on 429; `rate_limited` code · Refs: ER-002 · S · Depends: T-101
- [ ] **T-104** Per-user draft namespace, legacy v1 recovery dialog, purge on sign-out · Refs: D-03, FR-016, SR-011, ADR-10 · M · Depends: T-112
- [ ] **T-105** Compose passes every setting; `.env.example` in sync · Refs: D-09, IR-001…003 · S
- [ ] **T-106** `.dockerignore` for `api/` and `app/` · Refs: D-10, NFR-004 · S
- [ ] **T-107** Registration `IntegrityError` → 409 `duplicate` · Refs: D-12, FR-009 · S
- [ ] **T-108** Recommendations from current state only; latest weak evidence · Refs: D-05, FR-054 · S
- [ ] **T-109** Quiz scoring uses assessment `expected_keywords` · Refs: D-06, FR-055 · S
- [ ] **T-110** `core/modes.py`; dynamic `mode` in envelope and responses · Refs: D-11, ER-003, BR-007 · M
- [ ] **T-111** `lib/http.ts` shared client (CSRF, ApiError, 401/429); migrate 5 feature clients; delete duplicates · Refs: FR-064, ADR-06, F-20 · M
- [ ] **T-112** Session hydration, `RequireAuth`, shell user menu and sign-out on every page · Refs: FR-008, F-20 · M · Depends: T-111

## Phase 2: Backend completion and database consistency
- [ ] **T-201** `core/errors.py` domain exceptions and central mapping; stable codes · Refs: ER-001/002/004, ADR-05 · M
- [ ] **T-202** Move inline ORM logic out of `routes/notes.py` and `routes/resources.py` · Refs: NFR-011 · M · Depends: T-201
- [ ] **T-203** Migration `0005_integrity_security` (SYSTEM_DESIGN §3.1) incl. drift fixes · Refs: DR-005/007/008, NFR-015 · M
- [ ] **T-204** Revision semantics: metadata-only → no revision; raw/ai/user sources · Refs: D-07, FR-012, DR-002 · M · Depends: T-203
- [ ] **T-205** Remove `polished_content` from create/patch; `PUT /notes/{id}/polished`; `POST …/refinements/{job}/accept`; client update · Refs: D-08, FR-019, FR-027 · M · Depends: T-204, T-111
- [ ] **T-206** `POST /notes/{id}/revisions/{version}/restore` · Refs: FR-013 · S · Depends: T-204
- [ ] **T-207** Pagination (`limit/offset`, `X-Total-Count`) for notes, resources, revisions, interviews · Refs: FR-018 · M
- [ ] **T-208** `repositories/learning.py`; single-query learning home · Refs: NFR-007, F-17 · M
- [ ] **T-209** `GET /learning/interviews`, `GET /learning/interviews/{id}`, `domains` on start; domain-scoped concepts · Refs: FR-056, FR-058, FR-060, D-13 · M · Depends: T-203
- [ ] **T-210** Misconceptions served from table · Refs: FR-057, DR-006 · S · Depends: T-203
- [ ] **T-211** `GET /health/ready` (DB ping) · Refs: NFR-009 · S
- [ ] **T-212** `alembic check` (or `compare_metadata`) test guard · Refs: NFR-015 · S · Depends: T-203
- [ ] **T-213** Refinement masking apostrophe fix + tests · Refs: D-20, FR-026 · S
- [ ] **T-214** Split `note_ai.py` and `learning.py` into cohesive services (≤ 400 lines) · Refs: NFR-011, C-07 · M · Depends: T-201

## Phase 3: Authentication and security completion
- [ ] **T-301** JWT `ver` + `jti`; `revoked_tokens`; logout (this session) and logout-all · Refs: FR-003, SR-002, ADR-04 · M · Depends: T-203
- [ ] **T-302** Sliding renewal + absolute session cap · Refs: FR-005 · M · Depends: T-301
- [!] **T-303** `POST /auth/password` (revokes other sessions) + settings UI · Refs: FR-006, F-24 · M · **Blocked: awaiting OQ-03 scope decision**
- [!] **T-304** `DELETE /auth/account` (cascade) + settings UI · Refs: FR-007, F-24 · M · **Blocked: awaiting OQ-03 scope decision**
- [ ] **T-305** Security headers (API middleware), web CSP (Next 16-verified or proxy), CORS `expose_headers`, `EXPOSE_API_DOCS=false` hides `/docs` and `/openapi.json` in production · Refs: NFR-005, SR-008/009 · M
- [ ] **T-306** Trusted-proxy client IP (uvicorn `--proxy-headers --forwarded-allow-ips`) · Refs: SR-005 · S
- [ ] **T-307** PostgreSQL rate-limit store (multi-instance), purge job hook · Refs: NFR-003/008, ADR-02 · M · Depends: T-101, T-203
- [ ] **T-308** Streamed upload size enforcement; PDF magic-byte check (`%PDF-`); proxy body limits documented · Refs: SR-006 · S
- [ ] **T-309** Prompt hardening (system/data separation, JSON data fields) in all LLM adapters via `services/providers/llm.py` · Refs: SR-012, IR-002 · M
- [ ] **T-310** Self-host MediaPipe WASM and model under `app/public/vendor/mediapipe/` · Refs: FR-051, IR-005 · S

## Phase 4: Durable background jobs
- [ ] **T-401** Worker process: claim (`SKIP LOCKED`), lease, retry/backoff, graceful shutdown · Refs: FR-065, ADR-02 · L · Depends: T-203
- [ ] **T-402** Port transcription (audio kept until terminal state) and refinement; remove `BackgroundTasks` · Refs: FR-021/024/025 · M · Depends: T-401
- [ ] **T-403** Reaper and retention purge (tokens, buckets, audio, jobs) · Refs: FR-024, DR-009 · M · Depends: T-401
- [ ] **T-404** Compose `worker` service; JSON job logs · Refs: NFR-013, F-22 · S · Depends: T-401

## Phase 5: RAG production readiness and tutor
- [ ] **T-501** Migration `0006_pgvector` (extension, vector(1536), `embedding_model`, HNSW, resource `status`, `resource_index_jobs`, demo re-embed) · Refs: FR-035, DR-004, ADR-03 · M · Depends: T-203
- [ ] **T-502** `EmbeddingClient`/`OpenAICompatibleEmbedder`; settings; dimension checks · Refs: FR-035, IR-003 · M
- [ ] **T-503** Dense retrieval in SQL inside the eligibility filter; SQLite fallback for unit tests · Refs: FR-036/037, BR-005 · M · Depends: T-501
- [ ] **T-504** Fill `modules/tutor/*`; `LLMGroundedGenerator`; live verifier policy; demo fallback · Refs: FR-038/039, BR-012 · L · Depends: T-309
- [ ] **T-505** `mode` demo|live across RAG schemas · Refs: BR-007 · S · Depends: T-110
- [ ] **T-506** Migration `0008_tutor_sessions`; repository; `/tutor/*` routes · Refs: FR-041 · M · Depends: T-504
- [ ] **T-507** Tutor UI: sessions list, thread, structured context (Brain/Code Lab) · Refs: FR-040/041/047 · M · Depends: T-506, T-111
- [ ] **T-508** Chunk endpoints with eligibility; `/resources/[id]` page; citation deep links · Refs: FR-033, BR-005 · M
- [ ] **T-509** Paste-text resource UI · Refs: FR-032 · S
- [ ] **T-510** `POST /resources/reindex` + worker index handler; async indexing for large uploads · Refs: FR-035 · M · Depends: T-401, T-501

## Phase 6: Learning loop completion
- [ ] **T-601** Migration `0007_code_lab_runs` + stack/queue concept seeds · Refs: FR-045/046 · S · Depends: T-203
- [ ] **T-602** Persist runs; `run_id` in response; `GET /code-lab/runs[/{id}]` · Refs: FR-045 · M · Depends: T-601
- [ ] **T-603** `POST /code-lab/runs/{id}/predictions` (server-judged); remove `is_correct`; op → concept mapping; prediction select UI · Refs: D-04, D-15, FR-044, BR-013 · M · Depends: T-602
- [ ] **T-604** Stack module (backend DSL + golden tests; Zod, replay, renderer) · Refs: FR-046 · L · Depends: T-602
- [ ] **T-605** Queue module (same) · Refs: FR-046 · L · Depends: T-602
- [ ] **T-606** `GET /code-lab/modules`; registry-driven module list · Refs: FR-063 · S · Depends: T-604/605
- [ ] **T-607** `POST /learning/spatial-answers`; Brain quiz uses it · Refs: D-14, FR-049 · S
- [ ] **T-608** Dashboard shows tutor sessions and lab runs · Refs: FR-062 · S · Depends: T-506, T-602

## Phase 7: Frontend completion and UX
- [ ] **T-701** Refactor `notes-workspace.tsx` into hooks/components (no behaviour change) · Refs: NFR-011 · M · Depends: T-205
- [ ] **T-702** Conflict-resolution dialog on 409 · Refs: FR-017 · M · Depends: T-701
- [ ] **T-703** Revision history, compare and restore UI · Refs: FR-013 · M · Depends: T-206, T-701
- [ ] **T-704** Folder and tag rename/delete UI · Refs: FR-014 · S · Depends: T-701
- [ ] **T-705** `/labs` index page; remove stale `[area]` placeholders · Refs: D-16, FR-063 · S · Depends: T-606
- [ ] **T-706** Interview list and resume UI · Refs: FR-060 · S · Depends: T-209
- [ ] **T-707** lucide-react icons (replace glyph icons; keep text labels) · Refs: C-01, NFR-018 · S
- [ ] **T-708** Framer Motion transitions honouring reduced motion · Refs: C-01, NFR-018 · M
- [ ] **T-709** Prettier config + CI format check · Refs: C-01 · S
- [ ] **T-710** Error and 429 UX with request reference · Refs: ER-005 · S · Depends: T-111
- [ ] **T-711** "Sent to AI provider" disclosure labels when live · Refs: IR-006 · S · Depends: T-110
- [ ] **T-712** Responsive/keyboard pass for every page (≥ 320 px); raise `.nav-index` colour (#66809a measures 4.47:1 on the sidebar, below 4.5:1) · Refs: NFR-010/014 · M

## Phase 8: Cross-cutting testing and QA
- [ ] **T-801** Authorization matrix test (every route with a path ID, two users) · Refs: NFR-001 · M
- [ ] **T-802** PostgreSQL integration suite (migrations up/down, FTS, pgvector filter, SKIP LOCKED, rate-limit store) · Refs: NFR-015 · L
- [ ] **T-803** Playwright smoke (auth, notes, conflict, tutor, lab, brain fallback, gestures-denied) on Chromium + WebKit · Refs: NFR-014 · L
- [ ] **T-804** Accessibility: axe in component and e2e tests; manual NVDA/VoiceOver pass recorded · Refs: NFR-010 · M
- [ ] **T-805** Security suite (headers, cookies, CSRF, RL bypass, uploads, injection, token replay) · Refs: SR-001…014 · M
- [ ] **T-806** k6 load tests for NFR-007 scenarios · Refs: NFR-007 · M
- [ ] **T-807** Coverage reporting and thresholds (backend ≥ 80% services/repositories) · Refs: NFR-012 · S
- [ ] **T-808** Regression: golden traces, OpenAPI snapshot diff, generated-types check · Refs: C-02 · S

## Phase 9: Deployment readiness
- [ ] **T-901** Multi-stage non-root images; Next standalone output (verify for 16.4); split `requirements-dev.txt` so pytest is not in the runtime image · Refs: SR-014, NFR-017 · M
- [ ] **T-902** `docker-compose.prod.yml` (Caddy, api ×2, worker, web, pgvector PG, one-off migrate) · Refs: NFR-017, D-19 · M · Depends: OQ-07
- [ ] **T-903** Full CI (PG service, e2e, `pip-audit`, `npm audit`, Trivy, build) · Refs: SR-013 · M · Depends: T-009
- [ ] **T-904** Backups, PITR and restore drill · Refs: DR-010 · M · Depends: OQ-10
- [ ] **T-905** Deployment runbook; reconcile README/docs.md/task.md with verified state · Refs: AG#13 · S
- [ ] **T-906** Dependency and image audit remediation · Refs: SR-013 · S

## Phase 10: Performance optimisation
- [ ] **T-1001** `EXPLAIN ANALYZE` and index tuning (retrieval, notes search, learning home) · Refs: NFR-007 · M
- [ ] **T-1002** Optional aggregate `GET /dashboard` · Refs: NFR-007 · S
- [ ] **T-1003** Frontend bundle analysis and lazy-load verification · Refs: NFR-007 · S

## Phase 11: Optional enhancements (post-v1.0)
- [ ] **T-1101** Binary search tree lab · Refs: FR-046 (C) · L
- [ ] **T-1102** Graph BFS/DFS lab · Refs: FR-046 (C) · L
- [ ] **T-1103** Sorting algorithms lab · Refs: FR-046 (C) · L
- [ ] **T-1104** Persist diagrams with notes · Refs: FR-030 · S
- [ ] **T-1105** Resource dedupe by `content_hash` · Refs: FR-034 · S
- [ ] **T-1106** Licensed anatomical GLB with attribution · Refs: FR-052 · M
- [ ] **T-1107** Live reranker adapter · Refs: FR-037 · M
- [ ] **T-1108** Email password reset (needs an email provider) · Refs: OQ-05 · M
- [ ] **T-1109** python-jose → PyJWT migration · Refs: tech debt · S
