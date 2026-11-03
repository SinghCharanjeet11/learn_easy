# LearnEasy — Requirements Traceability Matrix

| | |
|---|---|
| Document | REQUIREMENTS_TRACEABILITY.md (Phase 2 deliverable) |
| Date | 2026-11-03 |
| Chain | **Origin → Requirement → Existing implementation → Gap → Proposed solution → Task(s) → Validation** |
| Keys | Origin codes and requirement IDs: [REQUIREMENTS.md](REQUIREMENTS.md). Tasks: [TASK_TRACKER.md](TASK_TRACKER.md). Test files and suites: [TESTING_STRATEGY.md](TESTING_STRATEGY.md). Defects D-xx: [PROJECT_ANALYSIS.md §10.4](PROJECT_ANALYSIS.md) |

Test file notation:
- `api:` = `api/tests/…`
- `web:` = co-located `*.test.ts(x)` in `app/src/…`
- `e2e:` = `app/e2e/*.spec.ts` (new)
- **(new)** marks a test file that does not exist yet.

---

## 1. Functional requirements

### 1.1 Authentication and session
| Req | Origin | Existing implementation (evidence) | Gap | Proposed solution | Tasks | Validation |
|---|---|---|---|---|---|---|
| FR-001 | CODE | `routes/auth.py::register`, `services/auth.py::register_user`, Argon2 (`core/security.py`) | — | Keep | — | `api:test_auth.py::test_register_login_me_and_logout`, `::test_duplicate_registration_and_invalid_login` |
| FR-002 | CODE | `set_auth_cookies` (HttpOnly/Lax/Secure flag) | CSRF reuse on renewal | Keep + new claims | T-301 | `test_auth.py`; `api:test_session_lifecycle.py` (new) |
| FR-003 | CODE, BP | Logout deletes cookies only | No server revocation | `jti` denylist | T-301 | AC-AUTH-4; `test_session_lifecycle.py::test_logout_revokes_token` (new) |
| FR-004 | CODE, D-02 | `/me` with router-level limiter | 429 on normal browsing (probe) | Remove limiter from `/me` and `/logout` | T-102 | AC-AUTH-2; `api:test_rate_limit.py::test_me_not_rate_limited` (new) |
| FR-005 | BP | 30 min fixed expiry | No renewal | Sliding renewal + absolute cap | T-302 | `test_session_lifecycle.py::test_sliding_renewal`, `::test_absolute_cap` (new) |
| FR-006 | BP [CONFIRM] | — | Missing | `POST /auth/password` + `token_version` | T-303 | AC-AUTH-5 |
| FR-007 | BP [CONFIRM] | — | Missing | `DELETE /auth/account` (cascade) | T-304 | `test_session_lifecycle.py::test_account_deletion_cascades` (new) |
| FR-008 | GAP | Dashboard shows sign-in prompt; other pages fail with 401 | No guard; shell identity hard-coded | `RequireAuth`, session hydration, user menu | T-112 | AC-AUTH-6; `web:require-auth.test.tsx` (new); `e2e:auth.spec.ts` |
| FR-009 | D-12 | Pre-check select only | Race → 500 | Catch `IntegrityError` → 409 | T-107 | `test_auth.py::test_concurrent_registration_conflict` (new) |

