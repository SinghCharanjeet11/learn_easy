# LearnEasy delivery tracker

Statuses: [x] verified in the current repository, [ ] not implemented, [~] partial or depends on an external input.

## Foundation
- [x] Architecture: FastAPI app factory, typed OpenAPI contract generation, auth service/repository separation, and Next.js App Router foundation.
- [x] Frontend foundation: strict TypeScript, dark theme, app shell/navigation, auth pages, Zustand session state, API client, and error/loading/empty primitives.
- [x] Backend foundation: settings, CORS, request-id logging, error envelope, health, Argon2 auth, CSRF, route rate limiting, and auth tests.
- [~] Database: SQLAlchemy User model/session and Alembic migration are implemented; migration verified on fresh SQLite, PostgreSQL migration awaits a running Docker daemon.
- [~] Deployment readiness: Compose, Dockerfiles, environment template, and Makefile exist; Compose startup is not verified because Docker daemon is unavailable; production hardening pending.

## Product milestones
- [~] AI/RAG: source-aware ingestion, demo embeddings/reranking, permission/time-filtered hybrid retrieval, verified citations, and explicit demo UI are implemented; live LLM generation and production embeddings/reranking remain.
- [~] DSA lab: deterministic Linked List operation events, authenticated/rate-limited/CSRF-protected endpoint, replay UI, Monaco editor, step controls, prediction, and tutor context are implemented; additional data structures and full browser smoke coverage remain.
- [~] 3D lab: reusable SubjectModule contract and procedural Brain showcase with accessible region metadata, tutor context, orbit controls, fallback, and spatial assessment; broader subject modules remain.
- [~] Gestures: MediaPipe hand control is opt-in, locally processed, visible while active, and backed by a tested pure mapper; camera hardware/browser smoke checks remain.
- [~] Quick Notes core: owner-scoped notes, immutable raw revisions, offline drafts, voice transcription review, protected configurable refinement jobs, diff/accept/reject, and validated Mermaid suggestions are implemented; production providers require credentials.
- [~] Assessment: seeded concepts/rubrics, quiz/prediction/teach-back evidence, evidence-derived states, misconceptions, and evidence-linked recommendations are implemented; broader assessment coverage remains.
- [~] Interview: role-targeted demo questions, targeted follow-ups, owner-scoped sessions, and rubric scorecards are implemented; live question generation requires a configured provider.

## Quality and release
- [~] Testing: backend pytest (33 passed), frontend typecheck/lint/Vitest (16 passed)/production build pass; fresh SQLite Alembic upgrade pass; PostgreSQL migration and device/browser smoke checks pending.
- [x] README: setup and commands describe the foundation and state the absent PRD dependency.
- [x] docs.md: implemented behavior and unimplemented features are clearly separated.
- [~] Deployment readiness: local Compose definition exists; production secret handling, secure cookies, health checks, and deployment verification remain.
