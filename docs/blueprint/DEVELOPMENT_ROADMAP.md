# LearnEasy — Development Roadmap

| | |
|---|---|
| Document | DEVELOPMENT_ROADMAP.md (Phase 5 deliverable) |
| Date | 2026-11-03 |
| Task list | [TASK_TRACKER.md](TASK_TRACKER.md); every `T-xxx` here is defined there with status and references |
| Design | [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) · [ARCHITECTURE.md](ARCHITECTURE.md) |
| Tests | [TESTING_STRATEGY.md](TESTING_STRATEGY.md) |

## Ordering rationale

The requested priority order:
1. Critical missing functionality
2. Backend completion
3. Database consistency
4. API completeness
5. Authentication and security
6. Integration
7. Testing
8. Deployment
9. Performance
10. Optional enhancements

That order is followed with **two deliberate adjustments**:

1. **Exploitable defects come first** (Phase 1). The rate-limit bypass (D-01), the shared-device draft leak (D-03), self-asserted mastery (D-04) and secret-leaking images (D-10) undermine every later feature, and each takes about a day to fix.
2. **The shared frontend HTTP client and the auth guard are in Phase 1**, not "integration". Phases 2–6 change several API contracts. With one client, each change touches one file instead of five duplicated ones.

Testing is **continuous**: every task's Definition of Done includes its own tests (per `agents.md`). Phase 8 adds the cross-cutting suites (authorization matrix, PostgreSQL integration, end-to-end, accessibility, security, performance).

### Global Definition of Done (applies to every task)

`agents.md` DoD plus this blueprint:
- [ ] Lint, typecheck (with `next typegen`), unit tests and build pass **for touched packages**, run locally and in CI.
- [ ] New behaviour has tests; regression tests for fixed defects.
- [ ] API contract changes: `npm run gen:api` re-run; `api.gen.ts` committed; client updated.
- [ ] Migrations: upgrade **and** downgrade verified on PostgreSQL 16; `alembic check` clean.
- [ ] Files ≤ ~400 lines; routes thin; no duplicate implementations.
- [ ] `task.md`, `README.md` and `docs.md` updated to **verified** behaviour only; TASK_TRACKER status updated.
- [ ] Summary records what changed, which commands ran with their outcomes, and what is left.

---

## Phase 0: Prerequisites, decisions and repository hygiene
- **Objective:** Unblock implementation and make results reproducible.
- **Features:** F-23 (partial).
- **Tasks:** T-001 … T-009.
- **Files affected:** `.nvmrc`, `app/package.json` (engines, typecheck script), `app/src/features/notes/drafts.test.ts`, `app/src/app/l` (delete), `docs.md`, `README.md`, `task.md`, `agents.md` (paths), `docs/decisions.md`, `.github/workflows/ci.yml`.
- **Dependencies:** User answers to REVIEW_AND_OPEN_QUESTIONS (OQ-01…OQ-14). A git remote for CI (OQ-11).
- **Implementation steps:**
  1. Tag the current baseline commit `c7a33b4` as `baseline-2026-11-03`. Agree a branch strategy (e.g. protected `main` for releases, `developing` for integration, short-lived feature branches). Commit this blueprint on a docs branch.
  2. Record answers to the open questions in `docs/decisions.md`. Obtain the PRD if possible (T-001), and re-baseline REQUIREMENTS if it differs.
  3. Pin Node 22 LTS (`.nvmrc`, `engines`) and Python 3.11.
  4. Change `typecheck` to run `next typegen` then `tsc --noEmit` (verify the command in `node_modules/next/dist/docs/`).
  5. Make `drafts.test.ts` inject an in-memory `Storage` (the functions already accept one).
  6. Delete the stray `app/src/app/l`.
  7. Correct the documentation inaccuracies listed in PROJECT_ANALYSIS §11.7.
  8. Add baseline CI: backend `pytest`; frontend lint, typecheck, test and build.
- **Expected deliverables:** Git history; green baseline CI; corrected docs; decisions log.
- **Testing requirements:** CI green on a clean runner (proves NFR-019).
- **Definition of Done:** A fresh clone passes `make test lint typecheck build` on Node 22 and Python 3.11.

