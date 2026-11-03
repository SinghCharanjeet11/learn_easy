# LearnEasy delivery tracker

Statuses: [x] verified in the current repository, [ ] not implemented, [~] partial or depends on an external input.
Detailed task list: `docs/blueprint/TASK_TRACKER.md`.

## Foundation
- [x] Architecture: layered FastAPI app (routes → services → repositories), domain errors with stable codes, dynamic demo/live mode, OpenAPI-generated TypeScript contract.
- [x] Frontend foundation: strict TypeScript, shared HTTP client, session hydration and route guard, account menu, lucide icons, Framer Motion with reduced-motion support, Prettier.
- [x] Security: revocable sessions (per device and everywhere), sliding renewal with absolute cap, CSRF, policy-based rate limits shared through PostgreSQL, security headers and CSP, streamed upload limits.
- [x] Database: migrations 0001–0008 verified up/down on SQLite and PostgreSQL 16 + pgvector with zero model drift.
- [x] Durable jobs: PostgreSQL job claims (SKIP LOCKED), retries, lease reaping, retention purge, worker process.

## Product
- [x] Brand and theme: "l." mark and lowercase wordmark (`app/src/components/brand/logo.tsx`, `app/src/app/icon.svg`), neutral near-black theme with one orange accent token; split-screen sign-in and register (icons, show/hide password, live length check, real app screen).
- [x] Themes and shell: light and dark palettes with a top-bar toggle (system default, saved choice applied before paint); account menu (name, settings, sign out) top right; one shared content width per page; mode badges removed from screens, provider status shown once in Settings.
- [x] Brain showcase 3D: one folded cortex surface coloured by lobe, cerebellum with folia, brainstem, hippocampus revealed by a cutaway; studio lighting, pedestal, contact shadow, hover and click selection with a tracked label.
- [~] Landing film slot: renders `public/landing/film.mp4` (and `film-poster.jpg`) when present at build time; no film supplied yet.
- [x] Tutor as a chat: session rail, full-height conversation (learner right, tutor left with citations), centred empty state with suggestions, docked composer (Enter sends).
- [x] Landing page at `/` (live headline trace, in-browser stack preview, real app screens) and dashboard at `/dashboard` (real totals, learning-loop flow, activity tab).
- [x] Accounts: password change, sign out everywhere, account deletion.
- [x] Quick Notes: per-account drafts, conflict resolution, revision history and restore, folder/tag management, server-validated refinement acceptance, voice capture, diagrams.
- [~] Tutor and RAG: pgvector + full-text retrieval with SQL-enforced bounds, persisted sessions, citation-verified answers, source view. A live LLM generator is implemented and tested with a fake provider; no real provider was configured here.
- [x] Code Lab: Linked List, Stack and Queue; persisted runs; server-judged predictions.
- [x] Brain: server-judged identification quiz; self-hosted MediaPipe assets.
- [~] Gestures: camera start fixed (preview stays mounted, GPU→CPU model fallback, plain camera errors); verified with a simulated camera in Chromium and unit tests. Not yet tried with a physical camera and real hands.
- [x] Adaptive learning: recommendations from current state, assessment-specific quiz scoring, misconceptions from data.
- [x] Interview: topic-scoped questions, session history and resume.
- [ ] Optional: tree/graph/sorting labs, diagram persistence, resource dedupe, licensed anatomical model, email password reset.

## Quality and release
- [x] Backend tests: 80 passed (including the PostgreSQL suites); coverage 80% on services and repositories.
- [x] Frontend: lint, format, typecheck and production build pass; Vitest 32 passed.
- [x] End to end: Playwright smoke tests 8 passed against the running stack.
- [x] Deployment configuration: dev and production Compose, Caddy, multi-stage non-root images, CI workflow. Both Compose files and the Caddyfile validate.
- [~] Not yet executed: Docker image builds and the CI pipeline itself, load tests, manual screen-reader pass.
- [~] PRD: `docs/PRD.pdf` is missing.
