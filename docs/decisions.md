# Architecture decisions

## Stack choices

Follow the repository's fixed stack: Next.js App Router, React, strict TypeScript, Tailwind, Framer Motion, lucide-react, Monaco, React Three Fiber/drei, Zustand, Zod, Mermaid, and MediaPipe Tasks Vision; Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, PostgreSQL, and pytest. Backend OpenAPI is the source for generated TypeScript API types. External AI and transcription services must use adapters with usable demo implementations.

## Open decisions resolved

- Backend framework: FastAPI.
- Relational database: PostgreSQL.
- Code lab: instrumented templates and a restricted operation DSL emitting validated events. Learner/model code is never executed.
- Notes: raw notes autosave is always on and is preserved as immutable history. Refinement is configurable; polished output is separate and jobs carry `input_version`, with stale results discarded.
- Note AI job execution: use FastAPI `BackgroundTasks` for this local foundation. Jobs are durable records, but execution is in-process and not a distributed queue; move to a durable worker before multi-instance production deployment. Transcription stores audio in the job only when `TRANSCRIPTION_RETAIN_AUDIO=true`; default is false.
- Mastery rule: require two distinct assessment kinds with score >= 0.7 each and mean >= 0.75 before `demonstrated`; one weak signal remains `uncertain`. Only assessment evidence changes learning state.
- Brain asset: no licensed GLB is present in `app/public/models`, so render an explicitly simplified procedural model with region metadata and 2D fallback.

## Data contract summary

A visualization action is a schema-validated instruction/specification consumed by the visualization client, rather than executable code. A code event is a schema-validated result emitted by an instrumented template or restricted operation DSL, with no arbitrary code evaluation. A note refinement job records the note identity and `input_version`, reads immutable raw note history, and writes a distinct polished version only if the note has not advanced beyond that input version. API response contracts are defined by Pydantic and exported through OpenAPI to generated TypeScript types.