## Phase 1: Critical defects and integration foundations
- **Objective:** Close exploitable defects and put the frontend foundation in place for all later contract changes.
- **Features:** F-04, F-06 (drafts), F-17 (scoring), F-20, F-23 (images/compose), F-02 (race).
- **Tasks:** T-101 … T-112.
- **Files affected:**
  - Backend: `api/app/core/rate_limit.py` → `api/app/api/rate_limit.py`; all routes using it; `api/app/routes/auth.py`; `api/app/services/auth.py`, `learning.py`; `api/app/core/exception.py`, `core/modes.py` (new).
  - Containers: `docker-compose.yml`, `.env.example`, `api/.dockerignore`, `app/.dockerignore`.
  - Frontend: `app/src/lib/http.ts` (new), `lib/session.ts` (new), `features/*/api.ts`, `features/notes/drafts.ts`, `notes-workspace.tsx`, `components/layout/app-shell.tsx`, `components/dashboard/dashboard.tsx`, `src/types/api.gen.ts`.
- **Dependencies:** Phase 0.
- **Implementation steps:**
  1. **T-101:** Replace `check_route_rate_limit` with a `rate_limit(policy)` factory (no client parameters). Add a regression test that no OpenAPI operation exposes `limit`. Regenerate types.
  2. **T-102/T-103:** Credential policy only on register/login; remove the limiter from `/me` and `/logout`; add `Retry-After`.
  3. **T-104:** Per-user draft namespace; legacy v1 recovery dialog; purge on sign-out (SYSTEM_DESIGN §4.3).
  4. **T-105/T-106:** Pass every setting through Compose; sync `.env.example`; add `.dockerignore` files.
  5. **T-107:** `IntegrityError` → 409.
  6. **T-108/T-109:** Recommendation and quiz-scoring fixes.
  7. **T-110:** Dynamic `mode` via `core/modes.py`.
  8. **T-111:** `lib/http.ts`; migrate all five feature clients; delete the duplicates.
  9. **T-112:** Session hydration, `RequireAuth`, shell user menu and sign-out; remove dashboard-only sign-out.
- **Expected deliverables:** Probe tests D-01, D-02, D-03, D-05, D-06 and D-11 converted into permanent regression tests that pass (the expected behaviour inverted); images free of `.env`.
- **Testing requirements:** Unit tests per fix. A Vitest test for draft isolation (two users, one storage). Image content check (`docker run … ls -a`). Dashboard and auth-guard component tests.
- **Definition of Done:** Global DoD; no D-01/D-02/D-03/D-05/D-06/D-09/D-10/D-11/D-12 behaviour remains.

## Phase 2: Backend completion and database consistency
- **Objective:** Clean layering, a consistent schema, and complete note semantics.
- **Features:** F-01, F-06, F-08 (masking), F-17, F-18.
- **Tasks:** T-201 … T-214.
- **Files affected:**
  - Core: `core/errors.py` (new), `core/exception.py`.
  - Notes: `routes/notes.py`, `routes/resources.py`, `services/notes.py`, `services/revisions.py` (new); `services/note_ai.py` split into `transcription.py` and `refinement.py`.
  - Learning: `services/learning.py` split into `assessment.py`, `recommendations.py` and `interview.py`; `repositories/learning.py`, `repositories/jobs.py` (new).
  - Data: `models/*`, `alembic/versions/0005_integrity_security.py`, `schemas/notes.py`, `schemas/learning.py`.
  - Frontend: `features/notes/*`, `features/interview/*`.
- **Dependencies:** Phase 1 (shared client).
- **Implementation steps:**
  1. **T-201:** Domain exceptions and stable codes; convert services one module at a time.
  2. **T-202:** Move inline ORM work out of routes.
  3. **T-203:** Migration `0005` (SYSTEM_DESIGN §3.1), including drift fixes; add `alembic check` to tests (T-212).
  4. **T-204/T-205/T-206:** Revision semantics, polished-content endpoints and accept flow, restore endpoint; update the client (accept and polished edits use the new endpoints).
  5. **T-207:** Pagination with `X-Total-Count`.
  6. **T-208/T-210:** Learning repository (single query); misconceptions from the table.
  7. **T-209:** Interview list/get and domains.
  8. **T-211:** Readiness endpoint.
  9. **T-213:** Masking fix.
  10. **T-214:** Keep every touched file ≤ ~400 lines.
- **Expected deliverables:** Migration `0005`; new endpoints per SYSTEM_DESIGN §5.2/§5.6; updated generated types.
- **Testing requirements:** Service unit tests without HTTP. Migration up/down on PostgreSQL. Revision semantics tests (AC-NOTES 1, 2, 5). Learning-home query-count test. Interview resume test.
- **Definition of Done:** Global DoD, plus `alembic check` reports zero drift and no service imports `fastapi`.