### 1.2 Quick Notes
| Req | Origin | Existing implementation | Gap | Proposed solution | Tasks | Validation |
|---|---|---|---|---|---|---|
| FR-010 | CODE | `routes/notes.py`, `services/notes.py`, `repositories/notes.py` | — | Keep | — | `api:test_notes.py::test_note_save_versions_and_keeps_raw_revisions`, `::test_another_user_cannot_read_update_or_delete_note` |
| FR-011 | CODE, AG#7 | `parse_if_match`, `save_note` 428/409/400 | — | Keep; codes become `precondition_required`/`version_conflict` | T-201 | `test_notes.py` (extend for codes) |
| FR-012 | AG#7, D-07 | Every PATCH writes a `raw` revision | Metadata noise; sources unused | Revision semantics table (SYSTEM_DESIGN §4.3) | T-204 | AC-NOTES-1; `api:test_note_revisions.py` (new) |
| FR-013 | DD §6 | `GET /notes/{id}/revisions` | No UI, no restore | Restore endpoint + history UI | T-206, T-703 | AC-NOTES-5; `web:revision-history.test.tsx` (new) |
| FR-014 | CODE | Folder/tag CRUD API; UI create only | No rename/delete UI | Library manager UI | T-704 | `web:library-manager.test.tsx` (new) |
| FR-015 | CODE | PG `tsvector` + GIN; ILIKE fallback | Filters missing | Add folder/tag/pinned filters | T-207 | `api:integration/test_notes_search_pg.py` (new) |
| FR-016 | AG, D-03 | `drafts.ts` global key | Cross-account leak | Per-user namespace, purge, legacy dialog | T-104 | AC-NOTES-4; `web:drafts.test.ts` (extend) |
| FR-017 | GAP | 409 → "failed" state only | No resolution | Conflict dialog | T-702 | AC-NOTES-3; `e2e:notes-conflict.spec.ts` |
| FR-018 | BP | Unpaginated | Missing | `limit/offset` + `X-Total-Count` | T-207 | `api:test_pagination.py` (new) |
| FR-019 | AG#7, D-08 | `polished_content` writable on create/patch; client-side accept | Not server-validated | `PUT /polished`, accept endpoint, field removed from generic writes | T-205 | AC-NOTES-2; `test_note_revisions.py::test_accept_requires_current_version` (new) |

### 1.3 Transcription, refinement, diagrams
| Req | Origin | Existing implementation | Gap | Proposed solution | Tasks | Validation |
|---|---|---|---|---|---|---|
| FR-020 | AG#9 | `voice-capture.tsx` Start/Stop, indicator | Not device-tested | Keep; device checklist | T-803 | `e2e:voice.spec.ts` (fake media stream) |
| FR-021 | CODE | Allowlist + bounded read; `BackgroundTasks` | Not durable | Worker | T-402, T-308 | `test_ai_learning.py::test_note_refinement_and_voice_jobs_are_demo_labeled_and_owner_scoped`; `api:test_jobs_worker.py` (new) |
| FR-022 | CODE | Review textarea, explicit append | — | Keep | — | `web:voice-capture.test.tsx` (new) |
| FR-023 | AG#3 | `DemoTranscriptionProvider` empty + message | — | Keep | — | existing voice job test |
| FR-024 | AG#9 | Audio nulled unless retained | No retention purge; durable jobs need audio stored | Store until terminal state; purge | T-402, T-403 | `test_jobs_worker.py::test_audio_nulled_on_terminal_state` (new) |
| FR-025 | AG#7, DC | `run_refinement_job` stale checks | Not durable | Worker | T-402 | `test_ai_learning.py::test_refinement_preserves_raw_and_stale_job_is_discarded` |
| FR-026 | DD §6 | `mask_technical_content` | Apostrophe false positives (D-20) | Regex fix | T-213 | `test_ai_learning.py::test_protected_code_formula_and_identifiers_are_masked_and_restored` + new prose test |
| FR-027 | CODE | Client accept/edit/reject | Accept not server-side | Accept endpoint | T-205 | AC-NOTES-2 |
| FR-028 | CODE | `note_ai_settings` + client timer | — | Keep | — | `web:use-note-sync.test.ts` (new) |
| FR-029 | AG#6 | `services/diagrams.py`, `note-diagram-panel.tsx`, Zod schema | — | Keep | — | `test_ai_learning.py::test_diagram_spec_validation_and_vague_note_refusal`; `web:diagrams.test.ts` |
| FR-030 | [CONFIRM] | — | Missing | `note_diagrams` table (optional) | T-1104 | — |

