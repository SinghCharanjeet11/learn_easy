# LearnEasy — Agent Rules

Product: LearnEasy, an interactive AI learning platform. Spec: `docs/PRD.pdf` (primary source of truth).
Loop: Learn → Visualize → Interact → Experiment → Understand → Assess → Improve.

## Stack (fixed; do not introduce alternatives)
- Frontend: Next.js (App Router), React, **TypeScript strict mode**, Tailwind, Framer Motion, lucide-react,
  Monaco, React Three Fiber + drei, Zustand, Zod, Mermaid (diagram rendering), @mediapipe/tasks-vision.
- Backend: Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2 + Alembic, PostgreSQL, pytest.
- Shared contract: backend OpenAPI -> generated TypeScript types (`openapi-typescript`) in `frontend/src/types/api.gen.ts`.
  Never hand-write a type that duplicates an API schema.
- Tooling: ESLint, Prettier, Vitest + Testing Library, Playwright (smoke only), Docker Compose (postgres + backend + frontend).

## Non-negotiable rules
1. Inspect the repo before changing anything. Preserve working code. No duplicate implementations.
2. Real functionality only. No buttons without actions, no fake metrics, no fabricated AI output or citations.
3. No API key => demo providers (`mode: "demo"` in API responses). App stays usable. The UI states provider status once, in Settings → AI providers, instead of badging every screen (owner decision, 2026-11-04); a feature that cannot work without a provider says so plainly where it is used.
4. All external services (LLM, embeddings, reranker, ASR) sit behind adapter interfaces with a demo/mock implementation.
5. Never execute LLM-generated code. Never execute learner code in the API process.
   The code lab uses instrumented templates / a restricted operation DSL that emits validated events.
6. Every AI-produced action or diagram spec is validated against a schema (Pydantic on server, Zod on client) and rejected if invalid.
7. Raw notes are immutable history. AI output goes to a separate polished version. Refinement jobs carry `input_version`;
   a result is discarded if the note's current version is newer.
8. Timestamp/permission boundaries are enforced **in the retrieval query filter**, before ranking or prompting.
9. Camera/mic only after explicit user action, with visible active indicator. No raw video stored. Mouse/keyboard/touch always work.
10. Secrets only via env vars; keep `.env.example` current; never commit `.env`.
11. Keep routes thin; logic in services; DB access in repositories. Typed everywhere. No files over ~400 lines.
12. Do not claim a test/build passed unless you ran it. Final reports must list commands actually executed and their outcome.
13. Keep `task.md` ([x] verified, [ ] todo, [~] partial/external dependency), `README.md`, and `docs.md` accurate to the code that exists.
    `docs.md` must never describe unbuilt features as done.

## Layout
frontend/src/{app,components/{layout,dashboard,tutor,code-lab,visualization,notes,gesture,learning},features,hooks,lib,services,stores,types}
backend/app/{main.py,api/routes,core,models,schemas,services/{tutor,rag,code_lab,notes,transcription,assessment,interview,visualization},repositories,workers,utils}
backend/tests, backend/alembic

## Definition of done for any task
- Lint, typecheck, unit tests, and build for touched packages all pass (run them).
- New behavior has tests. `task.md` updated. Short summary: what changed, what ran, what's left.

## UX direction
Light and dark themes (palette in `app/src/app/theme.css`, toggle in the top bar, follows the system until chosen); neutral ground with one warm orange accent (`--accent`), lowercase "learneasy" wordmark with the "l." mark (`components/brand/logo.tsx`), premium minimal EdTech feel (not an admin template). Restrained motion, reduced-motion support,
visible empty/loading/error states, AI vs user vs source content visually distinguishable, color never the only signal.