## Phase 3: Authentication and security completion
- **Objective:** Full session lifecycle and defence-in-depth.
- **Features:** F-02, F-03, F-04, F-24, F-16 (assets).
- **Tasks:** T-301 … T-310.
- **Files affected:** `core/security.py`, `api/deps.py`, `routes/auth.py`, `services/auth.py`, `core/headers.py` (new), `api/rate_limit.py` (PG store), `models/rate_limit.py`, `models/user.py`, upload routes, `services/providers/llm.py` (prompt structure), `app/next.config.ts` or proxy configuration (CSP), `app/public/vendor/mediapipe/*`, `features/subject-lab/gesture-controls.tsx`, `app/src/app/settings/page.tsx` (new).
- **Dependencies:** Phase 2 (`0005` tables: `token_version`, `revoked_tokens`, `rate_limit_buckets`).
- **Implementation steps:**
  1. **T-301:** `ver` + `jti` claims; revocation checks; logout and logout-all.
  2. **T-302:** Sliding renewal with absolute cap.
  3. **T-303/T-304:** Password change and account deletion (if OQ-03 confirms) and a settings page.
  4. **T-305:** Security headers on the API. Web CSP via the Next config or proxy, verified against Next 16 behaviour; nonce or hash approach if inline scripts are required.
  5. **T-306:** Trusted-proxy configuration (uvicorn `--proxy-headers --forwarded-allow-ips`).
  6. **T-307:** PostgreSQL rate-limit store.
  7. **T-308:** Streamed upload reads plus proxy body limits.
  8. **T-309:** Prompt hardening across adapters (system/data separation).
  9. **T-310:** Self-host MediaPipe assets.
- **Expected deliverables:** AC-AUTH 1–6 passing; header test passing; gestures working without third-party requests.
- **Testing requirements:** Token replay after logout. Password-change revocation. Renewal timing (freezegun or an injected clock). Two-instance rate-limit test against PG. CSP smoke in Playwright (no console CSP violations).
- **Definition of Done:** Global DoD, plus the SR-001…SR-012 checklist in TESTING_STRATEGY §9 is all green.

## Phase 4: Durable background jobs
- **Objective:** AI jobs survive restarts and scale independently of the API.
- **Features:** F-19, F-07, F-08, F-22 (job logs).
- **Tasks:** T-401 … T-404.
- **Files affected:** `app/workers/*` (new), `services/transcription.py`, `services/refinement.py`, `routes/notes.py` (drop `BackgroundTasks`), `docker-compose.yml` (worker service), `README.md`.
- **Dependencies:** Phase 2 (`0005` job columns).
- **Implementation steps:**
  1. **T-401:** Worker loop, claim/lease/retry/backoff, graceful shutdown.
  2. **T-402:** Port transcription (store audio until terminal state) and refinement.
  3. **T-403:** Reaper and retention purge (tokens, buckets, audio, old jobs).
  4. **T-404:** Compose `worker` service and JSON job logs.
- **Expected deliverables:** AC-JOBS 1–2 passing.
- **Testing requirements:** Concurrency test with two workers on PostgreSQL (no double processing). Lease-expiry test. Retry classification test. Audio-nulling test.
- **Definition of Done:** Global DoD; `BackgroundTasks` no longer imported anywhere.

## Phase 5: RAG production readiness and tutor
- **Objective:** Live grounded tutor with persisted sessions and scalable retrieval.
- **Features:** F-10, F-11, F-12.
- **Tasks:** T-501 … T-510.
- **Files affected:**
  - Migrations: `alembic/versions/0006_pgvector.py`, `0008_tutor_sessions.py`.
  - Data: `models/resource.py`, `models/tutor.py` (new), `repositories/resources.py`, `repositories/tutor.py` (new).
  - Services: `services/rag/*`, `services/providers/llm.py`, `modules/tutor/*` (fill), `routes/tutor.py` (new), `routes/resources.py`.
  - Frontend: `features/rag/*`, `app/src/app/tutor/[sessionId]/page.tsx`, `app/src/app/resources/[id]/page.tsx`.
  - Containers: `docker-compose.yml` (pgvector image).
