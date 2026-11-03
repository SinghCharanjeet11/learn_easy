# LearnEasy — Final Review, Open Questions & Approval Checklist

| | |
|---|---|
| Document | REVIEW_AND_OPEN_QUESTIONS.md (Phase 7 deliverable) |
| Date | 2026-11-03 |
| Status | **Awaiting owner review and approval. No application code has been modified.** |

---

## 1. Coverage verification: what was analysed

| Area | Files | How analysed |
|---|---|---|
| Root docs/config | `README.md`, `agents.md`, `docs.md`, `task.md`, `docs/decisions.md`, `.env.example`, `.gitignore`, `Makefile`, `docker-compose.yml` | Read in full |
| Backend source | All 45 `.py` files under `api/app/` (incl. the 3 empty `modules/tutor/*` and the empty `services/code_lab/__init__.py`) | Read in full |
| Migrations | `alembic/env.py`, `0001`–`0004`, `alembic.ini` | Read in full; executed up/down on SQLite; `compare_metadata` drift check |
| Backend tests | `conftest.py` + 7 test modules + 2 fixtures | Read in full; executed (38 passed) |
| Frontend source | All 53 files under `app/src/` other than `api.gen.ts`: route entries, components, features, lib, stores, tests (the empty stray `src/app/l` included) | Read in full (CSS reviewed as below) |
| Frontend styles | `globals.css` (312 lines) | Tokens, focus, motion and media rules reviewed; contrast computed |
| Frontend config | `package.json`, `next.config.ts`, `tsconfig.json`, `vitest.config.ts`, `vitest.setup.ts`, `eslint.config.mjs`, `app/AGENTS.md`, Dockerfiles | Read in full |
| Generated contract | `app/src/types/api.gen.ts` (2,776 lines) | Searched (paths, parameters); not read line-by-line (generated) |
| Lockfile, favicon | `package-lock.json`, `favicon.ico` | Presence only (`npm ci` validated the lockfile) |
| **Missing** | `docs/PRD.pdf`, `docs/screenshots/*` (README placeholders), `app/public/` | Confirmed absent |

**Commands executed** (outside the repository; no repo files changed):
- Backend: `pytest` → 38 passed.
- 9 defect probes → 9 confirmed.
- Alembic upgrade/downgrade on SQLite → OK; drift → 5 items.
- Frontend: `npm ci` ✓, `eslint` ✓, `tsc` ✗ until `next typegen` then ✓, Vitest 16/17, `next build` ✓.
- Mermaid parser over all 15 diagrams → 15 OK.
- `docker info` → daemon not running, so **PostgreSQL and Compose were not verified**.
- `git status --short` → only `?? docs/blueprint/`, so no tracked file changed.

## 2. Cross-check: requirements against sources and implementation
| Check | Result |
|---|---|
| Every `agents.md` non-negotiable (1–13) maps to a requirement | ✔ #1/#11 → NFR-011, C-07; #2 → FR-061, BR-007; #3/#4 → BR-007, C-05; #5 → BR-006; #6 → BR-009; #7 → BR-003/004, FR-019; #8 → BR-005; #9 → BR-008; #10 → NFR-004; #12/#13 → C-08, T-905 |
| Every `docs.md` §16 limitation maps to a requirement or is explicitly out of scope | ✔ PRD → OQ-01; RAG generation → FR-038; embeddings/reranker → FR-035/037; ASR → FR-023 (provider needed); BackgroundTasks → FR-065; rate limits → NFR-003; dashboard history → FR-062; Brain GLB → FR-052 (C); more labs → FR-046; PG unverified → NFR-015; browser/device/a11y/pen tests → T-803/804/805; licence → OQ-12 |
| Every README roadmap item is covered | ✔ Durable jobs (F-19), distributed RL (F-04), lab history and catalog (F-14), production RAG (F-10/11), more assessments/subjects (F-17, F-25), deployment hardening (F-23), PRD (T-001) |
| Every verified defect has a requirement, task and regression test | ✔ REQUIREMENTS_TRACEABILITY §5 (D-01…D-20) |
| Requirements marked "Keep" have an existing test | ✔ Traceability column "Validation" |