### 1.4 Resources, retrieval, tutor
| Req | Origin | Existing implementation | Gap | Proposed solution | Tasks | Validation |
|---|---|---|---|---|---|---|
| FR-031 | CODE | `services/rag/ingestion.py`, `chunking.py` | Size check after full multipart spool | Streamed read; proxy limit | T-308 | `api:test_rag.py::test_upload_allowlist_size_limit_and_filename_sanitization`, `::test_pdf_upload_extracts_page_aware_chunks`; `test_rag_chunking.py` |
| FR-032 | CODE | `POST /resources/text` | No UI | Paste form | T-509 | `web:resources-workspace.test.tsx` (new) |
| FR-033 | GAP | Citation links to `/resources#id` | No chunk view | Chunk endpoints + detail page | T-508 | `api:test_rag.py::test_chunk_view_respects_timestamp_bound` (new) |
| FR-034 | BP [CONFIRM] | `content_hash` stored, unused | Missing | Optional dedupe | T-1105 | — |
| FR-035 | RM, DD §16 | `DemoHashEmbedder` only; JSON column | No production embeddings; O(N) | pgvector + embedding client + reindex | T-501, T-502, T-510 | `api:integration/test_rag_pgvector.py` (new) |
| FR-036 | AG#8 | `repositories/resources.py::eligible_filters` | Must extend to vector query and chunk views | Same filter in all queries | T-503, T-508 | `test_rag.py::test_timestamp_filter_precedes_ranking_and_answer_citations`; AC-RAG-1 |
| FR-037 | DD §7 | RRF + pass-through reranker | Dense in Python | SQL dense; keep RRF | T-503 | `test_rag_pgvector.py::test_rrf_fusion_order` (new) |
| FR-038 | RM, DD §16 | `DemoExtractiveGenerator`; unused `build_grounded_prompt`; empty `modules/tutor` | No live generator | `LLMGroundedGenerator` + tutor module | T-504, T-505 | AC-RAG-2/3; `api:test_tutor_generation.py` (new, fake LLM) |
| FR-039 | AG | Demo injection filter + data framing | Must hold for live | Structured prompts; verifier | T-504, T-309 | `test_rag.py::test_document_prompt_injection_is_treated_as_untrusted_text`; AC-RAG-4 with fake LLM echoing injection |
| FR-040 | GAP | Region text concatenated into question | Unstructured | `TutorContext` resolved server-side | T-507 | `test_tutor.py::test_context_resolved_from_server_data` (new) |
| FR-041 | DD §1/§16 | — | Missing | `tutor_sessions/messages` | T-506, T-507 | AC-RAG-5; `api:test_tutor.py` (new) |

### 1.5 Code Lab and Subject Lab
| Req | Origin | Existing implementation | Gap | Proposed solution | Tasks | Validation |
|---|---|---|---|---|---|---|
| FR-042 | AG#5 | `services/code_lab/linked_list.py` | — | Keep; registry | T-602 | `api:test_code_lab.py` (golden, edge, limits, endpoint) |
| FR-043 | CODE | `replay.ts`, `code-lab-workspace.tsx` | — | Keep | — | `web:replay.test.ts` |
| FR-044 | D-04, D-15 | Client `is_correct`; fixed concept | Self-asserted mastery | Server-judged predictions | T-603 | AC-LAB-2; `api:test_code_lab_runs.py::test_prediction_is_server_judged` (new) |
| FR-045 | DD §16 | — | Missing | `code_lab_runs` | T-601, T-602 | AC-LAB-3 |
| FR-046 | RM [CONFIRM] | Registry with one module | Missing modules | Stack, Queue (+ optional BST/graph/sort) | T-604, T-605, T-1101–1103 | AC-LAB-4; `api:test_stack.py`, `test_queue.py` (new) |
| FR-047 | CODE | "Explain step" → RAG with code text | Unstructured | Structured context | T-507 | `test_tutor.py` |
| FR-048 | AG | `brain-module.tsx`, region list, 2D fallback | — | Keep | — | `web:brain-module.test.ts` |
| FR-049 | D-14 | Keyword-composed quiz string | Wrong scoring basis | `/learning/spatial-answers` | T-607 | `api:test_learning.py::test_spatial_answer_scoring` (new) |
| FR-050 | AG#9 | `gesture-controls.tsx`, `gesture-mapper.ts` | Device unverified | Device checklist | T-803 | `web:gesture-mapper.test.ts`; manual device matrix |
| FR-051 | BP | CDN fetch at runtime | Third-party dependency | Self-host | T-310 | `e2e:brain.spec.ts` asserts no third-party requests |
| FR-052 | DD §9 | Procedural schematic | Optional | Licensed GLB | T-1106 | — |