- **Dependencies:** Phase 4 (index jobs), OQ-02 (provider choice and credentials for live testing).
- **Implementation steps:**
  1. **T-501:** pgvector migration and demo re-embed. **T-502:** Embedding client.
  2. **T-503:** SQL dense retrieval inside the eligibility filter; keep the SQLite fallback for unit tests.
  3. **T-504:** Tutor schemas, prompt and `LLMGroundedGenerator`; verifier live policy.
  4. **T-505:** `mode` demo|live across RAG responses.
  5. **T-506:** Tutor sessions and messages (migration, repository, routes).
  6. **T-507:** Tutor UI (session list, thread, structured context from Brain and Code Lab).
  7. **T-508:** Chunk endpoints with eligibility; resource detail page; citation deep links.
  8. **T-509:** Paste-text UI.
  9. **T-510:** Re-index endpoint and worker handler.
- **Expected deliverables:** AC-RAG 1–6 passing (6 is measured in Phase 10, recorded here as a baseline).
- **Testing requirements:**
  - Timestamp-bound tests extended to pgvector and chunk views.
  - Fake-LLM contract tests: valid answer; uncited claim; unknown chunk ID; non-verbatim quote; injection document; provider timeout → demo fallback.
  - Owner isolation for tutor sessions.
- **Definition of Done:** Global DoD; the demo path keeps passing all existing RAG tests unchanged.

## Phase 6: Learning loop completion (labs, assessment integrity, dashboard)
- **Objective:** Trustworthy evidence from every activity and a broader lab catalog.
- **Features:** F-13, F-14, F-15, F-17, F-05.
- **Tasks:** T-601 … T-608.
- **Files affected:**
  - Migration: `alembic/versions/0007_code_lab_runs.py`.
  - Backend: `models/code_lab.py`, `repositories/code_lab.py`, `services/code_lab/{registry,runs,stack,queue}.py`, `schemas/code_lab.py`, `routes/code_lab.py`, `routes/learning.py`, `services/assessment.py`.
  - Frontend: `features/code-lab/*` (renderers per module, prediction select), `features/subject-lab/brain-workspace.tsx`, `components/dashboard/dashboard.tsx`.
- **Dependencies:** Phase 2 (assessment service), Phase 5 (tutor context for "explain step").
- **Implementation steps:**
  1. **T-601:** Migration `0007` with seeds.
  2. **T-602:** Persist runs; return `run_id`; list/get.
  3. **T-603:** Server-judged predictions; remove `is_correct`; op → concept mapping; prediction UI select.
  4. **T-604/T-605:** Stack and Queue modules (backend golden traces, Zod schemas, replay, renderers).
  5. **T-606:** Modules endpoint and registry-driven `/labs` data.
  6. **T-607:** Spatial answers endpoint; Brain quiz uses it.
  7. **T-608:** Dashboard shows tutor sessions and lab runs.
- **Expected deliverables:** AC-LAB 1–4 and AC-LEARN 1–4 passing.
- **Testing requirements:** Golden traces (existing kept byte-identical). Prediction tamper test. Stack/Queue limits. Spatial correctness. Dashboard data test.
- **Definition of Done:** Global DoD; a client can no longer set any evidence score directly.

## Phase 7: Frontend feature completion and UX
- **Objective:** Expose every backend capability with accessible, consistent UX.
- **Features:** F-06, F-18, F-20, F-21, F-25 (none).
- **Tasks:** T-701 … T-712.
- **Files affected:** `features/notes/*` (split workspace: `use-note-sync.ts`, `conflict-dialog.tsx`, `revision-history.tsx`, `library-manager.tsx`), `features/interview/*`, `app/src/app/labs/page.tsx` (new; remove `[area]` entries), `components/ui/*` (dialog, toast), `package.json` (lucide-react, framer-motion, prettier), `.prettierrc`.
- **Dependencies:** Phases 1–6 endpoints.
- **Implementation steps:**
  1. **T-701:** Notes workspace refactor (no behaviour change; tests first).
  2. **T-702:** Conflict dialog.
  3. **T-703:** Revision history, compare and restore.
  4. **T-704:** Folder and tag management.
  5. **T-705:** Labs index; remove stale placeholders.
  6. **T-706:** Interview list and resume.
  7. **T-707:** lucide-react icons replacing glyphs, with `aria-hidden` and text labels.
  8. **T-708:** Framer Motion for panel and dialog transitions, honouring `prefers-reduced-motion`.
  9. **T-709:** Prettier.
  10. **T-710:** Error and 429 UX with request reference.
  11. **T-711:** Provider-disclosure labels.
  12. **T-712:** Responsive and keyboard pass per page.