## 3. Cross-check: diagrams against the written architecture
| Diagram | Matches | Notes |
|---|---|---|
| DG-1/DG-2 | ARCHITECTURE §2, §9 | Proxy, worker and migrate marked PROPOSED |
| DG-3/DG-3b | ARCHITECTURE §3, SYSTEM_DESIGN §2.2 | Same file and service names |
| DG-4a/b/c | SYSTEM_DESIGN §3 (migrations 0005–0008) | Every new column and table appears: `token_version`, `revoked_tokens`, `rate_limit_buckets`, job durability columns, `accepted_at`, `concepts.domain`, `misconceptions`, `interview_sessions.domains`, `resource_chunks.embedding vector` + `embedding_model`, `learning_resources.status`, `resource_index_jobs`, `code_lab_runs`, `code_lab_predictions`, `tutor_sessions`, `tutor_messages` |
| DG-5a/b | ARCHITECTURE §8, SYSTEM_DESIGN §4.2/§4.4 | `jti` (logout) vs `ver` (password change / logout-all) consistent after the revision in this review |
| DG-6a–e | SYSTEM_DESIGN §4.3, §4.6–§4.10 | Conflict flow, accept endpoint, SQL eligibility in dense and lexical queries, server-judged predictions, job states |
| DG-7 | ARCHITECTURE §13, DEVELOPMENT_ROADMAP P9 | api ×2, worker, one-off migrate, Caddy |

## 4. Cross-check: proposed APIs against requirements
| Requirement | API (SYSTEM_DESIGN §5) |
|---|---|
| FR-003/005/006/007 | `/auth/logout` (MOD), `/auth/logout-all`, `/auth/me` (renewal), `/auth/password`, `DELETE /auth/account` |
| FR-013 | `POST /notes/{id}/revisions/{version}/restore` |
| FR-018 | `limit/offset` + `X-Total-Count` on lists |
| FR-019/027 | `PUT /notes/{id}/polished`, `POST /notes/{id}/refinements/{job}/accept` |
| FR-033 | `GET /resources/{id}/chunks[/{chunk_id}]` |
| FR-035 | `POST /resources/reindex` |
| FR-041 | `/tutor/sessions…` (5 endpoints) |
| FR-044/045/046 | `/code-lab/{stack,queue}/run`, `/code-lab/runs[/{id}]`, `/code-lab/runs/{id}/predictions`, `/code-lab/modules` |
| FR-049 | `POST /learning/spatial-answers` |
| FR-060 | `GET /learning/interviews`, `GET /learning/interviews/{id}` |
| NFR-009 | `GET /health/ready` |

No proposed endpoint lacks a requirement, and no API-dependent requirement lacks an endpoint. ✔

## 5. Conflicting requirements found and proposed resolutions
| # | Conflict | Resolution (proposed; confirm) |
|---|---|---|
| CF-1 | `agents.md` fixes Framer Motion, lucide-react, Prettier and Playwright in the stack, but none is installed | Adopt them (T-707, T-708, T-709, T-803). This adds no *alternative* technology; it completes the declared stack |
| CF-2 | `agents.md` layout says `frontend/` and `backend/`; the repo uses `app/` and `api/` | Keep `app/` and `api/` (renaming is churn with no benefit); update `agents.md` (T-008) |
| CF-3 | "Raw notes are immutable; AI output goes to a separate polished version" vs. `polished_content` writable by any PATCH | FR-019: dedicated polished and accept endpoints (T-205) |
| CF-4 | "Audio is not retained by default" vs. durable jobs, which must persist audio until the worker processes it | Interpret "retained" as *after processing*: audio is stored only until a terminal job state, then nulled (SYSTEM_DESIGN §4.5). **Needs confirmation (OQ-13)** |
| CF-5 | "`mode: \"demo\"` in API responses when no key" vs. the error envelope always saying `demo`, even with live providers | Dynamic mode (ER-003, T-110) |
| CF-6 | README says Compose passes all root `.env` values; Compose passes only 7 | Fix Compose (T-105) |
| CF-7 | `docs.md` §7 says eligibility filters "private" resources; SQL checks owner and active only | Functionally equivalent today (all resources are private, BR-014). If sharing is ever added (OQ-04), the filter must include `access_scope` explicitly |
| CF-8 | Logout semantics: revoke this device vs. all devices | This device = `jti` denylist; all devices = `/auth/logout-all` and password change (`ver`) |
| CF-9 | `docs.md` lists `modules/tutor/*` as implemented; the files are empty | Fill in Phase 5 (T-504); correct docs now (T-008) |