### 1.6 Learning, interview, dashboard, shell, jobs
| Req | Origin | Existing implementation | Gap | Proposed solution | Tasks | Validation |
|---|---|---|---|---|---|---|
| FR-053 | AG, DC | `submit_evidence`, `derive_evidence_state` | Accepts prediction/interview kinds publicly | Narrow public kinds | T-603 | `test_ai_learning.py::test_evidence_state_rule_requires_distinct_assessment_signals` |
| FR-054 | D-05 | First weak evidence ever | Stale recommendations (probe) | Current-state rule | T-108 | AC-LEARN-1; `api:test_learning_recommendations.py` (new) |
| FR-055 | D-06 | Concept rubric only | Assessment keywords ignored | Prefer assessment keywords | T-109 | AC-LEARN-2 |
| FR-056 | DD §17, D-13 | Seeds in `0004` | No domain | `concepts.domain` | T-203, T-209 | AC-LEARN-3 |
| FR-057 | CODE | `MISCONCEPTIONS` dict | Code, not data | Table | T-210 | `test_learning.py::test_misconception_from_table` (new) |
| FR-058 | CODE, D-13 | `start_interview` `ll-%` | Role-agnostic | Domains | T-209 | AC-LEARN-3 |
| FR-059 | CODE | `answer_interview` | — | Keep | — | `test_ai_learning.py::test_interview_records_rubric_and_adds_targeted_followup` |
| FR-060 | GAP | Recent list only | No get/list/resume | Endpoints + UI | T-209, T-706 | AC-LEARN-4 |
| FR-061 | AG#2 | `dashboard.tsx` | — | Keep | — | `web:dashboard.test.tsx` |
| FR-062 | DD §1 | — | Missing activity | Include tutor and lab | T-608 | `web:dashboard.test.tsx` (extend) |
| FR-063 | D-16 | `[area]` placeholders | Stale copy | `/labs` index | T-705, T-606 | `e2e:navigation.spec.ts` |
| FR-064 | GAP | 5 duplicated clients | Inconsistent errors | `lib/http.ts` | T-111, T-710 | `web:http.test.ts` (new) |
| FR-065 | DC, DD §16, D-18 | `BackgroundTasks` | Not durable | PG worker | T-401–T-404 | AC-JOBS-1/2; `api:integration/test_jobs_worker.py` (new) |

---