- **Expected deliverables:** FR-008, FR-013, FR-014, FR-017, FR-060, FR-063 and FR-064 visible in the UI.
- **Testing requirements:** Component tests per new component. axe checks. Keyboard-only walkthrough script.
- **Definition of Done:** Global DoD; no feature with an API remains without UI (except operator-only endpoints).

## Phase 8: Cross-cutting testing and QA
- **Objective:** Confidence at system level.
- **Tasks:** T-801 … T-808.
- **Files affected:** `api/tests/test_authorization_matrix.py`, `api/tests/integration/*` (PG), `app/e2e/*` (Playwright), `app/playwright.config.ts`, `load/*.js` (k6), CI workflow.
- **Dependencies:** Phases 1–7.
- **Implementation steps:** As in TESTING_STRATEGY §§3–12: authorization matrix; PostgreSQL integration (FTS, pgvector, SKIP LOCKED, migrations); Playwright smoke (Chromium and WebKit); axe and a recorded manual screen-reader pass; security suite; k6 load; coverage thresholds; OpenAPI snapshot and golden-trace regression.
- **Expected deliverables:** Test reports archived as CI artifacts.
- **Definition of Done:** All suites green in CI; coverage ≥ 80% on `services/` and `repositories/`; zero serious or critical axe findings.

## Phase 9: Deployment readiness
- **Objective:** Repeatable, secure production deployment.
- **Features:** F-23, F-22.
- **Tasks:** T-901 … T-906.
- **Files affected:** `api/Dockerfile`, `app/Dockerfile` (multi-stage, non-root), `docker-compose.prod.yml`, `deploy/Caddyfile`, `.github/workflows/ci.yml` (+ `release.yml`), `docs/runbook.md`, `README.md`, `docs.md`, `task.md`.
- **Dependencies:** OQ-07 (proxy), OQ-10 (hosting target).
- **Implementation steps:**
  1. **T-901:** Images (Next `output: "standalone"`; verify for 16.4).
  2. **T-902:** Prod Compose (proxy, api ×2, worker, web, pg, one-off migrate).
  3. **T-903:** Full CI (PG service, e2e, audits, image scan).
  4. **T-904:** Backups and restore drill.
  5. **T-905:** Runbook and documentation reconciliation.
  6. **T-906:** Dependency and image audits.
- **Expected deliverables:** AC-OPS 1–4 passing; runbook executed end-to-end on a clean host.
- **Definition of Done:** A staging deployment from a tagged release passes smoke tests; restore drill documented.

## Phase 10: Performance optimisation
- **Objective:** Meet NFR-007 at A-03 scale.
- **Tasks:** T-1001 … T-1003.
- **Implementation steps:**
  1. `EXPLAIN ANALYZE` on retrieval (HNSW + filter, `iterative_scan`), notes search, learning home, dashboards. Add or adjust indexes.
  2. Optional aggregate `GET /dashboard`.
  3. Bundle analysis; confirm heavy libraries stay lazy.
- **Testing requirements:** k6 before/after reports.
- **Definition of Done:** NFR-007 targets (as confirmed in OQ-08) met in the load-test report.

## Phase 11: Optional enhancements (post-v1.0)
- **Tasks:** T-1101 … T-1109: BST, graph and sorting labs; diagram persistence; resource dedupe; licensed GLB; live reranker; email password reset; PyJWT migration.
- **Dependencies:** v1.0 complete; per-item approval.

---

## Dependency graph (phases)

```mermaid
flowchart LR
    P0["P0 Prereqs & hygiene"] --> P1["P1 Critical defects + client foundation"]
    P1 --> P2["P2 Backend & DB consistency"]
    P2 --> P3["P3 Auth & security"]
    P2 --> P4["P4 Durable jobs"]
    P4 --> P5["P5 RAG & tutor"]
    P2 --> P6["P6 Learning loop & labs"]
    P5 --> P6
    P3 --> P7["P7 Frontend completion"]
    P5 --> P7
    P6 --> P7
    P7 --> P8["P8 Cross-cutting QA"]
    P8 --> P9["P9 Deployment"]
    P9 --> P10["P10 Performance"]
    P10 --> P11["P11 Optional"]
```

P3, P4 and P6 (non-tutor parts) can run **in parallel** after P2 if more than one developer is available.