## 6. Open questions (decisions required from the owner)
| ID | Question | Why it matters | Default if unanswered |
|---|---|---|---|
| **OQ-01** | Can you provide `docs/PRD.pdf` (or its contents)? | It is the declared source of truth. Its section 11 (security) is explicitly unreviewed | Proceed with the derived requirements; re-baseline when available |
| **OQ-02** | Which AI providers (and models) will be used for chat, embeddings and ASR? Will test credentials be available? Is sending learner text to them approved? | Adapter configuration, embedding dimension (vector column size), cost, privacy disclosure | OpenAI-compatible, `gpt-4o-mini` / `text-embedding-3-small` (1536) / `whisper-1`; CI uses fakes only |
| **OQ-03** | Are password change and account deletion in v1.0 scope? | T-303/T-304 are blocked on this | Include both (low effort, privacy hygiene) |
| **OQ-04** | Are any roles beyond "learner" (instructor, admin) or resource sharing planned? | Changes the authorization model and the BR-005 filter | Not in v1.0 |
| **OQ-05** | Is "forgot password" (email reset) required? Is there an email provider? | Needs SMTP/API credentials and new flows | Post-v1.0 (T-1108) |
| **OQ-06** | Is adding Redis acceptable if needed later, or must PostgreSQL remain the only state store? | ADR-02 | PostgreSQL only for v1.0 |
| **OQ-07** | Reverse proxy preference: Caddy (automatic TLS) or nginx? | Deployment files | Caddy |
| **OQ-08** | Confirm performance targets (NFR-007) and scale assumptions (A-03: ≤ 10k users, ≤ 500 concurrent, ≤ 10k chunks per user) | Sizing and acceptance | Use as stated |
| **OQ-09** | Any required monitoring or error-tracking product (e.g. Sentry, Grafana)? | Adds a dependency and data-processing agreement | Structured logs only |
| **OQ-10** | Target hosting (single VM with Compose, a container platform, managed PostgreSQL with pgvector)? Backup/RPO/RTO expectations? | T-902/T-904 | Single host + Compose; daily backup, RPO 24 h |
| **OQ-11** | The repo already tracks `github.com/SinghCharanjeet11/learn_easy` (branch `developing` only). May GitHub Actions be enabled there? Which branch strategy (add a protected `main`?) and which branch should this blueprint be committed to? | T-002/T-009 | Actions on GitHub; `main` protected for releases, `developing` for integration |
| **OQ-12** | v1.0 scope of optional items: Stack + Queue labs (planned Core)? BST/graph/sorting, diagram persistence, dedupe, licensed GLB (planned post-v1.0)? Also, which licence for the project? | FR-046/030/034/052; README notes no licence | As planned; licence decision is the owner's |
| **OQ-13** | Retention and session parameters: audio stored until transcription completes (CF-4), job retention 30 days, revoked-token purge, session absolute lifetime 12 h, access token 30 min | Privacy and UX | As stated |
| **OQ-14** | Who authors new concept and assessment content (seeded via migrations)? Should interview domains map from role names, or should the learner pick them? | FR-056/058 content ownership | Learner picks domains; content via data migrations |