## 2. Non-functional requirements
| Req | Existing | Gap | Solution | Tasks | Validation |
|---|---|---|---|---|---|
| NFR-001 | Owner filters; per-feature isolation tests | No exhaustive matrix | Matrix test | T-801 | `api:test_authorization_matrix.py` (new) |
| NFR-002 | `test_every_authenticated_mutation_requires_csrf` | — | Keep | — | existing |
| NFR-003 | In-memory limiter | Bypass (D-01), per-process | Policy factory + PG store + trusted proxy | T-101, T-306, T-307 | `api:test_rate_limit.py` (new); `integration/test_rate_limit_pg.py` (new) |
| NFR-004 | Production validator; `.env` gitignored | No `.dockerignore` | `.dockerignore`; image check | T-106 | CI image content check |
| NFR-005 | — | Missing | Headers middleware + CSP | T-305 | `api:test_security_headers.py` (new); `e2e` CSP console check |
| NFR-006 | Content-safe request log | Must extend to worker and app events | JSON logger rules | T-404 | `api:test_logging.py` (new, caplog) |
| NFR-007 | — | Unmeasured | k6 + tuning | T-806, T-1001 | k6 report |
| NFR-008 | — | Process state | PG limiter + worker | T-307, T-401 | 2-replica smoke in CI |
| NFR-009 | `/health` static | No readiness; no fallback policy for sync calls | `/health/ready`; demo fallback | T-211, T-504 | `api:test_health.py` (new) |
| NFR-010 | Focus styles, labels, text alternatives | Unaudited | axe + manual | T-804, T-712 | axe reports; SR log |
| NFR-011 | Mostly layered | Inline ORM; `HTTPException` in services | Domain errors; moves | T-201, T-202, T-214 | Lint rule / grep check in CI: no `fastapi` import under `services/` |
| NFR-012 | 38 + 17 tests | No CI; no coverage | CI + thresholds | T-009, T-807 | CI |
| NFR-013 | Request logs (text) | No JSON; no job logs | JSON formatter | T-404 | `test_logging.py` |
| NFR-014 | — | No e2e | Playwright Chromium + WebKit | T-803 | e2e |
| NFR-015 | Migrations on SQLite verified | Drift (5 items); PG unverified | `0005` fixes; PG CI | T-203, T-212, T-802 | `alembic check`; PG up/down |
| NFR-016 | Timeouts; schema validation on some outputs | No retries; mode scattered | Shared provider client; worker retries | T-309, T-401 | `api:test_providers.py` (new) |
| NFR-017 | Dev Compose | No prod profile | Prod Compose + proxy | T-901, T-902 | AC-OPS-1 |
| NFR-018 | Dark theme; badges; reduced motion | lucide/Framer absent | Adopt | T-707, T-708 | UX review checklist |
| NFR-019 | — | typecheck needs typegen; Node 24 test failure | Pin Node; script fix; Storage stub | T-004–T-006 | CI on clean runner |

## 3. Business rules
| Rule | Enforced today | Change | Tasks | Validation |
|---|---|---|---|---|
| BR-001 | `derive_evidence_state` | — | — | `test_evidence_state_rule_requires_distinct_assessment_signals` |
| BR-002 | Only evidence endpoints change state | Narrow public evidence kinds | T-603 | `test_learning_recommendations.py` |
| BR-003 | Raw content not changed by jobs | Polished writes restricted | T-205 | AC-NOTES-2 |
| BR-004 | Pre/post provider version checks | Keep in worker | T-402 | `test_refinement_preserves_raw_and_stale_job_is_discarded` |
| BR-005 | SQL eligibility filter | Extend to pgvector and chunk views | T-503, T-508 | AC-RAG-1 |
| BR-006 | DSL only | Keep for new modules | T-604, T-605 | Code review + grep for `eval`/`exec` in CI |
| BR-007 | Badges + `mode` literals | Dynamic mode | T-110, T-505 | `api:test_modes.py` (new) |
| BR-008 | Explicit start; indicator; non-retention | Durable audio handling | T-402 | `test_jobs_worker.py` |
| BR-009 | Pydantic/Zod on diagrams, questions, teach-back | Add `GeneratedAnswer` | T-504 | `test_tutor_generation.py` |
| BR-010 | Diagram label source check | — | — | `test_diagram_spec_validation_and_vague_note_refusal` |
| BR-011 | UI notices | — | — | UI review |
| BR-012 | `CitationVerifier` | Live policy (quotes) | T-504 | `test_tutor_generation.py` |
| BR-013 | ❌ (client flag) | Server-judged | T-603 | AC-LAB-2 |
| BR-014 | Owner-only queries | — | — | `test_resources_are_owner_scoped_for_list_get_delete_and_retrieval` |
| BR-015 | Service checks | Codes `in_use` | T-201 | `test_notes.py` (extend) |
| BR-016 | `answer_interview` | — | — | interview test |
| BR-017 | `get_current_user` everywhere | — | — | `test_every_non_public_api_route_requires_authenticated_user` |

## 4. Security requirements
| Req | Tasks | Validation |
|---|---|---|
| SR-001 | — (existing) | `test_auth.py` |
| SR-002 | T-301, T-302 | `test_session_lifecycle.py` |
| SR-003 | — (existing) + T-302 | `test_auth.py` cookie flags (extend) |
| SR-004 | — (existing) | `test_security_wiring.py` |
| SR-005 | T-101, T-102, T-306, T-307 | `test_rate_limit.py`, probe D-01 inverted |
| SR-006 | T-308 | `test_rag.py` upload tests + oversized streaming test (new) |
| SR-007 | — (existing) | Static check: no `text()` with f-strings (grep in CI) |
| SR-008 | — (existing) | `test_production_settings_reject_unsafe_cookie_secret_or_cors_values` |
| SR-009 | T-305 | `test_security_headers.py`; e2e CSP |
| SR-010 | T-201 | `api:test_errors.py` (new) |
| SR-011 | T-104 | `drafts.test.ts` |
| SR-012 | T-309, T-504 | `test_tutor_generation.py` injection cases |
| SR-013 | T-903, T-906 | CI audit jobs |
| SR-014 | T-901 | Image inspection in CI (`USER` not root) |

## 5. Defect closure map
| Defect | Requirement | Task | Regression test |
|---|---|---|---|
| D-01 | NFR-003 / SR-005 | T-101 | `test_rate_limit.py::test_limit_query_param_cannot_raise_limit` + OpenAPI check |
| D-02 | FR-004 | T-102 | `test_rate_limit.py::test_me_not_rate_limited` |
| D-03 | FR-016 / SR-011 | T-104 | `drafts.test.ts::isolates drafts per user` |
| D-04 | FR-044 / BR-013 | T-603 | `test_code_lab_runs.py::test_prediction_is_server_judged` |
| D-05 | FR-054 | T-108 | `test_learning_recommendations.py::test_demonstrated_concept_not_recommended` |
| D-06 | FR-055 | T-109 | `test_learning_recommendations.py::test_quiz_uses_assessment_keywords` |
| D-07 | FR-012 | T-204 | `test_note_revisions.py::test_metadata_change_creates_no_revision` |
| D-08 | FR-019 | T-205 | `test_note_revisions.py::test_polished_not_writable_via_patch` |
| D-09 | IR-001…003 | T-105 | Compose config test (`docker compose config` contains vars) |
| D-10 | NFR-004 | T-106 | CI image check |
| D-11 | ER-003 | T-110 | `test_modes.py` |
| D-12 | FR-009 | T-107 | `test_auth.py::test_concurrent_registration_conflict` |
| D-13 | FR-058 | T-209 | AC-LEARN-3 |
| D-14 | FR-049 | T-607 | `test_learning.py::test_spatial_answer_scoring` |
| D-15 | FR-044 | T-603 | `test_code_lab_runs.py::test_prediction_concept_follows_operation` |
| D-16 | FR-063 | T-705 | `e2e:navigation.spec.ts` |
| D-17 | — | T-007, T-504 | inventory check |
| D-18 | FR-065 | T-401, T-403 | `test_jobs_worker.py::test_reaper_requeues_expired_lease` |
| D-19 | NFR-017 | T-902 | AC-OPS-1 |
| D-20 | FR-026 | T-213 | `test_ai_learning.py::test_apostrophes_are_not_masked` (new) |

## 6. Coverage check
- Every FR-001…FR-065 maps to ≥ 1 task or is explicitly "Keep" with an existing test. ✔
- Every defect D-01…D-20 maps to a task and a regression test. ✔
- Every task in TASK_TRACKER P0–P9 references ≥ 1 requirement, defect or constraint. ✔ Phase 10–11 tasks reference NFR-007 or optional FRs.
- Items marked [CONFIRM] (FR-006, FR-007, FR-030, FR-034, FR-046 scope) are listed as OQs in REVIEW_AND_OPEN_QUESTIONS.md.