## 7. Assumptions in force (from REQUIREMENTS §1.3 plus design)
- A-01: The PRD does not contradict `agents.md`.
- A-02: Providers are OpenAI/Whisper-compatible.
- A-03: Scale as in OQ-08.
- A-04: Single region.
- A-05: English only.
- A-06: The Node 24 Vitest failure is environment-specific (to be confirmed on Node 22 in T-006/T-009).
- A-07: pgvector ≥ 0.8 is available (for `hnsw.iterative_scan`); otherwise over-fetch and filter (T-1001).
- A-08: Next.js 16.4 APIs (typegen, standalone output, headers/CSP) are verified against `node_modules/next/dist/docs/` before use (C-03). The design deliberately avoids server-side Next routing features.

## 8. External dependencies and credentials required
| Item | Needed for | When | Secret? |
|---|---|---|---|
| `SECRET_KEY` (≥ 32 random characters) | JWT signing | Any non-dev environment | Yes |
| PostgreSQL credentials: app role + migrator role | Runtime/migrations | Staging/prod | Yes |
| PostgreSQL with **pgvector** (`pgvector/pgvector:pg16` image or managed equivalent) | F-10/F-11 | Phase 5 | — |
| Chat LLM endpoint, key, model | Refinement, teach-back, interview, tutor (live mode) | Phase 5 live validation (CI uses fakes) | Yes |
| Embedding endpoint, key, model, dimensions | Live retrieval | Phase 5 | Yes |
| Whisper-compatible ASR endpoint and key | Live transcription | Any time (already supported) | Yes |
| Domain name + DNS | TLS via proxy | Phase 9 | — |
| Git hosting + CI runners (+ container registry) | CI/CD | Phase 0/9 | Tokens |
| Email provider (only if OQ-05 = yes) | Password reset | Post-v1.0 | Yes |
| MediaPipe WASM + `hand_landmarker.task` (Apache-2.0) | Self-hosted gestures | Phase 3 | — |
| Licensed anatomical GLB (optional) | FR-052 | Post-v1.0 | Licence |

No credentials are present in the repository or in this blueprint.

## 9. Roadmap coverage of identified gaps
| Gap source | Covered by |
|---|---|
| PROJECT_ANALYSIS §10.2 (partial features) | RAG → P5; revisions/organisation → P2/P7; resources → P5; code lab → P6; assessment → P1/P2/P6; interview → P2/P7; gestures → P3/P8; deployment → P0/P1/P9; testing → P8; jobs → P4 |
| §10.3 (missing) | Every item mapped (PRD T-001; tutor T-504–507; embeddings T-501–503; worker T-401; RL T-307; sessions T-301–304; guard/client T-111/112; lab history/catalog T-602–605; subjects T-1106 (optional); CI T-009/T-903; headers T-305; observability T-404; Playwright T-803; stack items T-707–709; git T-002) |
| §10.4 defects D-01…D-20 | All mapped (REQUIREMENTS_TRACEABILITY §5) |
| §11.7 documentation inaccuracies | T-008, T-905 |
| §12 technical debt | T-201/202/214 (layering), T-101 (deps), T-111 (client), T-110 (modes), T-501–503 (embeddings), T-401 (jobs), T-208 (N+1), T-203 (drift), T-1109 (JWT lib), T-701 (file size), T-310 (assets) |

## 10. Approval checklist for the owner
- [ ] Analysis accepted (PROJECT_ANALYSIS.md)
- [ ] Requirements and scope accepted, including the [CONFIRM] items (REQUIREMENTS.md, FEATURE_BREAKDOWN.md)
- [ ] Architecture decisions ADR-01…ADR-10 accepted (ARCHITECTURE.md)
- [ ] API design accepted, including the breaking contract changes in SYSTEM_DESIGN §5.7
- [ ] Roadmap order accepted (DEVELOPMENT_ROADMAP.md)
- [ ] Open questions OQ-01…OQ-14 answered or defaults accepted
- [ ] Permission to start Phase 0 (baseline tag, toolchain pinning, CI baseline) and to commit this blueprint
